import { TestBed } from '@angular/core/testing';

import { BillingSettingsApi } from './billing-settings.api';
import { SERVICES, settingsFixture } from './billing-settings.fixtures';
import { toFormValue, toInput } from './billing-settings.model';
import { BillingSettingsStore } from './billing-settings.store';

function setup(api: Partial<BillingSettingsApi>) {
  TestBed.configureTestingModule({
    providers: [{ provide: BillingSettingsApi, useValue: api }],
  });
  return TestBed.inject(BillingSettingsStore);
}

const problem = (status: number, code: string) => ({ status, code });

describe('BillingSettingsStore', () => {
  it('load : chargement des deux blocs, puis réglages et prestations', async () => {
    const store = setup({
      load: vi.fn().mockResolvedValue(settingsFixture()),
      listServices: vi.fn().mockResolvedValue(SERVICES),
    });
    const pending = store.load();
    expect(store.settings().status).toBe('loading');
    expect(store.services().status).toBe('loading');
    await pending;
    expect(store.current()?.identity.name).toBe('Claire Moreau');
    expect(store.serviceList().map((s) => s.id)).toEqual(['s1', 's2', 's3']);
  });

  it('load en erreur : chaque bloc garde son propre état', async () => {
    const store = setup({
      load: vi.fn().mockRejectedValue(problem(500, 'INTERNAL_ERROR')),
      listServices: vi.fn().mockResolvedValue([]),
    });
    await store.load();
    expect(store.settings().status).toBe('error');
    expect(store.settings().problem?.code).toBe('INTERNAL_ERROR');
    expect(store.services().status).toBe('loaded');
  });

  it('save : le PUT remplace tout, sa réponse (réglages relus) devient la référence', async () => {
    const saved = settingsFixture({ siret: '73282932000074', missing: [] });
    const save = vi.fn().mockResolvedValue(saved);
    const store = setup({
      load: vi.fn().mockResolvedValue(settingsFixture()),
      listServices: vi.fn().mockResolvedValue([]),
      save,
    });
    await store.load();
    const input = toInput(toFormValue(saved, 'fr'));
    expect(await store.save(input)).toBeNull();
    expect(save).toHaveBeenCalledWith(input);
    expect(store.current()?.missing).toEqual([]);
    expect(store.saving()).toBe(false);
  });

  it('save refusé : le problème est rendu, les réglages lus ne changent pas', async () => {
    const store = setup({
      load: vi.fn().mockResolvedValue(settingsFixture()),
      listServices: vi.fn().mockResolvedValue([]),
      save: vi.fn().mockRejectedValue(problem(409, 'NUMBERING_LOCKED')),
    });
    await store.load();
    const result = await store.save(toInput(toFormValue(settingsFixture(), 'fr')));
    expect(result?.code).toBe('NUMBERING_LOCKED');
    expect(store.current()?.siret).toBeNull();
    expect(store.saving()).toBe(false);
  });

  it('IBAN : 204 puis relecture des réglages ; 403 rendu sans relecture', async () => {
    const load = vi
      .fn()
      .mockResolvedValueOnce(settingsFixture())
      .mockResolvedValueOnce(
        settingsFixture({ payment: { ...settingsFixture().payment, ibanLast4: '0189' } }),
      );
    const saveIban = vi
      .fn()
      .mockRejectedValueOnce(problem(403, 'PASSWORD_INVALID'))
      .mockResolvedValueOnce(undefined);
    const store = setup({ load, listServices: vi.fn().mockResolvedValue([]), saveIban });
    await store.load();
    expect((await store.saveIban('FR76…', 'faux'))?.code).toBe('PASSWORD_INVALID');
    expect(load).toHaveBeenCalledTimes(1);
    expect(await store.saveIban('FR7630006000011234567890189', 'bon')).toBeNull();
    expect(load).toHaveBeenCalledTimes(2);
    expect(store.current()?.payment.ibanLast4).toBe('0189');
  });

  it('removeIban : DELETE puis relecture', async () => {
    const load = vi.fn().mockResolvedValue(settingsFixture());
    const removeIban = vi.fn().mockResolvedValue(undefined);
    const store = setup({ load, listServices: vi.fn().mockResolvedValue([]), removeIban });
    expect(await store.removeIban('bon')).toBeNull();
    expect(removeIban).toHaveBeenCalledWith('bon');
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('prestations : chaque écriture est suivie de la relecture de la liste', async () => {
    const listServices = vi.fn().mockResolvedValue(SERVICES);
    const createService = vi.fn().mockResolvedValue(SERVICES[2]);
    const updateService = vi.fn().mockResolvedValue(SERVICES[1]);
    const archiveService = vi.fn().mockResolvedValue(undefined);
    const store = setup({ listServices, createService, updateService, archiveService });
    const input = { label: 'Séance de couple', durationMin: 75, price: 8000, isDefault: false };
    expect(await store.createService(input)).toBeNull();
    expect(createService).toHaveBeenCalledWith(input);
    expect(await store.makeDefault('s2')).toBeNull();
    expect(updateService).toHaveBeenCalledWith('s2', { isDefault: true });
    expect(await store.archiveService('s3')).toBeNull();
    expect(listServices).toHaveBeenCalledTimes(3);
  });

  it('prestation par défaut : 409 SERVICE_IS_DEFAULT rendu, liste non relue', async () => {
    const listServices = vi.fn().mockResolvedValue(SERVICES);
    const store = setup({
      listServices,
      archiveService: vi.fn().mockRejectedValue(problem(409, 'SERVICE_IS_DEFAULT')),
    });
    expect((await store.archiveService('s1'))?.code).toBe('SERVICE_IS_DEFAULT');
    expect(listServices).not.toHaveBeenCalled();
  });
});
