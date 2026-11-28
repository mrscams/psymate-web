import { BillingService, BillingSettings } from './billing-settings.model';

/** Réglages de la maquette 07 (valeurs factices) : numérotation verrouillée, IBAN enregistré. */
export function settingsFixture(overrides: Partial<BillingSettings> = {}): BillingSettings {
  return {
    identity: {
      name: 'Claire Moreau',
      title: 'Psychologue clinicienne',
      professionalNumber: '759300000',
    },
    siret: null,
    addressLines: '12 rue des Lilas\n75011 Paris',
    displayEmail: 'claire.moreau@example.test',
    displayPhone: '01 00 00 00 00',
    vat: {
      regime: 'health_exempt',
      rateBp: null,
      vatNumber: null,
      mention: 'TVA non applicable, article 261-4-1° du Code général des impôts',
    },
    numbering: {
      invoicePrefix: 'F',
      creditNotePrefix: 'AV',
      nextInvoiceNumber: 'F-2026-0148',
      nextCreditNoteNumber: 'AV-2026-0003',
      locked: true,
    },
    payment: {
      dueTerm: 'on_receipt',
      chequePayee: 'Claire Moreau',
      acceptedModes: ['transfer', 'cheque', 'cash'],
      showBankDetails: true,
      ibanLast4: '0034',
    },
    footerNote: null,
    emailTemplates: {
      invoice: {
        subject: 'Votre facture {numéro}',
        body: 'Bonjour,\n\nVoici la facture {numéro}.',
      },
      reminder: { subject: 'Rappel : facture {numéro}', body: 'Bonjour,\n\nRappel.' },
    },
    missing: ['siret'],
    ...overrides,
  };
}

export const SERVICES: BillingService[] = [
  { id: 's1', label: 'Séance de psychothérapie', durationMin: 50, price: 6000, isDefault: true },
  { id: 's2', label: 'Première consultation', durationMin: 60, price: 7000, isDefault: false },
  { id: 's3', label: 'Séance de couple', durationMin: 75, price: 8000, isDefault: false },
];
