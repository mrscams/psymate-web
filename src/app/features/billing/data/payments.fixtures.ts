import { JournalPayment, PaymentPage, PaymentTotals } from './payments.model';

/**
 * Journal de la maquette facturation/05 (novembre 2026) pour les tests : montants en centimes, tels
 * que l'API les sert ; les totaux sont ceux de la maquette (toute la période, 40 paiements), jamais
 * la somme des lignes de la page.
 */

let next = 1;

export function paymentFixture(overrides: Partial<JournalPayment> = {}): JournalPayment {
  const id = `p-${next++}`;
  return {
    id,
    invoiceId: `i-${id}`,
    invoiceNumber: 'F-2026-0145',
    kind: 'payment',
    mode: 'cash',
    amount: 6000,
    receivedOn: '2026-11-20',
    reference: null,
    note: null,
    cancelledAt: null,
    patient: { id: `pat-${id}`, displayName: 'Théo M.', archived: false },
    partial: false,
    ...overrides,
  };
}

export const JOURNAL_ROWS: JournalPayment[] = [
  paymentFixture({
    id: 'p-145',
    invoiceNumber: 'F-2026-0145',
    mode: 'cash',
    receivedOn: '2026-11-20',
  }),
  paymentFixture({
    id: 'p-146',
    invoiceNumber: 'F-2026-0146',
    mode: 'transfer',
    receivedOn: '2026-11-19',
    reference: 'VIR ROUSSEL H',
    patient: { id: 'pat-hr', displayName: 'Hélène R.', archived: false },
  }),
  paymentFixture({
    id: 'p-144',
    invoiceNumber: 'F-2026-0144',
    mode: 'cheque',
    amount: 12000,
    receivedOn: '2026-11-16',
    reference: 'n° 0004512',
    partial: true,
    patient: { id: 'pat-lm', displayName: 'Léa M.', archived: false },
  }),
  paymentFixture({
    id: 'p-143-void',
    invoiceNumber: 'F-2026-0143',
    mode: 'cheque',
    receivedOn: '2026-11-13',
    reference: 'n° 7731006',
    cancelledAt: '2026-11-14T09:00:00Z',
    patient: { id: 'pat-md', displayName: 'Marie D.', archived: false },
  }),
  paymentFixture({
    id: 'av-3',
    invoiceNumber: 'AV-2026-0003',
    kind: 'refund',
    mode: 'transfer',
    receivedOn: '2026-11-10',
    reference: 'REMB BENALI S',
    patient: { id: 'pat-sb', displayName: 'Samir B.', archived: false },
  }),
];

export function totalsFixture(overrides: Partial<PaymentTotals> = {}): PaymentTotals {
  return {
    amount: 234000,
    paymentCount: 39,
    refundCount: 1,
    byMode: [
      { mode: 'transfer', amount: 108000 },
      { mode: 'cheque', amount: 66000 },
      { mode: 'cash', amount: 42000 },
      { mode: 'card', amount: 18000 },
    ],
    ...overrides,
  };
}

export function pageFixture(
  items: JournalPayment[] = JOURNAL_ROWS,
  nextCursor: string | null = null,
  totals: PaymentTotals = totalsFixture(),
): PaymentPage {
  return { items, nextCursor, totals };
}
