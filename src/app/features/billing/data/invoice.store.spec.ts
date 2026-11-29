import { TestBed } from '@angular/core/testing';

import { BillingSettingsApi } from './billing-settings.api';
import { settingsFixture } from './billing-settings.fixtures';
import { InvoiceApi } from './invoice.api';
import { creditFixture, partialFixture, paidFixture, paymentFixture } from './invoice.fixtures';
import { InvoiceStore } from './invoice.store';
import { PaymentsWriteApi } from './payments-write.api';

const problem = (status: number, code: string, extra?: Record<string, unknown>) => ({
  status,
  code,
  extra,
});

function setup(api: Partial<InvoiceApi> = {}, payments: Partial<PaymentsWriteApi> = {}) {
  const invoiceApi = {
    byNumber: vi.fn().mockResolvedValue(partialFixture()),
    pdf: vi.fn(),
    duplicate: vi.fn(),
    creditNote: vi.fn(),
    send: vi.fn().mockResolvedValue(undefined),
    patientEmail: vi.fn().mockResolvedValue('lea.m@example.test'),
    ...api,
  };
  const paymentsApi = {
    record: vi.fn().mockResolvedValue(paymentFixture()),
    cancel: vi.fn().mockResolvedValue(undefined),
    receipt: vi.fn(),
    ...payments,
  };
  const settingsApi = { load: vi.fn().mockResolvedValue(settingsFixture()) };
  TestBed.configureTestingModule({
    providers: [
      InvoiceStore,
      { provide: InvoiceApi, useValue: invoiceApi },
      { provide: PaymentsWriteApi, useValue: paymentsApi },
      { provide: BillingSettingsApi, useValue: settingsApi },
    ],
  });
  return { store: TestBed.inject(InvoiceStore), invoiceApi, paymentsApi, settingsApi };
}

