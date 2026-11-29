import { expect, Page, test } from '@playwright/test';

import { createAccount, signIn } from '../preferences/accounts';
import { API } from '../support/env';
import {
  axeBothThemes,
  billableIds,
  closedSession,
  completeSettings,
  createPatient,
  draft,
  draftFromSessions,
  euros,
  invoiceEditor,
  ok,
  parisDay,
  readInvoice,
  siret,
  squash,
} from './billing-api';

// M15-17, éditeur d'une facture (fiche 35, maquette facturation/03) contre l'API réelle (contrat
// 0.17.0), jamais de mock du backend. Chaque test crée son compte jetable, ses réglages, ses
// patients, ses séances et ses brouillons par l'API (la session du compte est portée par le
// contexte `request`) ; rien n'est écrit dans un compte du seed. Les montants attendus sont lus
// dans l'API, jamais recalculés : l'écran ne fait qu'afficher. Une écriture automatique se vérifie
// par `expect.poll` sur l'API. axe-core en clair et en sombre.

/** Compte rendu de séance : ne doit jamais paraître sur la feuille (fiche 35, critère 10). */
const CLINICAL = 'Compte rendu confidentiel : anxiété au travail';

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
});

async function openDraft(page: Page, id: string): Promise<ReturnType<typeof invoiceEditor>> {
  await page.goto(`/fr/facturation/brouillons/${id}`);
  const editor = invoiceEditor(page);
  await expect(editor.patient).toBeVisible();
  await expect(editor.saved).toContainText('Enregistré à');
  return editor;
}

test('M15-17 fiche 35 : /facturation/nouvelle n’envoie aucun POST avant le choix du patient ; le choisir crée le brouillon et l’URL devient la sienne ; axe-core clair et sombre', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);
  const account = await createAccount(request, 'm15-17.nouvelle', 'psychologist');
  await completeSettings(request);
  await createPatient(request, 'Nour Khalil');
  await signIn(page, account);

  const posts: string[] = [];
  page.on('request', (req) => {
    if (req.method() === 'POST' && /\/api\/invoices$/.test(new URL(req.url()).pathname)) {
      posts.push(req.url());
    }
  });
  await page.goto('/fr/facturation/nouvelle');
  const editor = invoiceEditor(page);
  await expect(editor.patient).toBeVisible();
  // Éditeur vide (maquette 03, cadre 8) : pas de statut, Supprimer et Aperçu PDF inactifs.
  await expect(editor.button('Supprimer le brouillon')).toHaveAttribute('aria-disabled', 'true');
  await expect(editor.button('Aperçu PDF')).toHaveAttribute('aria-disabled', 'true');
  await expect(editor.root.getByRole('button', { name: 'Ajouter une séance' })).toHaveAttribute(
    'aria-disabled',
    'true',
  );
  await expect(editor.sheet).toContainText("N° attribué à l'émission");
  await axeBothThemes(page);

  // « Émettre la facture » sans patient : le message sous le champ, rien n'est envoyé.
  await editor.button('Émettre la facture').click();
  await expect(editor.root.locator('#pm-ed-patient-error')).toHaveText(
    'Choisissez le patient à qui adresser la facture.',
  );
  // Une ligne libre saisie avant le choix part avec la création.
  await editor.root.getByRole('button', { name: 'Ligne libre' }).click();
  await editor.label(1).fill('Bilan psychologique');
  await editor.price(1).fill('150');
  await editor.price(1).press('Tab');
  expect(posts).toHaveLength(0);

  await editor.patient.fill('Nour');
  await editor.root.getByRole('option', { name: 'Nour Khalil' }).click();
  await expect(page).toHaveURL(/\/fr\/facturation\/brouillons\/[0-9a-f-]{36}$/);
  expect(posts).toHaveLength(1);
  const id = page.url().split('/').pop()!;
  const created = await readInvoice(request, id);
  expect(created.status).toBe('draft');
  expect(created.lines.map((line) => [line.label, line.unitPrice])).toEqual([
    ['Bilan psychologique', 15000],
  ]);
  await expect
    .poll(async () => squash(await editor.total.textContent()))
    .toBe(euros(created.total));
  await expect(editor.saved).toContainText('Enregistré à');
});

