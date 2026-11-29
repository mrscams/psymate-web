import { BillableSessionOption, DraftPatient, Invoice, InvoiceLine } from './invoice-draft.model';

export const DRAFT_ID = '8f2c0000-0000-4000-8000-000000000001';
export const PATIENT_ID = '7c1e0000-0000-4000-8000-000000000001';

/** Ligne de séance servie (valeurs de la maquette 03). */
export function sessionLine(position: number, day: string, overrides: Partial<InvoiceLine> = {}) {
  const [year, month, date] = day.split('-');
  return {
    id: `l${position}`,
    position,
    occurredOn: day,
    serviceId: 's1',
    label: `Séance de psychothérapie du ${date}/${month}/${year}`,
    quantity: 1,
    unitPrice: 6000,
    amount: 6000,
    sessionEntryId: `e${position}`,
    credited: false,
    ...overrides,
  } satisfies InvoiceLine;
}

/** Brouillon de la maquette 03 : Nour Khalil, deux séances à 60 €, total servi par l'API. */
export function draftFixture(overrides: Partial<Invoice> = {}): Invoice {
  return {
    id: DRAFT_ID,
    kind: 'invoice',
    number: null,
    status: 'draft',
    overdue: false,
    overdueDays: null,
    patient: { id: PATIENT_ID, displayName: 'Nour Khalil', archived: false },
    issuer: {
      name: 'Claire Moreau',
      title: 'Psychologue clinicienne',
      professionalNumber: '759300000',
      siret: '00000000000000',
      addressLines: '12 rue des Lilas\n75011 Paris',
      displayEmail: 'claire.moreau@example.test',
      displayPhone: '01 00 00 00 00',
      vatMention: 'TVA non applicable, article 261-4-1° du Code général des impôts',
      vatRateBp: null,
      vatNumber: null,
      chequePayee: null,
      acceptedModes: ['transfer', 'cheque', 'cash'],
      bankDetailsShown: false,
    },
    recipient: {
      name: 'Nour Khalil',
      addressLines: '8 avenue Parmentier\n75011 Paris',
      patientName: null,
    },
    lines: [sessionLine(1, '2026-11-12'), sessionLine(2, '2026-11-19')],
    issueDate: '2026-11-22',
    dueTerm: 'on_receipt',
    dueOn: '2026-11-22',
    footerNote: null,
    subtotal: 12000,
    vat: 0,
    total: 12000,
    paid: 0,
    balanceDue: 12000,
    credited: 0,
    refundDue: 0,
    nextNumberPreview: 'F-2026-0148',
    payments: [],
    creditNotes: [],
    cancels: null,
    reasonCode: null,
    reasonText: null,
    history: [],
    updatedAt: '2026-11-22T13:32:00Z',
    ...overrides,
  };
}

export function patientFixture(overrides: Partial<DraftPatient> = {}): DraftPatient {
  return {
    id: PATIENT_ID,
    displayName: 'Nour Khalil',
    email: 'nour.k@example.test',
    addressLines: '8 avenue Parmentier\n75011 Paris',
    rate: null,
    thirdPartyName: null,
    thirdPartyAddress: null,
    ...overrides,
  };
}

export const BILLABLE: BillableSessionOption[] = [
  {
    sessionEntryId: 'e9',
    occurredOn: '2026-10-29',
    modality: 'in_person',
    durationMin: 50,
    serviceId: 's1',
    serviceLabel: 'Séance de psychothérapie',
    amount: 6000,
  },
];
