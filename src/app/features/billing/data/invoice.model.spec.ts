import {
  canCredit,
  canRecordPayment,
  defaultMode,
  offeredModes,
  paidRatio,
  panelAllowed,
  parsePanel,
  proposedTemplate,
  receivedPayments,
} from './invoice.model';
import {
  creditFixture,
  paidFixture,
  partialFixture,
  paymentFixture,
  voidFixture,
} from './invoice.fixtures';

describe('invoice.model (fiche 36)', () => {
  it('modes proposés : ceux des réglages plus « Autre », dans l’ordre de la maquette ; tous pour un remboursement', () => {
    expect(offeredModes(['transfer', 'cash'], false)).toEqual(['cash', 'transfer', 'other']);
    expect(offeredModes(['cheque'], false)).toEqual(['cheque', 'other']);
    expect(offeredModes([], true)).toEqual(['cash', 'cheque', 'transfer', 'card', 'other']);
  });

  it('mode choisi d’emblée : le premier accepté dans l’ordre du contrat, sinon « Autre »', () => {
    expect(defaultMode(['cash', 'cheque', 'transfer', 'other'])).toBe('transfer');
    expect(defaultMode(['cash', 'other'])).toBe('cash');
    expect(defaultMode(['other'])).toBe('other');
  });

  it('paiement possible : reste dû servi positif ; avoir : remboursement dû positif', () => {
    expect(canRecordPayment(partialFixture())).toBe(true);
    expect(canRecordPayment(paidFixture())).toBe(false);
    expect(canRecordPayment(voidFixture())).toBe(false);
    expect(canRecordPayment(creditFixture())).toBe(true);
    expect(canRecordPayment(creditFixture({ refundDue: 0 }))).toBe(false);
  });

  it('avoir possible : facture émise, non annulée, avec une ligne non créditée ; jamais sur un avoir', () => {
    expect(canCredit(partialFixture())).toBe(true);
    expect(canCredit(paidFixture())).toBe(true);
    expect(canCredit(voidFixture())).toBe(false);
    expect(canCredit(creditFixture())).toBe(false);
  });

  it('barre de progression : payé servi sur total servi, pleine pour une facture payée', () => {
    expect(paidRatio(partialFixture())).toBe(0.5);
    expect(paidRatio(paidFixture())).toBe(1);
    expect(paidRatio({ status: 'due', paid: 0, total: 6000 })).toBe(0);
    expect(paidRatio({ status: 'due', paid: 0, total: 0 })).toBe(0);
  });

  it('paiements reçus : ni remboursement ni annulé, dans l’ordre du serveur', () => {
    const invoice = partialFixture({
      payments: [
        paymentFixture({ id: 'a' }),
        paymentFixture({ id: 'b', cancelledAt: '2026-11-21T08:12:00Z' }),
        paymentFixture({ id: 'c', kind: 'refund' }),
        paymentFixture({ id: 'd' }),
      ],
    });
    expect(receivedPayments(invoice).map((payment) => payment.id)).toEqual(['a', 'd']);
  });

  it('?panneau= : valeurs connues seulement ; un panneau qui ne s’applique pas au document n’ouvre rien', () => {
    expect(parsePanel('paiement')).toBe('paiement');
    expect(parsePanel('modifier')).toBeNull();
    expect(parsePanel(null)).toBeNull();
    expect(panelAllowed(paidFixture(), 'paiement')).toBe(false);
    expect(panelAllowed(voidFixture(), 'avoir')).toBe(false);
    expect(panelAllowed(voidFixture(), 'envoi')).toBe(true);
    expect(panelAllowed(partialFixture(), 'paiement')).toBe(true);
  });

  it('envoi : le modèle de relance pour une facture en retard', () => {
    expect(proposedTemplate(partialFixture({ overdue: true }))).toBe('reminder');
    expect(proposedTemplate(partialFixture())).toBe('invoice');
    expect(proposedTemplate(creditFixture({ overdue: true }))).toBe('invoice');
  });
});
