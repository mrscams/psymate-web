import { InvoiceKind, InvoiceStatus } from './invoices.model';
import { parseAmount } from './money';

/**
 * Une facture lue (GET /api/invoices/{id}, contrat 0.17.0, forme `Invoice` de L5.3) : brouillon de
 * l'éditeur (fiche 35), facture émise ou avoir (fiche 36, M15-18). Montants en centimes entiers,
 * tels que l'API les sert (G Q69) : montant de ligne, sous-total, TVA, total, payé et reste dû sont
 * calculés par le serveur ; rien ici ne les additionne.
 */

/** Échéance d'une facture : les trois du réglage, ou une date choisie (`dueOn`). */
export type InvoiceDueTerm = 'on_receipt' | 'days_15' | 'days_30' | 'date';
export const INVOICE_DUE_TERMS: readonly InvoiceDueTerm[] = [
  'on_receipt',
  'days_15',
  'days_30',
  'date',
];

/** Mode d'un paiement (contrat) : `other` toujours accepté. */
export type PaymentModeCode = 'transfer' | 'cheque' | 'cash' | 'card' | 'other';
export const PAYMENT_MODE_CODES: readonly PaymentModeCode[] = [
  'transfer',
  'cheque',
  'cash',
  'card',
  'other',
];

/** Émetteur : réglages du moment pour un brouillon, instantané de l'émission sinon. */
export interface InvoiceIssuer {
  name: string;
  title: string | null;
  professionalNumber: string | null;
  siret: string | null;
  /** Lignes séparées par des sauts de ligne. */
  addressLines: string | null;
  displayEmail: string | null;
  displayPhone: string | null;
  /** Mention légale de TVA, en français ; null en régime assujetti (HT, TVA, TTC). */
  vatMention: string | null;
  vatRateBp: number | null;
  vatNumber: string | null;
  chequePayee: string | null;
  acceptedModes: string[];
  bankDetailsShown: boolean;
}

export interface InvoiceRecipient {
  name: string;
  addressLines: string | null;
  /** Nom du patient quand le destinataire est quelqu'un d'autre (« Pour : … ») ; null sinon. */
  patientName: string | null;
}

/** Une ligne servie : `id` change à chaque PATCH (les lignes sont recréées). */
export interface InvoiceLine {
  id: string;
  position: number;
  /** AAAA-MM-JJ ; null sans date. */
  occurredOn: string | null;
  serviceId: string | null;
  label: string;
  quantity: number;
  /** Centimes ; négatif pour une remise. */
  unitPrice: number;
  /** Centimes, calculé par le serveur. */
  amount: number;
  sessionEntryId: string | null;
  credited: boolean;
}

export interface InvoicePayment {
  id: string;
  kind: 'payment' | 'refund';
  mode: string;
  /** Centimes, toujours positif (`kind` dit le remboursement). */
  amount: number;
  /** AAAA-MM-JJ. */
  receivedOn: string;
  reference: string | null;
  /** Note pour le praticien ; sur aucun document. */
  note: string | null;
  /** ISO 8601 UTC ; null si le paiement vaut. */
  cancelledAt: string | null;
}

/** Motif d'un avoir (contrat : `reasonCode`). */
export type CreditReasonCode = 'session_cancelled' | 'wrong_amount' | 'wrong_recipient' | 'other';
export const CREDIT_REASON_CODES: readonly CreditReasonCode[] = [
  'session_cancelled',
  'wrong_amount',
  'wrong_recipient',
  'other',
];

/** Avoir émis sur une facture (`creditNotes[]`) ; total en centimes, négatif. */
export interface InvoiceCreditNoteRef {
  id: string;
  number: string;
  total: number;
  /** AAAA-MM-JJ. */
  issueDate: string;
}

/**
 * Événement de l'historique (`history[]`, du plus ancien au plus récent) : `kind` parmi
 * draft_created, issued, sent, payment_recorded, payment_cancelled, credit_note_issued, voided ;
 * `detail` tel que l'API le sert (L5.6).
 */
export interface InvoiceHistoryEvent {
  kind: string;
  /** ISO 8601 UTC. */
  at: string;
  detail: Record<string, unknown>;
}

