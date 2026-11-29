import { draftFixture, sessionLine } from './invoice-draft.fixtures';
import { Invoice, InvoicePayment } from './invoice-draft.model';

/**
 * Documents émis de la maquette 04 (valeurs factices) : F-2026-0144 payée en partie, F-2026-0146
 * payée, F-2026-0138 annulée par AV-2026-0003, l'avoir AV-2026-0003. Montants servis tels quels.
 */

export const INVOICE_ID = '9a1b0000-0000-4000-8000-000000000144';

export function paymentFixture(overrides: Partial<InvoicePayment> = {}): InvoicePayment {
  return {
    id: 'p1',
    kind: 'payment',
    mode: 'cheque',
    amount: 12000,
    receivedOn: '2026-11-16',
    reference: '0004512',
    note: null,
    cancelledAt: null,
    ...overrides,
  };
}

/** F-2026-0144, Léa M., quatre séances à 60 €, 120 € réglés par chèque. */
export function partialFixture(overrides: Partial<Invoice> = {}): Invoice {
  return draftFixture({
    id: INVOICE_ID,
    number: 'F-2026-0144',
    status: 'partial',
    patient: { id: '7c1e0000-0000-4000-8000-000000000002', displayName: 'Léa M.', archived: false },
    recipient: {
      name: 'Léa Martin',
      addressLines: '27 rue Oberkampf\n75011 Paris',
      patientName: null,
    },
    lines: [
      sessionLine(1, '2026-10-05', { label: 'Séance de psychothérapie' }),
      sessionLine(2, '2026-10-12', { label: 'Séance de psychothérapie' }),
      sessionLine(3, '2026-10-19', { label: 'Séance de psychothérapie' }),
      sessionLine(4, '2026-10-26', { label: 'Séance de psychothérapie' }),
    ],
    issueDate: '2026-11-16',
    dueTerm: 'days_30',
    dueOn: '2026-12-16',
    subtotal: 24000,
    total: 24000,
    paid: 12000,
    balanceDue: 12000,
    nextNumberPreview: null,
    payments: [paymentFixture()],
    history: [
      {
        kind: 'draft_created',
        at: '2026-11-16T16:38:00Z',
        detail: { sessionCount: 4, batch: true },
      },
      { kind: 'issued', at: '2026-11-16T16:41:00Z', detail: { number: 'F-2026-0144' } },
      {
        kind: 'sent',
        at: '2026-11-16T16:42:00Z',
        detail: { to: 'lea.m@example.test', template: 'invoice' },
      },
      {
        kind: 'payment_recorded',
        at: '2026-11-16T17:05:00Z',
        detail: { paymentId: 'p1', mode: 'cheque' },
      },
    ],
    ...overrides,
  });
}

/** F-2026-0146, payée par virement. */
export function paidFixture(overrides: Partial<Invoice> = {}): Invoice {
  return partialFixture({
    number: 'F-2026-0146',
    status: 'paid',
    lines: [sessionLine(1, '2026-11-19', { label: 'Séance de psychothérapie (visio)' })],
    issueDate: '2026-11-19',
    dueOn: '2026-12-19',
    subtotal: 6000,
    total: 6000,
    paid: 6000,
    balanceDue: 0,
    payments: [
      paymentFixture({
        mode: 'transfer',
        amount: 6000,
        receivedOn: '2026-11-19',
        reference: 'VIR ROUSSEL H',
      }),
    ],
    ...overrides,
  });
}

/** F-2026-0138, payée en espèces puis annulée par l'avoir AV-2026-0003. */
export function voidFixture(overrides: Partial<Invoice> = {}): Invoice {
  return partialFixture({
    number: 'F-2026-0138',
    status: 'void',
    lines: [sessionLine(1, '2026-10-12', { label: 'Séance de psychothérapie', credited: true })],
    issueDate: '2026-10-12',
    dueOn: '2026-11-11',
    subtotal: 6000,
    total: 6000,
    paid: 6000,
    balanceDue: 0,
    credited: 6000,
    payments: [paymentFixture({ mode: 'cash', amount: 6000, reference: null })],
    creditNotes: [{ id: 'cn3', number: 'AV-2026-0003', total: -6000, issueDate: '2026-11-10' }],
    history: [
      { kind: 'issued', at: '2026-10-12T17:05:00Z', detail: { number: 'F-2026-0138' } },
      {
        kind: 'credit_note_issued',
        at: '2026-11-10T15:12:00Z',
        detail: { creditNoteId: 'cn3', number: 'AV-2026-0003' },
      },
      {
        kind: 'voided',
        at: '2026-11-10T15:12:00Z',
        detail: { creditNoteId: 'cn3', number: 'AV-2026-0003' },
      },
    ],
    ...overrides,
  });
}

/** AV-2026-0003, annule F-2026-0138 ; 60 € à rembourser (aucun remboursement encore). */
export function creditFixture(overrides: Partial<Invoice> = {}): Invoice {
  return partialFixture({
    id: 'cn3',
    kind: 'credit_note',
    number: 'AV-2026-0003',
    status: 'issued',
    lines: [
      sessionLine(1, '2026-10-12', {
        label: 'Séance de psychothérapie',
        unitPrice: -6000,
        amount: -6000,
      }),
    ],
    issueDate: '2026-11-10',
    dueTerm: 'on_receipt',
    dueOn: '2026-11-10',
    subtotal: -6000,
    total: -6000,
    paid: 0,
    balanceDue: 0,
    refundDue: 6000,
    payments: [],
    cancels: { id: INVOICE_ID, number: 'F-2026-0138' },
    reasonCode: 'session_cancelled',
    reasonText: null,
    history: [
      {
        kind: 'issued',
        at: '2026-11-10T15:12:00Z',
        detail: { number: 'AV-2026-0003', cancels: 'F-2026-0138' },
      },
    ],
    ...overrides,
  });
}
