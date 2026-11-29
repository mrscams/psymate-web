import { TestBed } from '@angular/core/testing';

import { BillingSettingsApi } from './billing-settings.api';
import { SERVICES, settingsFixture } from './billing-settings.fixtures';
import { InvoiceDraftApi } from './invoice-draft.api';
import { DRAFT_ID, draftFixture, PATIENT_ID, patientFixture } from './invoice-draft.fixtures';
import { InvoiceDraftStore, mergePatch } from './invoice-draft.store';
import { InvoicesApi } from './invoices.api';

const problem = (status: number, code: string, extra?: Record<string, unknown>) => ({
  status,
  code,
  extra,
});

function setup(api: Partial<InvoiceDraftApi>) {
  TestBed.configureTestingModule({
    providers: [
      InvoiceDraftStore,
      {
        provide: InvoiceDraftApi,
        useValue: { patient: vi.fn().mockResolvedValue(patientFixture()), ...api },
      },
      {
        provide: BillingSettingsApi,
        useValue: {
          load: vi.fn().mockResolvedValue(settingsFixture()),
          listServices: vi.fn().mockResolvedValue(SERVICES),
        },
      },
      { provide: InvoicesApi, useValue: {} },
    ],
  });
  return TestBed.inject(InvoiceDraftStore);
}