export interface Invoice {
  id: string;
  kind: InvoiceKind;
  /** Null pour un brouillon. */
  number: string | null;
  status: InvoiceStatus;
  overdue: boolean;
  /** Jours de retard ; null sans retard. */
  overdueDays: number | null;
  patient: { id: string; displayName: string; archived: boolean };
  issuer: InvoiceIssuer;
  recipient: InvoiceRecipient;
  lines: InvoiceLine[];
  /** AAAA-MM-JJ ; pour un brouillon, la date d'émission prévue. */
  issueDate: string;
  dueTerm: InvoiceDueTerm;
  /** Échéance effective (AAAA-MM-JJ), brouillon compris. */
  dueOn: string | null;
  footerNote: string | null;
  subtotal: number;
  vat: number;
  total: number;
  /** Payé (paiements non annulés) ; pour un avoir, remboursé. */
  paid: number;
  /** Jamais négatif ; 0 pour un avoir. */
  balanceDue: number;
  /** Total crédité par les avoirs de cette facture, positif ; 0 pour un avoir. */
  credited: number;
  /** Avoir : montant encore à rembourser, positif ; 0 pour une facture. */
  refundDue: number;
  /** Brouillon : numéro qu'il recevrait s'il était émis maintenant. */
  nextNumberPreview: string | null;
  /** Du plus ancien au plus récent. */
  payments: InvoicePayment[];
  /** Avoirs émis sur cette facture, par date d'émission puis numéro. */
  creditNotes: InvoiceCreditNoteRef[];
  /** Avoir : la facture qu'il annule ; null pour une facture. */
  cancels: { id: string; number: string } | null;
  /** Avoir : motif ; null pour une facture. */
  reasonCode: CreditReasonCode | null;
  reasonText: string | null;
  /** Du plus ancien au plus récent (contrat). */
  history: InvoiceHistoryEvent[];
  /** ISO 8601 UTC. */
  updatedAt: string | null;
}

/** Ligne envoyée (POST et PATCH) : `id`, `position`, `amount`, `credited` sont refusés. */
export interface LineInput {
  sessionEntryId?: string;
  serviceId?: string;
  label: string;
  occurredOn?: string;
  quantity?: number;
  unitPrice: number;
}

/** Destinataire envoyé : null rend le destinataire par défaut du patient. */
export interface RecipientInput {
  name: string;
  addressLines?: string;
}

/** PATCH /api/invoices/{id} : fusion partielle, `lines` remplace tout. */
export interface DraftPatch {
  patientId?: string;
  recipient?: RecipientInput | null;
  issueDate?: string;
  dueTerm?: InvoiceDueTerm;
  dueOn?: string | null;
  footerNote?: string | null;
  lines?: LineInput[];
}

/** `alreadyPaid` de l'émission : un paiement du total enregistré avec elle. */
export interface AlreadyPaid {
  mode: PaymentModeCode;
  receivedOn: string;
  reference?: string;
}

/** Ce que l'éditeur lit du patient de la facture (fiche patient et profil de facturation). */
export interface DraftPatient {
  id: string;
  displayName: string;
  /** Adresse e-mail de la fiche : « Envoyer aussi par e-mail à … » (absente sans adresse). */
  email: string | null;
  /** Adresse de facturation du profil (lignes séparées par des sauts de ligne). */
  addressLines: string | null;
  /** Tarif du patient en centimes ; null : celui de la prestation par défaut. */
  rate: number | null;
  thirdPartyName: string | null;
  thirdPartyAddress: string | null;
}

/** Patient proposé par la recherche (patients actifs du praticien). */
export interface PatientChoice {
  id: string;
  displayName: string;
}

/** Séance à facturer de ce patient (GET /api/billing/billable-sessions?patientId=). */
export interface BillableSessionOption {
  sessionEntryId: string;
  /** AAAA-MM-JJ. */
  occurredOn: string;
  modality: string | null;
  durationMin: number | null;
  serviceId: string | null;
  serviceLabel: string | null;
  /** Tarif retenu en centimes ; null sans tarif. */
  amount: number | null;
}

/** Limites du contrat (InvoiceLineRequest, UpdateInvoiceRequest, IssueInvoiceRequest). */
export const DRAFT_LIMITS = {
  label: 200,
  quantityMin: 1,
  quantityMax: 999,
  unitPrice: 10_000_000,
  recipientName: 200,
  recipientAddress: 300,
  footerNote: 500,
  reference: 120,
} as const;

