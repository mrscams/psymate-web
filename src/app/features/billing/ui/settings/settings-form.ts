import { FormBuilder, FormControl, ValidationErrors, Validators } from '@angular/forms';

import { formatLocale } from '../../../../core/i18n';
import { PmValidators } from '../../../../shared/forms';
import {
  BillingSettings,
  DueTerm,
  EmailTemplateKey,
  MissingItem,
  numberSuffix,
  parseRate,
  SETTINGS_LIMITS,
  SettingsFormValue,
  VatRegime,
  vatMention,
} from '../../data/billing-settings.model';
import { SettingsPreview } from './settings-preview.component';
import { SETTINGS_LABELS, SettingsSection } from './settings-labels';

const text = (value = '') => new FormControl(value, { nonNullable: true });

/**
 * Formulaire de la page des réglages : les noms de contrôles suivent les champs du contrat
 * (`siret`, `vat.rateBp`, `payment.acceptedModes`, `emailTemplates.invoice.subject`…), pour que les
 * errors[] d'un 422 se posent sur leur champ (applyProblem). Validateurs de forme seulement : le
 * serveur juge le reste (Luhn du SIRET, taux et numéro requis en régime assujetti…).
 */
export function buildSettingsForm(fb: FormBuilder) {
  const template = () =>
    fb.nonNullable.group({
      subject: text(),
      body: text(),
    });
  return fb.nonNullable.group({
    siret: new FormControl('', { nonNullable: true, validators: [siretShape] }),
    addressLines: new FormControl('', {
      nonNullable: true,
      validators: [PmValidators.maxLengthTrimmed(SETTINGS_LIMITS.addressLines)],
    }),
    displayEmail: new FormControl('', { nonNullable: true, validators: [Validators.email] }),
    displayPhone: new FormControl('', {
      nonNullable: true,
      validators: [Validators.pattern(/^[\d\s+().-]*$/)],
    }),
    vat: fb.nonNullable.group({
      regime: new FormControl<VatRegime>('health_exempt', { nonNullable: true }),
      rateBp: new FormControl('', { nonNullable: true, validators: [rateShape] }),
      vatNumber: new FormControl('', {
        nonNullable: true,
        validators: [PmValidators.maxLengthTrimmed(SETTINGS_LIMITS.vatNumber)],
      }),
    }),
    numbering: fb.nonNullable.group({
      invoicePrefix: new FormControl('', {
        nonNullable: true,
        validators: [PmValidators.maxLengthTrimmed(SETTINGS_LIMITS.prefix)],
      }),
      creditNotePrefix: new FormControl('', {
        nonNullable: true,
        validators: [PmValidators.maxLengthTrimmed(SETTINGS_LIMITS.prefix)],
      }),
    }),
    payment: fb.nonNullable.group({
      dueTerm: new FormControl<DueTerm>('on_receipt', { nonNullable: true }),
      chequePayee: new FormControl('', {
        nonNullable: true,
        validators: [PmValidators.maxLengthTrimmed(SETTINGS_LIMITS.chequePayee)],
      }),
      acceptedModes: new FormControl<string[]>([], { nonNullable: true }),
      showBankDetails: new FormControl(false, { nonNullable: true }),
    }),
    footerNote: new FormControl('', {
      nonNullable: true,
      validators: [PmValidators.maxLengthTrimmed(SETTINGS_LIMITS.footerNote)],
    }),
    emailTemplates: fb.nonNullable.group({
      invoice: template(),
      reminder: template(),
    }),
  });
}

export type SettingsForm = ReturnType<typeof buildSettingsForm>;

/** SIRET : chiffres et espaces, 14 chiffres (la clé de Luhn est vérifiée par le serveur). */
export function siretShape(control: { value: unknown }): ValidationErrors | null {
  const value = String(control.value ?? '').trim();
  if (value === '') return null;
  return /^[\d\s]+$/.test(value) && value.replace(/\s/g, '').length === 14
    ? null
    : { pattern: true };
}

