import { APIRequestContext, expect, Page, Request, test } from '@playwright/test';

import { createAccount, signIn } from '../preferences/accounts';
import { API } from '../support/env';
import {
  axeBothThemes,
  billableIds,
  completeSettings,
  createPatient,
  euros,
  listInvoices,
  ok,
  parisDay,
  readInvoice,
  squash,
} from './billing-api';

// M15-22, clôture de séance : deux cases de facturation (fiche 38, Points d'entrée 2 ; maquette
// facturation/06) contre l'API réelle (contrat 0.17.0), jamais de mock du backend. Chaque test
// crée son compte jetable, ses réglages, son patient et sa séance ouverte par l'API (la session du
// compte est portée par le contexte `request`) ; la clôture se fait à l'écran. Les numéros de
// facture et les montants sont lus dans l'API, jamais supposés (base partagée entre specs). La
// séance close arrive dans « À facturer » en asynchrone (écouteur de l'API) : `expect.poll`.
// axe-core en clair et en sombre, panneau ouvert.

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
});

/** Séance ouverte du patient (démarrée maintenant par l'API) ; rend son identifiant. */
async function openSession(api: APIRequestContext, patientId: string): Promise<string> {
  const started = await ok<{ id: string }>(
    api.post(`${API}/api/patients/${patientId}/sessions/start`, {
      data: { modality: 'in_person' },
    }),
  );
  return started.id;
}

/** Séances écartées (« ne pas facturer ») des 90 derniers jours. */
async function dismissedIds(api: APIRequestContext): Promise<string[]> {
  const dto = await ok<{ sessions: { sessionEntryId: string }[] }>(
    api.get(`${API}/api/billing/billable-sessions/dismissed`),
  );
  return dto.sessions.map((session) => session.sessionEntryId);
}

/** Écritures (POST, PUT, PATCH, DELETE) vers l'API parties depuis l'appel. */
function watchWrites(page: Page): string[] {
  const writes: string[] = [];
  page.on('request', (req: Request) => {
    const url = new URL(req.url());
    if (url.pathname.startsWith('/api/') && req.method() !== 'GET') {
      writes.push(`${req.method()} ${url.pathname}`);
    }
  });
  return writes;
}

/** Le dossier sur l'onglet Séance, puis le panneau de clôture ouvert par la barre de séance. */
async function openClosePanel(page: Page, patientId: string) {
  await page.goto(`/fr/patients/${patientId}`);
  await expect(page).toHaveURL(new RegExp(`/fr/patients/${patientId}/session$`));
  await page.locator('pm-session-bar').getByRole('button', { name: 'Clôturer la séance' }).click();
  const panel = page.getByRole('dialog', { name: 'Clôturer la séance' });
  await expect(panel).toBeVisible();
  const billing = panel.getByRole('group', { name: 'Facturation' });
  const billable = billing.getByRole('checkbox', { name: 'Ajouter à « À facturer »' });
  const paid = billing.getByRole('checkbox', { name: 'Réglée en séance' });
  // Le tarif est lu à l'ouverture : la case n'apparaît qu'une fois la lecture faite.
  await expect(billable).toBeVisible();
  return {
    panel,
    billing,
    billable,
    paid,
    modes: billing.getByRole('radiogroup', { name: 'Mode de paiement' }),
    submit: panel.getByRole('button', { name: 'Clôturer la séance', exact: true }),
    toasts: page.locator('pm-toast-outlet'),
  };
}

const closeResponse = (page: Page) =>
  page.waitForResponse(
    (r) => r.request().method() === 'POST' && /\/api\/sessions\/[^/]+\/close$/.test(r.url()),
  );

test('M15-22 fiche 38 clôture, cas 1 : cases par défaut (« Ajouter à « À facturer » » cochée, prestation et tarif de l’API) ; la clôture reste un seul appel et la séance apparaît dans « À facturer » ; axe-core clair et sombre', async ({
  page,
  request,
}) => {
  test.setTimeout(150_000);
  const account = await createAccount(request, 'm15-22.defaut', 'psychologist');
  await completeSettings(request);
  const patient = await createPatient(request, 'Marie Dupré');
  const session = await openSession(request, patient);
  await signIn(page, account);

  const view = await openClosePanel(page, patient);
  // Prestation par défaut et tarif : ceux de l'API (centimes), jamais recalculés.
  const services = await ok<{ services: { label: string; price: number; isDefault: boolean }[] }>(
    request.get(`${API}/api/me/billing-services`),
  );
  const service = services.services.find((s) => s.isDefault)!;
  await expect(view.billable).toBeChecked();
  await expect(view.paid).not.toBeChecked();
  expect(squash(await view.billing.locator('#close-billable-desc').textContent())).toBe(
    `${service.label} · ${euros(service.price)}`,
  );
  await expect(view.paid).toHaveAccessibleDescription('Crée la facture acquittée tout de suite');
  await expect(view.modes).toHaveCount(0);
  await axeBothThemes(page);

  // Seules comptent les écritures parties après l'ouverture du panneau.
  const writes = watchWrites(page);
  const closed = closeResponse(page);
  await view.submit.click();
  const response = await closed;
  expect(response.status()).toBe(200);
  expect(response.request().postDataJSON()).toEqual({ durationMin: expect.any(Number) });
  await expect(view.panel).toBeHidden();
  await expect(view.toasts).toContainText('Séance clôturée');
  await expect.poll(() => billableIds(request, patient), { timeout: 15_000 }).toEqual([session]);
  expect(writes).toEqual([`POST /api/sessions/${session}/close`]);
  expect(await listInvoices(request, `patientId=${patient}`)).toEqual([]);
});