/**
 * Désignation d'une ligne de séance, comme le serveur l'écrit à la création d'un brouillon (L5.6) :
 * « {prestation} du JJ/MM/AAAA », sinon « Séance du JJ/MM/AAAA ». En français dans les trois langues
 * : c'est un texte de la facture (G Q70), pas de l'écran.
 */
export function sessionLineLabel(occurredOn: string, serviceLabel: string | null): string {
  const [year, month, day] = occurredOn.slice(0, 10).split('-');
  return `${serviceLabel?.trim() || 'Séance'} du ${day}/${month}/${year}`;
}

/** Une ligne libre à prix négatif : une remise (le contrat n'a pas d'autre marque, L5.6). */
export function isDiscount(line: Pick<InvoiceLine, 'unitPrice' | 'sessionEntryId' | 'serviceId'>) {
  return line.unitPrice < 0 && !line.sessionEntryId && !line.serviceId;
}

/** Une ligne servie, telle qu'on la renvoie dans un PATCH (champs refusés retirés). */
export function toLineInput(line: InvoiceLine): LineInput {
  const input: LineInput = {
    label: line.label,
    quantity: line.quantity,
    unitPrice: line.unitPrice,
  };
  if (line.sessionEntryId) input.sessionEntryId = line.sessionEntryId;
  if (line.serviceId) input.serviceId = line.serviceId;
  if (line.occurredOn) input.occurredOn = line.occurredOn;
  return input;
}

/** Ce que l'écran garde d'une ligne : chaînes telles que saisies. */
export interface LineFormValue {
  sessionEntryId: string | null;
  serviceId: string | null;
  /** Ligne créée par « Remise » ou servie à prix négatif sans séance ni prestation. */
  discount: boolean;
  /** AAAA-MM-JJ ou ''. */
  occurredOn: string;
  label: string;
  quantity: string;
  unitPrice: string;
}

/** Quantité saisie : entier de 1 à 999, sinon null. */
export function parseQuantity(text: string): number | null {
  const value = text.trim();
  if (!/^\d{1,3}$/.test(value)) return null;
  const quantity = Number(value);
  return quantity >= DRAFT_LIMITS.quantityMin && quantity <= DRAFT_LIMITS.quantityMax
    ? quantity
    : null;
}

/**
 * Prix saisi en centimes : « 60,00 », « -10 », « − 10,00 » (signe moins typographique de la
 * maquette). Une remise est toujours négative : « 10 » saisi sur une ligne de remise vaut −10,00 €.
 */
export function parseLinePrice(text: string, discount: boolean): number | null {
  const amount = parseAmount(text.replace(/−/g, '-'));
  if (amount === null) return null;
  return discount && amount > 0 ? -amount : amount;
}

/** Erreur de forme d'un prix (fiche 35) : nul, ou négatif sur une ligne de séance ou de prestation. */
export function priceProblem(
  value: Pick<LineFormValue, 'unitPrice' | 'discount' | 'sessionEntryId' | 'serviceId'>,
): 'format' | 'positive' | null {
  const price = parseLinePrice(value.unitPrice, value.discount);
  if (price === null || Math.abs(price) > DRAFT_LIMITS.unitPrice) return 'format';
  if (price === 0) return 'positive';
  if (price < 0 && (value.sessionEntryId || value.serviceId)) return 'positive';
  return null;
}

/** Ligne de l'écran → ligne envoyée ; null si sa forme n'est pas bonne (rien n'est envoyé). */
export function lineFromForm(value: LineFormValue): LineInput | null {
  const label = value.label.trim();
  const quantity = parseQuantity(value.quantity);
  const unitPrice = parseLinePrice(value.unitPrice, value.discount);
  if (!label || label.length > DRAFT_LIMITS.label || quantity === null || unitPrice === null) {
    return null;
  }
  if (priceProblem(value)) return null;
  const input: LineInput = { label, quantity, unitPrice };
  if (value.sessionEntryId) input.sessionEntryId = value.sessionEntryId;
  if (value.serviceId) input.serviceId = value.serviceId;
  if (value.occurredOn) input.occurredOn = value.occurredOn;
  return input;
}

/** Jour civil d'aujourd'hui (AAAA-MM-JJ) dans le fuseau du navigateur. */
export function today(now: Date = new Date()): string {
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}
