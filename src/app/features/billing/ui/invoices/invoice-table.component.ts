import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  LOCALE_ID,
  output,
} from '@angular/core';
import { MatMenuModule } from '@angular/material/menu';
import { RouterLink } from '@angular/router';

import { initials } from '../../../../shared/util';
import {
  canCollect,
  DisplayStatus,
  displayStatus,
  InvoicePanel,
  invoiceLink,
  InvoiceSummary,
} from '../../data/invoices.model';
import { formatAmount, formatSignedAmount } from '../../data/money';
import { formatDay, formatDayShort, subjectDates } from './invoice-format';
import { paymentModeLabel } from './invoice-labels';
import { InvoiceStatusComponent } from './invoice-status.component';

/** Une ligne telle que le tableau et les cartes l'affichent ; aucun montant n'y est calculé. */
export interface InvoiceRowView {
  invoice: InvoiceSummary;
  status: DisplayStatus;
  draft: boolean;
  void: boolean;
  credit: boolean;
  link: string[];
  /** Nom accessible du lien de ligne : le numéro, ou « Brouillon de {patient} ». */
  linkLabel: string;
  initials: string;
  issued: string | null;
  issuedShort: string | null;
  /** Échéance affichée tant qu'un reste est dû (À régler, Payée en partie, En retard). */
  due: string | null;
  dates: string;
  total: string;
  /** Lecture d'un montant négatif : « moins 60,00 € » ; null pour un montant positif. */
  totalSpoken: string | null;
  /** Reste dû ; null : tiret (brouillon, avoir, annulée). */
  balance: string | null;
  balanceStrong: boolean;
  /** Complément du statut : mode du dernier paiement, ou numéro de l'avoir. */
  complement: string | null;
  collect: boolean;
  sendable: boolean;
  duplicable: boolean;
  creditable: boolean;
}

/**
 * Tableau des factures (fiche 33, maquette facturation/01 ; fiche 38 sans la colonne Patient) :
 * vrai `<table>` aux en-têtes de colonnes, lignes de 52 px dans l'ordre du serveur. Le numéro (ou
 * « Brouillon de … ») est un lien étendu à toute la ligne (pseudo-élément) ; ↑ ↓ passent d'une ligne
 * à l'autre, Entrée ouvre. Actions révélées au survol et au focus : « Encaisser » (reste dû
 * supérieur à zéro), « Télécharger le PDF », puis le menu (Envoyer par e-mail, Dupliquer, Créer un
 * avoir ; Supprimer pour un brouillon). Sous 600 px, une carte par facture.
 */
@Component({
  selector: 'pm-invoice-table',
  imports: [RouterLink, MatMenuModule, InvoiceStatusComponent],
  templateUrl: './invoice-table.component.html',
  styleUrl: './invoice-table.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(keydown)': 'onKeydown($event)' },
})
export class InvoiceTableComponent {
  readonly rows = input.required<InvoiceSummary[]>();
  /** Colonne Patient (masquée sur la liste d'un patient, fiche 38). */
  readonly showPatient = input(true);
  /** Rechargement avec la liste précédente affichée : grisée. */
  readonly refreshing = input(false);
  readonly remove = output<InvoiceSummary>();
  readonly duplicate = output<InvoiceSummary>();
  readonly pdf = output<InvoiceSummary>();

  private readonly locale = inject(LOCALE_ID);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  protected readonly view = computed<InvoiceRowView[]>(() =>
    this.rows().map((invoice) => this.toView(invoice)),
  );

  protected readonly panel: Record<InvoicePanel, { panneau: InvoicePanel }> = {
    paiement: { panneau: 'paiement' },
    envoi: { panneau: 'envoi' },
    avoir: { panneau: 'avoir' },
  };

  protected readonly pdfTitle = $localize`:Infobulle de l'action de ligne « Télécharger le PDF »@@billing.invoices.pdf:Télécharger le PDF`;
  protected readonly moreTitle = $localize`:Infobulle du menu d'une ligne de facture@@billing.invoices.more:Plus`;

