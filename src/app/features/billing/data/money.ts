import { formatLocale } from '../../../core/i18n';

/**
 * Montants du module Facturation (G Q69) : l'API parle en centimes d'euro entiers, l'écran lit une
 * saisie et affiche un montant, rien de plus. Aucune addition ni aucun calcul de TVA ici : totaux,
 * reste dû et TVA viennent de l'API. Les nombres passent par la locale de formatage de core/i18n
 * (G Q73 : chiffres latins en arabe), jamais par LOCALE_ID directement.
 */

/** Espaces qu'une saisie ou un format Intl peut contenir (espace, insécable, fine insécable). */
const SPACES = /[\s  ]/g;
const DECIMAL = /^(-)?(\d+)(?:[.,](\d{1,2}))?$/;

/**
 * Lit une saisie à deux décimales au plus (« 60,00 », « 60.5 », « 1 234,50 », « 60 ») et la rend
 * en centièmes entiers (6000, 6050, 123450, 6000), sans passer par un nombre à virgule flottante.
 * Signe moins permis (une remise est une ligne à prix négatif, fiche 35). null si la saisie est
 * vide ou illisible (trois décimales, lettres, plusieurs séparateurs).
 */
export function parseAmount(input: string): number | null {
  const text = input.replace(SPACES, '');
  const match = DECIMAL.exec(text);
  if (!match) return null;
  const [, minus, units, fraction = ''] = match;
  const value = Number(units) * 100 + Number(fraction.padEnd(2, '0'));
  if (!Number.isSafeInteger(value)) return null;
  return minus && value !== 0 ? -value : value;
}

/** « 60,00 € » (fr), « €60.00 » (en) : un montant en centimes, devise EUR. */
export function formatAmount(cents: number, locale: string): string {
  return new Intl.NumberFormat(formatLocale(locale), {
    style: 'currency',
    currency: 'EUR',
  }).format(cents / 100);
}

/** Signe moins écrit devant un montant négatif (U+2212 et espace insécable), comme la maquette. */
export const MINUS_SIGN = '− ';

/**
 * Montant d'une ligne de liste (fiche 33) : « 60,00 € », ou « − 60,00 € » pour un total négatif (un
 * avoir), le signe écrit en toutes lettres et détaché du nombre. Rien n'est calculé : le signe est
 * celui de la valeur servie par l'API.
 */
export function formatSignedAmount(cents: number, locale: string): string {
  return cents < 0 ? MINUS_SIGN + formatAmount(-cents, locale) : formatAmount(cents, locale);
}

/**
 * Valeur d'un champ de saisie de montant (« 60,00 » en fr, « 60.00 » en en) : deux décimales, sans
 * séparateur de milliers ni devise, pour être relue par parseAmount.
 */
export function amountInput(cents: number, locale: string): string {
  return new Intl.NumberFormat(formatLocale(locale), {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
    useGrouping: false,
  }).format(cents / 100);
}
