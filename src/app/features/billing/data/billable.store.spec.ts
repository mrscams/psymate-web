import { TestBed } from '@angular/core/testing';

import { BillableApi } from './billable.api';
import { dismissedFixture, listFixture } from './billable.fixtures';
import { BillableStore } from './billable.store';

const problem = (status: number, code: string, extra?: Record<string, unknown>) => ({
  status,
  code,
  ...(extra ? { extra } : {}),
});

function setup(api: Partial<BillableApi>) {
  TestBed.configureTestingModule({
    providers: [BillableStore, { provide: BillableApi, useValue: api }],
  });
  return TestBed.inject(BillableStore);
}

describe('BillableStore (fiche 34)', () => {
  it('load : chargement, puis les groupes dans l’ordre de l’API et dismissedCount ; until envoyé', async () => {
    const list = vi.fn().mockResolvedValue(listFixture());
    const store = setup({ list });
    const pending = store.load('2026-11-22');
    expect(store.list().status).toBe('loading');
    await pending;
    expect(list).toHaveBeenCalledWith('2026-11-22');
    expect(store.groups().map((g) => g.patient.displayName)).toEqual([
      'Hélène R.',
      'Léa M.',
      'Camille B.',
    ]);
    expect(store.dismissedCount()).toBe(2);
  });

  it('load en erreur : le problème, la liste précédente gardée ; une réponse tardive est ignorée', async () => {
    let resolveFirst: (value: unknown) => void = () => undefined;
    const list = vi
      .fn()
      .mockReturnValueOnce(new Promise((r) => (resolveFirst = r)))
      .mockRejectedValueOnce(problem(500, 'INTERNAL_ERROR'));
    const store = setup({ list });
    const first = store.load('2026-11-21');
    await store.load('2026-11-22');
    resolveFirst(listFixture());
    await first;
    expect(store.list().status).toBe('error');
    expect(store.list().problem?.code).toBe('INTERNAL_ERROR');
  });

  it('batch : brouillons servis, puis la liste relue', async () => {
    const list = vi.fn().mockResolvedValue(listFixture());
    const created = [{ id: 'i1', patient: listFixture().groups[0].patient, total: 11000 }];
    const batch = vi.fn().mockResolvedValue(created);
    const store = setup({ list, batch });
    await store.load('2026-11-22');
    const outcome = await store.batch(['h-1', 'h-2']);
    expect(batch).toHaveBeenCalledWith(['h-1', 'h-2']);
    expect(outcome).toEqual({ ok: true, value: created });
    expect(list).toHaveBeenCalledTimes(2);
    expect(store.busy()).toBe(false);
  });

  it('un refus (409 SESSION_ALREADY_INVOICED) rend le problème et relit aussi la liste', async () => {
    const list = vi.fn().mockResolvedValue(listFixture());
    const store = setup({
      list,
      batch: vi.fn().mockRejectedValue(problem(409, 'SESSION_ALREADY_INVOICED')),
    });
    await store.load('2026-11-22');
    const outcome = await store.batch(['h-1']);
    expect(outcome.ok).toBe(false);
    expect(!outcome.ok && outcome.problem.code).toBe('SESSION_ALREADY_INVOICED');
    expect(list).toHaveBeenCalledTimes(2);
  });

  it('dismiss et restore : liste relue, et les écartées si elles ont été lues', async () => {
    const list = vi.fn().mockResolvedValue(listFixture());
    const dismissed = vi.fn().mockResolvedValue([dismissedFixture()]);
    const dismiss = vi.fn().mockResolvedValue(undefined);
    const restore = vi.fn().mockResolvedValue(undefined);
    const store = setup({ list, dismissed, dismiss, restore });
    await store.load('2026-11-22');
    await store.dismiss('h-1');
    expect(dismiss).toHaveBeenCalledWith('h-1');
    expect(dismissed).not.toHaveBeenCalled();
    await store.loadDismissed();
    expect(store.dismissed().data?.[0].patient.displayName).toBe('Théo M.');
    await store.restore('d-1');
    expect(restore).toHaveBeenCalledWith('d-1');
    expect(dismissed).toHaveBeenCalledTimes(2);
    expect(list).toHaveBeenCalledTimes(3);
  });

  it('createDraft et update passent au service ; la liste est relue', async () => {
    const list = vi.fn().mockResolvedValue(listFixture());
    const createDraft = vi.fn().mockResolvedValue('draft-1');
    const update = vi.fn().mockResolvedValue(listFixture().groups[0].sessions[0]);
    const store = setup({ list, createDraft, update });
    await store.load('2026-11-22');
    expect(await store.createDraft('p', ['h-1'])).toEqual({ ok: true, value: 'draft-1' });
    expect(createDraft).toHaveBeenCalledWith('p', ['h-1']);
    expect((await store.update('h-1', { amount: null, serviceId: null })).ok).toBe(true);
    expect(update).toHaveBeenCalledWith('h-1', { amount: null, serviceId: null });
    expect(list).toHaveBeenCalledTimes(3);
  });

  it('busy pendant une écriture', async () => {
    let finish: () => void = () => undefined;
    const store = setup({
      list: vi.fn().mockResolvedValue(listFixture()),
      dismiss: vi.fn().mockReturnValue(new Promise<void>((r) => (finish = r))),
    });
    await store.load('2026-11-22');
    const pending = store.dismiss('h-1');
    expect(store.busy()).toBe(true);
    finish();
    await pending;
    expect(store.busy()).toBe(false);
  });
});
