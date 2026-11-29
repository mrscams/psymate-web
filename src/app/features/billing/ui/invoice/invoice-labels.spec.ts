import {
  creditFixture,
  partialFixture,
  paymentFixture,
  voidFixture,
} from '../../data/invoice.fixtures';
import { historyItems, instant } from './invoice-labels';

const squash = (text: string) => text.replace(/[\s  ]+/g, ' ').trim();

describe('historyItems (fiche 36, carte Historique)', () => {
  it('du plus récent au plus ancien ; chaque événement nommé, montant du paiement lu dans payments', () => {
    const items = historyItems(partialFixture(), 'fr');
    expect(items.map((item) => squash(item.text))).toEqual([
      'Paiement de 120,00 € par chèque',
      'Envoyée à lea.m@example.test',
      'Émise sous le numéro F-2026-0144',
      'Brouillon créé depuis « À facturer »',
    ]);
    // Daté à la minute, dans le fuseau du navigateur.
    expect(items[0]).toEqual(expect.objectContaining(instant('2026-11-16T17:05:00Z', 'fr')));
    expect(items[0].time).toMatch(/^\d{2}:\d{2}$/);
    expect(items[0].date).toMatch(/^\d{2}\/\d{2}\/\d{4}$/);
  });

  it('annulation d’un paiement ; brouillon dupliqué ; brouillon sans séance', () => {
    const invoice = partialFixture({
      payments: [
        paymentFixture({
          id: 'p9',
          mode: 'cash',
          amount: 6000,
          cancelledAt: '2026-11-21T08:12:00Z',
        }),
      ],
      history: [
        {
          kind: 'draft_created',
          at: '2026-11-01T08:00:00Z',
          detail: { sessionCount: 0, batch: false, duplicateOf: 'x' },
        },
        {
          kind: 'draft_created',
          at: '2026-11-02T08:00:00Z',
          detail: { sessionCount: 0, batch: false },
        },
        {
          kind: 'payment_recorded',
          at: '2026-11-21T08:05:00Z',
          detail: { paymentId: 'p9', mode: 'cash' },
        },
        {
          kind: 'payment_cancelled',
          at: '2026-11-21T08:12:00Z',
          detail: { paymentId: 'p9', mode: 'cash' },
        },
      ],
    });
    expect(historyItems(invoice, 'fr').map((item) => squash(item.text))).toEqual([
      'Paiement de 60,00 € en espèces annulé',
      'Paiement de 60,00 € en espèces',
      'Brouillon créé',
      'Brouillon créé par duplication',
    ]);
  });

  it('avoir total : émission de l’avoir et annulation de la facture sur une seule ligne', () => {
    expect(historyItems(voidFixture(), 'fr').map((item) => squash(item.text))).toEqual([
      'Avoir AV-2026-0003 émis, facture annulée',
      'Émise sous le numéro F-2026-0138',
    ]);
  });

  it('avoir : « Émis sous le numéro AV-…, annule F-… », remboursement', () => {
    const credit = creditFixture({
      payments: [paymentFixture({ id: 'r1', kind: 'refund', mode: 'transfer', amount: 6000 })],
      history: [
        ...creditFixture().history,
        {
          kind: 'payment_recorded',
          at: '2026-11-10T15:40:00Z',
          detail: { paymentId: 'r1', mode: 'transfer' },
        },
      ],
    });
    expect(historyItems(credit, 'fr').map((item) => squash(item.text))).toEqual([
      'Remboursement de 60,00 € par virement',
      'Émis sous le numéro AV-2026-0003, annule F-2026-0138',
    ]);
  });
});
