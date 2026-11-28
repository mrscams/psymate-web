import { formatLocale } from '../../../core/i18n';
import { parseAmount } from './money';

/** Régime de TVA (G Q92) : exonérée (soins à la personne), franchise en base, assujettie. */
export type VatRegime = 'health_exempt' | 'franchise' | 'liable';
export const VAT_REGIMES: readonly VatRegime[] = ['health_exempt', 'franchise', 'liable'];

/** Échéance par défaut d'une facture. */
export type DueTerm = 'on_receipt' | 'days_15' | 'days_30';
export const DUE_TERMS: readonly DueTerm[] = ['on_receipt', 'days_15', 'days_30'];

/**
 * Modes de paiement acceptés, tels que l'écran les propose (fiche 39, Règlement : Virement, Chèque,
 * Espèces, Carte). Le contrat connaît aussi `other` (toujours accepté pour un paiement) : l'écran
 * ne le propose pas, mais le garde s'il est enregistré (PUT remplace tout).
 */
export type PaymentMode = 'transfer' | 'cheque' | 'cash' | 'card';
export const PAYMENT_MODES: readonly PaymentMode[] = ['transfer', 'cheque', 'cash', 'card'];

/** Ce qui empêche d'émettre une facture (`missing`), dans l'ordre du serveur. */
export type MissingItem = 'siret' | 'addressLines' | 'service';

export interface EmailTemplate {
  subject: string;
  body: string;
}

export type EmailTemplateKey = 'invoice' | 'reminder';

/** GET /api/me/billing-settings, champs en lecture seule compris (contrat 0.17.0). */
export interface BillingSettings {
  /** Du dossier professionnel (fiche 13), en lecture seule. */
  identity: { name: string; title: string | null; professionalNumber: string | null };
  siret: string | null;
  /** Lignes séparées par des sauts de ligne. */
  addressLines: string | null;
  displayEmail: string | null;
  displayPhone: string | null;
  vat: {
    regime: VatRegime;
    /** Points de base (2000 = 20 %), régime `liable` seulement. */
    rateBp: number | null;
    vatNumber: string | null;
    /** Fournie par l'API, en français ; null en régime `liable`. */
    mention: string | null;
  };
  numbering: {
    invoicePrefix: string;
    creditNotePrefix: string;
    /** Formaté par l'API (« F-2026-0148 »). */
    nextInvoiceNumber: string | null;
    nextCreditNoteNumber: string | null;
    /** Vrai dès une première émission : les préfixes ne changent plus. */
    locked: boolean;
  };
  payment: {
    dueTerm: DueTerm;
    chequePayee: string | null;
    acceptedModes: string[];
    showBankDetails: boolean;
    /** Quatre derniers caractères de l'IBAN ; l'IBAN entier n'est jamais renvoyé. */
    ibanLast4: string | null;
  };
  footerNote: string | null;
  emailTemplates: Record<EmailTemplateKey, EmailTemplate>;
  missing: MissingItem[];
}

/**
 * Ce que PUT /api/me/billing-settings remplace : tous les blocs, `numbering` compris, sans les
 * champs en lecture seule du GET (refusés en UNKNOWN_FIELD). Un texte vide est effacé (absent).
 */
export interface BillingSettingsInput {
  siret?: string;
  addressLines?: string;
  displayEmail?: string;
  displayPhone?: string;
  vat: { regime: VatRegime; rateBp?: number; vatNumber?: string };
  numbering: { invoicePrefix: string; creditNotePrefix: string };
  payment: {
    dueTerm: DueTerm;
    chequePayee?: string;
    acceptedModes: string[];
    showBankDetails: boolean;
  };
  footerNote?: string;
  emailTemplates: Record<EmailTemplateKey, EmailTemplate>;
}

/** Une prestation (GET /api/me/billing-services), prix en centimes. */
export interface BillingService {
  id: string;
  label: string;
  durationMin: number | null;
  price: number;
  isDefault: boolean;
}

export interface BillingServiceInput {
  label: string;
  durationMin: number | null;
  price: number;
  isDefault: boolean;
}

/** PATCH d'une prestation : fusion partielle ; `durationMin: null` efface la durée. */
export interface BillingServicePatch {
  label?: string;
  durationMin?: number | null;
  price?: number;
  isDefault?: boolean;
}

/** Limites du contrat (BillingSettingsRequest, CreateBillingServiceRequest). */
export const SETTINGS_LIMITS = {
  addressLines: 300,
  chequePayee: 120,
  footerNote: 500,
  prefix: 10,
  vatNumber: 20,
  subject: 200,
  body: 5000,
  serviceLabel: 120,
  durationMax: 600,
} as const;

/**
 * Mentions légales des deux régimes exonérés, en français (texte de G Q92 et du contrat) : la carte
 * d'un régime qui n'est pas celui enregistré et l'aperçu d'un choix pas encore enregistré les
 * reprennent ; la mention du régime enregistré est toujours celle de l'API (`vat.mention`). Pas de
 * $localize : la feuille de facture reste en français dans les trois langues (G Q70).
 */
export const VAT_MENTIONS_FR: Readonly<Record<Exclude<VatRegime, 'liable'>, string>> = {
  health_exempt: 'TVA non applicable, article 261-4-1° du Code général des impôts',
  franchise: 'TVA non applicable, article 293 B du Code général des impôts',
};

