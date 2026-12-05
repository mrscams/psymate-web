import { TestBed } from '@angular/core/testing';

import { AdminApi } from './admin.api';
import { account, accountPage, appeal } from './admin.fixtures';
import { AppealsStore } from './appeals.store';
import { DEFAULT_FILTERS, PractitionersStore } from './practitioners.store';

function setup(api: Partial<AdminApi>) {
  TestBed.configureTestingModule({
    providers: [PractitionersStore, AppealsStore, { provide: AdminApi, useValue: api }],
  });
  return { store: TestBed.inject(PractitionersStore), appeals: TestBed.inject(AppealsStore) };
}

describe('PractitionersStore', () => {
  it('setFilters : relit la première page avec les filtres, une seule fois par changement', async () => {
    const accounts = vi.fn().mockResolvedValue(accountPage([account()]));
    const { store } = setup({ accounts });
    await store.setFilters(DEFAULT_FILTERS);
    await store.setFilters({ ...DEFAULT_FILTERS });
    expect(accounts).toHaveBeenCalledTimes(1);
    await store.setFilters({ ...DEFAULT_FILTERS, status: 'suspended', q: 'moreau' });
    expect(accounts).toHaveBeenLastCalledWith({
      q: 'moreau',
      status: 'suspended',
      role: 'practitioner',
      profession: null,
      page: 1,
    });
    expect(store.counts()?.approved).toBe(3);
  });

  it('goTo : une page à la fois, filtres, compteurs et total gardés', async () => {
    const accounts = vi
      .fn()
      .mockResolvedValueOnce(accountPage([account()], 12))
      .mockResolvedValueOnce(accountPage([account({ id: 'acc-2' })], 12))
      .mockResolvedValueOnce(accountPage([account()], 12));
    const { store } = setup({ accounts });
    await store.setFilters({ ...DEFAULT_FILTERS, q: 'moreau' });
    expect(store.total()).toBe(12);
    expect(await store.goTo(2)).toBe(true);
    expect(accounts).toHaveBeenLastCalledWith(expect.objectContaining({ q: 'moreau', page: 2 }));
    expect(store.items().map((a) => a.id)).toEqual(['acc-2']);
    expect(store.pageNumber()).toBe(2);
    expect(store.counts()?.approved).toBe(3);
    // Page courante, page hors bornes : rien n'est relu.
    expect(await store.goTo(2)).toBe(false);
    expect(await store.goTo(3)).toBe(false);
    expect(await store.goTo(0)).toBe(false);
    expect(accounts).toHaveBeenCalledTimes(2);
    expect(await store.goTo(1)).toBe(true);
    expect(store.items().map((a) => a.id)).toEqual(['acc-1']);
  });

  it('filtres changés : retour à la première page', async () => {
    const accounts = vi
      .fn()
      .mockResolvedValueOnce(accountPage([account()], 30))
      .mockResolvedValue(accountPage([account({ id: 'acc-2' })], 30));
    const { store } = setup({ accounts });
    await store.setFilters(DEFAULT_FILTERS);
    await store.goTo(3);
    await store.setFilters({ ...DEFAULT_FILTERS, status: 'suspended' });
    expect(accounts).toHaveBeenLastCalledWith(
      expect.objectContaining({ status: 'suspended', page: 1 }),
    );
    expect(store.pageNumber()).toBe(1);
  });

  it('suspendre en page 2 : la page affichée est relue ; vidée, la page d’avant', async () => {
    const accounts = vi
      .fn()
      .mockResolvedValueOnce(accountPage([account()], 11))
      .mockResolvedValueOnce(accountPage([account({ id: 'acc-2' })], 11))
      .mockResolvedValueOnce(accountPage([], 10))
      .mockResolvedValueOnce(accountPage([account()], 10));
    const { store } = setup({ accounts, suspend: vi.fn().mockResolvedValue(undefined) });
    await store.setFilters({ ...DEFAULT_FILTERS, status: 'approved' });
    await store.goTo(2);
    await store.suspend('acc-2', 'Motif suffisamment long pour le serveur');
    expect(accounts.mock.calls[2][0]).toEqual(expect.objectContaining({ page: 2 }));
    expect(accounts).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1 }));
    expect(store.pageNumber()).toBe(1);
  });

  it('suspend : null et liste relue ; problème renvoyé tel quel (422, 409)', async () => {
    const accounts = vi.fn().mockResolvedValue(accountPage([account()]));
    const suspend = vi
      .fn()
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce({ status: 409, code: 'ADMIN_SELF_SUSPEND' });
    const { store } = setup({ accounts, suspend });
    await store.setFilters(DEFAULT_FILTERS);
    expect(await store.suspend('acc-1', 'Motif suffisamment long pour le serveur')).toBeNull();
    expect(accounts).toHaveBeenCalledTimes(2);
    expect((await store.suspend('acc-1', 'Motif suffisamment long'))?.code).toBe(
      'ADMIN_SELF_SUSPEND',
    );
    expect(accounts).toHaveBeenCalledTimes(2);
  });

  it('reactivate : null et liste relue', async () => {
    const accounts = vi.fn().mockResolvedValue(accountPage([account({ status: 'suspended' })]));
    const reactivate = vi.fn().mockResolvedValue('approved');
    const { store } = setup({ accounts, reactivate });
    await store.setFilters(DEFAULT_FILTERS);
    expect(await store.reactivate('acc-1', 'Erreur de saisie, compte rétabli.')).toBeNull();
    expect(reactivate).toHaveBeenCalledWith('acc-1', 'Erreur de saisie, compte rétabli.');
    expect(accounts).toHaveBeenCalledTimes(2);
  });
});

describe('AppealsStore', () => {
  it('load puis decide : recours ouverts relus après la décision', async () => {
    const openAppeals = vi
      .fn()
      .mockResolvedValueOnce({ items: [appeal()], nextCursor: null })
      .mockResolvedValueOnce({ items: [], nextCursor: null });
    const decideAppeal = vi.fn().mockResolvedValue(undefined);
    const { appeals } = setup({ openAppeals, decideAppeal });
    await appeals.load();
    expect(appeals.items()).toHaveLength(1);
    expect(await appeals.decide('appeal-1', 'accepted', 'Recours fondé.')).toBeNull();
    expect(decideAppeal).toHaveBeenCalledWith('appeal-1', 'accepted', 'Recours fondé.');
    expect(appeals.items()).toHaveLength(0);
  });

  it('decide : 409 APPEAL_SELF_REVIEW renvoyé, liste inchangée', async () => {
    const openAppeals = vi.fn().mockResolvedValue({ items: [appeal()], nextCursor: null });
    const { appeals } = setup({
      openAppeals,
      decideAppeal: vi.fn().mockRejectedValue({ status: 409, code: 'APPEAL_SELF_REVIEW' }),
    });
    await appeals.load();
    expect((await appeals.decide('appeal-1', 'dismissed', 'Non.'))?.code).toBe(
      'APPEAL_SELF_REVIEW',
    );
    expect(openAppeals).toHaveBeenCalledTimes(1);
  });
});
