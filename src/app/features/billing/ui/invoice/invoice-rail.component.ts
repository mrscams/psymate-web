import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  output,
  viewChild,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatMenuModule } from '@angular/material/menu';
import { RouterLink } from '@angular/router';

import { Invoice, InvoicePayment } from '../../data/invoice-draft.model';
import { canRecordPayment, isCreditNote, paidRatio, sessionLines } from '../../data/invoice.model';
import { formatAmount, formatSignedAmount } from '../../data/money';
import { historyItems, modeName, shortDay } from './invoice-labels';
import { ModeIconComponent } from './mode-icon.component';

/** Paramètre de la timeline qui met une entrée en vue (features/timeline, par l'URL seulement). */
const TIMELINE_FOCUS = 'focus';

/** Une ligne de la carte *Paiements*, mise en forme. */
interface PaymentRow {
  payment: InvoicePayment;
  mode: string;
  reference: string | null;
  date: string;
  amount: string;
  refund: boolean;
  cancelled: string | null;
  /** Menu de ligne : un paiement reçu qui vaut (maquette 04 : ni remboursement ni annulé). */
  menu: boolean;
}

/**
 * Rail d'une facture émise (fiche 36, Structure 3 ; maquette 04, `.side`), quatre cartes :
 * *Règlement* (total, réglé, barre de progression, reste dû, échéance ; action pleine « Enregistrer
 * un paiement », ou « Télécharger la facture acquittée » sur une facture payée, rien sur une
 * facture annulée), *Paiements* (un paiement annulé reste, barré, « Annulé le … » ; menu : reçu,
 * annulation), *Séances facturées* (date, désignation, « Ouvrir » vers la séance dans le dossier ;
 * absente sans ligne de séance), *Historique* (du plus récent au plus ancien). Un avoir : *Règlement*
 * (total, remboursé, à rembourser ; « Enregistrer un remboursement » s'il reste à rembourser),
 * *Facture annulée*, *Paiements* (remboursements), *Historique*. Toutes les valeurs sont servies
 * par l'API (G Q69) ; la barre lit `paid` sur `total`.
 */
@Component({
  selector: 'pm-invoice-rail',
  imports: [MatButtonModule, MatMenuModule, RouterLink, ModeIconComponent],
  templateUrl: './invoice-rail.component.html',
  styleUrl: './invoice-rail.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InvoiceRailComponent {
  readonly invoice = input.required<Invoice>();
  readonly locale = input.required<string>();

  /** « Enregistrer un paiement » (ou un remboursement). */
  readonly record = output<void>();
  /** « Télécharger la facture acquittée ». */
  readonly receipted = output<void>();
  readonly receipt = output<InvoicePayment>();
  readonly cancelPayment = output<InvoicePayment>();

  // read: ElementRef : la référence est posée sur un bouton Material (sinon l'instance MatButton).
  private readonly primary = viewChild('primary', { read: ElementRef });

  protected readonly credit = computed(() => isCreditNote(this.invoice()));
  protected readonly canPay = computed(() => canRecordPayment(this.invoice()));
  protected readonly paid = computed(() => !this.credit() && this.invoice().status === 'paid');

  protected readonly money = (cents: number) => formatAmount(cents, this.locale());
  protected readonly signed = (cents: number) => formatSignedAmount(cents, this.locale());

  /** Largeur de la barre, en pour cent (quotient de deux valeurs servies, sans addition). */
  protected readonly progress = computed(() => Math.round(paidRatio(this.invoice()) * 1000) / 10);

  protected readonly progressLabel = computed(() => {
    const invoice = this.invoice();
    const paid = this.money(invoice.paid);
    const total = this.money(invoice.total);
    return $localize`:Nom de la barre de progression du règlement (fiche 36)@@billing.invoice.progress:${paid}:paid: réglés sur ${total}:total:`;
  });

  protected readonly dueOn = computed(() => shortDay(this.invoice().dueOn, this.locale()));

  protected readonly payments = computed<PaymentRow[]>(() =>
    this.invoice().payments.map((payment) => {
      const refund = payment.kind === 'refund';
      const reference = payment.reference?.trim() || null;
      return {
        payment,
        mode: modeName(payment.mode),
        reference:
          reference && payment.mode === 'cheque'
            ? $localize`:Référence d'un chèque dans le rail (maquette 04, « n° 0004512 »)@@billing.invoice.chequeRef:n° ${reference}:reference:`
            : reference,
        date: shortDay(payment.receivedOn, this.locale()),
        amount: refund ? this.signed(-payment.amount) : this.money(payment.amount),
        refund,
        cancelled: payment.cancelledAt
          ? shortDay(cancelledDay(payment.cancelledAt), this.locale())
          : null,
        menu: !refund && !payment.cancelledAt,
      };
    }),
  );

  protected readonly sessions = computed(() =>
    sessionLines(this.invoice()).map((line) => ({
      id: line.id,
      entryId: line.sessionEntryId ?? '',
      date: shortDay(line.occurredOn, this.locale()),
      label: line.label,
    })),
  );

  protected readonly history = computed(() => historyItems(this.invoice(), this.locale()));

  protected readonly patientTimeline = computed(() => [
    '/patients',
    this.invoice().patient.id,
    'timeline',
  ]);
  protected readonly focusParam = (entryId: string) => ({ [TIMELINE_FOCUS]: entryId });

  protected sessionLabel(date: string): string {
    return $localize`:Nom accessible du lien Ouvrir d'une séance facturée (proposé)@@billing.invoice.openSession:Ouvrir la séance du ${date}:date: dans le dossier`;
  }

  protected creditLinkLabel(number: string): string {
    return $localize`:Nom accessible du lien Ouvrir de la facture annulée par un avoir (proposé)@@billing.invoice.openCancelled:Ouvrir la facture ${number}:number:`;
  }

  protected menuLabel(row: PaymentRow): string {
    return $localize`:Nom du menu d'un paiement (maquette 04, « Reçu, annuler le paiement »)@@billing.invoice.paymentMenu:Reçu, annuler le paiement du ${row.date}:date:`;
  }

  /** Après une écriture : le focus revient à l'action pleine de *Règlement* (fiche 36). */
  focusPrimary(): boolean {
    const element = this.primary()?.nativeElement as HTMLElement | undefined;
    if (!element) return false;
    element.focus();
    return true;
  }
}

/** Jour d'un instant ISO dans le fuseau du navigateur (AAAA-MM-JJ). */
function cancelledDay(iso: string): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return '';
  const month = String(at.getMonth() + 1).padStart(2, '0');
  const day = String(at.getDate()).padStart(2, '0');
  return `${at.getFullYear()}-${month}-${day}`;
}
