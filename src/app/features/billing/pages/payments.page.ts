import { DOCUMENT } from '@angular/common';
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
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, Params, Router } from '@angular/router';

import { ApiProblem } from '../../../core/http';
import {
  ConfirmDialogService,
  StateAction,
  StateComponent,
  ToastService,
} from '../../../shared/ui';
import { isRefreshing, stateKind } from '../../../shared/util';
import { PaymentModeCode } from '../data/invoice-draft.model';
import { formatAmount } from '../data/money';
import {
  changeScope,
  displayedAmount,
  ExportInput,
  JournalPayment,
  parseJournalFilters,
  periodParam,
  periodRange,
  PeriodScope,
  sameJournalFilters,
  shiftPeriod,
} from '../data/payments.model';
import { isFile, PaymentsStore } from '../data/payments.store';
import { RETRY_LABEL, RETRY_MESSAGE } from '../ui/invoices/invoice-labels';
import { saveFile } from '../ui/invoices/save-file';
import {
  EXPORT_FROM_ID,
  EXPORT_TO_ID,
  ExportDialogComponent,
  ExportDialogData,
} from '../ui/payments/export-dialog.component';
import { emptyForMode, PAYMENTS_MESSAGES } from '../ui/payments/payments-labels';
import { PaymentsSummaryComponent } from '../ui/payments/payments-summary.component';
import { PaymentsTableComponent } from '../ui/payments/payments-table.component';
import { PaymentsToolbarComponent } from '../ui/payments/payments-toolbar.component';

/**
 * Onglet Paiements (/facturation/paiements, fiche 37, maquette facturation/05) : journal des
 * encaissements. Barre d'outils (période, étendue, mode, « Exporter le journal »), résumé (total et
 * répartition par mode de `totals`), tableau avec pied de total, pied « n paiements affichés ·
 * Précédent · Suivant ». Période et mode dans l'URL (`?periode=`, `?mode=`) ; changer l'un relit la
 * liste et les totaux. Le journal se lit : aucun bouton ne crée de paiement (il s'enregistre depuis
 * une facture, fiche 36) ; annuler un paiement passe par la confirmation partagée, puis relit la
 * page. L'export est un téléchargement direct (fichier produit par l'API).
 */
