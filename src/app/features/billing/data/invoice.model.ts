import { EmailTemplateKey } from './billing-settings.model';
import {
  CreditReasonCode,
  Invoice,
  InvoiceLine,
  InvoicePayment,
  PaymentModeCode,
} from './invoice-draft.model';
import { InvoicePanel } from './invoices.model';

/**
 * Facture émise ou avoir (fiche 36, contrat 0.17.0) : ce que la page `/facturation/:numero` envoie
 * (paiement, avoir, envoi) et les lectures qu'elle fait de la facture servie. Montants en centimes
 * entiers, tels que l'API les sert (G Q69) : total, payé, reste dû, crédité, remboursement dû et
 * statut viennent du serveur ; rien ici ne les additionne ni ne les déduit.
 */

/** POST /api/invoices/{id}/payments (paiement d'une facture, remboursement d'un avoir). */
export interface PaymentInput {
  /** Centimes, entier strictement positif. */
  amount: number;
  mode: PaymentModeCode;
  /** AAAA-MM-JJ, aujourd'hui au plus tard. */
  receivedOn: string;
  reference?: string;
  note?: string;
}

export type CreditScope = 'full' | 'lines';

/** POST /api/invoices/{id}/credit-notes. */
export interface CreditNoteInput {
  scope: CreditScope;
  /** Portée `lines` seulement. */
  lineIds?: string[];
  reasonCode: CreditReasonCode;
  /** Obligatoire avec `other` (REASON_TEXT_REQUIRED). */
  reasonText?: string;
  /** `numbering.nextCreditNoteNumber` des réglages, tel que le praticien l'a vu. */
  expectedNumber: string;
}

/** POST /api/invoices/{id}/send. */
export interface SendInput {
  to: string;
  subject: string;
  body: string;
  template: EmailTemplateKey;
}

/** Limites du contrat (RecordPaymentRequest, CreateCreditNoteRequest, SendInvoiceRequest). */
export const INVOICE_LIMITS = {
  reference: 120,
  note: 500,
  reasonText: 300,
  to: 320,
  subject: 200,
  body: 5000,
} as const;

/** Ordre des puces de mode du panneau de paiement (maquette 04). */
export const PAYMENT_PANEL_MODES: readonly PaymentModeCode[] = [
  'cash',
  'cheque',
  'transfer',
  'card',
  'other',
];

/** Ordre du contrat, pour choisir le mode proposé d'emblée (le premier accepté). */
const CONTRACT_MODES: readonly PaymentModeCode[] = ['transfer', 'cheque', 'cash', 'card'];

/**
 * Modes proposés (fiche 36, Structure 4) : pour un paiement, ceux que les réglages acceptent, plus
 * « Autre » (toujours accepté) ; pour un remboursement, tous (le contrat ne lui applique pas les
 * modes acceptés). Dans l'ordre de la maquette.
 */
export function offeredModes(accepted: readonly string[], refund: boolean): PaymentModeCode[] {
  return PAYMENT_PANEL_MODES.filter(
    (mode) => refund || mode === 'other' || accepted.includes(mode),
  );
}

/** Mode choisi à l'ouverture : le premier accepté dans l'ordre du contrat, sinon « Autre ». */
export function defaultMode(offered: readonly PaymentModeCode[]): PaymentModeCode {
  return CONTRACT_MODES.find((mode) => offered.includes(mode)) ?? 'other';
}

export function isCreditNote(invoice: Pick<Invoice, 'kind'>): boolean {
  return invoice.kind === 'credit_note';
}

/**
 * Ce que le bouton de la carte *Règlement* et `?panneau=paiement` peuvent ouvrir : un paiement sur
 * une facture émise dont le reste dû servi est positif, un remboursement sur un avoir dont le
 * remboursement dû servi est positif. Le serveur reste juge (409 INVOICE_NOT_PAYABLE).
 */
export function canRecordPayment(invoice: Invoice): boolean {
  if (isCreditNote(invoice)) return invoice.refundDue > 0;
  return invoice.status !== 'draft' && invoice.status !== 'void' && invoice.balanceDue > 0;
}

/** Montant que le panneau propose et ne dépasse pas : reste dû, ou remboursement dû d'un avoir. */
export function payableCap(invoice: Invoice): number {
  return isCreditNote(invoice) ? invoice.refundDue : invoice.balanceDue;
}

/** Lignes encore à créditer (avoir partiel) : celles que l'API ne marque pas `credited`. */
export function creditableLines(invoice: Invoice): InvoiceLine[] {
  return invoice.lines.filter((line) => !line.credited);
}

/** « Créer un avoir » : une facture émise, non annulée, dont une ligne reste à créditer. */
export function canCredit(invoice: Invoice): boolean {
  return (
    !isCreditNote(invoice) &&
    invoice.status !== 'draft' &&
    invoice.status !== 'void' &&
    creditableLines(invoice).length > 0
  );
}

/** Lignes de séance (carte *Séances facturées*, fiche 36) : celles qui portent une séance. */
export function sessionLines(invoice: Invoice): InvoiceLine[] {
  return invoice.lines.filter((line) => line.sessionEntryId);
}

/** Paiements reçus qui valent (ni remboursement ni annulés), dans l'ordre du serveur. */
export function receivedPayments(invoice: Invoice): InvoicePayment[] {
  return invoice.payments.filter((payment) => payment.kind === 'payment' && !payment.cancelledAt);
}

/**
 * Part réglée pour la barre de progression (fiche 36, Tokens) : le quotient de deux valeurs servies,
 * `paid` sur `total`, borné à [0, 1] ; une facture `paid` a sa barre pleine. Aucune addition :
 * le contrat ne sert pas de ratio, il se lit dans ces deux montants.
 */
export function paidRatio(invoice: Pick<Invoice, 'status' | 'paid' | 'total'>): number {
  if (invoice.status === 'paid') return 1;
  if (invoice.total <= 0) return 0;
  return Math.min(1, Math.max(0, invoice.paid / invoice.total));
}

/** Le dernier avoir émis sur la facture (tampon « Annulée par AV-… »), ou null. */
export function lastCreditNote(invoice: Invoice): string | null {
  return invoice.creditNotes.at(-1)?.number ?? null;
}

/** Panneaux de `?panneau=` (liste, M15-16) ; une valeur inconnue n'ouvre rien. */
export function parsePanel(value: string | null): InvoicePanel | null {
  return value === 'paiement' || value === 'envoi' || value === 'avoir' ? value : null;
}

/**
 * Un panneau demandé par l'URL s'ouvre-t-il sur ce document ? Paiement : voir canRecordPayment ;
 * avoir : voir canCredit ; envoi : tout document émis (le contrat envoie aussi une facture annulée
 * et un avoir ; la liste le propose sur toute ligne émise).
 */
export function panelAllowed(invoice: Invoice, panel: InvoicePanel): boolean {
  switch (panel) {
    case 'paiement':
      return canRecordPayment(invoice);
    case 'avoir':
      return canCredit(invoice);
    case 'envoi':
      return invoice.status !== 'draft';
  }
}

/** Modèle d'e-mail proposé à l'ouverture de l'envoi : la relance pour une facture en retard. */
export function proposedTemplate(invoice: Pick<Invoice, 'overdue' | 'kind'>): EmailTemplateKey {
  return invoice.overdue && invoice.kind === 'invoice' ? 'reminder' : 'invoice';
}
