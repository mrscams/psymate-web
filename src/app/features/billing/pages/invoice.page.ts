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
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatDialog } from '@angular/material/dialog';
import { Title } from '@angular/platform-browser';
import { ActivatedRoute, Router } from '@angular/router';

import { ApiProblem, isApiProblem } from '../../../core/http';
import {
  ConfirmDialogService,
  SidePanelService,
  StateAction,
  StateComponent,
  StatusBannerComponent,
  ToastService,
} from '../../../shared/ui';
import { Invoice, InvoicePayment } from '../data/invoice-draft.model';
import {
  defaultMode,
  isCreditNote,
  offeredModes,
  panelAllowed,
  parsePanel,
  proposedTemplate,
} from '../data/invoice.model';
import { InvoiceStore } from '../data/invoice.store';
import { displayStatus, InvoicePanel } from '../data/invoices.model';
import { formatAmount } from '../data/money';
import { PaymentPanel, PaymentPanelData, PaymentPanelResult } from '../panels/payment.panel';
import {
  CreditNoteDialogComponent,
  CreditNoteDialogData,
  CreditNoteDialogResult,
} from '../ui/invoice/credit-note-dialog.component';
import { InvoiceBarComponent } from '../ui/invoice/invoice-bar.component';
import { documentTitle, INVOICE_MESSAGES } from '../ui/invoice/invoice-labels';
import { InvoiceRailComponent } from '../ui/invoice/invoice-rail.component';
import {
  SendDialogComponent,
  SendDialogData,
  SendDialogResult,
} from '../ui/invoice/send-dialog.component';
import { RETRY_LABEL, RETRY_MESSAGE } from '../ui/invoices/invoice-labels';
import { saveFile } from '../ui/invoices/save-file';
import { InvoiceSheetComponent } from '../ui/invoice-sheet/invoice-sheet.component';

/**
 * Facture émise ou avoir (fiche 36, maquette facturation/04) : `/facturation/:numero`. Barre de la
 * facture, feuille (le rendu de l'API, en clair dans les trois thèmes) et rail (Règlement,
 * Paiements, Séances facturées, Historique). Aucun champ sur la page : un document émis ne se
 * modifie ni ne se supprime. Panneau « Enregistrer un paiement » et dialogues « Créer un avoir » et
 * « Envoyer la facture » ouverts par `?panneau=paiement | avoir | envoi` (aussi depuis la liste,
 * M15-16) ; le paramètre est retiré à la fermeture (remplacement, sans entrée d'historique). Après
 * chaque écriture la facture est relue (le store) ; la liste et son bandeau sont relus à l'arrivée
 * sur la liste (InvoicesPage). Trois états : chargement, introuvable, erreur avec « Réessayer ».
 */
