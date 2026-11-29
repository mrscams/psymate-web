import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  LOCALE_ID,
  signal,
  untracked,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Params, Router } from '@angular/router';

import { ApiProblem } from '../../../core/http';
import { formatLocale } from '../../../core/i18n';
import { StateAction, StateComponent, ToastService } from '../../../shared/ui';
import { isRefreshing, stateKind } from '../../../shared/util';
import {
  allSelectableIds,
  BATCH_LIMIT,
  BillableGroup,
  BillableSessionPatch,
  BillableView,
  byDate,
  checkState,
  CreatedDraft,
  DatedSession,
  DismissedSession,
  groupOf,
  localDay,
  parseUntil,
  parseView,
  pruneSelection,
  selectableIds,
  selectionSummary,
} from '../data/billable.model';
import { BillableOutcome, BillableStore } from '../data/billable.store';
import { BillingSettingsStore } from '../data/billing-settings.store';
import { BillingSummaryStore } from '../data/billing-summary.store';
import { formatAmount } from '../data/money';
import { digits, weekday } from '../ui/billable/billable-format';
import { BillableGroupComponent, GroupToggle } from '../ui/billable/billable-group.component';
import { BillableRailComponent } from '../ui/billable/billable-rail.component';
import { BillableTableComponent, SessionToggle } from '../ui/billable/billable-table.component';
import { BillableToolbarComponent } from '../ui/billable/billable-toolbar.component';
import { SelectionBarComponent } from '../ui/billable/selection-bar.component';
import { RETRY_LABEL, RETRY_MESSAGE } from '../ui/invoices/invoice-labels';

/**
 * Onglet À facturer (/facturation/a-facturer, fiche 34, maquette facturation/02) : les séances closes
 * sans facture, par patient (`?vue=patient`, défaut) ou par date (`?vue=date`), jusqu'à un jour
 * (`?jusqu=AAAA-MM-JJ`, aujourd'hui par défaut, toujours envoyé à l'API). La sélection est un état
 * d'écran : elle ne garde, après chaque relecture, que les séances encore présentes et cochables.
 * « Créer n brouillons » (lot), « Facturer » (un patient, puis l'éditeur), « Ne pas facturer » et
 * son « Annuler », « Remettre à facturer », tarif d'une séance : après chaque écriture la liste est
 * relue par le store, et les chiffres du module (compteur de l'onglet) par `refresh()`. Aucun
 * montant n'est additionné (G Q69) : la sélection se compte en séances et en patients.
 * `409 SESSION_ALREADY_INVOICED` : toast et relecture ; `409 PATIENT_ARCHIVED` : toast, le groupe
 * relu passe en lecture seule ; `422 RATE_REQUIRED` : message sur le groupe de la séance.
 */