/** Mention d'un régime : celle de l'API pour le régime enregistré, sinon le texte connu. */
export function vatMention(regime: VatRegime, saved: BillingSettings['vat']): string | null {
  if (regime === saved.regime) return saved.mention;
  return regime === 'liable' ? null : VAT_MENTIONS_FR[regime];
}

/** Valeurs du formulaire de la page : chaînes telles que saisies. */
export interface SettingsFormValue {
  siret: string;
  addressLines: string;
  displayEmail: string;
  displayPhone: string;
  vat: { regime: VatRegime; rateBp: string; vatNumber: string };
  numbering: { invoicePrefix: string; creditNotePrefix: string };
  payment: {
    dueTerm: DueTerm;
    chequePayee: string;
    acceptedModes: string[];
    showBankDetails: boolean;
  };
  footerNote: string;
  emailTemplates: Record<EmailTemplateKey, EmailTemplate>;
}

/** Réglages lus → valeurs du formulaire (taux en pourcentage, « 20 », « 5,5 »). */
export function toFormValue(settings: BillingSettings, locale: string): SettingsFormValue {
  return {
    siret: settings.siret ?? '',
    addressLines: settings.addressLines ?? '',
    displayEmail: settings.displayEmail ?? '',
    displayPhone: settings.displayPhone ?? '',
    vat: {
      regime: settings.vat.regime,
      rateBp: settings.vat.rateBp === null ? '' : formatRate(settings.vat.rateBp, locale),
      vatNumber: settings.vat.vatNumber ?? '',
    },
    numbering: {
      invoicePrefix: settings.numbering.invoicePrefix,
      creditNotePrefix: settings.numbering.creditNotePrefix,
    },
    payment: {
      dueTerm: settings.payment.dueTerm,
      chequePayee: settings.payment.chequePayee ?? '',
      acceptedModes: [...settings.payment.acceptedModes],
      showBankDetails: settings.payment.showBankDetails,
    },
    footerNote: settings.footerNote ?? '',
    emailTemplates: {
      invoice: { ...settings.emailTemplates.invoice },
      reminder: { ...settings.emailTemplates.reminder },
    },
  };
}

/**
 * Valeurs du formulaire → corps du PUT. Taux et numéro de TVA ne partent qu'en régime assujetti ;
 * un taux vide ou illisible part absent (le serveur répond VAT_RATE_REQUIRED, le formulaire a déjà
 * signalé la forme). Les modes gardent leur ordre canonique, `other` compris s'il était enregistré.
 */
export function toInput(value: SettingsFormValue): BillingSettingsInput {
  const vat: BillingSettingsInput['vat'] = { regime: value.vat.regime };
  if (value.vat.regime === 'liable') {
    const rate = parseRate(value.vat.rateBp);
    if (rate !== null) vat.rateBp = rate;
    const vatNumber = text(value.vat.vatNumber);
    if (vatNumber) vat.vatNumber = vatNumber;
  }
  return {
    siret: text(value.siret),
    addressLines: text(value.addressLines),
    displayEmail: text(value.displayEmail),
    displayPhone: text(value.displayPhone),
    vat,
    numbering: {
      invoicePrefix: value.numbering.invoicePrefix.trim(),
      creditNotePrefix: value.numbering.creditNotePrefix.trim(),
    },
    payment: {
      dueTerm: value.payment.dueTerm,
      chequePayee: text(value.payment.chequePayee),
      acceptedModes: orderModes(value.payment.acceptedModes),
      showBankDetails: value.payment.showBankDetails,
    },
    footerNote: text(value.footerNote),
    emailTemplates: {
      invoice: { ...value.emailTemplates.invoice },
      reminder: { ...value.emailTemplates.reminder },
    },
  };
}

/** « 20 » → 2000, « 5,5 » → 550 (points de base) ; null si vide ou illisible. */
export function parseRate(input: string): number | null {
  if (input.trim() === '') return null;
  const value = parseAmount(input);
  return value === null || value < 0 ? null : value;
}

/** 2000 → « 20 », 550 → « 5,5 » (fr). */
export function formatRate(rateBp: number, locale: string): string {
  return new Intl.NumberFormat(formatLocale(locale), {
    maximumFractionDigits: 2,
    useGrouping: false,
  }).format(rateBp / 100);
}

/** « 50 min » (unité de la locale de formatage). */
export function formatDuration(minutes: number, locale: string): string {
  return new Intl.NumberFormat(formatLocale(locale), {
    style: 'unit',
    unit: 'minute',
    unitDisplay: 'short',
  }).format(minutes);
}

/**
 * Partie fixe d'un numéro après le préfixe (« -2026- » pour F-2026-0148), lue dans le prochain
 * numéro formaté par l'API ; à défaut, l'année en cours.
 */
export function numberSuffix(prefix: string, next: string | null, now = new Date()): string {
  if (next && next.startsWith(prefix)) {
    const rest = next.slice(prefix.length).replace(/\d+$/, '');
    if (rest) return rest;
  }
  return `-${now.getFullYear()}-`;
}

/** Les modes cochés, dans l'ordre de l'écran, puis ceux que l'écran ne propose pas (`other`). */
export function orderModes(modes: readonly string[]): string[] {
  const shown = PAYMENT_MODES.filter((mode) => modes.includes(mode));
  const others = modes.filter((mode) => !(PAYMENT_MODES as readonly string[]).includes(mode));
  return [...shown, ...[...new Set(others)]];
}

function text(value: string): string | undefined {
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed;
}
