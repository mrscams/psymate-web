import { BillingSummary, PatientBilling } from './billing-summary.model';
import { InvoiceSummary } from './invoices.model';

/** Une ligne de liste (valeurs factices de la maquette facturation/01). */
export function invoiceFixture(overrides: Partial<InvoiceSummary> = {}): InvoiceSummary {
  return {
    id: '00000000-0000-4000-8000-000000000147',
    kind: 'invoice',
    number: 'F-2026-0147',
    status: 'due',
    overdue: false,
    overdueDays: null,
    patient: {
      id: '7c1e0000-0000-4000-8000-000000000001',
      displayName: 'Marie D.',
      archived: false,
    },
    issueDate: '2026-11-20',
    dueOn: '2026-12-20',
    subject: { sessionCount: 1, firstOn: '2026-11-20', lastOn: '2026-11-20', label: null },
    total: 6000,
    balanceDue: 6000,
    lastPaymentMode: null,
    creditNoteNumber: null,
    cancelsNumber: null,
    ...overrides,
  };
}

const samir = {
  id: '4d2b0000-0000-4000-8000-000000000002',
  displayName: 'Samir B.',
  archived: false,
};

/** Les dix lignes de la maquette, dans l'ordre du serveur : brouillons d'abord, puis par date. */
export const INVOICE_ROWS: InvoiceSummary[] = [
  invoiceFixture({
    id: 'd1',
    number: null,
    status: 'draft',
    patient: { id: 'p-nk', displayName: 'Nour K.', archived: false },
    issueDate: '2026-11-28',
    dueOn: '2026-11-28',
    subject: { sessionCount: 2, firstOn: '2026-11-12', lastOn: '2026-11-19', label: null },
    total: 12000,
    balanceDue: 12000,
  }),
  invoiceFixture({
    id: 'd2',
    number: null,
    status: 'draft',
    patient: { id: 'p-pr', displayName: 'Paul R.', archived: false },
    issueDate: '2026-11-28',
    dueOn: '2026-11-28',
    subject: { sessionCount: 1, firstOn: '2026-11-18', lastOn: '2026-11-18', label: null },
    total: 6000,
    balanceDue: 6000,
  }),
  invoiceFixture({ id: 'i147' }),
  invoiceFixture({
    id: 'i146',
    number: 'F-2026-0146',
    status: 'paid',
    patient: { id: 'p-hr', displayName: 'Hélène R.', archived: false },
    issueDate: '2026-11-19',
    dueOn: '2026-11-19',
    subject: { sessionCount: 1, firstOn: '2026-11-19', lastOn: '2026-11-19', label: null },
    balanceDue: 0,
    lastPaymentMode: 'transfer',
  }),
  invoiceFixture({
    id: 'i145',
    number: 'F-2026-0145',
    status: 'paid',
    patient: { id: 'p-tm', displayName: 'Théo M.', archived: false },
    issueDate: '2026-11-17',
    dueOn: '2026-11-17',
    subject: { sessionCount: 1, firstOn: '2026-11-17', lastOn: '2026-11-17', label: null },
    balanceDue: 0,
    lastPaymentMode: 'cash',
  }),
  invoiceFixture({
    id: 'i144',
    number: 'F-2026-0144',
    status: 'partial',
    patient: { id: 'p-lm', displayName: 'Léa M.', archived: false },
    issueDate: '2026-11-16',
    dueOn: '2026-12-16',
    subject: { sessionCount: 4, firstOn: '2026-10-02', lastOn: '2026-10-30', label: null },
    total: 24000,
    balanceDue: 12000,
    lastPaymentMode: 'cheque',
  }),
  invoiceFixture({
    id: 'i143',
    number: 'F-2026-0143',
    status: 'paid',
    issueDate: '2026-11-13',
    dueOn: '2026-11-13',
    subject: { sessionCount: 1, firstOn: '2026-11-13', lastOn: '2026-11-13', label: null },
    balanceDue: 0,
    lastPaymentMode: 'cheque',
  }),
  invoiceFixture({
    id: 'c3',
    kind: 'credit_note',
    number: 'AV-2026-0003',
    status: 'issued',
    patient: samir,
    issueDate: '2026-11-10',
    dueOn: '2026-11-10',
    subject: { sessionCount: 1, firstOn: '2026-10-12', lastOn: '2026-10-12', label: null },
    total: -6000,
    balanceDue: 0,
    cancelsNumber: 'F-2026-0138',
  }),
  invoiceFixture({
    id: 'i139',
    number: 'F-2026-0139',
    status: 'due',
    overdue: true,
    overdueDays: 4,
    patient: samir,
    issueDate: '2026-10-19',
    dueOn: '2026-11-18',
    subject: { sessionCount: 1, firstOn: '2026-10-19', lastOn: '2026-10-19', label: null },
  }),
  invoiceFixture({
    id: 'i138',
    number: 'F-2026-0138',
    status: 'void',
    patient: samir,
    issueDate: '2026-10-12',
    dueOn: '2026-10-12',
    subject: { sessionCount: 1, firstOn: '2026-10-12', lastOn: '2026-10-12', label: null },
    balanceDue: 0,
    creditNoteNumber: 'AV-2026-0003',
  }),
];

/** Bandeau de la maquette. */
export function summaryFixture(overrides: Partial<BillingSummary> = {}): BillingSummary {
  return {
    month: '2026-11',
    collected: 234000,
    paymentCount: 39,
    outstanding: 42000,
    outstandingCount: 6,
    overdue: 18000,
    overdueCount: 3,
    oldestOverdueDays: 34,
    billableCount: 7,
    billableAmount: 36000,
    billableWithoutRate: 1,
    ...overrides,
  };
}

/** Carte de Marie D. (maquette facturation/06). */
export function patientBillingFixture(overrides: Partial<PatientBilling> = {}): PatientBilling {
  return {
    patient: {
      id: '7c1e0000-0000-4000-8000-000000000001',
      displayName: 'Marie D.',
      archived: false,
    },
    balanceDue: 6000,
    dueInvoiceCount: 1,
    nextDueOn: '2026-12-20',
    billableCount: 0,
    rate: 6000,
    rateSource: 'patient',
    recipient: { name: 'Marie Dubois', addressLines: '14 rue Saint-Maur\n75011 Paris' },
    ...overrides,
  };
}