  /** Première ligne affichée (↓ depuis le champ de filtre). */
  focusFirst(): void {
    this.links()[0]?.focus();
  }

  /** ↑ ↓ sur un lien de ligne : ligne précédente ou suivante ; Entrée suit le lien (natif). */
  protected onKeydown(event: KeyboardEvent): void {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const links = this.links();
    const index = links.indexOf(event.target as HTMLAnchorElement);
    if (index === -1) return;
    event.preventDefault();
    links[index + (event.key === 'ArrowDown' ? 1 : -1)]?.focus();
  }

  /** Liens des lignes visibles : ceux du tableau, ou des cartes sous 600 px. */
  private links(): HTMLAnchorElement[] {
    const all = [...this.host.nativeElement.querySelectorAll<HTMLAnchorElement>('a.row-link')];
    const shown = all.filter((link) => link.getClientRects().length > 0);
    return shown.length > 0 ? shown : all.filter((link) => !link.closest('.cards'));
  }

  protected collectLabel(row: InvoiceRowView): string {
    return $localize`:Nom accessible de « Encaisser » sur une ligne@@billing.invoices.collectLabel:Encaisser ${row.linkLabel}:invoice:`;
  }

  protected pdfLabel(row: InvoiceRowView): string {
    return $localize`:Nom accessible de « Télécharger le PDF » sur une ligne@@billing.invoices.pdfLabel:Télécharger le PDF : ${row.linkLabel}:invoice:`;
  }

  protected moreLabel(row: InvoiceRowView): string {
    return row.draft
      ? $localize`:Nom accessible du menu d'un brouillon (maquette)@@billing.invoices.moreDraft:Plus d'actions sur le brouillon de ${row.invoice.patient.displayName}:name:`
      : $localize`:Nom accessible du menu d'une facture (maquette)@@billing.invoices.moreLabel:Plus d'actions sur ${row.linkLabel}:invoice:`;
  }

  private toView(invoice: InvoiceSummary): InvoiceRowView {
    const locale = this.locale;
    const status = displayStatus(invoice);
    const draft = status === 'draft';
    const credit = status === 'credit';
    const voided = status === 'void';
    const name = invoice.patient.displayName;
    const withBalance = status === 'due' || status === 'partial' || status === 'late';
    const total = formatSignedAmount(invoice.total, locale);
    return {
      invoice,
      status,
      draft,
      void: voided,
      credit,
      link: invoiceLink(invoice),
      linkLabel: draft
        ? $localize`:Nom accessible du lien d'un brouillon (fiche 33, Accessibilité)@@billing.invoices.draftOf:Brouillon de ${name}:name:`
        : (invoice.number ?? ''),
      initials: initials(name),
      issued: draft || !invoice.issueDate ? null : formatDay(invoice.issueDate, locale),
      issuedShort: draft || !invoice.issueDate ? null : formatDayShort(invoice.issueDate, locale),
      due: withBalance && invoice.dueOn ? formatDay(invoice.dueOn, locale) : null,
      dates: subjectDates(invoice.subject, locale),
      total,
      totalSpoken:
        invoice.total < 0
          ? $localize`:Lecture d'un montant négatif (avoir)@@billing.invoices.minus:moins ${formatAmount(-invoice.total, locale)}:amount:`
          : null,
      balance: draft || credit || voided ? null : formatAmount(invoice.balanceDue, locale),
      balanceStrong: !draft && !credit && !voided && invoice.balanceDue > 0,
      complement:
        status === 'paid' && invoice.lastPaymentMode
          ? paymentModeLabel(invoice.lastPaymentMode)
          : voided
            ? invoice.creditNoteNumber
            : null,
      collect: canCollect(invoice),
      sendable: !draft,
      duplicable: !credit,
      creditable: !draft && !credit && !voided,
    };
  }
}
