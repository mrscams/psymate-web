import { formatLocale } from '../../../core/i18n';

/**
 * Facturation vue depuis la fiche patient (fiche 38, Points d'entrée 1 ; M15-21). Deux lectures de
 * l'API, aucun calcul : le profil de facturation du patient (tarif, adresse, destinataire tiers) et
 * « où en est » sa facturation (reste dû, tarif commun). Montants en centimes d'euro entiers (G Q69) :
 * la saisie du tarif est en euros, convertie ici en centimes, jamais additionnée. Rien n'est importé
 * de features/billing (frontières) : les quelques fonctions de montant utiles sont ici.
 */

/** Profil de facturation (GET / PUT /api/patients/{id}/billing-profile) ; null = non renseigné. */
export interface BillingProfileView {
  /** Tarif du patient en centimes ; null : le tarif de la prestation par défaut s'applique (Q87). */
  rate: number | null;
  addressLines: string | null;
  thirdPartyName: string | null;
  thirdPartyAddress: string | null;
}

/** Origine du tarif commun (PatientBillingDto.rateSource : jamais `session` ici). */
export type RateSource = 'patient' | 'service' | 'none';

/** GET /api/patients/{id}/billing, ce que la fiche en lit. */
export interface PatientBillingView {
  /** Somme des restes dus de ses factures émises, servie par l'API (centimes). */
  balanceDue: number;
  dueInvoiceCount: number;
  /** Tarif commun (centimes) : son tarif, sinon le prix de la prestation par défaut ; null si `none`. */
  rate: number | null;
  rateSource: RateSource;
}

/** Valeur des quatre champs de facturation du formulaire (chaînes vides = non renseigné). */
export interface BillingFormValue {
  rate: string;
  addressLines: string;
  thirdPartyName: string;
  thirdPartyAddress: string;
}

/** Plafonds du contrat (BillingProfileRequest). */
export const BILLING_LIMITS = { addressLines: 300, thirdPartyName: 200, thirdPartyAddress: 300 };

export const EMPTY_BILLING_PROFILE: BillingProfileView = {
  rate: null,
  addressLines: null,
  thirdPartyName: null,
  thirdPartyAddress: null,
};

export const EMPTY_BILLING_FORM: BillingFormValue = {
  rate: '',
  addressLines: '',
  thirdPartyName: '',
  thirdPartyAddress: '',
};

/** Espaces qu'une saisie ou un format Intl peut contenir (espace, insécable, fine insécable). */
const SPACES = /[\s  ]/g;
const DECIMAL = /^(\d+)(?:[.,](\d{1,2}))?$/;

/**
 * Saisie en euros (« 60 », « 60,00 », « 60.5 », « 1 234,50 ») → centimes entiers (6000, 6000, 6050,
 * 123450), sans nombre à virgule flottante. null si la saisie est vide ou illisible (signe, lettres,
 * trois décimales). Le serveur reste juge du reste (strictement positif, plafond 32 bits).
 */
export function parseEuros(input: string): number | null {
  const match = DECIMAL.exec(input.replace(SPACES, ''));
  if (!match) return null;
  const [, units, fraction = ''] = match;
  const cents = Number(units) * 100 + Number(fraction.padEnd(2, '0'));
  return Number.isSafeInteger(cents) ? cents : null;
}

/** « 60,00 € » (fr), « €60.00 » (en) : montant servi en centimes, locale de formatage (Q73). */
export function formatAmount(cents: number, locale: string): string {
  return new Intl.NumberFormat(formatLocale(locale), { style: 'currency', currency: 'EUR' }).format(
    cents / 100,
  );
}

/** Valeur d'un champ de saisie (« 60,00 » en fr) : deux décimales, sans groupement ni devise. */
export function amountInput(cents: number, locale: string): string {
  return new Intl.NumberFormat(formatLocale(locale), {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
    useGrouping: false,
  }).format(cents / 100);
}

const text = (value: string | null): string => value ?? '';
const orNull = (value: string): string | null => (value.trim() === '' ? null : value.trim());

/** Profil lu → champs du formulaire (tarif en euros, dans la locale de formatage). */
export function toBillingFormValue(profile: BillingProfileView, locale: string): BillingFormValue {
  return {
    rate: profile.rate === null ? '' : amountInput(profile.rate, locale),
    addressLines: text(profile.addressLines),
    thirdPartyName: text(profile.thirdPartyName),
    thirdPartyAddress: text(profile.thirdPartyAddress),
  };
}

/**
 * Champs du formulaire → corps du PUT, toujours les quatre champs (le PUT remplace tout : un champ
 * absent serait effacé). Vide → null. Tarif illisible → null : le validateur du formulaire bloque
 * l'envoi avant d'en arriver là.
 */
export function toBillingRequest(value: BillingFormValue): BillingProfileView {
  return {
    rate: value.rate.trim() === '' ? null : parseEuros(value.rate),
    addressLines: orNull(value.addressLines),
    thirdPartyName: orNull(value.thirdPartyName),
    thirdPartyAddress: orNull(value.thirdPartyAddress),
  };
}

/** Champs de facturation modifiés par rapport au profil lu (0 : aucun PUT à faire). */
export function billingChanges(profile: BillingProfileView, value: BillingFormValue): number {
  const next = toBillingRequest(value);
  const keys = ['rate', 'addressLines', 'thirdPartyName', 'thirdPartyAddress'] as const;
  return keys.filter((key) => next[key] !== profile[key]).length;
}
