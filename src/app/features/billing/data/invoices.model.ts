/**
 * Factures de la liste (fiche 33, contrat 0.17.0, GET /api/invoices). Montants en centimes entiers,
 * tels que l'API les sert (G Q69) : total (négatif pour un avoir), reste dû, statut et retard sont
 * décidés par le serveur ; rien ici ne les recalcule.
 */

export type InvoiceKind = 'invoice' | 'credit_note';

/** Statut calculé par le serveur ; `issued` pour un avoir. */
export type InvoiceStatus = 'draft' | 'due' | 'partial' | 'paid' | 'void' | 'issued';

/** Les sept statuts affichés (fiche 33, table « Statuts »). */
export type DisplayStatus = 'draft' | 'due' | 'partial' | 'paid' | 'late' | 'void' | 'credit';

/** Filtre de statut de l'URL (`?statut=`) ; absent : toutes. */
export type StatusFilter = 'draft' | 'due' | 'late' | 'paid' | 'credit';
export const STATUS_FILTERS: readonly StatusFilter[] = ['draft', 'due', 'late', 'paid', 'credit'];

export interface InvoicePatient {
  id: string;
  displayName: string;
  archived: boolean;
}

/** Ce que la facture couvre : lignes de séance, dates extrêmes, désignation d'une facture libre. */
export interface InvoiceSubject {
  sessionCount: number;
  /** AAAA-MM-JJ ; null sans date. */
  firstOn: string | null;
  lastOn: string | null;
  /** Désignation de la première ligne quand aucune ligne n'est une séance. */
  label: string | null;
}

/** InvoiceSummary du contrat. */
export interface InvoiceSummary {
  id: string;
  kind: InvoiceKind;
  /** Null pour un brouillon. */
  number: string | null;
  status: InvoiceStatus;
  overdue: boolean;
  overdueDays: number | null;
  patient: InvoicePatient;
  /** AAAA-MM-JJ ; pour un brouillon, la date d'émission prévue. */
  issueDate: string | null;
  /** Échéance effective (AAAA-MM-JJ), brouillon compris. */
  dueOn: string | null;
  subject: InvoiceSubject;
  /** Centimes ; négatif pour un avoir. */
  total: number;
  /** Centimes ; vaut le total pour un brouillon (affiché « — »), 0 pour un avoir. */
  balanceDue: number;
  lastPaymentMode: string | null;
  creditNoteNumber: string | null;
  cancelsNumber: string | null;
}

/** Filtres de la liste, lus dans l'URL (fiche 33, Route & API ; fiche 38). */
export interface InvoiceFilters {
  status: StatusFilter | null;
  /** Texte de recherche tel qu'il est dans l'URL (deux caractères au moins pour être envoyé). */
  q: string;
  /** Mois `AAAA-MM` de `?depuis=`. */
  from: string | null;
  /** `?patient=` tel quel ; sa forme est vérifiée par la page (isUuid). */
  patientId: string | null;
}

export const NO_FILTERS: InvoiceFilters = { status: null, q: '', from: null, patientId: null };

/** Paramètres de GET /api/invoices (hors curseur). */
export interface InvoiceQuery {
  status?: 'draft' | 'due' | 'paid';
  overdue?: boolean;
  kind?: 'credit_note';
  patientId?: string;
  q?: string;
  /** Premier jour du mois (AAAA-MM-01). */
  from?: string;
}

/** Recherche : 2 à 100 caractères (contrat), sinon non envoyée. */
export const QUERY_MIN = 2;
export const QUERY_MAX = 100;

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Identifiant de patient lisible par l'API (sinon 400 MALFORMED_REQUEST) : le client vérifie la forme. */
export function isUuid(value: string): boolean {
  return UUID.test(value);
}

/** Texte de recherche effectivement envoyé : '' s'il a moins de deux caractères. */
export function effectiveQuery(text: string): string {
  const trimmed = text.trim();
  return trimmed.length >= QUERY_MIN ? trimmed.slice(0, QUERY_MAX) : '';
}

/** Ce que l'écran lit d'une `ParamMap` (ou d'un objet équivalent dans les tests). */
export interface ParamSource {
  get(name: string): string | null;
}

/** Lit les filtres de l'URL ; une valeur inconnue est ignorée (toutes). */
export function parseFilters(params: ParamSource): InvoiceFilters {
  const status = params.get('statut');
  const from = params.get('depuis');
  const patient = params.get('patient')?.trim();
  return {
    status: STATUS_FILTERS.includes(status as StatusFilter) ? (status as StatusFilter) : null,
    q: effectiveQuery(params.get('q') ?? ''),
    from: from && MONTH.test(from) ? from : null,
    patientId: patient ? patient : null,
  };
}

export function sameFilters(a: InvoiceFilters, b: InvoiceFilters): boolean {
  return a.status === b.status && a.q === b.q && a.from === b.from && a.patientId === b.patientId;
}

/** Un filtre de la barre est posé (statut, recherche, période) ; le patient n'en est pas un. */
export function hasBarFilters(filters: InvoiceFilters): boolean {
  return filters.status !== null || filters.q !== '' || filters.from !== null;
}

/**
 * Passage à l'API (fiche 33, Route & API) : `draft`, `due`, `paid` → `status=` ; `late` →
 * `overdue=true` ; `credit` → `kind=credit_note` ; `?depuis=` → `from=` (premier jour du mois) ;
 * `?patient=` → `patientId=` ; `?q=` → `q=`. La recherche n'est pas envoyée sur la liste d'un
 * patient : la puce remplace le champ (fiche 38).
 */
export function toQuery(filters: InvoiceFilters): InvoiceQuery {
  const query: InvoiceQuery = {};
  switch (filters.status) {
    case 'draft':
    case 'due':
    case 'paid':
      query.status = filters.status;
      break;
    case 'late':
      query.overdue = true;
      break;
    case 'credit':
      query.kind = 'credit_note';
      break;
  }
  if (filters.patientId) query.patientId = filters.patientId;
  else if (filters.q) query.q = filters.q;
  if (filters.from) query.from = `${filters.from}-01`;
  return query;
}

/**
 * Statut affiché (fiche 33) : lu dans `kind`, `status` et `overdue`, dans cet ordre ; jamais
 * déduit d'un montant ou d'une date.
 */
export function displayStatus(
  invoice: Pick<InvoiceSummary, 'kind' | 'status' | 'overdue'>,
): DisplayStatus {
  if (invoice.kind === 'credit_note') return 'credit';
  if (invoice.status === 'draft') return 'draft';
  if (invoice.status === 'void') return 'void';
  if (invoice.overdue) return 'late';
  if (invoice.status === 'partial') return 'partial';
  if (invoice.status === 'paid') return 'paid';
  return 'due';
}

/** « Encaisser » : une facture émise dont le reste dû servi est supérieur à zéro. */
export function canCollect(invoice: InvoiceSummary): boolean {
  return invoice.kind === 'invoice' && invoice.status !== 'draft' && invoice.balanceDue > 0;
}

/** Route d'une ligne : l'éditeur pour un brouillon (fiche 35), la facture sinon (fiche 36). */
export function invoiceLink(invoice: Pick<InvoiceSummary, 'id' | 'number' | 'status'>): string[] {
  return invoice.status === 'draft' || !invoice.number
    ? ['/facturation', 'brouillons', invoice.id]
    : ['/facturation', invoice.number];
}

/** Panneaux de la facture ouverts depuis la liste (fiche 36), par `?panneau=`. */
export type InvoicePanel = 'paiement' | 'envoi' | 'avoir';
