import { DueTerm, EmailTemplateKey, PaymentMode } from '../../data/billing-settings.model';

/**
 * Libellés des réglages de facturation (fiche 39, maquette facturation/07) employés à plusieurs
 * endroits : étiquette du champ et rappel de la barre d'enregistrement (« Modifications non
 * enregistrées : N° SIRET »), sommaire et titres de rubrique. Une seule unité de traduction par
 * libellé.
 */
export const SETTINGS_LABELS = {
  siret: $localize`:Champ SIRET des réglages de facturation@@billing.settings.field.siret:N° SIRET`,
  addressLines: $localize`:Champ adresse du cabinet des réglages de facturation@@billing.settings.field.address:Adresse du cabinet`,
  displayEmail: $localize`:Champ e-mail affiché sur les factures@@billing.settings.field.email:E-mail affiché`,
  displayPhone: $localize`:Champ téléphone affiché sur les factures@@billing.settings.field.phone:Téléphone affiché (facultatif)`,
  vat: $localize`:Rubrique TVA des réglages de facturation (sommaire, titre, rappel des modifications)@@billing.settings.section.vat:TVA`,
  numbering: $localize`:Rubrique Numérotation des réglages de facturation@@billing.settings.section.numbering:Numérotation`,
  dueTerm: $localize`:Champ échéance par défaut des factures@@billing.settings.field.dueTerm:Échéance par défaut`,
  chequePayee: $localize`:Champ ordre des chèques@@billing.settings.field.chequePayee:Chèques à l'ordre de`,
  acceptedModes: $localize`:Groupe des modes de paiement acceptés@@billing.settings.field.modes:Modes de paiement acceptés`,
  showBankDetails: $localize`:Rappel d'une modification de l'interrupteur des coordonnées bancaires@@billing.settings.field.bankDetails:Coordonnées bancaires`,
  footerNote: $localize`:Champ mention au bas des factures@@billing.settings.field.footerNote:Mention au bas de chaque facture (facultatif)`,
  invoiceTemplate: $localize`:Modèle d'e-mail d'envoi d'une facture@@billing.settings.email.invoice:Envoi d'une facture`,
  reminderTemplate: $localize`:Modèle d'e-mail de relance d'une facture en retard@@billing.settings.email.reminder:Relance d'une facture en retard`,
} as const;

/** Rubriques du sommaire, dans l'ordre de la page ; l'identifiant est l'ancre de l'URL. */
export type SettingsSection =
  'identite' | 'tva' | 'numerotation' | 'prestations' | 'reglement' | 'emails';

export const SETTINGS_SECTIONS: readonly { id: SettingsSection; label: string }[] = [
  {
    id: 'identite',
    label: $localize`:Sommaire des réglages de facturation, rubrique Identité@@billing.settings.toc.identity:Identité`,
  },
  { id: 'tva', label: SETTINGS_LABELS.vat },
  { id: 'numerotation', label: SETTINGS_LABELS.numbering },
  {
    id: 'prestations',
    label: $localize`:Rubrique Prestations et tarifs des réglages de facturation@@billing.settings.section.services:Prestations et tarifs`,
  },
  {
    id: 'reglement',
    label: $localize`:Rubrique Règlement des réglages de facturation@@billing.settings.section.payment:Règlement`,
  },
  {
    id: 'emails',
    label: $localize`:Rubrique E-mails des réglages de facturation@@billing.settings.section.emails:E-mails`,
  },
];

export const DUE_TERM_LABELS: Readonly<Record<DueTerm, string>> = {
  on_receipt: $localize`:Échéance d'une facture à réception@@billing.dueTerm.onReceipt:À réception`,
  days_15: $localize`:Échéance d'une facture à 15 jours@@billing.dueTerm.days15:15 jours`,
  days_30: $localize`:Échéance d'une facture à 30 jours@@billing.dueTerm.days30:30 jours`,
};

export const PAYMENT_MODE_LABELS: Readonly<Record<PaymentMode, string>> = {
  transfer: $localize`:Mode de paiement virement@@billing.mode.transfer:Virement`,
  cheque: $localize`:Mode de paiement chèque@@billing.mode.cheque:Chèque`,
  cash: $localize`:Mode de paiement espèces@@billing.mode.cash:Espèces`,
  card: $localize`:Mode de paiement carte@@billing.mode.card:Carte`,
};

export const EMAIL_TEMPLATE_LABELS: Readonly<Record<EmailTemplateKey, string>> = {
  invoice: SETTINGS_LABELS.invoiceTemplate,
  reminder: SETTINGS_LABELS.reminderTemplate,
};

/** Variables des modèles d'e-mail : leur nom reste en français dans les trois langues. */
export const EMAIL_VARIABLES: readonly string[] = [
  '{numéro}',
  '{montant}',
  '{reste dû}',
  '{échéance}',
];

/** Messages proposés par la maquette 07 pour des refus dont la fiche ne donne pas le texte. */
export const SETTINGS_MESSAGES = {
  requiredForRegime: $localize`:Erreur sous Taux ou N° de TVA, régime assujetti (VAT_RATE_REQUIRED, VAT_NUMBER_REQUIRED)@@billing.settings.error.requiredForRegime:Obligatoire pour ce régime.`,
  ibanInvalid: $localize`:Erreur sous le nouvel IBAN (IBAN_INVALID)@@billing.settings.iban.error.invalid:IBAN invalide.`,
  passwordInvalid: $localize`:Erreur sous le mot de passe du compte (PASSWORD_INVALID)@@billing.settings.iban.error.password:Mot de passe incorrect.`,
  saved: $localize`:Toast après l'enregistrement des réglages de facturation@@billing.settings.saved:Réglages enregistrés`,
  numberingLocked: $localize`:Toast quand une première facture a été émise pendant la modification des préfixes (409 NUMBERING_LOCKED)@@billing.settings.numberingLocked:Une première facture vient d'être émise : les préfixes ne se modifient plus.`,
  unavailable: $localize`:Échec d'un enregistrement des réglages de facturation, serveur ou réseau@@billing.settings.error.unavailable:Enregistrement impossible pour le moment. Rien n'a été modifié ; réessayez dans un instant.`,
};
