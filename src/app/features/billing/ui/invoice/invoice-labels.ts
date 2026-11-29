import { formatLocale } from '../../../../core/i18n';
import { CreditReasonCode, Invoice, PaymentModeCode } from '../../data/invoice-draft.model';
import { DisplayStatus } from '../../data/invoices.model';
import { formatAmount } from '../../data/money';
import { EDITOR_MESSAGES, PAID_MODE_LABELS } from '../editor/editor-labels';

/**
 * Libellés de la page d'une facture émise (fiche 36, maquette facturation/04) employés à plusieurs
 * endroits (barre, rail, panneau, dialogues). Ceux que la fiche ne donne pas reprennent la maquette
 * (« libellé proposé ») ; les autres sont signalés « proposé » dans leur description.
 */

/** Mode d'un paiement, avec sa majuscule (puces du panneau, lignes de *Paiements*). */
export function modeName(mode: string): string {
  return PAID_MODE_LABELS[mode as PaymentModeCode] ?? PAID_MODE_LABELS.other;
}

/** « par chèque », « en espèces » : la fin d'une phrase de l'historique (maquette 04). */
function modeVia(mode: string): string {
  switch (mode) {
    case 'transfer':
      return $localize`:Fin de phrase de l'historique d'une facture, mode virement (maquette 04)@@billing.invoice.via.transfer:par virement`;
    case 'cheque':
      return $localize`:Fin de phrase de l'historique d'une facture, mode chèque (maquette 04)@@billing.invoice.via.cheque:par chèque`;
    case 'cash':
      return $localize`:Fin de phrase de l'historique d'une facture, mode espèces (maquette 04)@@billing.invoice.via.cash:en espèces`;
    case 'card':
      return $localize`:Fin de phrase de l'historique d'une facture, mode carte (proposé)@@billing.invoice.via.card:par carte`;
    default:
      return $localize`:Fin de phrase de l'historique d'une facture, autre mode (proposé)@@billing.invoice.via.other:par un autre moyen`;
  }
}

/** Motif d'un avoir dans le dialogue « Créer un avoir » (fiche 36, Structure 5). */
export const CREDIT_REASON_LABELS: Readonly<Record<CreditReasonCode, string>> = {
  session_cancelled: $localize`:Motif d'un avoir (fiche 36)@@billing.invoice.reason.sessionCancelled:Séance annulée, facturée à tort`,
  wrong_amount: $localize`:Motif d'un avoir (fiche 36)@@billing.invoice.reason.wrongAmount:Erreur de montant`,
  wrong_recipient: $localize`:Motif d'un avoir (fiche 36)@@billing.invoice.reason.wrongRecipient:Erreur de destinataire`,
  other: $localize`:Motif d'un avoir (fiche 36)@@billing.invoice.reason.other:Autre`,
};

/**
 * Titre lu de la page (fiche 36, Accessibilité) : « Facture F-2026-0144, payée en partie »,
 * « Avoir AV-2026-0003 ».
 */
export function documentTitle(number: string, status: DisplayStatus): string {
  switch (status) {
    case 'credit':
      return $localize`:Titre lu d'un avoir (fiche 36)@@billing.invoice.a11y.credit:Avoir ${number}:number:`;
    case 'partial':
      return $localize`:Titre lu d'une facture payée en partie (fiche 36)@@billing.invoice.a11y.partial:Facture ${number}:number:, payée en partie`;
    case 'paid':
      return $localize`:Titre lu d'une facture payée (fiche 36)@@billing.invoice.a11y.paid:Facture ${number}:number:, payée`;
    case 'late':
      return $localize`:Titre lu d'une facture en retard (fiche 36)@@billing.invoice.a11y.late:Facture ${number}:number:, en retard`;
    case 'void':
      return $localize`:Titre lu d'une facture annulée (fiche 36)@@billing.invoice.a11y.void:Facture ${number}:number:, annulée`;
    default:
      return $localize`:Titre lu d'une facture à régler (fiche 36)@@billing.invoice.a11y.due:Facture ${number}:number:, à régler`;
  }
}

/**
 * Marques de sens qu'Intl insère dans une date numérique en arabe (U+200F entre jour, mois et
 * année) : retirées, la date tout en chiffres est affichée de gauche à droite (dir="ltr", fiche 36).
 */