@Component({
  selector: 'pm-payments-page',
  imports: [
    StateComponent,
    PaymentsToolbarComponent,
    PaymentsSummaryComponent,
    PaymentsTableComponent,
  ],
  providers: [PaymentsStore],
  templateUrl: './payments.page.html',
  styleUrl: './payments.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PaymentsPage {
  protected readonly store = inject(PaymentsStore);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly dialog = inject(MatDialog);
  private readonly confirmDialog = inject(ConfirmDialogService);
  private readonly toasts = inject(ToastService);
  private readonly document = inject(DOCUMENT);
  private readonly locale = inject(LOCALE_ID);
  private readonly today = new Date();

  private readonly params = toSignal(this.route.queryParamMap, {
    initialValue: this.route.snapshot.queryParamMap,
  });
  protected readonly filters = computed(() => parseJournalFilters(this.params(), this.today), {
    equal: sameJournalFilters,
  });

  protected readonly kind = computed(() => stateKind(this.store.page()));
  protected readonly refreshing = computed(() => isRefreshing(this.store.page()));
  /** Erreur de rechargement alors qu'une page est affichée : bandeau, page conservée. */
  protected readonly staleError = computed(
    () => this.store.page().status === 'error' && this.kind() === null,
  );
  /** Écriture ou téléchargement refusé depuis une ligne : avertissement au-dessus du tableau. */
  protected readonly warning = signal<string | null>(null);

  protected readonly messages = PAYMENTS_MESSAGES;
  protected readonly errorMessage = RETRY_MESSAGE;
  protected readonly retry: StateAction = {
    label: RETRY_LABEL,
    handler: () => void this.store.reload(),
  };
  protected readonly allModes: StateAction = {
    label: PAYMENTS_MESSAGES.allModes,
    handler: () => this.onMode(null),
  };
  /** Vide : sur la période, ou sous filtre de mode (« Aucun paiement par chèque… »). */
  protected readonly emptyTitle = computed(() => {
    const mode = this.store.filters()?.mode ?? null;
    return mode ? emptyForMode(mode) : PAYMENTS_MESSAGES.empty;
  });
  protected readonly emptyFiltered = computed(() => (this.store.filters()?.mode ?? null) !== null);

  constructor() {
    // Période et mode de l'URL → liste et totaux (première page).
    effect(() => {
      const filters = this.filters();
      untracked(() => {
        this.warning.set(null);
        void this.store.load(filters);
      });
    });
  }

  protected onShift(step: number): void {
    this.setParams({ periode: periodParam(shiftPeriod(this.filters().period, step)) });
  }

  protected onScope(scope: PeriodScope): void {
    this.setParams({ periode: periodParam(changeScope(this.filters().period, scope, this.today)) });
  }

  protected onMode(mode: PaymentModeCode | null): void {
    this.setParams({ mode });
  }

  /**
   * « Exporter le journal » : le dialogue, prérempli avec la période affichée. Après un 422, il est
   * rouvert avec la demande refusée et l'erreur de l'API sous son champ (focus sur *Au*).
   */
  protected async openExport(previous?: ExportInput, problem?: ApiProblem): Promise<void> {
    const ref = this.dialog.open<ExportDialogComponent, ExportDialogData, ExportInput>(
      ExportDialogComponent,
      {
        data: { ...periodRange(this.filters().period), previous, problem },
        width: '520px',
        maxWidth: 'calc(100vw - 32px)',
        autoFocus: `#${problem ? EXPORT_TO_ID : EXPORT_FROM_ID}`,
        restoreFocus: true,
      },
    );
    const input = await new Promise<ExportInput | undefined>((resolve) =>
      ref.afterClosed().subscribe(resolve),
    );
    if (input) await this.runExport(input);
  }

  /**
   * Le fichier est enregistré quand l'API le rend. Un 422 (demande refusée) rouvre le dialogue, saisie
   * conservée ; tout autre échec : toast avec « Réessayer », qui relance la même demande.
   */
  private async runExport(input: ExportInput): Promise<void> {
    const result = await this.store.exportJournal(input);
    if (isFile(result)) {
      saveFile(this.document, result);
      return;
    }
    if (result.status === 422) {
      await this.openExport(input, result);
      return;
    }
    this.toasts.show({
      level: 'warning',
      message: PAYMENTS_MESSAGES.exportFailed,
      action: { label: RETRY_LABEL, handler: () => void this.runExport(input) },
    });
  }

  protected async downloadReceipt(payment: JournalPayment): Promise<void> {
    this.warning.set(null);
    const result = await this.store.receipt(payment.id);
    if (isFile(result)) saveFile(this.document, result);
    else this.warning.set(PAYMENTS_MESSAGES.receiptFailed);
  }

  /** « Annuler le paiement » : confirmation partagée, puis relecture de la page et des totaux. */
  protected async cancelPayment(payment: JournalPayment): Promise<void> {
    this.warning.set(null);
    const amount = formatAmount(Math.abs(displayedAmount(payment)), this.locale);
    const confirmed = await this.confirmDialog.confirm({
      title: $localize`:Confirmation avant d'annuler un paiement du journal (fiche 37)@@billing.payments.cancelTitle:Annuler ce paiement de ${amount}:amount: ?`,
      description: $localize`:Explication de la confirmation d'annulation d'un paiement du journal@@billing.payments.cancelBody:Il restera visible, barré, dans le journal, et ne comptera plus dans les totaux.`,
      confirmLabel: $localize`:Bouton de la confirmation d'annulation d'un paiement du journal@@billing.payments.cancelConfirm:Annuler le paiement`,
      cancelLabel: $localize`:Bouton qui renonce à annuler un paiement du journal@@billing.payments.cancelKeep:Garder le paiement`,
    });
    if (!confirmed) return;
    const outcome = await this.store.cancel(payment.id);
    if (!outcome.ok) this.warning.set(this.cancelMessage(outcome.problem));
  }

  private cancelMessage(problem: ApiProblem): string {
    if (problem.code === 'PAYMENT_NOT_CANCELLABLE') return PAYMENTS_MESSAGES.notCancellable;
    if (problem.status === 404) return PAYMENTS_MESSAGES.notFound;
    return PAYMENTS_MESSAGES.cancelFailed;
  }

  private setParams(params: Params): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: params,
      queryParamsHandling: 'merge',
    });
  }
}
