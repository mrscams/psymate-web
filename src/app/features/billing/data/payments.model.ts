import { CursorPage } from '../../../shared/util';
import { PAYMENT_MODE_CODES, PaymentModeCode } from './invoice-draft.model';

/**
 * Journal des encaissements (fiche 37, contrat 0.17.0, GET /api/payments). Montants en centimes
 * entiers, toujours positifs, tels que l'API les sert (G Q69) : un remboursement se reconnaît à
 * `kind: refund` et s'affiche avec un signe écrit. Le total de la période et la répartition par mode
 * viennent de `totals` (toute la période et le mode demandés, annulés exclus) : rien ici ne les
 * additionne.
 */

export type PaymentKind = 'payment' | 'refund';

export interface JournalPatient {
  id: string;
  displayName: string;
  archived: boolean;
}

/** Une ligne du journal : Payment du contrat, son patient et `partial` (décidé par le serveur). */
export interface JournalPayment {
  id: string;
  invoiceId: string;
  /** Numéro de la facture, ou de l'avoir pour un remboursement. */
  invoiceNumber: string;
  kind: PaymentKind;
  mode: string;
  /** Centimes, toujours positifs. */
  amount: number;
  /** AAAA-MM-JJ. */
  receivedOn: string;
  reference: string | null;
  note: string | null;
  /** Instant d'annulation ; null si le paiement vaut. */
  cancelledAt: string | null;
  patient: JournalPatient;
  partial: boolean;
}

export interface ModeTotal {
  mode: string;
  /** Montant net en centimes (nul ou négatif possible). */
  amount: number;
}

/** `totals` du contrat : toute la période et le mode demandés, pas la page affichée. */
export interface PaymentTotals {
  amount: number;
  paymentCount: number;
  refundCount: number;
  /** Modes présents sur la période seulement, dans l'ordre du serveur. */
  byMode: ModeTotal[];
}

export interface PaymentPage extends CursorPage<JournalPayment> {
  totals: PaymentTotals;
}

export const NO_TOTALS: PaymentTotals = { amount: 0, paymentCount: 0, refundCount: 0, byMode: [] };

/** Paramètres de GET /api/payments (hors curseur). */
export interface PaymentQuery {
  from: string;
  to: string;
  mode?: PaymentModeCode;
}

// --- Période --------------------------------------------------------------------------------------

/** Étendue de la période (groupe « Mois · Trimestre · Année »). */
export type PeriodScope = 'month' | 'quarter' | 'year';
export const PERIOD_SCOPES: readonly PeriodScope[] = ['month', 'quarter', 'year'];

/** Une période : un mois (1 à 12), un trimestre (1 à 4) ou une année (index 1). */
export interface Period {
  scope: PeriodScope;
  year: number;
  index: number;
}

const MONTH = /^(\d{4})-(0[1-9]|1[0-2])$/;
const QUARTER = /^(\d{4})-T([1-4])$/;
const YEAR = /^(\d{4})$/;

/** Le mois courant (période par défaut, `?periode=` absent). */
export function currentMonth(today: Date): Period {
  return { scope: 'month', year: today.getFullYear(), index: today.getMonth() + 1 };
}

/**
 * `?periode=AAAA-MM | AAAA-Tn | AAAA` (fiche 37, Route & API) ; absente ou illisible : le mois
 * courant.
 */
export function parsePeriod(value: string | null, today: Date): Period {
  const text = value?.trim() ?? '';
  let match = MONTH.exec(text);
  if (match) return { scope: 'month', year: Number(match[1]), index: Number(match[2]) };
  match = QUARTER.exec(text);
  if (match) return { scope: 'quarter', year: Number(match[1]), index: Number(match[2]) };
  match = YEAR.exec(text);
  if (match) return { scope: 'year', year: Number(match[1]), index: 1 };
  return currentMonth(today);
}

/** La valeur de `?periode=`. */
export function periodParam(period: Period): string {
  switch (period.scope) {
    case 'month':
      return `${period.year}-${String(period.index).padStart(2, '0')}`;
    case 'quarter':
      return `${period.year}-T${period.index}`;
    case 'year':
      return String(period.year);
  }
}

