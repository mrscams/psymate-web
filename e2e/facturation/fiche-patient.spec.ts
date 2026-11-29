import { APIRequestContext, expect, Page, Request, test } from '@playwright/test';

import { createAccount, signIn } from '../preferences/accounts';
import { API } from '../support/env';
import {
  axeBothThemes,
  closedSession,
  completeSettings,
  draft,
  euros,
  invoiceList,
  issue,
  ok,
  readInvoice,
  readPatientBilling,
  squash,
} from './billing-api';

// M15-21, fiche patient : tarif, adresse de facturation et lien vers les factures (fiche 38,
// « Points d'entrée » 1 ; maquette facturation/06, cadre « Fiche patient » ; G Q87) contre l'API
// réelle (contrat 0.17.0), jamais de mock du backend. Comptes, patients et factures jetables, créés
// par l'API dans chaque test ; les valeurs attendues sont lues dans ses réponses. axe-core en clair
// et en sombre.

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
});

interface BillingProfile {
  rate: number | null;
  addressLines: string | null;
  thirdPartyName: string | null;
  thirdPartyAddress: string | null;
}

const readProfile = (api: APIRequestContext, id: string) =>
  ok<BillingProfile>(api.get(`${API}/api/patients/${id}/billing-profile`));

const readPatient = (api: APIRequestContext, id: string) =>
  ok<{ followUp: Record<string, unknown> }>(api.get(`${API}/api/patients/${id}`));

async function createPatient(
  api: APIRequestContext,
  displayName: string,
  followUp: Record<string, unknown> = {},
): Promise<string> {
  return (
    await ok<{ id: string }>(api.post(`${API}/api/patients`, { data: { displayName, followUp } }))
  ).id;
}

/** La fiche d'un patient, ses champs de facturation visés par rôle et nom exact. */
function sheet(page: Page) {
  const suivi = page.locator('#section-suivi');
  return {
    rate: page.getByRole('textbox', { name: 'Tarif de la séance', exact: true }),
    address: page.getByRole('textbox', { name: 'Adresse de facturation', exact: true }),
    thirdParty: page.getByRole('textbox', { name: 'Destinataire tiers', exact: true }),
    thirdPartyAddress: page.getByRole('textbox', {
      name: 'Adresse du destinataire tiers',
      exact: true,
    }),
    rhythm: page.getByRole('combobox', { name: 'Rythme habituel', exact: true }),
    rateHint: page.locator('#field-billing-rate-hint'),
    legacy: page.locator('#field-billing-rate-legacy'),
    rateError: page.locator('#field-billing-rate-error'),
    line: suivi.locator('.billing-line'),
    balance: suivi.locator('.billing-line .balance'),
    invoices: suivi.getByRole('link', { name: 'Voir les factures', exact: true }),
    save: page.locator('pm-record-rail').getByRole('button', { name: /Enregistrer/ }),
  };
}