test('M15-17 fiche 35 : ?patient= préremplit le patient sans aucun POST ; « Ajouter une séance » crée le brouillon, l’URL devient la sienne, la séance est ajoutée', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);
  const account = await createAccount(request, 'm15-17.prerempli', 'psychologist');
  await completeSettings(request);
  const patient = await createPatient(request, 'Camille Roy');
  const session = await closedSession(request, patient, CLINICAL);
  await signIn(page, account);

  const posts: string[] = [];
  page.on('request', (req) => {
    if (req.method() === 'POST' && /\/api\/invoices$/.test(new URL(req.url()).pathname)) {
      posts.push(req.url());
    }
  });
  await page.goto(`/fr/facturation/nouvelle?patient=${patient}`);
  const editor = invoiceEditor(page);
  await expect(editor.patient).toHaveValue('Camille Roy');
  await expect(page).toHaveURL(new RegExp(`/fr/facturation/nouvelle\\?patient=${patient}$`));
  expect(posts).toHaveLength(0);
  await expect.poll(() => billableIds(request, patient)).toEqual([session]);

  await editor.root.getByRole('button', { name: 'Ajouter une séance' }).click();
  await expect(page).toHaveURL(/\/fr\/facturation\/brouillons\/[0-9a-f-]{36}$/);
  expect(posts).toHaveLength(1);
  const list = editor.root.getByRole('dialog', { name: 'Séances non facturées de Camille Roy' });
  await list.locator('.pick').first().click();
  await expect(editor.lines).toHaveCount(1);
  const id = page.url().split('/').pop()!;
  await expect
    .poll(async () => (await readInvoice(request, id)).lines.map((line) => line.sessionEntryId))
    .toEqual([session]);
  await axeBothThemes(page);
});

test('M15-17 fiche 35 : ouvert depuis « À facturer », une ligne par séance au tarif de l’API ; prix modifié → montant, total et feuille de l’API ; feuille claire en sombre, rien du dossier', async ({
  page,
  request,
}) => {
  test.setTimeout(150_000);
  const account = await createAccount(request, 'm15-17.lignes', 'psychologist');
  await completeSettings(request);
  const patient = await createPatient(request, 'Léa Martin');
  const first = await closedSession(request, patient, CLINICAL);
  const second = await closedSession(request, patient, CLINICAL);
  const created = await draftFromSessions(request, patient, [first, second]);
  await signIn(page, account);

  const editor = await openDraft(page, created.id);
  await expect(editor.patient).toHaveValue('Léa Martin');
  await expect(editor.lines).toHaveCount(2);
  for (const [index, line] of created.lines.entries()) {
    // Une ligne par séance, datée (jour de la séance, JJ/MM/AAAA).
    const [year, month, day] = line.occurredOn!.split('-');
    await expect(editor.lines.nth(index).locator('.ro')).toHaveText(`${day}/${month}/${year}`);
    await expect(editor.label(index + 1)).toHaveValue(line.label);
    expect(squash(await editor.amount(index + 1).textContent())).toBe(euros(line.amount));
  }
  expect(created.lines.every((line) => line.sessionEntryId)).toBe(true);
  expect(squash(await editor.total.textContent())).toBe(euros(created.total));

  // Critère 3 : prix modifié, enregistré à la sortie du champ ; l'écran affiche ce que l'API relit.
  await editor.price(1).fill('45,50');
  await editor.price(1).press('Tab');
  await expect
    .poll(async () => (await readInvoice(request, created.id)).lines[0]?.unitPrice)
    .toBe(4550);
  const saved = await readInvoice(request, created.id);
  await expect
    .poll(async () => squash(await editor.amount(1).textContent()))
    .toBe(euros(saved.lines[0].amount));
  await expect.poll(async () => squash(await editor.total.textContent())).toBe(euros(saved.total));
  await expect
    .poll(async () => squash(await editor.sheetTotal.textContent()))
    .toBe(euros(saved.total));

  // Critère 10 : la feuille reste claire en thème sombre et ne montre rien du dossier.
  await expect(editor.sheet).toHaveAttribute('lang', 'fr');
  await expect(editor.sheet).toHaveAttribute('dir', 'ltr');
  await expect(editor.sheet).not.toContainText(CLINICAL);
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
  const background = await editor.sheet.evaluate((node) => getComputedStyle(node).backgroundColor);
  expect(background).toBe('rgb(255, 255, 255)');
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'light'));
  await axeBothThemes(page);
});

