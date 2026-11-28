import { formatLocale } from '../../../../core/i18n';
import { InvoiceSubject } from '../../data/invoices.model';

/**
 * Dates de la liste des factures (fiche 33). Le contrat sert des jours civils (AAAA-MM-JJ) : ils
 * sont mis en forme en UTC pour ne jamais glisser d'un jour, par la locale de formatage de core/i18n
 * (G Q73 : chiffres latins en arabe), jamais par LOCALE_ID directement.
 */

function day(value: string): Date | null {
  const date = new Date(`${value.slice(0, 10)}T00:00:00Z`);
  return Number.isNaN(date.getTime()) ? null : date;
}

function format(value: string, locale: string, options: Intl.DateTimeFormatOptions): string {
  const date = day(value);
  return date
    ? new Intl.DateTimeFormat(formatLocale(locale), { ...options, timeZone: 'UTC' }).format(date)
    : '';
}

/** « 20/11/2026 » (colonnes Émise le, Échéance ; police à chasse fixe). */
export function formatDay(value: string, locale: string): string {
  return format(value, locale, { day: '2-digit', month: '2-digit', year: 'numeric' });
}

/** « 20/11 » (cartes sous 600 px). */
export function formatDayShort(value: string, locale: string): string {
  return format(value, locale, { day: '2-digit', month: '2-digit' });
}

/** « 20 nov. ». */
export function formatDayMonth(value: string, locale: string): string {
  return format(value, locale, { day: 'numeric', month: 'short' });
}

/** « novembre » (mois d'un AAAA-MM), ou « nov. » en version courte. */
export function formatMonth(month: string, locale: string, short = false): string {
  return format(`${month}-01`, locale, { month: short ? 'short' : 'long' });
}

/** « octobre 2026 » (liste « Depuis … »). */
export function formatMonthYear(month: string, locale: string): string {
  return format(`${month}-01`, locale, { month: 'long', year: 'numeric' });
}

/**
 * Dates de l'objet d'une facture (maquette 01) : « 20 nov. » (un seul jour), « 12 et 19 nov. »
 * (deux séances), « octobre » (plusieurs séances du même mois), sinon l'intervalle « 12 oct. –
 * 19 nov. ». Seules la première et la dernière date sont servies : rien n'est déduit au-delà.
 */
export function subjectDates(subject: InvoiceSubject, locale: string): string {
  const { firstOn, lastOn } = subject;
  if (!firstOn) return '';
  if (!lastOn || lastOn === firstOn) return formatDayMonth(firstOn, locale);
  const sameMonth = firstOn.slice(0, 7) === lastOn.slice(0, 7);
  if (subject.sessionCount === 2) {
    const first = sameMonth
      ? format(firstOn, locale, { day: 'numeric' })
      : formatDayMonth(firstOn, locale);
    const last = formatDayMonth(lastOn, locale);
    return $localize`:Objet d'une facture de deux séances (maquette, 12 et 19 nov.)@@billing.invoices.subject.pair:${first}:first: et ${last}:last:`;
  }
  if (sameMonth) return formatMonth(firstOn.slice(0, 7), locale);
  const from = day(firstOn);
  const to = day(lastOn);
  if (!from || !to) return '';
  return new Intl.DateTimeFormat(formatLocale(locale), {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).formatRange(from, to);
}

/** Mois `AAAA-MM` d'une date. */
export function monthOf(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

/**
 * Mois proposés par « Période » : le mois courant et les onze précédents, plus celui de l'URL s'il
 * est plus ancien. Le plus récent d'abord.
 */
export function periodMonths(today: Date, selected: string | null): string[] {
  const months: string[] = [];
  for (let back = 0; back < 12; back++) {
    months.push(monthOf(new Date(today.getFullYear(), today.getMonth() - back, 1)));
  }
  if (selected && !months.includes(selected)) months.push(selected);
  return months;
}