/** Promesse résolue à la main. */
function deferred<T>() {
  let resolve: (value: T) => void = () => undefined;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

describe('InvoiceDraftStore (fiche 35)', () => {
  it('nouvelle facture : rien côté serveur ; le choix du patient crée le brouillon (POST)', async () => {
    const create = vi.fn().mockResolvedValue(draftFixture());
    const store = setup({ create });
    await store.start();
    expect(store.draft()).toBeNull();
    expect(create).not.toHaveBeenCalled();
    const result = await store.create(PATIENT_ID, []);
    expect(create).toHaveBeenCalledWith(PATIENT_ID, []);
    expect(result.ok).toBe(true);
    expect(store.draft()?.id).toBe(DRAFT_ID);
    expect(store.saveStatus()).toBe('saved');
  });

  it('un seul PATCH à la fois : ce qui est demandé pendant l’envoi part fusionné après la réponse', async () => {
    const first = deferred<ReturnType<typeof draftFixture>>();
    const update = vi
      .fn()
      .mockReturnValueOnce(first.promise)
      .mockResolvedValueOnce(draftFixture({ total: 9000, footerNote: 'Mutuelle' }));
    const store = setup({ get: vi.fn().mockResolvedValue(draftFixture()), update });
    await store.open(DRAFT_ID);

    const a = store.save({ issueDate: '2026-11-21' });
    await Promise.resolve();
    const b = store.save({ footerNote: 'x' });
    const c = store.save({ footerNote: 'Mutuelle', lines: [] });
    expect(update).toHaveBeenCalledTimes(1);
    expect(store.saveStatus()).toBe('saving');

    first.resolve(draftFixture({ issueDate: '2026-11-21' }));
    await a;
    await Promise.all([b, c]);
    expect(update).toHaveBeenCalledTimes(2);
    expect(update).toHaveBeenLastCalledWith(DRAFT_ID, { footerNote: 'Mutuelle', lines: [] });
    // Le total affiché est celui de la dernière réponse de l'API.
    expect(store.draft()?.total).toBe(9000);
    expect(store.saveStatus()).toBe('saved');
  });

  it('échec sans réponse : « Non enregistré » ; Réessayer renvoie le PATCH ; un 422 ne passe pas par cet état', async () => {
    const update = vi
      .fn()
      .mockRejectedValueOnce(problem(0, 'NETWORK_ERROR'))
      .mockResolvedValueOnce(draftFixture())
      .mockRejectedValueOnce(problem(422, 'VALIDATION_FAILED'));
    const store = setup({ get: vi.fn().mockResolvedValue(draftFixture()), update });
    await store.open(DRAFT_ID);
    const failed = await store.save({ footerNote: 'Note' });
    expect(failed.ok).toBe(false);
    expect(store.saveStatus()).toBe('failed');
    await store.retry();
    expect(update).toHaveBeenLastCalledWith(DRAFT_ID, { footerNote: 'Note' });
    expect(store.saveStatus()).toBe('saved');
    await store.save({ footerNote: 'x'.repeat(600) });
    expect(store.saveStatus()).toBe('saved');
  });

  it('un PATCH resté sans réponse n’est pas oublié : il part avec le suivant ; « Non enregistré » jusque-là', async () => {
    const update = vi
      .fn()
      .mockRejectedValueOnce(problem(503, 'SERVICE_UNAVAILABLE'))
      .mockRejectedValueOnce(problem(422, 'VALIDATION_FAILED'))
      .mockResolvedValueOnce(draftFixture());
    const store = setup({ get: vi.fn().mockResolvedValue(draftFixture()), update });
    await store.open(DRAFT_ID);
    await store.save({ footerNote: 'Mutuelle' });
    expect(store.saveStatus()).toBe('failed');
    // Un refus de champ ne vide pas le PATCH en attente.
    await store.save({ issueDate: '2026-11-21' });
    expect(update).toHaveBeenLastCalledWith(DRAFT_ID, {
      footerNote: 'Mutuelle',
      issueDate: '2026-11-21',
    });
    expect(store.saveStatus()).toBe('failed');
    await store.save({ dueTerm: 'days_15' });
    expect(update).toHaveBeenLastCalledWith(DRAFT_ID, {
      footerNote: 'Mutuelle',
      dueTerm: 'days_15',
    });
    expect(store.saveStatus()).toBe('saved');
  });

  it('fusion : une échéance autre que « date » retire dueOn', () => {
    expect(mergePatch({ dueTerm: 'date', dueOn: '2026-12-01' }, { dueTerm: 'days_30' })).toEqual({
      dueTerm: 'days_30',
    });
    expect(mergePatch({ dueOn: '2026-12-01' }, { dueTerm: 'date' })).toEqual({
      dueTerm: 'date',
      dueOn: '2026-12-01',
    });
  });

  it('brouillon introuvable : l’erreur 404 est gardée pour l’écran', async () => {
    const store = setup({ get: vi.fn().mockRejectedValue(problem(404, 'INVOICE_NOT_FOUND')) });
    await store.open(DRAFT_ID);
    expect(store.invoice().status).toBe('error');
    expect(store.invoice().problem?.status).toBe(404);
  });

  it('émission : 409 INVOICE_NUMBER_CHANGED rend le nouveau numéro ; succès : la facture émise', async () => {
    const issue = vi
      .fn()
      .mockRejectedValueOnce(problem(409, 'INVOICE_NUMBER_CHANGED', { nextNumber: 'F-2026-0149' }))
      .mockResolvedValueOnce(draftFixture({ status: 'paid', number: 'F-2026-0149' }));
    const store = setup({ get: vi.fn().mockResolvedValue(draftFixture()), issue });
    await store.open(DRAFT_ID);
    const paid = { mode: 'cash' as const, receivedOn: '2026-11-22' };
    expect(await store.issue('F-2026-0148', paid)).toEqual({
      kind: 'number-changed',
      nextNumber: 'F-2026-0149',
    });
    expect(store.draft()?.nextNumberPreview).toBe('F-2026-0149');
    const outcome = await store.issue('F-2026-0149', paid);
    expect(issue).toHaveBeenLastCalledWith(DRAFT_ID, 'F-2026-0149', paid);
    expect(outcome.kind).toBe('issued');
    expect(store.draft()?.number).toBe('F-2026-0149');
  });

  it('réglages incomplets : le refus est rendu tel quel, le brouillon reste', async () => {
    const issue = vi.fn().mockRejectedValue(problem(422, 'BILLING_SETTINGS_INCOMPLETE'));
    const store = setup({ get: vi.fn().mockResolvedValue(draftFixture()), issue });
    await store.open(DRAFT_ID);
    const outcome = await store.issue('F-2026-0148');
    expect(outcome).toMatchObject({
      kind: 'refused',
      problem: { code: 'BILLING_SETTINGS_INCOMPLETE' },
    });
    expect(store.draft()?.status).toBe('draft');
  });

  it('envoi après émission : modèle « Envoi d’une facture » des réglages', async () => {
    const send = vi.fn().mockResolvedValue(undefined);
    const store = setup({ get: vi.fn().mockResolvedValue(draftFixture()), send });
    await store.open(DRAFT_ID);
    await store.loadSettings();
    expect(await store.send(DRAFT_ID, 'nour.k@example.test')).toBeNull();
    expect(send).toHaveBeenCalledWith(
      DRAFT_ID,
      'nour.k@example.test',
      'Votre facture {numéro}',
      'Bonjour,\n\nVoici la facture {numéro}.',
    );
  });

  it('suppression : 204 ou brouillon déjà supprimé (404) → null ; 409 rendu', async () => {
    const remove = vi
      .fn()
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(problem(404, 'INVOICE_NOT_FOUND'))
      .mockRejectedValueOnce(problem(409, 'INVOICE_ISSUED'));
    const store = setup({ get: vi.fn().mockResolvedValue(draftFixture()), remove });
    await store.open(DRAFT_ID);
    expect(await store.remove()).toBeNull();
    expect(await store.remove()).toBeNull();
    expect((await store.remove())?.code).toBe('INVOICE_ISSUED');
  });

  it('le patient du brouillon est lu (adresse de facturation, e-mail, tarif)', async () => {
    const patient = vi.fn().mockResolvedValue(patientFixture({ rate: 5500 }));
    const store = setup({ get: vi.fn().mockResolvedValue(draftFixture()), patient });
    await store.open(DRAFT_ID);
    await Promise.resolve();
    expect(patient).toHaveBeenCalledWith(PATIENT_ID);
    expect(store.patient()?.rate).toBe(5500);
  });
});