@Component({
  selector: 'pm-invoice-page',
  imports: [
    StateComponent,
    StatusBannerComponent,
    InvoiceBarComponent,
    InvoiceRailComponent,
    InvoiceSheetComponent,
  ],
  providers: [InvoiceStore],
  templateUrl: './invoice.page.html',
  styleUrl: './invoice.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InvoicePage {
  protected readonly store = inject(InvoiceStore);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly panels = inject(SidePanelService);
  private readonly dialog = inject(MatDialog);
  private readonly confirmDialog = inject(ConfirmDialogService);
  private readonly toasts = inject(ToastService);
  private readonly title = inject(Title);
  private readonly document = inject(DOCUMENT);
  protected readonly locale = inject(LOCALE_ID);
  private readonly rail = viewChild(InvoiceRailComponent);

  private readonly params = toSignal(this.route.paramMap, {
    initialValue: this.route.snapshot.paramMap,
  });
  private readonly query = toSignal(this.route.queryParamMap, {
    initialValue: this.route.snapshot.queryParamMap,
  });
  protected readonly number = computed(() => this.params().get('numero') ?? '');
  private readonly panelParam = computed(() => parsePanel(this.query().get('panneau')));

  protected readonly invoice = this.store.current;
  /** Panneau ou dialogue ouvert (un seul à la fois). */
  private readonly open = signal<InvoicePanel | null>(null);
  /** Paramètre déjà traité, en attente de son retrait de l'URL : il ne rouvre rien. */
  private handled: InvoicePanel | null = null;

  /** Avertissement d'une action (PDF, reçu, duplication, annulation) au-dessus de la page. */
  protected readonly warning = signal<string | null>(null);

  protected readonly kind = computed<'loading' | 'missing' | 'error' | null>(() => {
    const state = this.store.invoice();
    if (state.data && state.data.number === this.number()) return null;
    if (state.status === 'error') return state.problem?.status === 404 ? 'missing' : 'error';
    return 'loading';
  });

  /**
   * Relecture en échec alors que la facture est affichée (après une écriture, ou « Réessayer ») :
   * la page garde la dernière facture lue et le dit, avec « Réessayer » (planche 29 : le contenu
   * précédent n'est jamais vidé).
   */
  protected readonly staleError = computed(() => {
    const state = this.store.invoice();
    return state.status === 'error' && state.data !== null && this.kind() === null;
  });
  protected readonly staleMessage = $localize`:Bandeau d'une facture affichée dont la relecture a échoué (proposé)@@billing.invoice.stale:La facture n'a pas pu être relue : elle peut ne plus être à jour.`;
  protected readonly retryLabel = RETRY_LABEL;

  protected readonly missingTitle = $localize`:État introuvable d'une facture (fiche 36)@@billing.invoice.missing:Cette facture n'existe pas`;
  protected readonly errorTitle = $localize`:Erreur de lecture d'une facture (proposé)@@billing.invoice.error:La facture n'a pas pu être chargée`;
  protected readonly errorMessage = RETRY_MESSAGE;
  protected readonly retry: StateAction = {
    label: RETRY_LABEL,
    handler: () => void this.store.retry(),
  };
  protected readonly backToList: StateAction = {
    label: $localize`:Lien de l'état introuvable d'une facture vers la liste (fiche 36)@@billing.invoice.backToList:Retour aux factures`,
    handler: () => void this.router.navigate(['/facturation']),
  };
  protected readonly sheetLabel = $localize`:Nom de la région de la feuille d'une facture émise (proposé)@@billing.invoice.sheet:Feuille de la facture`;

  constructor() {
    // Le numéro de l'URL : la facture (et à chaque changement de numéro, un avoir ouvert du rail).
    effect(() => {
      const number = this.number();
      untracked(() => {
        this.warning.set(null);
        if (number) void this.store.open(number);
      });
    });

    // Titre d'onglet : le numéro et le statut (fiche 36, Accessibilité).
    effect(() => {
      const invoice = this.invoice();
      if (!invoice?.number) return;
      const label = documentTitle(invoice.number, displayStatus(invoice));
      this.title.setTitle(
        $localize`:Titre d'onglet d'une facture émise lue (fiche 36, « Facture F-2026-0144, payée en partie · PsyMate »)@@billing.invoice.tabTitle:${label}:document: · PsyMate`,
      );
    });

    // `?panneau=` : ouvre le panneau ou le dialogue demandé, une fois la facture lue.
    effect(() => {
      const panel = this.panelParam();
      const invoice = this.invoice();
      if (panel === null) {
        this.handled = null;
        return;
      }
      if (!invoice || invoice.number !== this.number() || this.store.invoice().status !== 'loaded')
        return;
      if (this.open() !== null || this.handled === panel) return;
      untracked(() => {
        this.handled = panel;
        if (!panelAllowed(invoice, panel)) {
          this.clearPanel();
          return;
        }
        void this.show(panel, invoice);
      });
    });
  }

  /** « Réessayer » du bandeau de relecture. */
  protected reload(): void {
    void this.store.reload();
  }

  // --- Actions de la barre et du rail --------------------------------------------------------

  /** Bouton d'ouverture : le panneau passe par l'URL (`?panneau=`), sans entrée d'historique. */
  protected request(panel: InvoicePanel): void {
    this.warning.set(null);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { panneau: panel },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  protected async downloadPdf(receipted = false): Promise<void> {
    this.warning.set(null);
    const file = await this.store.pdf(receipted);
    if (isApiProblem(file)) {
      this.warning.set(
        file.code === 'INVOICE_NOT_PAID' ? INVOICE_MESSAGES.notPaid : INVOICE_MESSAGES.pdfFailed,
      );
      return;
    }
    saveFile(this.document, file);
  }

  protected async downloadReceipt(payment: InvoicePayment): Promise<void> {
    this.warning.set(null);
    const file = await this.store.receipt(payment.id);
    if (isApiProblem(file)) {
      this.warning.set(INVOICE_MESSAGES.receiptFailed);
      return;
    }
    saveFile(this.document, file);
  }

  protected async duplicate(): Promise<void> {
    this.warning.set(null);
    const id = await this.store.duplicate();
    if (typeof id !== 'string') {
      this.warning.set(
        id.code === 'PATIENT_ARCHIVED'
          ? INVOICE_MESSAGES.duplicateArchived
          : INVOICE_MESSAGES.duplicateFailed,
      );
      return;
    }
    await this.router.navigate(['/facturation', 'brouillons', id]);
  }

  /** « Annuler le paiement » : dialogue de confirmation partagé, puis relecture (fiche 36). */
  protected async cancelPayment(payment: InvoicePayment): Promise<void> {
    this.warning.set(null);
    const amount = formatAmount(payment.amount, this.locale);
    const confirmed = await this.confirmDialog.confirm({
      title: $localize`:Confirmation avant d'annuler un paiement (fiche 36)@@billing.invoice.cancelTitle:Annuler ce paiement de ${amount}:amount: ?`,
      description: $localize`:Explication de la confirmation d'annulation d'un paiement (fiche 36)@@billing.invoice.cancelBody:Il restera visible, barré, dans l'historique.`,
      confirmLabel: $localize`:Bouton de la confirmation d'annulation d'un paiement (proposé)@@billing.invoice.cancelConfirm:Annuler le paiement`,
      cancelLabel: $localize`:Bouton qui renonce à annuler un paiement (proposé)@@billing.invoice.cancelKeep:Garder le paiement`,
    });
    if (!confirmed) return;
    const outcome = await this.store.cancelPayment(payment.id);
    if (outcome.ok) return;
    this.warning.set(
      outcome.problem.code === 'PAYMENT_NOT_CANCELLABLE'
        ? INVOICE_MESSAGES.notCancellable
        : INVOICE_MESSAGES.cancelFailed,
    );
  }

  // --- Panneau et dialogues ---------------------------------------------------------------------

  private async show(panel: InvoicePanel, invoice: Invoice): Promise<void> {
    this.open.set(panel);
    let focusPrimary = false;
    try {
      switch (panel) {
        case 'paiement':
          focusPrimary = await this.showPayment(invoice);
          break;
        case 'avoir':
          await this.showCredit(invoice);
          break;
        case 'envoi':
          await this.showSend(invoice);
          break;
      }
    } finally {
      this.open.set(null);
      this.clearPanel();
    }
    // Le bouton d'origine a pu changer avec la relecture (payée : « Télécharger la facture
    // acquittée ») : le focus va à l'action pleine de *Règlement*.
    if (focusPrimary) setTimeout(() => this.rail()?.focusPrimary());
  }

  /** Retire `?panneau=` de l'URL (remplacement : « Précédent » ne rouvre rien). */
  private clearPanel(): void {
    if (!this.route.snapshot.queryParamMap.has('panneau')) return;
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { panneau: null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  private async showPayment(invoice: Invoice): Promise<boolean> {
    const refund = isCreditNote(invoice);
    const settings = this.store.currentSettings() ?? (await this.store.loadSettings());
    const modes = offeredModes(settings?.payment.acceptedModes ?? [], refund);
    const ref = this.panels.open<PaymentPanel, PaymentPanelData, PaymentPanelResult>(PaymentPanel, {
      data: {
        invoice,
        modes,
        mode: defaultMode(modes),
        locale: this.locale,
        record: (input) => this.store.recordPayment(input),
      },
    });
    if (!ref) return false;
    const result = await ref.closed;
    if (result !== 'recorded') return false;
    this.toasts.success(
      refund
        ? $localize`:Toast après l'enregistrement d'un remboursement (proposé)@@billing.invoice.refundRecorded:Remboursement enregistré`
        : $localize`:Toast après l'enregistrement d'un paiement (fiche 36)@@billing.invoice.paymentRecorded:Paiement enregistré`,
    );
    return true;
  }

  private async showCredit(invoice: Invoice): Promise<void> {
    // Le prochain numéro d'avoir est relu à chaque ouverture (expectedNumber).
    const settings = await this.store.loadSettings();
    const number = settings?.numbering.nextCreditNoteNumber;
    if (!number) {
      this.warning.set(INVOICE_MESSAGES.failed);
      return;
    }
    const ref = this.dialog.open<
      CreditNoteDialogComponent,
      CreditNoteDialogData,
      CreditNoteDialogResult
    >(CreditNoteDialogComponent, {
      data: {
        invoice,
        locale: this.locale,
        number,
        issue: (input) => this.store.createCreditNote(input),
      },
      width: '560px',
      maxWidth: 'calc(100vw - 32px)',
      autoFocus: 'first-tabbable',
      restoreFocus: true,
    });
    const result = await new Promise<CreditNoteDialogResult | undefined>((resolve) =>
      ref.afterClosed().subscribe(resolve),
    );
    if (!result) return;
    if (result.kind === 'refused') {
      this.creditRefused(result.problem);
      return;
    }
    const creditNumber = result.creditNote.number ?? '';
    this.toasts.success(
      $localize`:Toast après l'émission d'un avoir (fiche 36)@@billing.invoice.creditIssued:Avoir ${creditNumber}:number: émis`,
      {
        label: $localize`:Action du toast d'un avoir émis (fiche 36)@@billing.invoice.openCredit:Ouvrir l'avoir`,
        handler: () => void this.router.navigate(['/facturation', creditNumber]),
      },
    );
  }

  private creditRefused(problem: ApiProblem): void {
    if (problem.code === 'INVOICE_VOID') {
      this.toasts.info(INVOICE_MESSAGES.voided);
      return;
    }
    this.warning.set(
      problem.code === 'LINE_ALREADY_CREDITED'
        ? $localize`:Avertissement, ligne déjà annulée par un autre avoir (409 LINE_ALREADY_CREDITED, proposé)@@billing.invoice.lineCredited:Une ligne choisie est déjà annulée par un autre avoir : la facture a été relue.`
        : INVOICE_MESSAGES.failed,
    );
  }

  private async showSend(invoice: Invoice): Promise<void> {
    const [settings, email] = await Promise.all([
      this.store.currentSettings() ?? this.store.loadSettings(),
      this.store.patientEmail(),
    ]);
    if (!settings) {
      this.warning.set(INVOICE_MESSAGES.failed);
      return;
    }
    const ref = this.dialog.open<SendDialogComponent, SendDialogData, SendDialogResult>(
      SendDialogComponent,
      {
        data: {
          invoice,
          email,
          templates: settings.emailTemplates,
          template: proposedTemplate(invoice),
          send: (input) => this.store.send(input),
        },
        width: '560px',
        maxWidth: 'calc(100vw - 32px)',
        autoFocus: 'first-tabbable',
        restoreFocus: true,
      },
    );
    const result = await new Promise<SendDialogResult | undefined>((resolve) =>
      ref.afterClosed().subscribe(resolve),
    );
    if (!result) return;
    this.toasts.success(
      isCreditNote(invoice)
        ? $localize`:Toast après l'envoi d'un avoir par e-mail (proposé)@@billing.invoice.creditSent:Avoir envoyé à ${result.to}:email:`
        : $localize`:Toast après l'envoi d'une facture par e-mail (fiche 36)@@billing.invoice.sent:Facture envoyée à ${result.to}:email:`,
    );
  }
}
