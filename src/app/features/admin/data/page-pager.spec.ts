import { computed, signal } from '@angular/core';

import { firstPageState, NumberedPage, numberedPager, pageCount, PagedState } from './page-pager';

type Page = NumberedPage<string>;

function setup(fetch: (page: number) => Promise<Page>) {
  const state = signal<PagedState<Page>>(firstPageState<Page>());
  const store = {
    page: computed(() => state().page),
    pageNumber: computed(() => state().pageNumber),
  };
  const pager = numberedPager<Page>(
    store,
    (changes) => state.update((current) => ({ ...current, ...changes })),
    fetch,
  );
  return { state, pager };
}

const page = (items: string[], total: number): Page => ({ items, total });

describe('pageCount', () => {
  it('10 par page, au moins une page', () => {
    expect(pageCount(0)).toBe(1);
    expect(pageCount(10)).toBe(1);
    expect(pageCount(11)).toBe(2);
    expect(pageCount(47)).toBe(5);
  });
});

describe('numberedPager', () => {
  it('goTo : la page demandée, son numéro ; bornes et page courante ignorées', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(page(['a'], 25))
      .mockResolvedValueOnce(page(['u'], 25))
      .mockResolvedValueOnce(page(['k'], 25));
    const { state, pager } = setup(fetch);

    expect(await pager.first()).toBe(true);
    expect(fetch).toHaveBeenLastCalledWith(1);
    expect(await pager.goTo(3)).toBe(true);
    expect(fetch).toHaveBeenLastCalledWith(3);
    expect(state().pageNumber).toBe(3);
    expect(state().page.data?.items).toEqual(['u']);
    expect(await pager.goTo(3)).toBe(false);
    expect(await pager.goTo(4)).toBe(false);
    expect(await pager.goTo(0)).toBe(false);
    expect(await pager.goTo(1.5)).toBe(false);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(await pager.goTo(2)).toBe(true);
    expect(state().pageNumber).toBe(2);
  });

  it('pendant le chargement : la page affichée reste', async () => {
    let resolve!: (value: Page) => void;
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(page(['a'], 15))
      .mockImplementationOnce(() => new Promise<Page>((r) => (resolve = r)));
    const { state, pager } = setup(fetch);
    await pager.first();
    const pending = pager.goTo(2);
    expect(state().page.status).toBe('loading');
    expect(state().page.data?.items).toEqual(['a']);
    resolve(page(['b'], 15));
    expect(await pending).toBe(true);
  });

  it('erreur : page et numéro conservés avec le problème ; relire refait la même page', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(page(['a'], 15))
      .mockRejectedValueOnce({ status: 0, code: 'NETWORK_ERROR' })
      .mockResolvedValueOnce(page(['a'], 15));
    const { state, pager } = setup(fetch);
    await pager.first();
    expect(await pager.goTo(2)).toBe(false);
    expect(state().page.status).toBe('error');
    expect(state().page.problem?.code).toBe('NETWORK_ERROR');
    expect(state().page.data?.items).toEqual(['a']);
    expect(state().pageNumber).toBe(1);
    await pager.reload();
    expect(fetch).toHaveBeenLastCalledWith(1);
  });

  it('page vidée par une écriture : la dernière page qui existe encore', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(page(['a'], 41))
      .mockResolvedValueOnce(page(['z'], 41))
      .mockResolvedValueOnce(page([], 30))
      .mockResolvedValueOnce(page(['y'], 30));
    const { state, pager } = setup(fetch);
    await pager.first();
    await pager.goTo(5);
    expect(await pager.reload()).toBe(true);
    expect(fetch).toHaveBeenLastCalledWith(3);
    expect(state().pageNumber).toBe(3);
    expect(state().page.data?.items).toEqual(['y']);
  });

  it('filtres changés puis erreur : le numéro repart à 1, Réessayer relit la page 1', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(page(['a'], 50))
      .mockResolvedValueOnce(page(['d'], 50))
      .mockRejectedValueOnce({ status: 500, code: 'INTERNAL_ERROR' })
      .mockResolvedValueOnce(page(['n'], 3));
    const { state, pager } = setup(fetch);
    await pager.first();
    await pager.goTo(4);
    expect(await pager.first()).toBe(false);
    expect(state().pageNumber).toBe(1);
    await pager.reload();
    expect(fetch).toHaveBeenLastCalledWith(1);
  });

  it('pendant un chargement : un numéro demandé est ignoré', async () => {
    let resolve!: (value: Page) => void;
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(page(['a'], 50))
      .mockImplementationOnce(() => new Promise<Page>((r) => (resolve = r)));
    const { pager } = setup(fetch);
    await pager.first();
    const pending = pager.first();
    expect(await pager.goTo(3)).toBe(false);
    resolve(page(['b'], 2));
    await pending;
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('réponse dépassée : une page demandée après l’emporte', async () => {
    let resolveOld!: (value: Page) => void;
    const fetch = vi
      .fn()
      .mockImplementationOnce(() => new Promise<Page>((r) => (resolveOld = r)))
      .mockResolvedValueOnce(page(['new'], 1));
    const { state, pager } = setup(fetch);
    const old = pager.first();
    await pager.first();
    resolveOld(page(['old'], 1));
    expect(await old).toBe(false);
    expect(state().page.data?.items).toEqual(['new']);
  });
});