test('M15-17 fiche 35 : retirer une ligne de séance la rend à « À facturer » ; « Ajouter une séance » la reprend ; supprimer le brouillon demande confirmation et rend les séances', async ({
  page,
  request,
}) => {
  test.setTimeout(150_000);
  const account = await createAccount(request, 'm15-17.retrait', 'psychologist');
  await completeSettings(request);
  const patient = await createPatient(request, 'Hélène Roussel');
  const first = await closedSession(request, patient, CLINICAL);
  const second = await closedSession(request, patient, CLINICAL);
  const created = await draftFromSessions(request, patient, [first, second]);
  expect(await billableIds(request, patient)).toEqual([]);
  await signIn(page, account);

  const editor = await openDraft(page, created.id);
  const removed = created.lines[1].sessionEntryId!;
  await editor.remove(2).click();
  await expect(editor.lines).toHaveCount(1);
  await expect.poll(() => billableIds(request, patient)).toEqual([removed]);

  // « Ajouter une séance » : les séances non facturées de ce patient ; un choix ajoute la ligne.
  await editor.root.getByRole('button', { name: 'Ajouter une séance' }).click();
  const list = editor.root.getByRole('dialog', { name: 'Séances non facturées de Hélène Roussel' });
  await expect(list).toBeVisible();
  await expect(list.locator('.pick')).toHaveCount(1);
  await axeBothThemes(page);
  await list.locator('.pick').click();
  await expect(editor.lines).toHaveCount(2);
  await expect.poll(() => billableIds(request, patient)).toEqual([]);

  // Supprimer le brouillon : confirmation partagée, puis la liste ; les séances reviennent.
  await editor.button('Supprimer le brouillon').click();
  const confirm = page.getByRole('dialog', { name: 'Supprimer le brouillon ?' });
  await expect(confirm).toBeVisible();
  await confirm.getByRole('button', { name: 'Supprimer' }).click();
  await expect(page).toHaveURL(/\/fr\/facturation$/);
  await expect
    .poll(async () => (await billableIds(request, patient)).sort())
    .toEqual([first, second].sort());
  const gone = await request.get(`${API}/api/invoices/${created.id}`);
  expect(gone.status()).toBe(404);
});

