import { formatLocale, formatMinutes } from '../../../../core/i18n';
import { SessionModalityCode, sessionModalityLabel } from '../../../../shared/ui';
import { BillableGroup, BillableSession, DismissedSession } from '../../data/billable.model';
import { formatAmount } from '../../data/money';
import { formatMonth, formatMonthYear } from '../invoices/invoice-format';

/**
 * Mise en forme de « À facturer » (fiche 34, maquette facturation/02). Rien n'est calculé : chaque
 * montant est celui d'une séance, ou le tarif commun d'un groupe, tels que l'API les sert (G Q69).
 * Dates et nombres par la locale de formatage de core/i18n, jamais LOCALE_ID directement.
 */

/** Une ligne de séance telle que les deux vues l'affichent. */
export interface SessionView {
  id: string;
  /** « jeu. » : le jour en lettres. */
  weekday: string;
  /** « 05/11/2026 » : la date en chiffres (de gauche à droite). */
  digits: string;
  /** Prestation retenue, sinon « Séance ». */
  label: string;
  /** « visio · 50 min ». */
  sub: string;
  /** Montant servi, ou null : « à fixer ». */
  amount: string | null;
  /** Montant fixé sur cette séance (« Revenir au tarif calculé » proposé). */
  fixed: boolean;
}

function day(value: string): Date | null {
  const date = new Date(`${value.slice(0, 10)}T00:00:00Z`);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function weekday(value: string, locale: string): string {
  const date = day(value);
  return date
    ? new Intl.DateTimeFormat(formatLocale(locale), { weekday: 'short', timeZone: 'UTC' }).format(
        date,
      )
    : '';
}

/** Marques de sens (LRM, RLM, ALM) qu'Intl glisse entre les parties d'une date en arabe. */
const BIDI_MARKS = /[\u200e\u200f\u061c]/g;

/**
 * « 05/11/2026 », affiché de gauche à droite (`dir="ltr"`) : sans les marques de sens qu'Intl
 * insère en arabe, qui retourneraient les parties de la date dans un conteneur de gauche à droite.
 * Aucune marque en français ni en anglais : rendu inchangé.
 */
export function digits(value: string, locale: string): string {
  const date = day(value);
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

export const SESSION_FALLBACK = $localize`:Séance sans prestation, ligne de « À facturer » (maquette 02)@@billing.billable.noService:Séance`;

export function sessionView(session: BillableSession, locale: string): SessionView {
  const modality = sessionModalityLabel(session.modality as SessionModalityCode | null);
  const duration = session.durationMin !== null ? formatMinutes(session.durationMin, locale) : '';
  return {
    id: session.sessionEntryId,
    weekday: weekday(session.occurredOn, locale),
    digits: digits(session.occurredOn, locale),
    label: session.serviceLabel ?? SESSION_FALLBACK,
    sub: [modality, duration].filter(Boolean).join(' · '),
    amount: session.amount === null ? null : formatAmount(session.amount, locale),
    fixed: session.rateSource === 'session',
  };
}

/** Nom accessible de la case d'une séance : la date et la prestation (fiche 34, Accessibilité). */
export function sessionCheckLabel(view: SessionView): string {
  return `${view.weekday} ${view.digits}, ${view.label}`;
}

export function sessionCount(count: number): string {
  return count === 1
    ? $localize`:Nombre de séances, une (maquette 02)@@billing.billable.sessions.one:1 séance`
    : $localize`:Nombre de séances (maquette 02)@@billing.billable.sessions.many:${count}:count: séances`;
}

/**
 * Ligne secondaire d'un groupe (maquette 02) : « 60,00 € la séance », puis s'il y a lieu
 * « dernière facture : F-2026-0144, octobre » et « 1 brouillon en cours ». Le tarif est celui que
 * l'API sert pour le groupe (`rate`), jamais recalculé.
 */
export function groupDetails(group: BillableGroup, locale: string, now = new Date()): string[] {
  const parts: string[] = [];
  if (group.rate !== null) {
    const rate = formatAmount(group.rate, locale);
    parts.push(
      $localize`:Tarif d'un groupe de « À facturer » (maquette 02)@@billing.billable.rate:${rate}:rate: la séance`,
    );
  }
  if (group.lastInvoice) {
    const number = group.lastInvoice.number;
    const issued = group.lastInvoice.issueDate;
    const month =
      issued.slice(0, 4) === String(now.getFullYear())
        ? formatMonth(issued.slice(0, 7), locale)
        : formatMonthYear(issued.slice(0, 7), locale);
    parts.push(
      $localize`:Dernière facture d'un patient, groupe de « À facturer » (maquette 02)@@billing.billable.lastInvoice:dernière facture : ${number}:number:, ${month}:month:`,
    );
  }
  if (group.openDraftCount > 0) {
    const count = group.openDraftCount;
    parts.push(
      count === 1
        ? $localize`:Brouillon en cours d'un patient (maquette 02)@@billing.billable.drafts.one:1 brouillon en cours`
        : $localize`:Brouillons en cours d'un patient (maquette 02)@@billing.billable.drafts.many:${count}:count: brouillons en cours`,
    );
  }
  return parts;
}

/**
 * Avertissement d'un groupe sans tarif (fiche 34, Structure 2). La fiche écrit « Aucun tarif pour ce
 * patient ni pour une séance de couple » : la prestation de la séance y est nommée quand elle est
 * servie, sinon la phrase dit « une séance ».
 */
export function missingRateMessage(group: BillableGroup): string {
  const label = group.sessions.find((session) => session.amount === null)?.serviceLabel;
  return label
    ? $localize`:Avertissement d'un groupe sans tarif, prestation nommée (maquette 02)@@billing.billable.noRate.service:Aucun tarif pour ce patient ni pour « ${label}:service: »`
    : $localize`:Avertissement d'un groupe sans tarif (maquette 02)@@billing.billable.noRate:Aucun tarif pour ce patient ni pour une séance`;
}

export const TO_FIX = $localize`:Montant d'une séance sans tarif (maquette 02)@@billing.billable.toFix:à fixer`;

/** Une séance écartée (rail « Écartées ») : patient, montant, puis date · prestation · modalité. */
export interface DismissedView extends SessionView {
  patientName: string;
}

export function dismissedView(session: DismissedSession, locale: string): DismissedView {
  return { ...sessionView(session, locale), patientName: session.patient.displayName };
}