function iso(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** Premier et dernier jour de la période (`from` et `to` de l'API, inclusifs). */
export function periodRange(period: Period): { from: string; to: string } {
  const { year, index } = period;
  switch (period.scope) {
    case 'month':
      return { from: iso(year, index, 1), to: iso(year, index, daysInMonth(year, index)) };
    case 'quarter': {
      const first = (index - 1) * 3 + 1;
      return { from: iso(year, first, 1), to: iso(year, first + 2, daysInMonth(year, first + 2)) };
    }
    case 'year':
      return { from: iso(year, 1, 1), to: iso(year, 12, 31) };
  }
}

/** Période précédente (`step` -1) ou suivante (+1), dans la même étendue. */
export function shiftPeriod(period: Period, step: number): Period {
  switch (period.scope) {
    case 'month': {
      const zero = period.year * 12 + (period.index - 1) + step;
      return { scope: 'month', year: Math.floor(zero / 12), index: (((zero % 12) + 12) % 12) + 1 };
    }
    case 'quarter': {
      const zero = period.year * 4 + (period.index - 1) + step;
      return { scope: 'quarter', year: Math.floor(zero / 4), index: (((zero % 4) + 4) % 4) + 1 };
    }
    case 'year':
      return { scope: 'year', year: period.year + step, index: 1 };
  }
}

/**
 * Changer d'étendue : la nouvelle période contient l'ancienne quand elle est plus large (novembre →
 * 4ᵉ trimestre → l'année) ; plus étroite, c'est celle d'aujourd'hui si elle tombe dans l'ancienne,
 * sinon la première de l'ancienne (2025 → janvier 2025).
 */
export function changeScope(period: Period, scope: PeriodScope, today: Date): Period {
  if (scope === period.scope) return period;
  const { from, to } = periodRange(period);
  const todayIso = iso(today.getFullYear(), today.getMonth() + 1, today.getDate());
  const anchorMonth =
    todayIso >= from && todayIso <= to ? today.getMonth() + 1 : Number(from.slice(5, 7));
  const year = period.year;
  switch (scope) {
    case 'month':
      return { scope, year, index: anchorMonth };
    case 'quarter':
      return { scope, year, index: Math.floor((anchorMonth - 1) / 3) + 1 };
    case 'year':
      return { scope, year, index: 1 };
  }
}

export function samePeriod(a: Period, b: Period): boolean {
  return a.scope === b.scope && a.year === b.year && a.index === b.index;
}

// --- Filtres de l'URL -----------------------------------------------------------------------------

export interface JournalFilters {
  period: Period;
  /** `?mode=` ; null : tous les modes. */
  mode: PaymentModeCode | null;
}

/** Ce que l'écran lit d'une `ParamMap` (ou d'un objet équivalent dans les tests). */
export interface ParamSource {
  get(name: string): string | null;
}

/** Lit `?periode=` et `?mode=` ; une valeur inconnue est ignorée (mois courant, tous les modes). */
export function parseJournalFilters(params: ParamSource, today: Date): JournalFilters {
  const mode = params.get('mode');
  return {
    period: parsePeriod(params.get('periode'), today),
    mode: PAYMENT_MODE_CODES.includes(mode as PaymentModeCode) ? (mode as PaymentModeCode) : null,
  };
}

export function sameJournalFilters(a: JournalFilters, b: JournalFilters): boolean {
  return samePeriod(a.period, b.period) && a.mode === b.mode;
}

/** La période devient `from` et `to` (premier et dernier jour) ; le mode passe tel quel. */
export function toPaymentQuery(filters: JournalFilters): PaymentQuery {
  const query: PaymentQuery = periodRange(filters.period);
  if (filters.mode) query.mode = filters.mode;
  return query;
}

// --- Lignes et résumé (affichage seulement) -------------------------------------------------------

/**
 * Montant affiché d'une ligne : celui de l'API, avec le signe moins pour un remboursement (fiche 37 :
 * « un remboursement est une ligne au montant négatif »). Ni addition ni arrondi.
 */
export function displayedAmount(payment: Pick<JournalPayment, 'kind' | 'amount'>): number {
  return payment.kind === 'refund' ? -payment.amount : payment.amount;
}

/**
 * Longueur des barres de répartition, en pour cent du mode le plus élevé (fiche 37, Structure 2 :
 * « proportionnelle au mode le plus élevé ») ; un montant nul ou négatif n'a pas de barre, un
 * montant positif en a toujours une (1 % au moins). Une proportion d'affichage, pas un total.
 */
export function barWidths(byMode: readonly ModeTotal[]): number[] {
  const max = Math.max(0, ...byMode.map((entry) => entry.amount));
  return byMode.map((entry) =>
    entry.amount <= 0 || max === 0 ? 0 : Math.max(1, Math.round((entry.amount / max) * 100)),
  );
}

/** « Autre » est-il présent sur la période (lecture sans filtre de mode) ? */
export function hasOtherMode(totals: PaymentTotals): boolean {
  return totals.byMode.some((entry) => entry.mode === 'other');
}

// --- Export ---------------------------------------------------------------------------------------

export type ExportFormat = 'csv' | 'pdf';
export type ExportIdentity = 'document_number' | 'full_name';

/** GET /api/payments/export : `from` et `to` obligatoires, un an au plus. */
export interface ExportInput {
  from: string;
  to: string;
  format: ExportFormat;
  identity: ExportIdentity;
}

/**
 * Dernier jour permis pour *Au* (contrat : `to` OUT_OF_RANGE un an ou plus après `from`) : la veille
 * du même jour, un an plus tard (du 1er janvier au 31 décembre ; un 29 février donne le 27 février
 * suivant, comme le serveur qui ramène le 29 au 28).
 */
export function exportMaxTo(from: string): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(from);
  if (!match) return null;
  const year = Number(match[1]) + 1;
  const month = Number(match[2]);
  const day = Math.min(Number(match[3]), daysInMonth(year, month));
  const limit = new Date(Date.UTC(year, month - 1, day) - 86_400_000);
  return iso(limit.getUTCFullYear(), limit.getUTCMonth() + 1, limit.getUTCDate());
}
