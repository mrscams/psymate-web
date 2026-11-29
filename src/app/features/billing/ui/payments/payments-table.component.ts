import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  LOCALE_ID,
  output,
} from '@angular/core';
import { MatMenuModule } from '@angular/material/menu';
import { RouterLink } from '@angular/router';

import { initials } from '../../../../shared/util';
import { formatAmount, formatSignedAmount } from '../../data/money';
import { displayedAmount, JournalPayment } from '../../data/payments.model';
import { modeName } from '../invoice/invoice-labels';
import { ModeIconComponent } from '../invoice/mode-icon.component';
import { formatDay, formatDayShort } from '../invoices/invoice-format';

/** Une ligne telle que le tableau et les cartes l'affichent ; aucun montant n'y est calculé. */
export interface PaymentRowView {
  payment: JournalPayment;
  cancelled: boolean;
  refund: boolean;
  partial: boolean;
  link: string[];
  initials: string;
  date: string;
  dateShort: string;
  mode: string;
  amount: string;
  /** Lecture d'un montant négatif : « moins 60,00 € » ; null pour un montant positif. */
  amountSpoken: string | null;
}

/**
 * Tableau du journal (fiche 37, Structure 3 ; maquette facturation/05) : vrai `<table>` avec
 * `<tfoot>`, colonnes Reçu le · Patient · Facture (numéro en lien, « · partiel », « · remboursement »
 * ou « · annulé » en secondaire) · Mode · Référence · Montant · actions. Un remboursement est une
 * ligne au montant négatif (signe écrit, texte neutre) ; un paiement annulé reste, barré, et « annulé »
 * est écrit. Pied : « Total de la période » et `totals.amount`, jamais une somme des lignes. Actions
 * au survol et au focus : « Télécharger le reçu », puis le menu (Ouvrir la facture, Annuler le
 * paiement). Aucune action ne crée de paiement. Sous 600 px, une carte d'une ligne par paiement
 * (date, patient, mode, montant), qui ouvre la facture.
 */
@Component({
  selector: 'pm-payments-table',
  imports: [RouterLink, MatMenuModule, ModeIconComponent],
  templateUrl: './payments-table.component.html',
  styleUrl: './payments-table.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PaymentsTableComponent {
  readonly rows = input.required<JournalPayment[]>();
  /** `totals.amount` (centimes) : le total de toute la période, servi par l'API. */
  readonly total = input.required<number>();
  /** Rechargement avec la liste précédente affichée : grisée. */
  readonly refreshing = input(false);
  readonly receipt = output<JournalPayment>();
  readonly cancelPayment = output<JournalPayment>();

  private readonly locale = inject(LOCALE_ID);

  protected readonly view = computed<PaymentRowView[]>(() =>
    this.rows().map((payment) => this.toView(payment)),
  );
  protected readonly totalText = computed(() => formatSignedAmount(this.total(), this.locale));

  protected readonly receiptTitle = $localize`:Infobulle de l'action de ligne « Télécharger le reçu » (fiche 37)@@billing.payments.receipt:Télécharger le reçu`;
  protected readonly moreTitle = $localize`:Infobulle du menu d'une ligne du journal (maquette 05)@@billing.payments.moreRow:Plus`;

  protected receiptLabel(row: PaymentRowView): string {
    return $localize`:Nom accessible de « Télécharger le reçu » sur une ligne du journal@@billing.payments.receiptLabel:Télécharger le reçu : ${row.payment.invoiceNumber}:number:, ${row.date}:date:`;
  }

  protected moreLabel(row: PaymentRowView): string {
    return $localize`:Nom accessible du menu d'une ligne du journal@@billing.payments.moreLabel:Plus d'actions sur le paiement ${row.payment.invoiceNumber}:number: du ${row.date}:date:`;
  }

  private toView(payment: JournalPayment): PaymentRowView {
    const locale = this.locale;
    const shown = displayedAmount(payment);
    return {
      payment,
      cancelled: payment.cancelledAt !== null,
      refund: payment.kind === 'refund',
      partial: payment.partial,
      link: ['/facturation', payment.invoiceNumber],
      initials: initials(payment.patient.displayName),
      date: formatDay(payment.receivedOn, locale),
      dateShort: formatDayShort(payment.receivedOn, locale),
      mode: modeName(payment.mode),
      amount: formatSignedAmount(shown, locale),
      amountSpoken:
        shown < 0
          ? $localize`:Lecture d'un remboursement dans le journal (montant négatif)@@billing.payments.minus:moins ${formatAmount(-shown, locale)}:amount:`
          : null,
    };
  }
}