test('M15-17 fiche 35 : « Émettre la facture » ouvre le dialogue avec nextNumberPreview, « Annuler » ne change rien ; « Déjà réglée » : émise Payée, paiement au journal', async ({
  page,
  request,
}) => {
  test.setTimeout(150_000);
  const account = await createAccount(request, 'm15-17.emission', 'psychologist');
  await completeSettings(request);
  const patient = await createPatient(request, 'Max Durand');
  const created = await draft(request, patient, 6000, 'Séance de psychothérapie');
  await signIn(page, account);

  const editor = await openDraft(page, created.id);
  await editor.button('Émettre la facture').click();
  const dialog = page.getByRole('dialog', { name: 'Émettre la facture ?' });
  await expect(dialog).toBeVisible();
  const before = await readInvoice(request, created.id);
  await expect(dialog.locator('.issue-number')).toHaveText(before.nextNumberPreview!);
  await expect(dialog.getByRole('button', { name: 'Annuler' })).toBeFocused();
  await axeBothThemes(page);
  await dialog.getByRole('button', { name: 'Annuler' }).click();
  await expect(dialog).toBeHidden();
  await expect(editor.button('Émettre la facture')).toBeFocused();
  const unchanged = await readInvoice(request, created.id);
  expect(unchanged.status).toBe('draft');
  expect(unchanged.number).toBeNull();

  // « Déjà réglée » : mode « Autre » (toujours accepté) ; la facture est émise acquittée.
  await editor.root.getByRole('checkbox', { name: /Déjà réglée/ }).check();
  await editor.root.getByRole('combobox', { name: 'Mode de paiement' }).selectOption('other');
  await expect(editor.root.getByText('La facture sera émise acquittée.')).toBeVisible();
  await editor.button('Émettre la facture').click();
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Émettre', exact: true }).click();

  await expect.poll(async () => (await readInvoice(request, created.id)).status).toBe('paid');
  const issued = await readInvoice(request, created.id);
  expect(issued.number).toBe(before.nextNumberPreview);
  expect(issued.payments.map((payment) => [payment.mode, payment.amount])).toEqual([
    ['other', issued.total],
  ]);
  await expect(page.getByText(`Facture ${issued.number} émise`)).toBeVisible();
  // L'écran n'est plus l'éditeur : la route de la facture émise (fiche 36, M15-18). Le brouillon
  // émis ne se rouvre plus dans l'éditeur.
  await expect(page).toHaveURL(new RegExp(`/fr/facturation/${issued.number}$`));
  await expect(page.locator('pm-invoice-page')).toBeVisible();
  await page.goto(`/fr/facturation/brouillons/${created.id}`);
  await expect(page).not.toHaveURL(/brouillons/);
  await expect(page.locator('pm-invoice-editor-page')).toHaveCount(0);
});

test('M15-17 fiche 35 : réglages incomplets → bandeau qui nomme le SIRET, « Compléter les réglages », brouillon intact ; erreur 422 sous son champ', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);
  const account = await createAccount(request, 'm15-17.reglages', 'psychologist');
  // Pas de SIRET : seule l'adresse et une prestation sont réglées.
  await ok(
    request.put(`${API}/api/me/billing-settings`, {
      data: {
        addressLines: '12 rue des Lilas\n75011 Paris',
        numbering: { invoicePrefix: 'F', creditNotePrefix: 'AV' },
      },
    }),
  );
  await ok(
    request.post(`${API}/api/me/billing-services`, {
      data: { label: 'Séance de psychothérapie', durationMin: 50, price: 6000 },
    }),
  );
  const patient = await createPatient(request, 'Inès Petit');
  const created = await draft(request, patient);
  await signIn(page, account);

  const editor = await openDraft(page, created.id);
  await editor.button('Émettre la facture').click();
  const dialog = page.getByRole('dialog', { name: 'Émettre la facture ?' });
  await dialog.getByRole('button', { name: 'Émettre', exact: true }).click();
  await expect(dialog).toBeHidden();
  const banner = editor.root.locator('pm-status-banner');
  await expect(banner).toContainText('Votre numéro SIRET manque.');
  await expect(banner.getByRole('link', { name: 'Compléter les réglages' })).toHaveAttribute(
    'href',
    '/fr/facturation/reglages',
  );
  const intact = await readInvoice(request, created.id);
  expect(intact.status).toBe('draft');
  expect(intact.lines).toHaveLength(1);
  await axeBothThemes(page);

  // Erreur 422 sur un champ : une date d'émission future est refusée sous « Date de la facture ».
  // Le SIRET est ajouté aux réglages (la prestation y est déjà).
  await ok(
    request.put(`${API}/api/me/billing-settings`, {
      data: {
        siret: siret(),
        addressLines: '12 rue des Lilas\n75011 Paris',
        numbering: { invoicePrefix: 'F', creditNotePrefix: 'AV' },
      },
    }),
  );
  await ok(
    request.patch(`${API}/api/invoices/${created.id}`, { data: { issueDate: parisDay(5) } }),
  );
  await page.reload();
  await expect(editor.saved).toContainText('Enregistré à');
  await editor.button('Émettre la facture').click();
  await dialog.getByRole('button', { name: 'Émettre', exact: true }).click();
  await expect(dialog).toBeHidden();
  const dateField = editor.root.getByRole('textbox', { name: 'Date de la facture' });
  await expect(dateField).toHaveAttribute('aria-invalid', 'true');
  await expect(editor.root.locator('#field-issueDate-error')).not.toBeEmpty();
  expect((await readInvoice(request, created.id)).status).toBe('draft');
});

