import { TestBed } from '@angular/core/testing';

import { PaymentsApi } from './payments.api';
import { JOURNAL_ROWS, pageFixture, totalsFixture } from './payments.fixtures';
import { JournalFilters, parsePeriod } from './payments.model';
import { isFile, PaymentsStore } from './payments.store';
import { PaymentsWriteApi } from './payments-write.api';

const TODAY = new Date(2026, 10, 29);
const NOVEMBER: JournalFilters = { period: parsePeriod('2026-11', TODAY), mode: null };
const NOVEMBER_RANGE = { from: '2026-11-01', to: '2026-11-30' };
const problem = (status: number, code: string) => ({ status, code });

function setup(api: Partial<PaymentsApi>, writes: Partial<PaymentsWriteApi> = {}) {
  TestBed.configureTestingModule({
    providers: [
      PaymentsStore,
      { provide: PaymentsApi, useValue: api },
      { provide: PaymentsWriteApi, useValue: writes },
    ],
  });
  return TestBed.inject(PaymentsStore);
}

describe('PaymentsStore (fiche 37)', () => {
  it('load : période en from et to, lignes dans l’ordre du serveur, totaux de l’API tels quels', async () => {
    const reversed = [...JOURNAL_ROWS].reverse();
    const list = vi.fn().mockResolvedValue(pageFixture(reversed));
    const store = setup({ list });
    const pending = store.load(NOVEMBER);
    expect(store.page().status).toBe('loading');
    await pending;
    expect(list).toHaveBeenCalledWith(NOVEMBER_RANGE, null);
    expect(store.items().map((p) => p.id)).toEqual(reversed.map((p) => p.id));
    expect(store.totals()).toEqual(totalsFixture());
  });

  it('les totaux restent ceux de totals sur plusieurs pages (rien n’est additionné) ; Précédent dépile', async () => {
    const totals = totalsFixture({ amount: 999900, paymentCount: 120 });
    const list = vi
      .fn()
      .mockResolvedValueOnce(pageFixture(JOURNAL_ROWS.slice(0, 2), 'c2', totals))
      .mockResolvedValueOnce(pageFixture(JOURNAL_ROWS.slice(2), null, totals))
      .mockResolvedValueOnce(pageFixture(JOURNAL_ROWS.slice(0, 2), 'c2', totals));
    const store = setup({ list });
    await store.load(NOVEMBER);
    expect(store.hasNext()).toBe(true);
    expect(store.totals()?.amount).toBe(999900);
    await store.next();
    expect(list).toHaveBeenLastCalledWith(NOVEMBER_RANGE, 'c2');
    expect(store.hasPrevious()).toBe(true);
    expect(store.totals()?.amount).toBe(999900);
    await store.previousPage();
    expect(list).toHaveBeenLastCalledWith(NOVEMBER_RANGE, null);
    expect(store.hasPrevious()).toBe(false);
  });

  it('erreur : le problème est gardé, la page précédente reste ; une réponse dépassée est ignorée', async () => {
    let resolveFirst: (value: unknown) => void = () => undefined;
    const list = vi
      .fn()
      .mockImplementationOnce(() => new Promise((resolve) => (resolveFirst = resolve)))
      .mockResolvedValueOnce(pageFixture(JOURNAL_ROWS.slice(0, 1)))
      .mockRejectedValueOnce(problem(500, 'INTERNAL_ERROR'));
    const store = setup({ list });
    const first = store.load(NOVEMBER);
    await store.load({ period: parsePeriod('2026-10', TODAY), mode: null });
    resolveFirst(pageFixture());
    await first;
    expect(store.items()).toHaveLength(1);
    await store.reload();
    expect(store.page().status).toBe('error');
    expect(store.page().problem?.code).toBe('INTERNAL_ERROR');
    expect(store.items()).toHaveLength(1);
  });

  it('« Autre » : décidé sur la lecture sans filtre de mode ; sous filtre, une lecture d’une ligne sans mode le dit', async () => {
    const withOther = totalsFixture({
      byMode: [...totalsFixture().byMode, { mode: 'other', amount: 12000 }],
    });
    const list = vi.fn().mockResolvedValue(pageFixture(JOURNAL_ROWS, null, withOther));
    const store = setup({ list });
    await store.load(NOVEMBER);
    expect(store.showOther()).toBe(true);

    // Sous filtre « Chèque » sur la même période : pas de nouvelle lecture sans filtre.
    list.mockResolvedValue(pageFixture(JOURNAL_ROWS.slice(2, 3), null, totalsFixture()));
    await store.load({ ...NOVEMBER, mode: 'cheque' });
    expect(list).toHaveBeenCalledTimes(2);
    expect(store.showOther()).toBe(true);

    // Autre période, directement sous filtre : une lecture sans mode, d'une ligne.
    const august: JournalFilters = { period: parsePeriod('2026-08', TODAY), mode: 'cheque' };
    list.mockResolvedValue(pageFixture([], null, totalsFixture({ byMode: [] })));
    await store.load(august);
    await Promise.resolve();
    expect(list).toHaveBeenCalledWith({ from: '2026-08-01', to: '2026-08-31' }, null, 1);
    expect(store.showOther()).toBe(false);

    // Le filtre « Autre » posé reste proposé.
    await store.load({ ...august, mode: 'other' });
    expect(store.showOther()).toBe(true);
  });

  it('annuler : POST cancel puis relecture de la page et des totaux ; 409 : rien n’est relu', async () => {
    const list = vi
      .fn()
      .mockResolvedValueOnce(pageFixture())
      .mockResolvedValueOnce(pageFixture(JOURNAL_ROWS, null, totalsFixture({ amount: 228000 })));
    const cancel = vi
      .fn()
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(problem(409, 'PAYMENT_NOT_CANCELLABLE'));
    const store = setup({ list }, { cancel });
    await store.load(NOVEMBER);
    expect(await store.cancel('p-145')).toEqual({ ok: true });
    expect(cancel).toHaveBeenCalledWith('p-145');
    expect(list).toHaveBeenCalledTimes(2);
    expect(store.totals()?.amount).toBe(228000);

    const refused = await store.cancel('p-144');
    expect(refused.ok).toBe(false);
    expect(list).toHaveBeenCalledTimes(2);
  });

  it('reçu et export : le fichier, ou le problème', async () => {
    const file = { blob: new Blob(['x']), fileName: 'recu-F-2026-0145-2026-11-20.pdf' };
    const exported = {
      blob: new Blob(['csv']),
      fileName: 'encaissements-2026-11-01-2026-11-30.csv',
    };
    const store = setup(
      {
        list: vi.fn().mockResolvedValue(pageFixture()),
        export: vi
          .fn()
          .mockResolvedValueOnce(exported)
          .mockRejectedValueOnce(problem(422, 'VALIDATION_FAILED')),
      },
      {
        receipt: vi
          .fn()
          .mockResolvedValueOnce(file)
          .mockRejectedValueOnce(problem(500, 'PDF_UNAVAILABLE')),
      },
    );
    const receipt = await store.receipt('p-145');
    expect(isFile(receipt) && receipt.fileName).toBe(file.fileName);
    expect(isFile(await store.receipt('p-145'))).toBe(false);
    const input = { ...NOVEMBER_RANGE, format: 'csv', identity: 'document_number' } as const;
    expect(isFile(await store.exportJournal(input))).toBe(true);
    const failed = await store.exportJournal(input);
    expect(isFile(failed)).toBe(false);
  });
});