const BIDI_MARKS = /[‎‏؜]/g;

/** Date d'un jour civil (AAAA-MM-JJ) lue en UTC, pour ne jamais glisser d'un jour. */
function day(value: string): Date | null {
  const date = new Date(`${value.slice(0, 10)}T00:00:00Z`);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** « 16/11/2026 » (police à chasse fixe). */
export function shortDay(value: string | null, locale: string): string {
  const date = value ? day(value) : null;
  return date
    ? new Intl.DateTimeFormat(formatLocale(locale), {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        timeZone: 'UTC',
      })
        .format(date)
        .replace(BIDI_MARKS, '')
    : '';
}

/** « 16 novembre 2026 ». */
export function longDay(value: string | null, locale: string): string {
  const date = value ? day(value) : null;
  return date
    ? new Intl.DateTimeFormat(formatLocale(locale), { dateStyle: 'long', timeZone: 'UTC' }).format(
        date,
      )
    : '';
}

/** « 26 octobre » (séances qui reviennent dans « À facturer »). */
export function dayMonth(value: string, locale: string): string {
  const date = day(value);
  return date
    ? new Intl.DateTimeFormat(formatLocale(locale), {
        day: 'numeric',
        month: 'long',
        timeZone: 'UTC',
      }).format(date)
    : '';
}

/** Instant de l'historique, dans le fuseau du navigateur : date et heure à la minute. */
export function instant(iso: string, locale: string): { date: string; time: string } {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return { date: '', time: '' };
  const tag = formatLocale(locale);
  return {
    date: new Intl.DateTimeFormat(tag, {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    })
      .format(at)
      .replace(BIDI_MARKS, ''),
    time: new Intl.DateTimeFormat(tag, {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    })
      .format(at)
      .replace(BIDI_MARKS, ''),
  };
}

/** Une entrée de l'historique : l'action, puis sa date (fiche 36, Accessibilité). */
export interface HistoryItem {
  text: string;
  date: string;
  time: string;
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value ? value : null;
}

/**
 * L'historique de la facture, du plus récent au plus ancien (le contrat le sert dans l'autre ordre
 * ; rien n'est recalculé) : chaque événement est nommé, son détail lu dans `detail`. Le montant
 * d'un paiement n'est pas dans l'événement : il est lu dans `payments` par `paymentId`. Un avoir et
 * l'annulation de la facture qu'il entraîne (`credit_note_issued` puis `voided`, même avoir) font
 * une seule entrée, comme sur la maquette.
 */
export function historyItems(invoice: Invoice, locale: string): HistoryItem[] {
  const credit = invoice.kind === 'credit_note';
  const items: HistoryItem[] = [];
  const events = invoice.history;
  for (let index = 0; index < events.length; index++) {
    const event = events[index];
    const detail = event.detail;
    let label: string | null = null;
    switch (event.kind) {
      case 'draft_created': {
        const sessions = Number(detail['sessionCount'] ?? 0);
        if (detail['duplicateOf']) {
          label = $localize`:Historique d'une facture, brouillon créé par duplication (proposé)@@billing.invoice.history.duplicated:Brouillon créé par duplication`;
        } else if (detail['batch'] === true || sessions > 0) {
          label = $localize`:Historique d'une facture, brouillon créé depuis À facturer (maquette 04)@@billing.invoice.history.fromBillable:Brouillon créé depuis « À facturer »`;
        } else {
          label = $localize`:Historique d'une facture, brouillon créé (proposé)@@billing.invoice.history.created:Brouillon créé`;
        }
        break;
      }
      case 'issued': {
        const number = text(detail['number']) ?? invoice.number ?? '';
        const cancels = text(detail['cancels']);
        label = credit
          ? cancels
            ? $localize`:Historique d'un avoir, émission (maquette 04)@@billing.invoice.history.creditIssued:Émis sous le numéro ${number}:number:, annule ${cancels}:cancels:`
            : $localize`:Historique d'un avoir, émission sans facture connue (proposé)@@billing.invoice.history.creditIssuedAlone:Émis sous le numéro ${number}:number:`
          : $localize`:Historique d'une facture, émission (maquette 04)@@billing.invoice.history.issued:Émise sous le numéro ${number}:number:`;
        break;
      }
      case 'sent': {
        const to = text(detail['to']) ?? '';
        label = credit
          ? $localize`:Historique d'un avoir, envoi par e-mail (proposé)@@billing.invoice.history.creditSent:Envoyé à ${to}:email:`
          : $localize`:Historique d'une facture, envoi par e-mail (maquette 04)@@billing.invoice.history.sent:Envoyée à ${to}:email:`;
        break;
      }
      case 'payment_recorded':
      case 'payment_cancelled': {
        const payment = invoice.payments.find((item) => item.id === detail['paymentId']);
        const mode = text(detail['mode']) ?? payment?.mode ?? 'other';
        const via = modeVia(mode);
        const amount = payment ? formatAmount(payment.amount, locale) : '';
        const refund = payment?.kind === 'refund' || credit;
        const cancelled = event.kind === 'payment_cancelled';
        if (refund) {
          label = cancelled
            ? $localize`:Historique d'un avoir, remboursement annulé (proposé)@@billing.invoice.history.refundCancelled:Remboursement de ${amount}:amount: ${via}:via: annulé`
            : $localize`:Historique d'un avoir, remboursement (maquette 04)@@billing.invoice.history.refund:Remboursement de ${amount}:amount: ${via}:via:`;
        } else {
          label = cancelled
            ? $localize`:Historique d'une facture, paiement annulé (maquette 04)@@billing.invoice.history.paymentCancelled:Paiement de ${amount}:amount: ${via}:via: annulé`
            : $localize`:Historique d'une facture, paiement (maquette 04)@@billing.invoice.history.payment:Paiement de ${amount}:amount: ${via}:via:`;
        }
        break;
      }
      case 'credit_note_issued': {
        const number = text(detail['number']) ?? '';
        const next = events[index + 1];
        if (next?.kind === 'voided' && next.detail['creditNoteId'] === detail['creditNoteId']) {
          label = $localize`:Historique d'une facture, avoir total qui l'annule (maquette 04)@@billing.invoice.history.creditVoided:Avoir ${number}:number: émis, facture annulée`;
          index++;
        } else {
          label = $localize`:Historique d'une facture, avoir émis (proposé)@@billing.invoice.history.credit:Avoir ${number}:number: émis`;
        }
        break;
      }
      case 'voided': {
        const number = text(detail['number']) ?? '';
        label = $localize`:Historique d'une facture, annulation par un avoir (proposé)@@billing.invoice.history.voided:Facture annulée par ${number}:number:`;
        break;
      }
    }
    if (label) items.push({ text: label, ...instant(event.at, locale) });
  }
  return items.reverse();
}

/** Messages de la page (proposés là où la fiche n'en donne pas). */
export const INVOICE_MESSAGES = {
  failed: EDITOR_MESSAGES.failed,
  pdfFailed: $localize`:Avertissement, PDF non téléchargé@@billing.invoices.pdfFailed:Le PDF n'a pas pu être téléchargé. Réessayez.`,
  receiptFailed: $localize`:Avertissement, reçu d'un paiement non téléchargé (proposé)@@billing.invoice.receiptFailed:Le reçu n'a pas pu être téléchargé. Réessayez.`,
  notPaid: $localize`:Avertissement, facture acquittée refusée (409 INVOICE_NOT_PAID, proposé)@@billing.invoice.notPaid:Cette facture n'est plus entièrement réglée : elle a été relue.`,
  duplicateArchived: $localize`:Avertissement, duplication pour un patient archivé@@billing.invoices.duplicateArchived:Ce patient est archivé : aucune nouvelle facture ne peut être préparée pour lui.`,
  duplicateFailed: $localize`:Avertissement, duplication refusée@@billing.invoices.duplicateFailed:La facture n'a pas pu être dupliquée. Réessayez.`,
  notCancellable: $localize`:Avertissement, paiement non annulable (409 PAYMENT_NOT_CANCELLABLE, proposé)@@billing.invoice.notCancellable:Ce paiement ne peut plus être annulé : un avoir a été émis sur cette facture.`,
  cancelFailed: $localize`:Avertissement, annulation d'un paiement refusée (proposé)@@billing.invoice.cancelFailed:Le paiement n'a pas pu être annulé. Réessayez.`,
  voided: $localize`:Toast, avoir refusé sur une facture déjà annulée (409 INVOICE_VOID, proposé)@@billing.invoice.voided:Cette facture est déjà annulée par un avoir.`,
};