async function openSheet(page: Page, id: string, name: string): Promise<ReturnType<typeof sheet>> {
  await page.goto(`/fr/patients/${id}/fiche`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(`Fiche · ${name}`);
  const fields = sheet(page);
  // Le profil de facturation est lu à part : ses champs s'activent quand il est arrivé.
  await expect(fields.rate).toBeEnabled();
  await expect(fields.balance).toBeVisible();
  return fields;
}

/** Les écritures envoyées pendant `action` (méthode, chemin, corps). */
async function writesDuring(page: Page, action: () => Promise<void>) {
  const writes: Request[] = [];
  const listen = (request: Request) => {
    if (request.url().includes('/api/patients/') && request.method() !== 'GET')
      writes.push(request);
  };
  page.on('request', listen);
  await action();
  page.off('request', listen);
  return writes.map((r) => ({
    method: r.method(),
    path: new URL(r.url()).pathname,
    body: r.postDataJSON() as unknown,
  }));
}

test('M15-21 fiche 38 : tarif saisi en euros, envoyé en centimes avec l’adresse et le tiers (PUT des quatre champs, sans PATCH) ; rouverte, la fiche montre le tarif ; axe-core clair et sombre', async ({
  page,
  request,
}) => {
  test.setTimeout(150_000);
  const account = await createAccount(request, 'm15-21.tarif', 'psychologist');
  await completeSettings(request);
  const id = await createPatient(request, 'Hélène R.');
  await signIn(page, account);
  const fiche = await openSheet(page, id, 'Hélène R.');

  // Rien d'enregistré : champs vides ; l'aide donne le prix de la prestation par défaut, servi par
  // l'API (tarif commun, origine « service ») ; rien à régler.
  const before = await readPatientBilling(request, id);
  expect(before.rateSource).toBe('service');
  await expect(fiche.rate).toHaveValue('');
  await expect(fiche.rate).toHaveAttribute('dir', 'ltr');
  expect(squash(await fiche.rateHint.textContent())).toBe(
    `Vide : le tarif de la prestation par défaut s'applique (${euros(before.rate!)}).`,
  );
  await expect(fiche.address).toHaveValue('');
  await expect(fiche.address).toHaveAttribute('dir', 'auto');
  await expect(fiche.thirdParty).toHaveAttribute('dir', 'auto');
  await expect(fiche.balance).toHaveText('Rien à régler');
  await axeBothThemes(page);

  await fiche.rate.fill('75,5');
  await fiche.address.fill('14 rue Saint-Maur\n75011 Paris');
  await fiche.thirdParty.fill('Mutuelle Saint-Maur');
  await fiche.thirdPartyAddress.fill('3 place de la République\n75003 Paris');
  await expect(page.locator('pm-record-rail .note')).toHaveText(
    '4 champs modifiés · chaque enregistrement crée une version horodatée.',
  );
  const writes = await writesDuring(page, async () => {
    const put = page.waitForResponse(
      (r) =>
        r.url().endsWith(`/api/patients/${id}/billing-profile`) && r.request().method() === 'PUT',
    );
    await fiche.save.click();
    expect((await put).status()).toBe(200);
    await expect(
      page.locator('pm-toast-outlet .toast').getByText('Fiche enregistrée'),
    ).toBeVisible();
  });
  // Un seul appel : le PUT, avec les quatre champs ; ni PATCH de la fiche ni followUp.fee.
  expect(writes).toEqual([
    {
      method: 'PUT',
      path: `/api/patients/${id}/billing-profile`,
      body: {
        rate: 7550,
        addressLines: '14 rue Saint-Maur\n75011 Paris',
        thirdPartyName: 'Mutuelle Saint-Maur',
        thirdPartyAddress: '3 place de la République\n75003 Paris',
      },
    },
  ]);
  await expect.poll(async () => (await readProfile(request, id)).rate).toBe(7550);
  // Relecture après écriture : le tarif commun vient maintenant du patient.
  await expect.poll(async () => (await readPatientBilling(request, id)).rateSource).toBe('patient');
  await expect(fiche.rateHint).toHaveText(
    "Vide : le tarif de la prestation par défaut s'applique.",
  );

  // Fiche rouverte : le tarif, l'adresse et le tiers relus de l'API.
  await page.reload();
  const reopened = await openSheet(page, id, 'Hélène R.');
  await expect(reopened.rate).toHaveValue('75,50');
  await expect(reopened.address).toHaveValue('14 rue Saint-Maur\n75011 Paris');
  await expect(reopened.thirdParty).toHaveValue('Mutuelle Saint-Maur');
  await expect(reopened.thirdPartyAddress).toHaveValue('3 place de la République\n75003 Paris');
  await expect(page.locator('pm-record-rail .note')).toHaveText(
    'Chaque enregistrement crée une version horodatée.',
  );

  // Vider le tarif : rate null, le tarif de la prestation par défaut s'applique de nouveau.
  await reopened.rate.fill('');
  const cleared = page.waitForResponse(
    (r) =>
      r.url().endsWith(`/api/patients/${id}/billing-profile`) && r.request().method() === 'PUT',
  );
  await reopened.save.click();
  expect((await cleared).request().postDataJSON()).toEqual({
    rate: null,
    addressLines: '14 rue Saint-Maur\n75011 Paris',
    thirdPartyName: 'Mutuelle Saint-Maur',
    thirdPartyAddress: '3 place de la République\n75003 Paris',
  });
  await expect.poll(async () => (await readProfile(request, id)).rate).toBeNull();
  await expect.poll(async () => (await readPatientBilling(request, id)).rateSource).toBe('service');
});

test('M15-21 fiche 38 : ligne « Facturation » (reste dû de l’API) et « Voir les factures » → liste filtrée sur le patient ; axe-core', async ({
  page,
  request,
}) => {
  test.setTimeout(150_000);
  const account = await createAccount(request, 'm15-21.lien', 'psychologist');
  await completeSettings(request);
  const id = await createPatient(request, 'Lou F.');
  const due = await issue(request, await draft(request, id));
  await signIn(page, account);
  const fiche = await openSheet(page, id, 'Lou F.');

  // Le reste dû est celui de GET /api/patients/{id}/billing, formaté, sans calcul.
  const billing = await readPatientBilling(request, id);
  expect(billing.balanceDue).toBe(due.balanceDue);
  expect(squash(await fiche.balance.textContent())).toBe(`Reste dû : ${euros(billing.balanceDue)}`);
  await expect(fiche.line).toContainText('Facturation');
  await expect(fiche.invoices).toHaveAttribute('href', `/fr/facturation?patient=${id}`);
  await axeBothThemes(page);

  // Le lien ouvre la liste du module filtrée : puce « Patient : … », carte, tableau sans Patient.
  await fiche.invoices.click();
  await expect(page).toHaveURL(new RegExp(`/fr/facturation\\?patient=${id}$`));
  const list = invoiceList(page);
  await expect(list.chip).toHaveText('Patient : Lou F.');
  await expect(page.getByRole('region', { name: 'Lou F.' })).toBeVisible();
  await expect(list.table.getByRole('columnheader', { name: 'Patient' })).toHaveCount(0);
  await expect(list.links).toHaveText([due.number!]);
});

test('M15-21 fiche 38 : modifier le tarif change le tarif des prochaines séances ; une facture émise ne change pas', async ({
  page,
  request,
}) => {
  test.setTimeout(150_000);
  const account = await createAccount(request, 'm15-21.prochaines', 'psychologist');
  await completeSettings(request);
  const id = await createPatient(request, 'Samir B.');
  const issued = await issue(request, await draft(request, id));
  await signIn(page, account);
  const fiche = await openSheet(page, id, 'Samir B.');

  await fiche.rate.fill('80');
  const put = page.waitForResponse(
    (r) =>
      r.url().endsWith(`/api/patients/${id}/billing-profile`) && r.request().method() === 'PUT',
  );
  await fiche.save.click();
  const saved = await put;
  expect(saved.status()).toBe(200);
  expect(saved.request().postDataJSON()).toMatchObject({ rate: 8000 });

  // Une séance close après le changement est proposée au tarif du patient (Q87).
  await closedSession(request, id, 'Compte rendu qui ne sort jamais du dossier.');
  await expect
    .poll(
      async () => {
        const dto = await ok<{ groups: { patient: { id: string }; rate: number | null }[] }>(
          request.get(`${API}/api/billing/billable-sessions?patientId=${id}`),
        );
        return dto.groups.find((group) => group.patient.id === id)?.rate ?? null;
      },
      { timeout: 20_000 },
    )
    .toBe(8000);
  // La facture émise avant garde son montant.
  const after = await readInvoice(request, issued.id);
  expect(after.total).toBe(issued.total);
  expect(after.lines.map((line) => line.unitPrice)).toEqual([6000]);
});

test('M15-21 : un refus du profil (422 sur le tarif) ne perd pas le reste de la fiche et s’affiche sous le champ ; axe-core', async ({
  page,
  request,
}) => {
  test.setTimeout(150_000);
  const account = await createAccount(request, 'm15-21.refus', 'psychologist');
  const id = await createPatient(request, 'Nour K.', { rhythm: 'weekly' });
  await signIn(page, account);
  const fiche = await openSheet(page, id, 'Nour K.');

  // Forme acceptée par le client (montant lisible et positif), refusée par le serveur : au-delà
  // d'un entier 32 bits de centimes (OUT_OF_RANGE).
  await fiche.rhythm.selectOption('monthly');
  await fiche.rate.fill('99999999');
  const patch = page.waitForResponse(
    (r) => r.url().endsWith(`/api/patients/${id}`) && r.request().method() === 'PATCH',
  );
  const put = page.waitForResponse(
    (r) =>
      r.url().endsWith(`/api/patients/${id}/billing-profile`) && r.request().method() === 'PUT',
  );
  await fiche.save.click();
  const patched = await patch;
  expect(patched.status()).toBe(200);
  expect(patched.request().postDataJSON()).toEqual({ followUp: { rhythm: 'monthly' } });
  const refused = await put;
  expect(refused.status()).toBe(422);

  // L'erreur est sous le tarif (et dans le résumé en tête) ; la saisie et le reste sont gardés.
  await expect(fiche.rateError).toBeVisible();
  // Réponse du PUT refusé reçue et traitée : aucun toast « Fiche enregistrée ».
  await expect(page.locator('pm-toast-outlet .toast').getByText('Fiche enregistrée')).toHaveCount(
    0,
  );
  await expect(fiche.rate).toHaveAttribute('aria-invalid', 'true');
  await expect(fiche.rate).toHaveValue('99999999');
  await expect(fiche.rhythm).toHaveValue('monthly');
  await expect(
    page.locator('pm-form-errors').getByRole('link', { name: 'Tarif de la séance', exact: true }),
  ).toBeVisible();
  await axeBothThemes(page);

  // La fiche, elle, est enregistrée ; le profil n'a pas bougé.
  expect((await readPatient(request, id)).followUp['rhythm']).toBe('monthly');
  expect((await readProfile(request, id)).rate).toBeNull();
  await page.reload();
  const reopened = await openSheet(page, id, 'Nour K.');
  await expect(reopened.rhythm).toHaveValue('monthly');
  await expect(reopened.rate).toHaveValue('');
});

test('M15-21 : l’ancien tarif en texte libre (followUp.fee) s’affiche en aide sans tarif enregistré ; il n’est ni envoyé ni modifié', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);
  const account = await createAccount(request, 'm15-21.ancien', 'psychologist');
  const id = await createPatient(request, 'Camille B.', { fee: '70 € la séance' });
  await signIn(page, account);
  const fiche = await openSheet(page, id, 'Camille B.');

  await expect(fiche.legacy).toHaveText('Ancienne valeur : 70 € la séance');
  await expect(fiche.rate).toHaveAccessibleDescription(/Ancienne valeur : 70 € la séance/);
  // L'ancien champ texte « Tarif » n'existe plus.
  await expect(page.locator('#field-followUp-fee')).toHaveCount(0);

  await fiche.rate.fill('70');
  await fiche.rhythm.selectOption('weekly');
  const patch = page.waitForResponse(
    (r) => r.url().endsWith(`/api/patients/${id}`) && r.request().method() === 'PATCH',
  );
  const put = page.waitForResponse(
    (r) =>
      r.url().endsWith(`/api/patients/${id}/billing-profile`) && r.request().method() === 'PUT',
  );
  await fiche.save.click();
  expect((await patch).request().postDataJSON()).toEqual({ followUp: { rhythm: 'weekly' } });
  expect((await put).request().postDataJSON()).toMatchObject({ rate: 7000 });

  // Tarif enregistré : plus d'aide « Ancienne valeur » ; le texte libre reste tel quel dans l'API.
  await expect(fiche.legacy).toHaveCount(0);
  await expect(fiche.rate).toHaveValue('70,00');
  expect((await readPatient(request, id)).followUp['fee']).toBe('70 € la séance');
});
