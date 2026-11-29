import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { provideApiClient } from '../../../core/auth';
import { PatientApi } from './patient.api';

// M15-21 : le client généré n'est importé que par patient.api.ts ; on observe ici les requêtes HTTP
// réelles du profil de facturation et de la facturation du patient (contrat 0.17.0).
function setup() {
  TestBed.configureTestingModule({
    providers: [provideHttpClient(), provideHttpClientTesting(), provideApiClient()],
  });
  return { api: TestBed.inject(PatientApi), http: TestBed.inject(HttpTestingController) };
}

describe('PatientApi · facturation (M15-21)', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('GET billing-profile : champs absents ou null → null ; tarif en centimes tel quel', async () => {
    const { api, http } = setup();
    const empty = api.billingProfile('p-1');
    http
      .expectOne({ method: 'GET', url: '/api/patients/p-1/billing-profile' })
      .flush({ rate: null, addressLines: null, thirdPartyName: null, thirdPartyAddress: null });
    expect(await empty).toEqual({
      rate: null,
      addressLines: null,
      thirdPartyName: null,
      thirdPartyAddress: null,
    });

    const filled = api.billingProfile('p-1');
    http
      .expectOne('/api/patients/p-1/billing-profile')
      .flush({ rate: 5500, addressLines: '14 rue Saint-Maur\n75011 Paris', thirdPartyName: 'CE' });
    expect(await filled).toEqual({
      rate: 5500,
      addressLines: '14 rue Saint-Maur\n75011 Paris',
      thirdPartyName: 'CE',
      thirdPartyAddress: null,
    });
  });

  it('PUT billing-profile : les quatre champs toujours envoyés, null compris ; jamais followUp.fee', async () => {
    const { api, http } = setup();
    const pending = api.saveBillingProfile('p-1', {
      rate: 7000,
      addressLines: null,
      thirdPartyName: null,
      thirdPartyAddress: null,
    });
    const req = http.expectOne({ method: 'PUT', url: '/api/patients/p-1/billing-profile' });
    expect(req.request.body).toEqual({
      rate: 7000,
      addressLines: null,
      thirdPartyName: null,
      thirdPartyAddress: null,
    });
    expect(Object.keys(req.request.body)).toHaveLength(4);
    req.flush({ rate: 7000 });
    expect((await pending).rate).toBe(7000);
  });

  it('GET billing : reste dû et tarif commun en centimes ; rateSource inconnue → none', async () => {
    const { api, http } = setup();
    const pending = api.billing('p-1');
    http.expectOne({ method: 'GET', url: '/api/patients/p-1/billing' }).flush({
      patient: { id: 'p-1', displayName: 'Marie D.', archived: false },
      balanceDue: 6000,
      dueInvoiceCount: 1,
      nextDueOn: '2026-12-01',
      billableCount: 2,
      rate: 6000,
      rateSource: 'service',
      recipient: { name: 'Marie Dupont', addressLines: null },
    });
    expect(await pending).toEqual({
      balanceDue: 6000,
      dueInvoiceCount: 1,
      rate: 6000,
      rateSource: 'service',
    });

    const odd = api.billing('p-1');
    http.expectOne('/api/patients/p-1/billing').flush({ rateSource: 'session' });
    expect(await odd).toEqual({
      balanceDue: 0,
      dueInvoiceCount: 0,
      rate: null,
      rateSource: 'none',
    });
  });
});
