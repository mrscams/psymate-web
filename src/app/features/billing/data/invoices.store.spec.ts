import { TestBed } from '@angular/core/testing';

import { InvoicesApi } from './invoices.api';
import { INVOICE_ROWS } from './invoices.fixtures';
import { NO_FILTERS } from './invoices.model';
import { InvoicesStore } from './invoices.store';

const UUID = '7c1e0000-0000-4000-8000-000000000001';
const problem = (status: number, code: string) => ({ status, code });
const page = (items = INVOICE_ROWS, nextCursor: string | null = null) => ({ items, nextCursor });

function setup(api: Partial<InvoicesApi>) {
  TestBed.configureTestingModule({
    providers: [InvoicesStore, { provide: InvoicesApi, useValue: api }],
  });
  return TestBed.inject(InvoicesStore);
}

describe('InvoicesStore', () => {
  it('load : filtres passés à l’API, lignes gardées dans l’ordre du serveur', async () => {
    const reversed = [...INVOICE_ROWS].reverse();
    const list = vi.fn().mockResolvedValue(page(reversed));
    const store = setup({ list });
    const pending = store.load({ ...NO_FILTERS, status: 'late', from: '2026-10' });
    expect(store.page().status).toBe('loading');
    await pending;
    expect(list).toHaveBeenCalledWith({ overdue: true, from: '2026-10-01' }, null);
    expect(store.items().map((i) => i.id)).toEqual(reversed.map((i) => i.id));
  });

  it('Suivant empile le curseur, Précédent le dépile ; ni numéro de page ni total', async () => {
    const list = vi
      .fn()
      .mockResolvedValueOnce(page(INVOICE_ROWS.slice(0, 5), 'c2'))
      .mockResolvedValueOnce(page(INVOICE_ROWS.slice(5), 'c3'))
      .mockResolvedValueOnce(page(INVOICE_ROWS.slice(0, 5), 'c2'));
    const store = setup({ list });
    await store.load(NO_FILTERS);
    expect(store.hasPrevious()).toBe(false);
    expect(store.hasNext()).toBe(true);
    await store.next();
    expect(list).toHaveBeenLastCalledWith({}, 'c2');
    expect(store.hasPrevious()).toBe(true);
    await store.previousPage();
    expect(list).toHaveBeenLastCalledWith({}, null);
    expect(store.hasPrevious()).toBe(false);
  });

  it('une réponse dépassée (filtre changé entre-temps) est ignorée', async () => {
    let resolveFirst: (value: unknown) => void = () => undefined;
    const list = vi
      .fn()
      .mockReturnValueOnce(new Promise((resolve) => (resolveFirst = resolve)))
      .mockResolvedValueOnce(page(INVOICE_ROWS.slice(0, 1)));
    const store = setup({ list });
    const first = store.load(NO_FILTERS);
    await store.load({ ...NO_FILTERS, status: 'draft' });
    resolveFirst(page());
    await first;
    expect(store.items().map((i) => i.id)).toEqual(['d1']);
  });

  it('erreur : l’ApiProblem est gardé, la page précédente reste affichable', async () => {
    const list = vi
      .fn()
      .mockResolvedValueOnce(page())
      .mockRejectedValueOnce(problem(500, 'INTERNAL_ERROR'));
    const store = setup({ list });
    await store.load(NO_FILTERS);
    await store.reload();
    expect(store.page().status).toBe('error');
    expect(store.page().problem?.code).toBe('INTERNAL_ERROR');
    expect(store.items()).toHaveLength(INVOICE_ROWS.length);
  });

  it('liste d’un patient : sonde des brouillons (status=draft, une ligne)', async () => {
    const list = vi
      .fn()
      .mockImplementation((query: { status?: string }) =>
        Promise.resolve(page(query.status === 'draft' ? [] : INVOICE_ROWS.slice(2))),
      );
    const store = setup({ list });
    await store.load({ ...NO_FILTERS, patientId: UUID });
    await Promise.resolve();
    expect(list).toHaveBeenCalledWith({ patientId: UUID, status: 'draft' }, null, 1);
    expect(store.drafts()).toBe(false);
  });

  it('remove : DELETE puis relecture de la page ; 404 relu sans message ; 409 INVOICE_ISSUED relu avec l’avertissement ; 500 non relu', async () => {
    const list = vi.fn().mockResolvedValue(page());
    const remove = vi
      .fn()
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(problem(404, 'INVOICE_NOT_FOUND'))
      .mockRejectedValueOnce(problem(409, 'INVOICE_ISSUED'))
      .mockRejectedValueOnce(problem(500, 'INTERNAL_ERROR'));
    const store = setup({ list, remove });
    await store.load(NO_FILTERS);
    expect(await store.remove('d1')).toBe(true);
    expect(remove).toHaveBeenCalledWith('d1');
    expect(list).toHaveBeenCalledTimes(2);
    expect(await store.remove('d1')).toBe(true);
    expect(store.action()).toBeNull();
    expect(list).toHaveBeenCalledTimes(3);
    // Émis entre-temps (autre onglet) : la liste est relue, l'avertissement reste.
    expect(await store.remove('d2')).toBe(true);
    expect(list).toHaveBeenCalledTimes(4);
    expect(store.action()).toEqual({ action: 'remove', problem: problem(409, 'INVOICE_ISSUED') });
    expect(await store.remove('d2')).toBe(false);
    expect(list).toHaveBeenCalledTimes(4);
    expect(store.action()?.problem.code).toBe('INTERNAL_ERROR');
  });

  it('duplicate : l’identifiant du brouillon créé, ou le problème (409 PATIENT_ARCHIVED)', async () => {
    const duplicate = vi
      .fn()
      .mockResolvedValueOnce('new-draft')
      .mockRejectedValueOnce(problem(409, 'PATIENT_ARCHIVED'));
    const store = setup({ duplicate });
    expect(await store.duplicate('i147')).toBe('new-draft');
    expect(await store.duplicate('i139')).toBeNull();
    expect(store.action()?.problem.code).toBe('PATIENT_ARCHIVED');
  });

  it('pdf : le fichier, ou null avec le problème', async () => {
    const file = { blob: new Blob(['%PDF']), fileName: 'F-2026-0147.pdf' };
    const pdf = vi
      .fn()
      .mockResolvedValueOnce(file)
      .mockRejectedValueOnce(problem(500, 'PDF_UNAVAILABLE'));
    const store = setup({ pdf });
    expect(await store.pdf('i147')).toBe(file);
    expect(await store.pdf('i147')).toBeNull();
    expect(store.action()?.action).toBe('pdf');
  });
});