test('M15-22 fiche 38 clôture, cas 2 : « Ajouter à « À facturer » » décochée : la séance est écartée (dismiss) après la clôture et n’est pas dans « À facturer »', async ({
  page,
  request,
}) => {
  test.setTimeout(150_000);
  const account = await createAccount(request, 'm15-22.ecartee', 'psychologist');
  await completeSettings(request);
  const patient = await createPatient(request, 'Paul Renaud');
  const session = await openSession(request, patient);
  await signIn(page, account);

  const view = await openClosePanel(page, patient);
  await view.billable.uncheck();
  // Une séance qu'on ne facture pas n'est pas réglée en séance.
  await expect(view.paid).toBeDisabled();
  await expect(view.paid).toBeVisible();
  await axeBothThemes(page);

  const writes = watchWrites(page);
  const dismissed = page.waitForResponse(
    (r) =>
      r.request().method() === 'POST' &&
      r.url().endsWith(`/api/billing/billable-sessions/${session}/dismiss`),
  );
  const closed = closeResponse(page);
  await view.submit.click();
  expect((await closed).status()).toBe(200);
  expect((await dismissed).status()).toBe(204);
  await expect(view.panel).toBeHidden();
  await expect(view.toasts).toContainText('Séance clôturée');
  await expect(view.toasts).not.toContainText('la facturation n');
  expect(writes).toEqual([
    `POST /api/sessions/${session}/close`,
    `POST /api/billing/billable-sessions/${session}/dismiss`,
  ]);
  await expect.poll(() => dismissedIds(request)).toContain(session);
  expect(await billableIds(request, patient)).toEqual([]);
});

test('M15-22 fiche 38 clôture, cas 3 : « Réglée en séance » et « Chèque » : une facture acquittée existe pour cette séance et un paiement est au journal ; axe-core panneau ouvert, mode révélé', async ({
  page,
  request,
}) => {
  test.setTimeout(150_000);
  const account = await createAccount(request, 'm15-22.reglee', 'psychologist');
  await completeSettings(request);
  const patient = await createPatient(request, 'Hélène Roussel');
  const session = await openSession(request, patient);
  await signIn(page, account);

  const view = await openClosePanel(page, patient);
  await view.paid.check();
  // Révéler le mode ne déplace pas le focus ; la première case reste cochée.
  await expect(view.paid).toBeFocused();
  await expect(view.billable).toBeChecked();
  await expect(view.modes).toBeVisible();
  // Modes acceptés des réglages par défaut (virement, chèque, espèces) plus « Autre ».
  await expect(view.modes.getByRole('radio')).toHaveCount(4);
  await expect(view.modes.getByRole('radio', { name: 'Autre' })).toBeVisible();
  // Espèces choisi d'emblée quand il est accepté (maquette facturation/06).
  await expect(view.modes.getByRole('radio', { name: 'Espèces' })).toBeChecked();
  await axeBothThemes(page);
  await view.modes.getByRole('radio', { name: 'Chèque' }).check();

  const closed = closeResponse(page);
  const issued = page.waitForResponse(
    (r) => r.request().method() === 'POST' && /\/api\/invoices\/[^/]+\/issue$/.test(r.url()),
  );
  await view.submit.click();
  expect((await closed).status()).toBe(200);
  const issue = await issued;
  expect(issue.status()).toBe(200);
  const body = issue.request().postDataJSON();
  expect(body.alreadyPaid).toEqual({ mode: 'cheque', receivedOn: parisDay() });
  await expect(view.panel).toBeHidden();
  await expect(view.toasts).not.toContainText('la facturation n');

  // La facture acquittée de cette séance, lue dans l'API (numéro jamais supposé).
  const invoices = await listInvoices(request, `patientId=${patient}`);
  expect(invoices).toHaveLength(1);
  expect(invoices[0].status).toBe('paid');
  expect(invoices[0].balanceDue).toBe(0);
  const invoice = await readInvoice(request, invoices[0].id);
  expect(invoice.number).toBe(body.expectedNumber);
  expect(invoice.lines.map((line) => line.sessionEntryId)).toEqual([session]);
  expect(invoice.payments).toHaveLength(1);
  expect(invoice.payments[0]).toMatchObject({ mode: 'cheque', amount: invoice.total });
  // Le paiement est au journal du jour.
  const journal = await ok<{ items: { invoiceNumber: string; mode: string; amount: number }[] }>(
    request.get(`${API}/api/payments?from=${parisDay()}&to=${parisDay()}`),
  );
  expect(journal.items).toContainEqual(
    expect.objectContaining({
      invoiceNumber: invoice.number,
      mode: 'cheque',
      amount: invoice.total,
    }),
  );
  // Facturée : la séance n'est plus dans « À facturer ».
  expect(await billableIds(request, patient)).toEqual([]);
});
