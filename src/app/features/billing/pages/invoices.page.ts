import { DOCUMENT } from '@angular/common';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  LOCALE_ID,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Params, Router, RouterLink } from '@angular/router';

import { ShortcutService } from '../../../core/shortcuts';
import {
  ConfirmDialogService,
  StateAction,
  StateComponent,
  ToastService,
} from '../../../shared/ui';
import { isRefreshing, stateKind } from '../../../shared/util';
import { MissingItem } from '../data/billing-settings.model';
import { BillingSettingsStore } from '../data/billing-settings.store';
import { BillingSummaryStore } from '../data/billing-summary.store';
import {
  effectiveQuery,
  hasBarFilters,
  InvoiceSummary,
  isUuid,
  parseFilters,
  sameFilters,
  StatusFilter,
} from '../data/invoices.model';
import { InvoicesStore } from '../data/invoices.store';
import { formatAmount } from '../data/money';
import { NEW_INVOICE_URL } from '../ui/billing-header.component';
import { BillingKpisComponent } from '../ui/invoices/billing-kpis.component';
import { periodMonths } from '../ui/invoices/invoice-format';
import { InvoiceFiltersComponent } from '../ui/invoices/invoice-filters.component';
import { RETRY_LABEL, RETRY_MESSAGE } from '../ui/invoices/invoice-labels';
import { InvoiceTableComponent } from '../ui/invoices/invoice-table.component';
import { PatientBillingCardComponent } from '../ui/invoices/patient-billing-card.component';
import { saveFile } from '../ui/invoices/save-file';

/** Attente avant d'envoyer la recherche (comme la liste des patients). */
export const SEARCH_DEBOUNCE_MS = 250;

/** Une ligne de « ce qui manque aux réglages » (état vide de première ouverture). */
interface SettingsTodo {
  key: MissingItem;
  label: string;
  done: boolean;
  /** Ancre de /facturation/reglages (fiche 39). */
  fragment: string;
}

/**
 * Onglet Factures (/facturation, fiche 33, maquette facturation/01) : bandeau de chiffres (bloc à
 * part), barre de filtres, tableau des factures dans l'ordre du serveur, pied « n factures
 * affichées · Précédent · Suivant ». Filtres dans l'URL (`?statut=`, `?q=`, `?depuis=`) ; avec
 * `?patient=` (fiche 38), la carte du patient remplace le bandeau, la puce « Patient : … » le champ
 * de recherche, et la colonne Patient disparaît. Un patient inconnu (404) : la liste entière et un
 * toast. Après une écriture (suppression d'un brouillon), liste, bandeau et carte sont relus.
 */