@Component({
  selector: 'pm-billable-page',
  imports: [
    StateComponent,
    BillableToolbarComponent,
    BillableGroupComponent,
    BillableTableComponent,
    BillableRailComponent,
    SelectionBarComponent,
  ],
  providers: [BillableStore],
  templateUrl: './billable.page.html',
  styleUrl: './billable.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BillablePage {
  protected readonly store = inject(BillableStore);
  private readonly figures = inject(BillingSummaryStore);
  private readonly settings = inject(BillingSettingsStore);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly toasts = inject(ToastService);
  private readonly locale = inject(LOCALE_ID);

  private readonly params = toSignal(this.route.queryParamMap, {
    initialValue: this.route.snapshot.queryParamMap,
  });
  protected readonly view = computed<BillableView>(() => parseView(this.params().get('vue')));
  protected readonly until = computed(() => parseUntil(this.params().get('jusqu')) ?? localDay());

  /** Séances cochées (état d'écran). */
  protected readonly selected = signal<ReadonlySet<string>>(new Set());
  /** Séance dont la fenêtre « Changer le tarif » est ouverte. */
  protected readonly rateFor = signal<string | null>(null);
  /** Refus du serveur sur un groupe (422 RATE_REQUIRED), par patient. */
  protected readonly groupProblems = signal<Readonly<Record<string, string>>>({});
  /** Écriture refusée hors des cas de la fiche : avertissement au-dessus de la liste. */
  protected readonly actionProblem = signal<string | null>(null);
  /** « Écartées » dépliée. */
  protected readonly dismissedOpen = signal(false);

  protected readonly groups = this.store.groups;
  protected readonly dated = computed(() => byDate(this.groups()));
  protected readonly selection = computed(() => selectionSummary(this.groups(), this.selected()));
  protected readonly allIds = computed(() => allSelectableIds(this.groups()));
  protected readonly allState = computed(() => checkState(this.allIds(), this.selected()));
  protected readonly services = this.settings.serviceList;
  protected readonly servicesStatus = computed(() => this.settings.services().status);

  protected readonly kind = computed(() =>
    stateKind(this.store.list(), (list) => list.groups.length === 0),
  );
  protected readonly refreshing = computed(() => isRefreshing(this.store.list()));
  protected readonly staleError = computed(
    () => this.store.list().status === 'error' && this.kind() === null,
  );

  protected readonly errorTitle = $localize`:Erreur de la liste « À facturer » (proposé)@@billing.billable.error.title:Les séances à facturer n'ont pas pu être chargées`;
  protected readonly errorMessage = RETRY_MESSAGE;
  protected readonly retry: StateAction = {
    label: RETRY_LABEL,
    handler: () => void this.store.reload(),
  };
  protected readonly emptyTitle = $localize`:État vide de « À facturer » (fiche 34)@@billing.billable.empty.title:Tout est facturé`;
  protected readonly emptyMessage = $localize`:Phrase de l'état vide de « À facturer » (fiche 34)@@billing.billable.empty.message:Les prochaines séances terminées apparaîtront ici.`;
  protected readonly warningLabel = $localize`:Mot du niveau avertissement (liste des factures)@@billing.warning.level:Avertissement`;

  /** Écriture du tarif d'une séance, passée à la fenêtre ; liste et chiffres relus. */
  protected readonly saveRate = (
    sessionEntryId: string,
    patch: BillableSessionPatch,
  ): Promise<BillableOutcome> => this.updateRate(sessionEntryId, patch);

  constructor() {
    // URL → lecture (jour limite toujours envoyé).
    effect(() => {
      const until = this.until();
      untracked(() => void this.store.load(until));
    });

    // Après chaque relecture : la sélection ne garde que ce qui reste cochable.
    effect(() => {
      const groups = this.groups();
      untracked(() => {
        const pruned = pruneSelection(groups, this.selected());
        if (pruned.size !== this.selected().size) this.selected.set(pruned);
        const ids = new Set(groups.flatMap((group) => group.sessions.map((s) => s.sessionEntryId)));
        const open = this.rateFor();
        if (open && !ids.has(open)) this.rateFor.set(null);
      });
    });
  }

  // --- URL ------------------------------------------------------------------------------------

  protected onView(view: BillableView): void {
    this.setParams({ vue: view === 'patient' ? null : view });
  }

  protected onUntil(until: string): void {
    this.setParams({ jusqu: until });
  }

  private setParams(params: Params): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: params,
      queryParamsHandling: 'merge',
    });
  }

  // --- Sélection ------------------------------------------------------------------------------

  protected toggleAll(checked: boolean): void {
    this.selected.set(new Set(checked ? this.allIds() : []));
  }

  protected toggleGroup(toggle: GroupToggle): void {
    const next = new Set(this.selected());
    for (const id of toggle.ids) {
      if (toggle.checked) next.add(id);
      else next.delete(id);
    }
    this.selected.set(next);
  }

  protected toggleSession(toggle: SessionToggle): void {
    this.toggleGroup({ ids: [toggle.id], checked: toggle.checked });
  }

  protected clearSelection(): void {
    this.selected.set(new Set());
  }

  // --- Écritures ------------------------------------------------------------------------------

  /** « Créer n brouillons » : un brouillon par patient ; un seul ouvre l'éditeur. */
  protected async createDrafts(): Promise<void> {
    const ids = this.selection().ids;
    if (ids.length === 0 || ids.length > BATCH_LIMIT || this.store.busy()) return;
    this.resetProblems();
    const outcome = await this.store.batch(ids);
    void this.figures.refresh();
    if (!outcome.ok) {
      this.handleProblem(outcome.problem);
      return;
    }
    this.selected.set(new Set());
    const drafts = outcome.value;
    if (drafts.length === 1) {
      await this.router.navigate(['/facturation', 'brouillons', drafts[0].id]);
      return;
    }
    this.toasts.show({
      level: 'success',
      message: this.createdMessage(drafts),
      action: {
        label: $localize`:Action du toast de création des brouillons (fiche 34)@@billing.billable.created.action:Voir les brouillons`,
        handler: () =>
          void this.router.navigate(['/facturation'], { queryParams: { statut: 'draft' } }),
      },
    });
  }

  /** « Facturer » : le brouillon de ce patient avec toutes ses séances, puis l'éditeur. */
  protected async invoiceGroup(group: BillableGroup): Promise<void> {
    if (this.store.busy()) return;
    this.resetProblems();
    const outcome = await this.store.createDraft(group.patient.id, selectableIds(group));
    void this.figures.refresh();
    if (!outcome.ok) {
      this.handleProblem(outcome.problem, group);
      return;
    }
    await this.router.navigate(['/facturation', 'brouillons', outcome.value]);
  }

  /** « Ne pas facturer » : la séance quitte la liste ; « Annuler » la remet. */
  protected async dismiss(row: DatedSession): Promise<void> {
    if (this.store.busy()) return;
    this.resetProblems();
    const id = row.session.sessionEntryId;
    const outcome = await this.store.dismiss(id);
    void this.figures.refresh();
    if (!outcome.ok) {
      this.handleProblem(outcome.problem);
      return;
    }
    const name = row.group.patient.displayName;
    const date = `${weekday(row.session.occurredOn, this.locale)} ${digits(row.session.occurredOn, this.locale)}`;
    this.toasts.show({
      level: 'info',
      message: $localize`:Toast de « Ne pas facturer » (fiche 34, proposé)@@billing.billable.dismissed.toast:Séance de ${name}:name: du ${date}:date: marquée « ne pas facturer ». Elle reste sous « Écartées ».`,
      action: {
        label: $localize`:Action du toast de « Ne pas facturer » (fiche 34)@@billing.billable.dismissed.undo:Annuler`,
        handler: () => void this.restore(id),
      },
    });
  }

  /** « Remettre à facturer » (Écartées) ou « Annuler » du toast. */
  protected async restore(sessionEntryId: string): Promise<void> {
    this.resetProblems();
    const outcome = await this.store.restore(sessionEntryId);
    void this.figures.refresh();
    if (!outcome.ok) this.handleProblem(outcome.problem);
  }

  protected restoreDismissed(session: DismissedSession): void {
    void this.restore(session.sessionEntryId);
  }

  protected toggleDismissed(): void {
    const open = !this.dismissedOpen();
    this.dismissedOpen.set(open);
    if (open) void this.store.loadDismissed();
  }

  /** « Changer le tarif de cette séance » : la fenêtre, avec les prestations des réglages. */
  protected openRate(sessionEntryId: string): void {
    this.rateFor.set(sessionEntryId);
    const status = this.settings.services().status;
    if (status === 'idle' || status === 'error') void this.settings.reloadServices();
  }

  /** « Réessayer » de la fenêtre de tarif quand les prestations n'ont pas pu être lues. */
  protected retryServices(): void {
    void this.settings.reloadServices();
  }

  protected closeRate(): void {
    this.rateFor.set(null);
  }

  private async updateRate(
    sessionEntryId: string,
    patch: BillableSessionPatch,
  ): Promise<BillableOutcome> {
    this.resetProblems();
    const outcome = await this.store.update(sessionEntryId, patch);
    void this.figures.refresh();
    // 422 : sous le champ de la fenêtre ; le reste ferme la fenêtre et se dit dans la page.
    if (!outcome.ok && outcome.problem.code !== 'VALIDATION_FAILED') {
      this.rateFor.set(null);
      this.handleProblem(outcome.problem);
    }
    return outcome;
  }

  // --- Refus ----------------------------------------------------------------------------------

  private resetProblems(): void {
    this.actionProblem.set(null);
    this.groupProblems.set({});
  }

  /** La liste est déjà relue par le store ; ici, ce qui se dit au praticien. */
  private handleProblem(problem: ApiProblem, group?: BillableGroup): void {
    switch (problem.code) {
      case 'SESSION_ALREADY_INVOICED':
        this.toasts.warning(
          $localize`:Toast d'une séance facturée entre-temps (409, fiche 34, proposé)@@billing.billable.alreadyInvoiced:Une séance a été facturée entre-temps, depuis un autre onglet ou un autre appareil. La liste a été relue.`,
        );
        return;
      case 'PATIENT_ARCHIVED': {
        const id =
          typeof problem.extra?.['patientId'] === 'string' ? problem.extra['patientId'] : null;
        const name =
          this.groups().find((item) => item.patient.id === id)?.patient.displayName ??
          group?.patient.displayName ??
          null;
        this.toasts.warning(
          name
            ? $localize`:Toast d'un patient archivé (409, maquette 02)@@billing.billable.archivedToast:${name}:name: est archivé : ses séances ne peuvent pas être facturées.`
            : $localize`:Toast d'un patient archivé sans nom (409, proposé)@@billing.billable.archivedToastAnon:Ce patient est archivé : ses séances ne peuvent pas être facturées.`,
        );
        return;
      }
      case 'RATE_REQUIRED': {
        const sessionId =
          typeof problem.extra?.['sessionEntryId'] === 'string'
            ? problem.extra['sessionEntryId']
            : null;
        const target = (sessionId && groupOf(this.groups(), sessionId)) || group;
        const message = $localize`:Message d'un groupe dont une séance n'a pas de tarif (422, proposé)@@billing.billable.rateRequired:Une séance n'a pas de tarif : renseignez-le avant de la facturer.`;
        if (target) this.groupProblems.set({ [target.patient.id]: message });
        else this.actionProblem.set(message);
        return;
      }
      case 'SESSION_NOT_BILLABLE':
        this.toasts.warning(
          $localize`:Toast d'une séance qui ne peut plus être facturée (404, proposé)@@billing.billable.notBillable:Une séance ne peut plus être facturée. La liste a été relue.`,
        );
        return;
      case 'VALIDATION_FAILED':
        // Lot refusé par le serveur (plus de 200 séances, doublon…) : la sélection est à revoir.
        if (problem.errors?.some((error) => error.field.startsWith('sessionEntryIds'))) {
          this.actionProblem.set(
            $localize`:Avertissement d'un lot refusé par le serveur, sessionEntryIds (proposé)@@billing.billable.batchRefused:Ce lot ne peut pas être créé : ${BATCH_LIMIT}:limit: séances au plus, chacune une seule fois. Réduisez la sélection, puis réessayez.`,
          );
          return;
        }
        this.actionProblem.set(
          $localize`:Avertissement d'une écriture refusée dans « À facturer » (proposé)@@billing.billable.failed:L'opération n'a pas abouti. Réessayez.`,
        );
        return;
      default:
        this.actionProblem.set(
          $localize`:Avertissement d'une écriture refusée dans « À facturer » (proposé)@@billing.billable.failed:L'opération n'a pas abouti. Réessayez.`,
        );
    }
  }

  /** « 2 brouillons créés. Hélène R. (120,00 €) et Léa M. (180,00 €). … » : totaux servis. */
  private createdMessage(drafts: CreatedDraft[]): string {
    const count = drafts.length;
    const items = drafts.map(
      (draft) => `${draft.patient.displayName} (${formatAmount(draft.total, this.locale)})`,
    );
    const list = new Intl.ListFormat(formatLocale(this.locale), {
      style: 'long',
      type: 'conjunction',
    }).format(items);
    return $localize`:Toast de création des brouillons (maquette 02)@@billing.billable.created:${count}:count: brouillons créés. ${list}:list:. Relisez-les, puis émettez-les.`;
  }
}