test('M15-17 fiche 39 critère 5 : une prestation ajoutée aux réglages est proposée dans l’éditeur, avec son prix', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);
  const account = await createAccount(request, 'm15-17.prestation', 'psychologist');
  await completeSettings(request);
  const service = await ok<{ id: string }>(
    request.post(`${API}/api/me/billing-services`, {
      data: { label: 'Atelier d’écriture', durationMin: 90, price: 4500 },
    }),
  );
  const patient = await createPatient(request, 'Paul Bernard');
  const created = await draft(request, patient);
  await signIn(page, account);

  const editor = await openDraft(page, created.id);
  await expect(editor.root.locator('datalist option[value="Atelier d’écriture"]')).toHaveCount(1);
  await editor.root.getByRole('button', { name: 'Ligne libre' }).click();
  await editor.label(2).fill('Atelier d’écriture');
  await editor.label(2).press('Tab');
  await expect(editor.price(2)).toHaveValue('45,00');
  await editor.price(2).press('Tab');
  await expect
    .poll(async () => (await readInvoice(request, created.id)).lines[1]?.serviceId ?? null)
    .toBe(service.id);
  const saved = await readInvoice(request, created.id);
  expect(saved.lines[1].unitPrice).toBe(4500);
  await axeBothThemes(page);
});

test('M15-17 fiche 35 : remise en montant négatif ; sous 900 px l’aperçu est replié derrière « Voir l’aperçu » ; brouillon introuvable', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);
  const account = await createAccount(request, 'm15-17.remise', 'psychologist');
  await completeSettings(request);
  const patient = await createPatient(request, 'Zoé Laurent');
  const created = await draft(request, patient, 6000);
  await signIn(page, account);

  const editor = await openDraft(page, created.id);
  await editor.root.getByRole('button', { name: 'Remise', exact: true }).click();
  await expect(editor.label(2)).toHaveValue('Remise');
  await editor.price(2).fill('10');
  await editor.price(2).press('Tab');
  await expect
    .poll(async () => (await readInvoice(request, created.id)).lines[1]?.unitPrice)
    .toBe(-1000);
  const saved = await readInvoice(request, created.id);
  await expect.poll(async () => squash(await editor.total.textContent())).toBe(euros(saved.total));
  await expect(editor.root.getByText('Remise : un montant déduit du total')).toBeVisible();

  await page.setViewportSize({ width: 860, height: 1000 });
  const toggle = editor.root.getByRole('button', { name: "Voir l'aperçu" });
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(editor.sheet).toBeHidden();
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(editor.sheet).toBeVisible();
  await axeBothThemes(page);

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/fr/facturation/brouillons/00000000-0000-4000-8000-000000000000');
  await expect(page.getByText("Ce brouillon n'existe plus")).toBeVisible();
  await page.getByRole('button', { name: 'Retour aux factures' }).click();
  await expect(page).toHaveURL(/\/fr\/facturation$/);
});