@Component({
  selector: 'pm-invoices-page',
  imports: [
    RouterLink,
    StateComponent,
    BillingKpisComponent,
    InvoiceFiltersComponent,
    InvoiceTableComponent,
    PatientBillingCardComponent,
  ],
  providers: [InvoicesStore],
  templateUrl: './invoices.page.html',
  styleUrl: './invoices.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InvoicesPage {
  protected readonly store = inject(InvoicesStore);
  protected readonly figures = inject(BillingSummaryStore);
  private readonly settings = inject(BillingSettingsStore);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly confirm = inject(ConfirmDialogService);
  private readonly toasts = inject(ToastService);
  private readonly document = inject(DOCUMENT);
  private readonly locale = inject(LOCALE_ID);
  private readonly filterBar = viewChild(InvoiceFiltersComponent);
  private readonly table = viewChild(InvoiceTableComponent);

  private readonly params = toSignal(this.route.queryParamMap, {
    initialValue: this.route.snapshot.queryParamMap,
  });
  protected readonly filters = computed(() => parseFilters(this.params()), { equal: sameFilters });
  /** Patient du filtre, quand sa forme est lisible (sinon : patient inconnu). */
  protected readonly patientId = computed(() => {
    const id = this.filters().patientId;
    return id && isUuid(id) ? id : null;
  });
  protected readonly patientMode = computed(() => this.patientId() !== null);

  /** Texte du champ, affiché tout de suite ; envoyé dans l'URL après la pause de frappe. */
  protected readonly query = signal(this.filters().q);
  protected readonly months = computed(() => periodMonths(new Date(), this.filters().from));

  protected readonly kind = computed(() => stateKind(this.store.page()));
  protected readonly refreshing = computed(() => isRefreshing(this.store.page()));
  /** Erreur de rechargement alors qu'une page est affichée : bandeau, page conservée. */
  protected readonly staleError = computed(
    () => this.store.page().status === 'error' && this.kind() === null,
  );

  /** Carte lue pour le patient du filtre. */
  protected readonly card = computed(() => {
    const card = this.figures.card();
    return card && card.patient.id === this.patientId() ? card : null;
  });
  /** Nom de la puce : celui de la carte, sinon celui des lignes (carte en erreur). */
  protected readonly patientName = computed(() => {
    const card = this.card();
    if (card) return card.patient.displayName;
    if (this.figures.patient().status !== 'error') return null;
    return this.store.items()[0]?.patient.displayName ?? null;
  });
  protected readonly showDrafts = computed(
    () => !this.patientMode() || this.store.drafts() !== false,
  );
  /** Compteur de « En retard » : overdueCount du bandeau (cabinet seulement), s'il est positif. */
  protected readonly lateCount = computed(() => {
    if (this.patientMode()) return null;
    const count = this.figures.summary().data?.overdueCount ?? 0;
    return count > 0 ? count : null;
  });

  /** Quel vide : sous filtre, liste d'un patient, ou première ouverture. */
  protected readonly emptyKind = computed<'filtered' | 'patient' | 'first'>(() => {
    if (hasBarFilters(this.filters())) return 'filtered';
    return this.patientMode() ? 'patient' : 'first';
  });

  /** Première ouverture : ce qui manque aux réglages (fiche 39), lu dans `missing`. */
  protected readonly todo = computed<SettingsTodo[] | null>(() => {
    const missing = this.settings.current()?.missing;
    if (!missing || this.settings.settings().status !== 'loaded') return null;
    return [
      {
        key: 'addressLines',
        label: $localize`:Réglage manquant, état vide de la liste des factures@@billing.invoices.todo.address:Nom et adresse du cabinet`,
        done: !missing.includes('addressLines'),
        fragment: 'identite',
      },
      {
        key: 'siret',
        label: $localize`:Réglage manquant, état vide de la liste des factures@@billing.invoices.todo.siret:Numéro SIRET`,
        done: !missing.includes('siret'),
        fragment: 'identite',
      },
      {
        key: 'service',
        label: $localize`:Réglage manquant, état vide de la liste des factures@@billing.invoices.todo.rate:Tarif d'une séance`,
        done: !missing.includes('service'),
        fragment: 'prestations',
      },
    ];
  });

  /** Écriture ou téléchargement refusé depuis une ligne : avertissement au-dessus de la liste. */
  protected readonly actionProblem = computed(() => {
    const action = this.store.action();
    if (!action) return null;
    switch (action.action) {
      case 'remove':
        return action.problem.code === 'INVOICE_ISSUED'
          ? $localize`:Avertissement, suppression d'une facture déjà émise@@billing.invoices.removeIssued:Cette facture a été émise : elle ne se supprime plus.`
          : $localize`:Avertissement, suppression d'un brouillon refusée@@billing.invoices.removeFailed:Le brouillon n'a pas pu être supprimé. Réessayez.`;
      case 'duplicate':
        return action.problem.code === 'PATIENT_ARCHIVED'
          ? $localize`:Avertissement, duplication pour un patient archivé@@billing.invoices.duplicateArchived:Ce patient est archivé : aucune nouvelle facture ne peut être préparée pour lui.`
          : $localize`:Avertissement, duplication refusée@@billing.invoices.duplicateFailed:La facture n'a pas pu être dupliquée. Réessayez.`;
      case 'pdf':
        return $localize`:Avertissement, PDF non téléchargé@@billing.invoices.pdfFailed:Le PDF n'a pas pu être téléchargé. Réessayez.`;
    }
  });
  protected readonly warningLabel = $localize`:Mot du niveau avertissement (liste des factures)@@billing.warning.level:Avertissement`;

  protected readonly errorTitle = $localize`:Erreur de la liste des factures (maquette 01)@@billing.invoices.error.title:Les factures n'ont pas pu être chargées`;
  protected readonly errorMessage = RETRY_MESSAGE;
  protected readonly retry: StateAction = {
    label: RETRY_LABEL,
    handler: () => void this.store.reload(),
  };
  protected readonly showAll: StateAction = {
    label: $localize`:Action du vide sous filtre (fiche 33)@@billing.invoices.empty.showAll:Tout afficher`,
    handler: () => this.clearBarFilters(),
  };
  protected readonly createForPatient: StateAction = {
    label: $localize`:Action de la liste vide d'un patient (fiche 38)@@billing.invoices.empty.create:Nouvelle facture`,
    handler: () => void this.router.navigate([NEW_INVOICE_URL], { queryParams: this.newQuery() }),
  };
  protected readonly firstTitle = $localize`:État vide de la liste des factures, première ouverture@@billing.invoices.empty.first:Aucune facture pour l'instant`;
  protected readonly firstMessage = $localize`:Phrase de l'état vide de première ouverture (maquette 01)@@billing.invoices.empty.firstMessage:Avant d'émettre la première, complétez ce qui doit figurer sur chaque facture.`;
  protected readonly filteredTitle = $localize`:État vide de la liste des factures sous filtre@@billing.invoices.empty.filtered:Aucune facture pour ce filtre`;
  protected readonly patientTitle = $localize`:État vide de la liste d'un patient (fiche 38)@@billing.invoices.empty.patient:Aucune facture pour ce patient`;
  protected readonly fill = $localize`:Lien vers un réglage manquant (maquette 01)@@billing.invoices.todo.fill:Renseigner`;

  /** Nom accessible du lien « Renseigner » : « Renseigner : Numéro SIRET ». */
  protected fillLabel(label: string): string {
    return $localize`:Nom accessible du lien vers un réglage manquant@@billing.invoices.todo.fillLabel:Renseigner : ${label}:label:`;
  }

  private timer: ReturnType<typeof setTimeout> | undefined;
  private unknownHandled: string | null = null;
  private settingsRequested = false;

  constructor() {
    // Bandeau (et compteur de « À facturer ») relu à chaque arrivée sur l'onglet.
    void this.figures.loadSummary();

    // Filtres de l'URL → liste (première page). Un ?patient= illisible n'est pas envoyé.
    effect(() => {
      const filters = this.filters();
      untracked(() => {
        if (effectiveQuery(this.query()) !== filters.q) this.query.set(filters.q);
        if (filters.patientId && !isUuid(filters.patientId)) {
          this.unknownPatient(filters.patientId);
          return;
        }
        void this.store.load(filters);
      });
    });

    // Carte du patient (fiche 38) ; 404 : patient inconnu ou d'un autre praticien.
    effect(() => {
      const id = this.patientId();
      untracked(() => {
        if (!id) {
          this.figures.clearPatient();
          return;
        }
        void this.figures.loadPatient(id).then((problem) => {
          if (problem?.status === 404) this.unknownPatient(id);
        });
      });
    });

    // La liste d'un patient inconnu répond aussi 404 PATIENT_NOT_FOUND.
    effect(() => {
      const problem = this.store.page().problem;
      const id = this.store.filters().patientId;
      if (problem?.code === 'PATIENT_NOT_FOUND' && id) untracked(() => this.unknownPatient(id));
    });

    // Première ouverture : les réglages disent ce qui manque (une lecture par visite).
    effect(() => {
      if (this.kind() !== 'empty' || this.emptyKind() !== 'first' || this.settingsRequested) return;
      this.settingsRequested = true;
      untracked(() => void this.settings.reloadSettings());
    });

    // `/` va au champ de filtre (après le premier rendu : la barre d'application inscrit sa propre
    // touche, la dernière inscription l'emporte) ; pas de champ sur la liste d'un patient.
    const shortcuts = inject(ShortcutService);
    const rendered = signal(false);
    afterNextRender(() => rendered.set(true));
    const filterLabel = $localize`:Aide des raccourcis, liste des factures@@billing.shortcut.filter:Filtrer les factures`;
    effect((onCleanup) => {
      if (!rendered() || this.patientMode()) return;
      onCleanup(shortcuts.register('/', () => this.filterBar()?.focus(), filterLabel));
    });

    inject(DestroyRef).onDestroy(() => clearTimeout(this.timer));
  }

  /** « Nouvelle facture » de la liste vide d'un patient : avec ce patient, sauf s'il est archivé. */
  private newQuery(): Params {
    const id = this.patientId();
    const card = this.card();
    return id && card && !card.patient.archived ? { patient: id } : {};
  }

  protected onQuery(text: string): void {
    this.query.set(text);
    clearTimeout(this.timer);
    this.timer = setTimeout(
      () => this.setParams({ q: effectiveQuery(text) || null }, true),
      SEARCH_DEBOUNCE_MS,
    );
  }

  protected onStatus(status: StatusFilter | null): void {
    this.setParams({ statut: status });
  }

  protected onFrom(month: string | null): void {
    this.setParams({ depuis: month });
  }

  /** La croix de la puce : retire `?patient=`, garde les autres filtres (fiche 38). */
  protected removePatient(): void {
    this.setParams({ patient: null });
  }

  /** « Tout afficher » : retire les filtres de la barre ; le patient reste. */
  protected clearBarFilters(): void {
    clearTimeout(this.timer);
    this.query.set('');
    this.setParams({ statut: null, q: null, depuis: null });
  }

  protected focusFirstRow(): void {
    this.table()?.focusFirst();
  }

  /** Supprimer un brouillon : confirmation partagée, DELETE, puis liste, bandeau et carte relus. */
  protected async remove(invoice: InvoiceSummary): Promise<void> {
    const name = invoice.patient.displayName;
    const total = formatAmount(invoice.total, this.locale);
    const count = invoice.subject.sessionCount;
    const description =
      count === 0
        ? $localize`:Description de la suppression d'un brouillon sans séance@@billing.invoices.delete.textNoSession:Le brouillon de ${name}:name: (${total}:total:) sera supprimé.`
        : count === 1
          ? $localize`:Description de la suppression d'un brouillon d'une séance (maquette 01)@@billing.invoices.delete.textOne:Le brouillon de ${name}:name: (1 séance, ${total}:total:) sera supprimé. Ses séances reviennent dans « À facturer ».`
          : $localize`:Description de la suppression d'un brouillon (maquette 01)@@billing.invoices.delete.text:Le brouillon de ${name}:name: (${count}:count: séances, ${total}:total:) sera supprimé. Ses séances reviennent dans « À facturer ».`;
    const confirmed = await this.confirm.confirm({
      title: $localize`:Titre de la confirmation de suppression d'un brouillon (maquette 01)@@billing.invoices.delete.title:Supprimer le brouillon ?`,
      description,
      confirmLabel: $localize`:Bouton de confirmation de la suppression d'un brouillon@@billing.invoices.delete.confirm:Supprimer`,
      destructive: true,
    });
    if (!confirmed) return;
    if (await this.store.remove(invoice.id)) await this.figures.refresh();
  }

  /**
   * Dupliquer : POST …/duplicate, puis relecture de la liste et des chiffres (un brouillon de plus),
   * puis l'éditeur du nouveau brouillon (fiche 35).
   */
  protected async duplicate(invoice: InvoiceSummary): Promise<void> {
    const id = await this.store.duplicate(invoice.id);
    if (!id) return;
    await Promise.all([this.store.reload(), this.figures.refresh()]);
    await this.router.navigate(['/facturation', 'brouillons', id]);
  }

  /** Télécharger le PDF (brouillon avec filigrane, document émis tel qu'il a été rangé). */
  protected async downloadPdf(invoice: InvoiceSummary): Promise<void> {
    const file = await this.store.pdf(invoice.id);
    if (file) saveFile(this.document, file);
  }

  private setParams(params: Params, replaceUrl = false): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: params,
      queryParamsHandling: 'merge',
      replaceUrl,
    });
  }

  /** `?patient=` inconnu, d'un autre praticien ou illisible : liste entière et toast (fiche 38). */
  private unknownPatient(id: string): void {
    if (this.unknownHandled === id) return;
    this.unknownHandled = id;
    this.toasts.show({
      level: 'warning',
      message: $localize`:Toast d'un filtre sur un patient introuvable (fiche 38)@@billing.invoices.unknownPatient:Patient introuvable`,
    });
    this.setParams({ patient: null }, true);
  }
}
