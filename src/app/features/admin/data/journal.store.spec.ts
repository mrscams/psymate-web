import { TestBed } from '@angular/core/testing';

import { AdminApi } from './admin.api';
import { account, accountPage, journalItem } from './admin.fixtures';
import { DEFAULT_JOURNAL_FILTERS, JournalStore, periodRange } from './journal.store';

function setup(api: Partial<AdminApi>) {
  TestBed.configureTestingModule({
    providers: [JournalStore, { provide: AdminApi, useValue: api }],
  });
  return TestBed.inject(JournalStore);
}

describe('periodRange', () => {
  const now = new Date('2026-11-08T12:00:00Z');

  it('7 et 30 jours : instant de début, pas de fin ; tout : aucune borne', () => {
    expect(periodRange(DEFAULT_JOURNAL_FILTERS, now)).toEqual({
      from: '2026-11-01T12:00:00.000Z',
      to: null,
    });
    expect(periodRange({ ...DEFAULT_JOURNAL_FILTERS, period: '30d' }, now).from).toBe(
      '2026-10-09T12:00:00.000Z',
    );
    expect(periodRange({ ...DEFAULT_JOURNAL_FILTERS, period: 'all' }, now)).toEqual({
      from: null,
      to: null,
    });
  });

  it('personnalisée : les jours tels quels (le serveur les lit en UTC)', () => {
    expect(
      periodRange(
        { ...DEFAULT_JOURNAL_FILTERS, period: 'custom', from: '2026-10-01', to: '2026-10-31' },
        now,
      ),
    ).toEqual({ from: '2026-10-01', to: '2026-10-31' });
  });
});

describe('JournalStore', () => {
  it('setFilters : type traduit en kind du contrat, praticien et auteur transmis', async () => {
    const journal = vi.fn().mockResolvedValue({ items: [journalItem()], total: 1 });
    const store = setup({ journal });
    await store.setFilters({
      ...DEFAULT_JOURNAL_FILTERS,
      category: 'documents',
      practitionerId: 'acc-1',
      actorId: 'adm-1',
      period: 'all',
    });
    expect(journal).toHaveBeenCalledWith({
      kind: 'admin.document_read',
      practitionerId: 'acc-1',
      actorId: 'adm-1',
      from: null,
      // Fin figée à maintenant : un événement arrivé ensuite ne décale pas les pages suivantes.
      to: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/),
      page: 1,
    });
    expect(store.items()).toHaveLength(1);
  });

  it('goTo : numéro de page transmis, période figée à la première page', async () => {
    const journal = vi
      .fn()
      .mockResolvedValueOnce({ items: [journalItem()], total: 12 })
      .mockResolvedValueOnce({
        items: [journalItem({ id: 'j-2' }), journalItem({ id: 'j-3' })],
        total: 12,
      });
    const store = setup({ journal });
    await store.setFilters(DEFAULT_JOURNAL_FILTERS);
    const { from, to } = journal.mock.calls[0][0];
    expect(to).not.toBeNull();
    expect(await store.goTo(2)).toBe(true);
    expect(journal).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2, from, to }));
    expect(store.items().map((i) => i.id)).toEqual(['j-2', 'j-3']);
    expect(store.pageNumber()).toBe(2);
    expect(store.total()).toBe(12);
  });

  it('goTo en erreur : page affichée conservée avec le problème', async () => {
    const journal = vi
      .fn()
      .mockResolvedValueOnce({ items: [journalItem()], total: 12 })
      .mockRejectedValueOnce({ status: 0, code: 'NETWORK_ERROR' });
    const store = setup({ journal });
    await store.setFilters(DEFAULT_JOURNAL_FILTERS);
    expect(await store.goTo(2)).toBe(false);
    expect(store.items()).toHaveLength(1);
    expect(store.pageNumber()).toBe(1);
    expect(store.page().problem?.code).toBe('NETWORK_ERROR');
  });

  it('loadAdmins : comptes administrateurs, une seule fois', async () => {
    const accounts = vi.fn().mockResolvedValue(accountPage([account({ role: 'admin' })]));
    const store = setup({ accounts });
    await store.loadAdmins();
    await store.loadAdmins();
    expect(accounts).toHaveBeenCalledTimes(1);
    expect(accounts).toHaveBeenCalledWith(expect.objectContaining({ role: 'admin' }));
    expect(store.admins().data).toHaveLength(1);
  });

  it('loadAdmins en erreur : état error, un nouvel appel relit la liste (UX-G2b)', async () => {
    const accounts = vi
      .fn()
      .mockRejectedValueOnce({ status: 503, code: 'INTERNAL_ERROR' })
      .mockResolvedValueOnce(accountPage([account({ role: 'admin' })]));
    const store = setup({ accounts });
    await store.loadAdmins();
    expect(store.admins().status).toBe('error');
    await store.loadAdmins();
    expect(accounts).toHaveBeenCalledTimes(2);
    expect(store.admins().status).toBe('loaded');
    expect(store.admins().data).toHaveLength(1);
  });
});