/** Taux : un pourcentage lisible (« 20 », « 5,5 ») ; la plage est vérifiée par le serveur. */
function rateShape(control: { value: unknown }): ValidationErrors | null {
  const value = String(control.value ?? '');
  return value.trim() === '' || parseRate(value) !== null ? null : { pattern: true };
}

/** Rubrique d'un élément de `missing` (arrivée depuis un avertissement, fiches 33 et 35). */
export const MISSING_SECTION: Readonly<Record<MissingItem, SettingsSection>> = {
  siret: 'identite',
  addressLines: 'identite',
  service: 'prestations',
};

/**
 * Libellés des champs modifiés depuis la dernière lecture (barre d'enregistrement, dialogue
 * « Quitter sans enregistrer ? »), dans l'ordre de la page. TVA et Numérotation comptent pour une
 * rubrique ; un modèle d'e-mail pour sa ligne.
 */
export function changedFields(before: SettingsFormValue, after: SettingsFormValue): string[] {
  const changes: string[] = [];
  const add = (changed: boolean, label: string) => {
    if (changed) changes.push(label);
  };
  add(before.siret !== after.siret, SETTINGS_LABELS.siret);
  add(before.addressLines !== after.addressLines, SETTINGS_LABELS.addressLines);
  add(before.displayEmail !== after.displayEmail, SETTINGS_LABELS.displayEmail);
  add(before.displayPhone !== after.displayPhone, SETTINGS_LABELS.displayPhone);
  add(
    before.vat.regime !== after.vat.regime ||
      (after.vat.regime === 'liable' &&
        (before.vat.rateBp !== after.vat.rateBp || before.vat.vatNumber !== after.vat.vatNumber)),
    SETTINGS_LABELS.vat,
  );
  add(
    before.numbering.invoicePrefix !== after.numbering.invoicePrefix ||
      before.numbering.creditNotePrefix !== after.numbering.creditNotePrefix,
    SETTINGS_LABELS.numbering,
  );
  add(before.payment.dueTerm !== after.payment.dueTerm, SETTINGS_LABELS.dueTerm);
  add(before.payment.chequePayee !== after.payment.chequePayee, SETTINGS_LABELS.chequePayee);
  add(
    [...before.payment.acceptedModes].sort().join() !==
      [...after.payment.acceptedModes].sort().join(),
    SETTINGS_LABELS.acceptedModes,
  );
  add(
    before.payment.showBankDetails !== after.payment.showBankDetails,
    SETTINGS_LABELS.showBankDetails,
  );
  add(before.footerNote !== after.footerNote, SETTINGS_LABELS.footerNote);
  for (const key of ['invoice', 'reminder'] as EmailTemplateKey[]) {
    add(
      before.emailTemplates[key].subject !== after.emailTemplates[key].subject ||
        before.emailTemplates[key].body !== after.emailTemplates[key].body,
      key === 'invoice' ? SETTINGS_LABELS.invoiceTemplate : SETTINGS_LABELS.reminderTemplate,
    );
  }
  return changes;
}

/** « N° SIRET, TVA » : la liste des champs modifiés, à la façon de la locale. */
export function joinLabels(labels: readonly string[], locale: string): string {
  return new Intl.ListFormat(formatLocale(locale), { type: 'conjunction', style: 'long' }).format(
    labels,
  );
}

/** L'aperçu reflète la saisie ; la mention du régime enregistré est celle de l'API. */
export function previewOf(settings: BillingSettings, value: SettingsFormValue): SettingsPreview {
  const prefix = value.numbering.invoicePrefix.trim() || settings.numbering.invoicePrefix;
  return {
    name: settings.identity.name,
    title: settings.identity.title,
    addressLines: value.addressLines,
    professionalNumber: settings.identity.professionalNumber,
    siret: value.siret,
    email: value.displayEmail,
    phone: value.displayPhone,
    regime: value.vat.regime,
    rateBp: parseRate(value.vat.rateBp),
    mention: vatMention(value.vat.regime, settings.vat),
    footerNote: value.footerNote,
    invoicePrefix: prefix,
    numberSuffix: numberSuffix(
      settings.numbering.invoicePrefix,
      settings.numbering.nextInvoiceNumber,
    ),
  };
}