describe('InvoiceStore (fiche 36)', () => {
  it('lit la facture par son numéro, et les réglages pour les panneaux', async () => {
    const { store, invoiceApi, settingsApi } = setup();
    await store.open('F-2026-0144');
    expect(invoiceApi.byNumber).toHaveBeenCalledWith('F-2026-0144');
    expect(store.current()?.number).toBe('F-2026-0144');
    expect(settingsApi.load).toHaveBeenCalled();
  });

  it('numéro inconnu : erreur 404 gardée (état « introuvable » de la page)', async () => {
    const { store } = setup({
      byNumber: vi.fn().mockRejectedValue(problem(404, 'INVOICE_NOT_FOUND')),
    });
    await store.open('F-2026-9999');
    expect(store.invoice().status).toBe('error');
    expect(store.invoice().problem?.status).toBe(404);
    expect(store.current()).toBeNull();
  });

  it('paiement : écrit en centimes, puis la facture est relue (rien n’est recalculé)', async () => {
    const byNumber = vi
      .fn()
      .mockResolvedValueOnce(partialFixture())
      .mockResolvedValueOnce(paidFixture({ number: 'F-2026-0144' }));
    const { store, paymentsApi } = setup({ byNumber });
    await store.open('F-2026-0144');
    const input = { amount: 12000, mode: 'cheque' as const, receivedOn: '2026-11-22' };
    expect(await store.recordPayment(input)).toEqual({ ok: true });
    expect(paymentsApi.record).toHaveBeenCalledWith(partialFixture().id, input);
    expect(byNumber).toHaveBeenCalledTimes(2);
    expect(store.current()?.status).toBe('paid');
    expect(store.current()?.balanceDue).toBe(0);
  });

  it('409 AMOUNT_EXCEEDS_BALANCE (payée entre-temps) : le problème, et la facture relue', async () => {
    const { store, invoiceApi } = setup(
      {},
      {
        record: vi
          .fn()
          .mockRejectedValue(problem(409, 'AMOUNT_EXCEEDS_BALANCE', { balanceDue: 0 })),
      },
    );
    await store.open('F-2026-0144');
    const outcome = await store.recordPayment({
      amount: 12000,
      mode: 'cash',
      receivedOn: '2026-11-22',
    });
    expect(outcome).toEqual({
      ok: false,
      problem: expect.objectContaining({ code: 'AMOUNT_EXCEEDS_BALANCE' }),
    });
    expect(invoiceApi.byNumber).toHaveBeenCalledTimes(2);
  });

  it('422 : le problème rendu, sans relecture', async () => {
    const { store, invoiceApi } = setup(
      {},
      { record: vi.fn().mockRejectedValue(problem(422, 'VALIDATION_FAILED')) },
    );
    await store.open('F-2026-0144');
    const outcome = await store.recordPayment({
      amount: 1,
      mode: 'card',
      receivedOn: '2026-11-22',
    });
    expect(outcome.ok).toBe(false);
    expect(invoiceApi.byNumber).toHaveBeenCalledTimes(1);
  });

  it('annulation d’un paiement : relecture ; 409 PAYMENT_NOT_CANCELLABLE rendu', async () => {
    const cancel = vi
      .fn()
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(problem(409, 'PAYMENT_NOT_CANCELLABLE'));
    const { store, invoiceApi } = setup({}, { cancel });
    await store.open('F-2026-0144');
    expect(await store.cancelPayment('p1')).toEqual({ ok: true });
    expect(cancel).toHaveBeenCalledWith('p1');
    expect(invoiceApi.byNumber).toHaveBeenCalledTimes(2);
    const refused = await store.cancelPayment('p1');
    expect(refused.ok).toBe(false);
  });

  it('avoir : émis puis relecture ; 409 CREDIT_NOTE_NUMBER_CHANGED rend le numéro suivant', async () => {
    const creditNote = vi
      .fn()
      .mockRejectedValueOnce(
        problem(409, 'CREDIT_NOTE_NUMBER_CHANGED', { nextNumber: 'AV-2026-0005' }),
      )
      .mockResolvedValueOnce(creditFixture({ number: 'AV-2026-0005' }));
    const { store, invoiceApi } = setup({ creditNote });
    await store.open('F-2026-0144');
    const input = {
      scope: 'lines' as const,
      lineIds: ['l4'],
      reasonCode: 'session_cancelled' as const,
      expectedNumber: 'AV-2026-0004',
    };
    expect(await store.createCreditNote(input)).toEqual({
      kind: 'number-changed',
      nextNumber: 'AV-2026-0005',
    });
    expect(invoiceApi.byNumber).toHaveBeenCalledTimes(1);
    const issued = await store.createCreditNote({ ...input, expectedNumber: 'AV-2026-0005' });
    expect(issued.kind).toBe('issued');
    expect(invoiceApi.byNumber).toHaveBeenCalledTimes(2);
  });

  it('avoir refusé par 409 INVOICE_VOID : relecture', async () => {
    const { store, invoiceApi } = setup({
      creditNote: vi.fn().mockRejectedValue(problem(409, 'INVOICE_VOID')),
    });
    await store.open('F-2026-0144');
    const outcome = await store.createCreditNote({
      scope: 'full',
      reasonCode: 'wrong_amount',
      expectedNumber: 'AV-2026-0004',
    });
    expect(outcome.kind).toBe('refused');
    expect(invoiceApi.byNumber).toHaveBeenCalledTimes(2);
  });

  it('envoi : relecture (l’envoi s’inscrit dans l’historique) ; adresse de la fiche lue une fois', async () => {
    const { store, invoiceApi } = setup();
    await store.open('F-2026-0144');
    expect(await store.patientEmail()).toBe('lea.m@example.test');
    expect(await store.patientEmail()).toBe('lea.m@example.test');
    expect(invoiceApi.patientEmail).toHaveBeenCalledTimes(1);
    const input = {
      to: 'lea.m@example.test',
      subject: 'Votre facture {numéro}',
      body: 'Bonjour',
      template: 'invoice' as const,
    };
    expect(await store.send(input)).toEqual({ ok: true });
    expect(invoiceApi.send).toHaveBeenCalledWith(partialFixture().id, input);
    expect(invoiceApi.byNumber).toHaveBeenCalledTimes(2);
  });

  it('facture acquittée refusée (409 INVOICE_NOT_PAID) : le problème, et la facture relue', async () => {
    const { store, invoiceApi } = setup({
      pdf: vi.fn().mockRejectedValue(problem(409, 'INVOICE_NOT_PAID')),
    });
    await store.open('F-2026-0144');
    const file = await store.pdf(true);
    expect(file).toEqual(expect.objectContaining({ code: 'INVOICE_NOT_PAID' }));
    expect(invoiceApi.pdf).toHaveBeenCalledWith(partialFixture().id, true);
    expect(invoiceApi.byNumber).toHaveBeenCalledTimes(2);
  });
});
