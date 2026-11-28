import { TestBed } from '@angular/core/testing';

import { BillingSummaryApi } from './billing-summary.api';
import { BillingSummaryStore } from './billing-summary.store';
import { patientBillingFixture, summaryFixture } from './invoices.fixtures';

const UUID = '7c1e0000-0000-4000-8000-000000000001';
const problem = (status: number, code: string) => ({ status, code });

function setup(api: Partial<BillingSummaryApi>) {
  TestBed.configureTestingModule({
    providers: [BillingSummaryStore, { provide: BillingSummaryApi, useValue: api }],
  });
  return TestBed.inject(BillingSummaryStore);
}

describe('BillingSummaryStore', () => {
  it('loadSummary : chargement, puis les chiffres tels quels et le compteur de « À facturer »', async () => {
    const store = setup({ summary: vi.fn().mockResolvedValue(summaryFixture()) });
    expect(store.billableCount()).toBeNull();
    const pending = store.loadSummary();
    expect(store.summary().status).toBe('loading');
    await pending;
    expect(store.summary().data).toEqual(summaryFixture());
    expect(store.billableCount()).toBe(7);
  });

  it('loadSummary en erreur : le bandeau seul est en erreur', async () => {
    const store = setup({ summary: vi.fn().mockRejectedValue(problem(500, 'INTERNAL_ERROR')) });
    await store.loadSummary();
    expect(store.summary().status).toBe('error');
    expect(store.patient().status).toBe('idle');
  });

  it('loadPatient : la carte ; 404 rendu à la page (patient inconnu)', async () => {
    const patient = vi
      .fn()
      .mockResolvedValueOnce(patientBillingFixture())
      .mockRejectedValueOnce(problem(404, 'PATIENT_NOT_FOUND'));
    const store = setup({ patient });
    expect(await store.loadPatient(UUID)).toBeNull();
    expect(store.card()?.patient.displayName).toBe('Marie D.');
    expect(await store.loadPatient('autre')).toEqual(problem(404, 'PATIENT_NOT_FOUND'));
    expect(store.patient().status).toBe('error');
    // La carte d'un autre patient n'est pas gardée.
    expect(store.card()).toBeNull();
  });

  it('clearPatient : plus de carte ; une réponse tardive est ignorée', async () => {
    let resolve: (value: unknown) => void = () => undefined;
    const store = setup({ patient: vi.fn().mockReturnValue(new Promise((r) => (resolve = r))) });
    const pending = store.loadPatient(UUID);
    store.clearPatient();
    resolve(patientBillingFixture());
    await pending;
    expect(store.patient().status).toBe('idle');
    expect(store.patientId()).toBeNull();
  });

  it('refresh : après une écriture, bandeau et carte sont relus', async () => {
    const summary = vi.fn().mockResolvedValue(summaryFixture());
    const patient = vi.fn().mockResolvedValue(patientBillingFixture());
    const store = setup({ summary, patient });
    await store.loadPatient(UUID);
    await store.refresh();
    expect(summary).toHaveBeenCalledTimes(1);
    expect(patient).toHaveBeenCalledTimes(2);
  });
});
