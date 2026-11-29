import { MissingItem } from '../../data/billing-settings.model';
import { InvoiceDueTerm, PaymentModeCode } from '../../data/invoice-draft.model';
import { DUE_TERM_LABELS, PAYMENT_MODE_LABELS } from '../settings/settings-labels';

/**
 * Libellés de l'éditeur d'une facture (fiche 35, maquette facturation/03) employés à plusieurs
 * endroits. Ceux que la fiche ne donne pas reprennent la maquette (« libellé proposé »).
 */

/** Échéance : les trois du réglage, puis « Date choisie » (fiche 35, Structure 2). */
export const INVOICE_DUE_TERM_LABELS: Readonly<Record<InvoiceDueTerm, string>> = {
  ...DUE_TERM_LABELS,
  date: $localize`:Échéance d'une facture à une date choisie (fiche 35)@@billing.editor.dueTerm.date:Date choisie`,
};

/** Modes de « Déjà réglée » : ceux des réglages, plus « Autre » (toujours accepté, contrat). */
export const PAID_MODE_LABELS: Readonly<Record<PaymentModeCode, string>> = {
  ...PAYMENT_MODE_LABELS,
  other: $localize`:Mode de paiement autre (Déjà réglée, éditeur de facture)@@billing.editor.mode.other:Autre`,
};

export const EDITOR_MESSAGES = {
  patientRequired: $localize`:Erreur sous le patient, aucun patient choisi (maquette 03)@@billing.editor.error.patient:Choisissez le patient à qui adresser la facture.`,
  priceRequired: $localize`:Erreur sous un prix unitaire nul ou négatif hors remise (maquette 03)@@billing.editor.error.price:Indiquez un prix supérieur à zéro, ou retirez la ligne.`,
  priceFormat: $localize`:Erreur sous un prix unitaire illisible@@billing.editor.error.priceFormat:Indiquez un montant, par exemple 60,00.`,
  quantity: $localize`:Erreur sous une quantité hors de 1 à 999@@billing.editor.error.quantity:Indiquez une quantité de 1 à 999.`,
  label: $localize`:Erreur sous une désignation vide@@billing.editor.error.label:Indiquez une désignation.`,
  noLine: $localize`:Erreur sous les prestations, facture sans ligne@@billing.editor.error.noLine:Ajoutez au moins une ligne à la facture.`,
  emptyInvoice: $localize`:Erreur sous les prestations, sous-total nul ou négatif (422 EMPTY_INVOICE)@@billing.editor.error.empty:La facture doit avoir au moins une ligne et un total supérieur à zéro.`,
  sessionInvoiced: $localize`:Erreur d'une ligne de séance déjà facturée ailleurs (409 SESSION_ALREADY_INVOICED)@@billing.editor.error.sessionInvoiced:Cette séance est déjà dans une autre facture.`,
  patientArchived: $localize`:Erreur sous le patient, patient archivé (409 PATIENT_ARCHIVED)@@billing.editor.error.patientArchived:Ce patient est archivé : aucune nouvelle facture ne peut être préparée pour lui.`,
  patientUnavailable: $localize`:Erreur sous le patient, patient inaccessible (404 PATIENT_NOT_FOUND)@@billing.editor.error.patientUnavailable:Ce patient n'est plus accessible : choisissez-en un autre.`,
  receivedOn: $localize`:Erreur sous Reçu le, Déjà réglée cochée sans date (proposé)@@billing.editor.error.receivedOn:Indiquez la date de réception du paiement.`,
  sessionNotBillable: $localize`:Erreur sous les prestations, séance devenue non facturable (404 SESSION_NOT_BILLABLE, proposé)@@billing.editor.error.sessionNotBillable:Une séance ne peut plus être facturée : le brouillon a été relu.`,
  date: $localize`:Erreur sous une date illisible de ligne@@billing.editor.error.date:Date invalide.`,
  failed: $localize`:Erreur générique d'une écriture de l'éditeur@@billing.editor.error.failed:L'opération n'a pas abouti. Réessayez.`,
};

/** Ce qui manque aux réglages, dans le bandeau d'une émission refusée (422 BILLING_SETTINGS_INCOMPLETE). */
export const MISSING_LABELS: Readonly<Record<MissingItem, string>> = {
  siret: $localize`:Réglage manquant nommé par le bandeau de l'éditeur@@billing.editor.missing.siret:votre numéro SIRET`,
  addressLines: $localize`:Réglage manquant nommé par le bandeau de l'éditeur@@billing.editor.missing.address:l'adresse de votre cabinet`,
  service: $localize`:Réglage manquant nommé par le bandeau de l'éditeur@@billing.editor.missing.service:le tarif d'une séance`,
};

/** Phrase du bandeau : celle de la maquette pour le SIRET seul, sinon la liste de ce qui manque. */
export function missingMessage(items: MissingItem[], list: (labels: string[]) => string): string {
  if (items.length === 1 && items[0] === 'siret') {
    return $localize`:Bandeau de l'éditeur, SIRET manquant (maquette 03)@@billing.editor.missing.siretOnly:Votre numéro SIRET manque. Une facture ne peut pas être émise sans lui. Le brouillon est conservé.`;
  }
  const names = list(items.map((item) => MISSING_LABELS[item]));
  return $localize`:Bandeau de l'éditeur, réglages manquants (proposé)@@billing.editor.missing.some:Il manque ${names}:names: dans vos réglages. Une facture ne peut pas être émise sans cela. Le brouillon est conservé.`;
}
