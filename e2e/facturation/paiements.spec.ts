import { readFileSync } from 'node:fs';

import { APIRequestContext, expect, Page, test } from '@playwright/test';

import { createAccount, signIn } from '../preferences/accounts';
import { API } from '../support/env';
import {
  axeBothThemes,
  completeSettings,
  createPatient,
  creditFull,
  draft,
  euros,
  invoicePage,
  issue,
  ok,
  parisDay,
  readInvoice,
  squash,
} from './billing-api';

// M15-20, journal des encaissements et export (fiche 37, maquette facturation/05) contre l'API
// réelle (contrat 0.17.0), jamais de mock du backend. Chaque test crée son compte jetable, ses
// réglages, ses patients, ses factures et ses paiements par l'API (la session du compte est portée
// par le contexte `request`) : aucun numéro n'est supposé, il est lu dans la réponse de l'API. Les
// totaux attendus sont lus dans GET /api/payments, jamais recalculés : l'écran ne fait qu'afficher.
// Une écriture se vérifie par `expect.poll`. axe-core en clair et en sombre, dialogue ouvert compris.

type Mode = 'transfer' | 'cheque' | 'cash' | 'other';

interface Totals {
  amount: number;
  paymentCount: number;
  refundCount: number;
  byMode: { mode: string; amount: number }[];
}

interface JournalItem {
  id: string;
  invoiceNumber: string;
  kind: string;
  cancelledAt: string | null;
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
});

/**
 * Jour, veille et mois du jour à Paris (AAAA-MM) avec ses bornes, comme l'écran les calcule
 * (`?periode=`) : lus UNE fois en tête de chaque test, pour qu'un passage de minuit pendant le test ne
 * sépare pas les paiements de la période affichée.
 */
function currentMonth() {
  const today = parisDay();
  // Veille du jour de Paris, calculée en UTC sur la date ISO (ni fuseau de la machine ni heure d'été).
  const [ty, tm, td] = today.split('-').map(Number);
  const yesterday = new Date(Date.UTC(ty, tm - 1, td - 1)).toISOString().slice(0, 10);
  const month = today.slice(0, 7);
  const [year, m] = month.split('-').map(Number);
  const last = new Date(Date.UTC(year, m, 0)).getUTCDate();
  const to = `${month}-${String(last).padStart(2, '0')}`;
  return { today, yesterday, month, from: `${month}-01`, to };
}

/** « 20/11/2026 » : une date du contrat telle que le tableau l'affiche en français. */
function frDate(iso: string): string {
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

/** Paiement (ou remboursement d'un avoir) enregistré par l'API ; rend son identifiant. */
async function payWith(
  api: APIRequestContext,
  invoiceId: string,
  amount: number,
  mode: Mode,
  receivedOn: string,
  extra: { reference?: string } = {},
): Promise<string> {
  const payment = await ok<{ id: string }>(
    api.post(`${API}/api/invoices/${invoiceId}/payments`, {
      data: { amount, mode, receivedOn, ...extra },
    }),
  );
  return payment.id;
}

/** GET /api/payments : totaux de toute la période (et du mode), et les lignes d'une page. */
async function readJournal(
  api: APIRequestContext,
  query: string,
): Promise<{ items: JournalItem[]; totals: Totals; nextCursor: string | null }> {
  return ok(api.get(`${API}/api/payments?${query}`));
}

/** L'écran du journal : ses blocs, visés dans leur composant. */
function journal(page: Page) {
  const root = page.locator('pm-payments-page');
  const table = root.locator('pm-payments-table table');
  return {
    root,
    toolbar: root.locator('pm-payments-toolbar'),
    group: (name: string) => root.getByRole('group', { name, exact: true }),
    segment: (group: string, name: string) =>
      root.getByRole('group', { name: group, exact: true }).getByRole('button', {
        name,
        exact: true,
      }),
    current: root.locator('pm-payments-toolbar .current'),
    summaryTitle: root.locator('pm-payments-summary .lbl'),
    summaryValue: root.locator('pm-payments-summary .val'),
    summaryContext: root.locator('pm-payments-summary .ctx'),
    bars: root.locator('pm-payments-summary ul.bars > li'),
    table,
    rows: table.locator('tbody tr'),
    row: (number: string) =>
      table
        .locator('tbody tr')
        .filter({ has: page.getByRole('link', { name: number, exact: true }) }),
    total: table.locator('tfoot td.num'),
    shown: root.locator('.foot .shown'),
    next: root.locator('.foot').getByRole('button', { name: /Suivant/ }),
    previous: root.locator('.foot').getByRole('button', { name: /Précédent/ }),
    exportButton: root
      .locator('pm-payments-toolbar')
      .getByRole('button', { name: 'Exporter le journal', exact: true }),
    dialog: page.getByRole('dialog', { name: 'Exporter le journal' }),
    empty: root.locator('.journal pm-state'),
  };
}

async function openJournal(page: Page, query: string) {
  await page.goto(`/fr/facturation/paiements${query}`);
  const view = journal(page);
  await expect(view.table.or(view.empty)).toBeVisible();
  return view;
}

test('M15-20 fiche 37 critères 3, 8 et 9 : partiel porte « partiel », remboursement négatif rattaché à son avoir ; aucun bouton ne crée un paiement ; axe-core clair et sombre', async ({
  page,
  request,
}) => {
  test.setTimeout(150_000);
  const { month, from, to, today } = currentMonth();
  const account = await createAccount(request, 'm15-20.lignes', 'psychologist');
  await completeSettings(request);
  const lea = await createPatient(request, 'Léa Martin');
  const samir = await createPatient(request, 'Samir Benali');
  const partial = await issue(request, await draft(request, lea, 12000));
  await payWith(request, partial.id, 6000, 'cheque', today, { reference: 'n° 0004512' });
  const refunded = await issue(request, await draft(request, samir, 6000));
  await payWith(request, refunded.id, 6000, 'transfer', today, { reference: 'VIR BENALI S' });
  const creditNote = await creditFull(request, refunded.id);
  await payWith(request, creditNote.id, 6000, 'transfer', today, { reference: 'REMB BENALI S' });
  const api = await readJournal(request, `from=${from}&to=${to}`);
  await signIn(page, account);

  const view = await openJournal(page, `?periode=${month}`);
  await expect(view.rows).toHaveCount(3);

  // Paiement partiel : « partiel » à côté du numéro, en lien vers la facture.
  const partialRow = view.row(partial.number!);
  await expect(partialRow).toContainText('partiel');
  await expect(
    partialRow.getByRole('link', { name: partial.number!, exact: true }),
  ).toHaveAttribute('href', `/fr/facturation/${partial.number}`);
  await expect(partialRow).toContainText(frDate(today));
  await expect(partialRow).toContainText('Léa Martin');
  await expect(partialRow).toContainText('Chèque');
  await expect(partialRow).toContainText('n° 0004512');

  // Remboursement : ligne négative, signe écrit, rattachée au numéro de l'avoir.
  const refundRow = view.row(creditNote.number!);
  await expect(refundRow).toContainText('remboursement');
  expect(squash(await refundRow.locator('td.num [aria-hidden="true"]').textContent())).toBe(
    `− ${euros(6000)}`,
  );
  await expect(refundRow.locator('td.num .sr-only')).toHaveText(`moins ${euros(6000)}`);

  // Résumé et pied : les totaux de l'API (remboursement déduit).
  expect(squash(await view.summaryValue.textContent())).toBe(euros(api.totals.amount));
  expect(squash(await view.total.textContent())).toBe(euros(api.totals.amount));
  await expect(view.summaryContext).toContainText(`${api.totals.paymentCount} paiements`);
  await expect(view.summaryContext).toContainText('1 remboursement déduit');
  await expect(view.bars).toHaveCount(api.totals.byMode.length);

  // Aucun bouton ne crée un paiement : ni « Enregistrer », ni « Encaisser », ni « Nouveau paiement ».
  await expect(
    view.root.getByRole('button', { name: /Enregistrer|Encaisser|Nouveau paiement/ }),
  ).toHaveCount(0);
  await expect(
    view.root.getByRole('link', { name: /Enregistrer|Encaisser|Nouveau paiement/ }),
  ).toHaveCount(0);

  await axeBothThemes(page);
});

test('M15-20 fiche 37 critère 1 : le total et la répartition sont ceux de totals, y compris sur plusieurs pages', async ({
  page,
  request,
}) => {
  test.setTimeout(180_000);
  const { today, month, from, to } = currentMonth();
  const account = await createAccount(request, 'm15-20.pages', 'psychologist');
  await completeSettings(request);
  const patient = await createPatient(request, 'Paul Renaud');
  // 51 paiements d'un euro en espèces sur une facture, et un virement : plus d'une page de 50.
  const many = await issue(request, await draft(request, patient, 10000));
  for (let i = 0; i < 51; i++) await payWith(request, many.id, 100, 'cash', today);
  const other = await issue(request, await draft(request, patient, 6000));
  await payWith(request, other.id, 6000, 'transfer', today, { reference: 'VIR RENAUD P' });
  const api = await readJournal(request, `from=${from}&to=${to}&limit=1`);
  expect(api.totals.paymentCount).toBe(52);
  await signIn(page, account);

  const view = await openJournal(page, `?periode=${month}`);
  await expect(view.rows).toHaveCount(50);
  await expect(view.shown).toHaveText('50 paiements affichés');
  expect(squash(await view.summaryValue.textContent())).toBe(euros(api.totals.amount));
  expect(squash(await view.total.textContent())).toBe(euros(api.totals.amount));
  await expect(view.summaryContext).toContainText('52 paiements');
  // Répartition : une ligne par mode servi, avec son montant.
  await expect(view.bars).toHaveCount(api.totals.byMode.length);
  for (const [i, entry] of api.totals.byMode.entries()) {
    expect(squash(await view.bars.nth(i).locator('.num').textContent())).toBe(euros(entry.amount));
  }

  // Page suivante : deux lignes, mêmes totaux (ceux de toute la période).
  await expect(view.previous).toBeDisabled();
  await view.next.click();
  await expect(view.shown).toHaveText('2 paiements affichés');
  await expect(view.rows).toHaveCount(2);
  expect(squash(await view.total.textContent())).toBe(euros(api.totals.amount));
  expect(squash(await view.summaryValue.textContent())).toBe(euros(api.totals.amount));
  await expect(view.next).toBeDisabled();
  await view.previous.click();
  await expect(view.rows).toHaveCount(50);
});

test('M15-20 fiche 37 critère 2 : un paiement enregistré depuis une facture apparaît en tête du journal de son mois, le numéro en lien', async ({
  page,
  request,
}) => {
  test.setTimeout(150_000);
  const { month, today, yesterday } = currentMonth();
  const account = await createAccount(request, 'm15-20.tete', 'psychologist');
  await completeSettings(request);
  const patient = await createPatient(request, 'Hélène Roussel');
  // Un paiement plus ancien du même mois, quand le mois a déjà commencé.
  if (yesterday.slice(0, 7) === month) {
    const older = await issue(request, await draft(request, patient, 6000));
    await payWith(request, older.id, 6000, 'cheque', yesterday);
  } else {
    test.info().annotations.push({
      type: 'limite',
      description:
        "1er du mois : aucun paiement plus ancien dans le mois, l'ordre « en tête » n'est pas démontré ce jour-là (le paiement est seul).",
    });
  }
  const invoice = await issue(request, await draft(request, patient, 6000));
  await signIn(page, account);

  // Enregistré depuis la facture (fiche 36), en espèces, à la date du jour.
  await page.goto(`/fr/facturation/${invoice.number}?panneau=paiement`);
  const facture = invoicePage(page);
  await expect(facture.panel).toBeVisible();
  await facture.panel.getByRole('radio', { name: 'Espèces' }).check();
  await facture.panel.getByRole('button', { name: 'Enregistrer le paiement' }).click();
  await expect(facture.panel).toBeHidden();
  await expect.poll(async () => (await readInvoice(request, invoice.id)).balanceDue).toBe(0);

  const view = await openJournal(page, `?periode=${month}`);
  const first = view.rows.first();
  await expect(first).toContainText(frDate(today));
  const link = first.getByRole('link', { name: invoice.number!, exact: true });
  await expect(link).toBeVisible();
  await link.click();
  await expect(page).toHaveURL(new RegExp(`/fr/facturation/${invoice.number}$`));
});

test('M15-20 fiche 37 critères 4 et 5 : « Chèque » met ?mode=cheque, ne montre que les chèques, total du filtre ; Trimestre puis Année relisent liste et totaux', async ({
  page,
  request,
}) => {
  test.setTimeout(150_000);
  const { today, month, from, to } = currentMonth();
  const account = await createAccount(request, 'm15-20.filtres', 'psychologist');
  await completeSettings(request);
  const patient = await createPatient(request, 'Marie Dubois');
  const cheque = await issue(request, await draft(request, patient, 6000));
  await payWith(request, cheque.id, 6000, 'cheque', today, { reference: 'n° 7731006' });
  const cash = await issue(request, await draft(request, patient, 6000));
  await payWith(request, cash.id, 6000, 'cash', today);
  const other = await issue(request, await draft(request, patient, 6000));
  await payWith(request, other.id, 6000, 'other', today);
  const year = month.slice(0, 4);
  const quarter = Math.floor((Number(month.slice(5, 7)) - 1) / 3) + 1;
  const chequeOnly = await readJournal(request, `from=${from}&to=${to}&mode=cheque`);
  await signIn(page, account);

  const view = await openJournal(page, `?periode=${month}`);
  await expect(view.rows).toHaveCount(3);
  // « Autre » existe sur la période : son bouton est proposé.
  await expect(view.segment('Mode de paiement', 'Autre')).toBeVisible();
  await expect(view.segment('Mode de paiement', 'Tous')).toHaveAttribute('aria-pressed', 'true');

  // Filtre « Chèque ».
  const filtered = page.waitForRequest(
    (req) => new URL(req.url()).pathname === '/api/payments' && req.url().includes('mode=cheque'),
  );
  await view.segment('Mode de paiement', 'Chèque').click();
  await filtered;
  await expect(page).toHaveURL(new RegExp(`\\?periode=${month}&mode=cheque$`));
  await expect(view.rows).toHaveCount(1);
  await expect(view.row(cheque.number!)).toBeVisible();
  await expect(view.segment('Mode de paiement', 'Chèque')).toHaveAttribute('aria-pressed', 'true');
  await expect
    .poll(async () => squash(await view.summaryValue.textContent()))
    .toBe(euros(chequeOnly.totals.amount));
  expect(squash(await view.total.textContent())).toBe(euros(chequeOnly.totals.amount));
  await expect(view.bars).toHaveCount(1);
  await expect(view.segment('Mode de paiement', 'Autre')).toBeVisible();

  // Arrivée directe sous filtre : `byMode` n'a que les chèques ; une lecture d'une ligne sans mode
  // (limit=1) dit que « Autre » existe sur la période.
  const probe = page.waitForRequest((req) => {
    const url = new URL(req.url());
    return (
      url.pathname === '/api/payments' &&
      url.searchParams.get('limit') === '1' &&
      !url.searchParams.has('mode')
    );
  });
  await page.goto(`/fr/facturation/paiements?periode=${month}&mode=cheque`);
  await probe;
  await expect(view.rows).toHaveCount(1);
  await expect(view.segment('Mode de paiement', 'Chèque')).toHaveAttribute('aria-pressed', 'true');
  await expect(view.segment('Mode de paiement', 'Autre')).toBeVisible();

  // Trimestre : ?periode=AAAA-Tn, lecture de tout le trimestre.
  await view.segment('Mode de paiement', 'Tous').click();
  await expect(view.rows).toHaveCount(3);
  const quarterFrom = `${year}-${String((quarter - 1) * 3 + 1).padStart(2, '0')}-01`;
  const quarterRead = page.waitForRequest(
    (req) =>
      new URL(req.url()).pathname === '/api/payments' &&
      new URL(req.url()).searchParams.get('from') === quarterFrom,
  );
  await view.segment('Étendue', 'Trimestre').click();
  await quarterRead;
  await expect(page).toHaveURL(new RegExp(`\\?periode=${year}-T${quarter}$`));
  await expect(view.segment('Étendue', 'Trimestre')).toHaveAttribute('aria-pressed', 'true');
  await expect(view.summaryTitle).toContainText(`trimestre ${year}`);
  await expect(
    view.group('Période').getByRole('button', { name: 'Trimestre précédent' }),
  ).toBeVisible();
  const lastMonth = quarter * 3;
  const quarterTo = `${year}-${String(lastMonth).padStart(2, '0')}-${new Date(Date.UTC(Number(year), lastMonth, 0)).getUTCDate()}`;
  const quarterApi = await readJournal(request, `from=${quarterFrom}&to=${quarterTo}`);
  await expect
    .poll(async () => squash(await view.summaryValue.textContent()))
    .toBe(euros(quarterApi.totals.amount));
  expect(squash(await view.total.textContent())).toBe(euros(quarterApi.totals.amount));

  // Année : ?periode=AAAA, du 1er janvier au 31 décembre.
  const yearRead = page.waitForRequest(
    (req) =>
      new URL(req.url()).pathname === '/api/payments' &&
      new URL(req.url()).searchParams.get('from') === `${year}-01-01` &&
      new URL(req.url()).searchParams.get('to') === `${year}-12-31`,
  );
  await view.segment('Étendue', 'Année').click();
  await yearRead;
  await expect(page).toHaveURL(new RegExp(`\\?periode=${year}$`));
  await expect(view.current).toHaveText(year);
  await expect(view.summaryTitle).toHaveText(`Encaissé en ${year}`);
  const yearApi = await readJournal(request, `from=${year}-01-01&to=${year}-12-31`);
  await expect
    .poll(async () => squash(await view.summaryValue.textContent()))
    .toBe(euros(yearApi.totals.amount));
  await expect(view.rows).toHaveCount(3);
});

test('M15-20 fiche 37 critère 6 : annuler un paiement — il reste visible, barré, le total baisse, la facture retrouve son reste dû', async ({
  page,
  request,
}) => {
  test.setTimeout(150_000);
  const { month, from, to, today } = currentMonth();
  const account = await createAccount(request, 'm15-20.annuler', 'psychologist');
  await completeSettings(request);
  const patient = await createPatient(request, 'Nour Kassem');
  const kept = await issue(request, await draft(request, patient, 6000));
  await payWith(request, kept.id, 6000, 'transfer', today);
  const invoice = await issue(request, await draft(request, patient, 6000));
  await payWith(request, invoice.id, 6000, 'cheque', today, { reference: 'n° 7731006' });
  const before = await readJournal(request, `from=${from}&to=${to}`);
  await signIn(page, account);

  const view = await openJournal(page, `?periode=${month}`);
  expect(squash(await view.total.textContent())).toBe(euros(before.totals.amount));
  const row = view.row(invoice.number!);
  await row.hover();
  await row
    .getByRole('button', {
      name: `Plus d'actions sur le paiement ${invoice.number} du ${frDate(today)}`,
    })
    .click();
  await page.getByRole('menuitem', { name: 'Annuler le paiement' }).click();
  const confirm = page.getByRole('dialog');
  await expect(confirm).toContainText('Annuler ce paiement');
  await axeBothThemes(page);
  await confirm.getByRole('button', { name: 'Annuler le paiement', exact: true }).click();

  // L'API pose cancelledAt ; la facture retrouve son reste dû.
  await expect
    .poll(async () => (await readInvoice(request, invoice.id)).balanceDue)
    .toBe(invoice.total);
  const after = await readJournal(request, `from=${from}&to=${to}`);
  expect(after.totals.amount).toBeLessThan(before.totals.amount);

  // La ligne reste, barrée, « annulé » écrit ; le total est celui de l'API relue.
  await expect(row).toHaveClass(/cancelled/);
  await expect(row).toContainText('annulé');
  await expect(row.locator('td.num')).toHaveCSS('text-decoration-line', 'line-through');
  await expect(view.rows).toHaveCount(2);
  await expect
    .poll(async () => squash(await view.total.textContent()))
    .toBe(euros(after.totals.amount));
  expect(squash(await view.summaryValue.textContent())).toBe(euros(after.totals.amount));
});

test('M15-20 fiche 37 critère 7 : l’export par défaut ne contient aucun nom de patient ; avec « Nom complet », la colonne du nom est présente ; plus d’un an est refusé sous Au', async ({
  page,
  request,
}) => {
  test.setTimeout(150_000);
  const { today, month, from, to } = currentMonth();
  const account = await createAccount(request, 'm15-20.export', 'psychologist');
  await completeSettings(request);
  const name = 'Théo Mercier';
  const patient = await createPatient(request, name);
  const invoice = await issue(request, await draft(request, patient, 6000));
  await payWith(request, invoice.id, 6000, 'cash', today);
  await signIn(page, account);
  const exports: string[] = [];
  page.on('request', (req) => {
    if (new URL(req.url()).pathname === '/api/payments/export') exports.push(req.url());
  });

  const view = await openJournal(page, `?periode=${month}`);
  await view.exportButton.click();
  await expect(view.dialog).toBeVisible();
  const du = view.dialog.getByRole('textbox', { name: 'Du', exact: true });
  const au = view.dialog.getByRole('textbox', { name: 'Au', exact: true });
  await expect(du).toBeFocused();
  await expect(du).toHaveValue(frDate(from));
  await expect(au).toHaveValue(frDate(to));
  await expect(
    view.dialog.getByRole('button', { name: 'Tableur (CSV)', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');
  await expect(
    view.dialog.getByRole('radio', { name: 'Numéro de facture seulement', exact: true }),
  ).toBeChecked();
  await axeBothThemes(page);

  // Plus d'un an : refusé sous Au, sans appel.
  const [year] = from.split('-');
  await au.fill(`01/01/${Number(year) + 2}`);
  await au.blur();
  await view.dialog.getByRole('button', { name: 'Exporter', exact: true }).click();
  await expect(view.dialog).toContainText('Un an au plus par export');
  await expect(view.dialog).toBeVisible();
  expect(exports).toHaveLength(0);
  await au.fill(frDate(to));
  await au.blur();

  // Export par défaut : le dialogue se ferme, le fichier arrive ; aucun nom de patient.
  const download = page.waitForEvent('download');
  await view.dialog.getByRole('button', { name: 'Exporter', exact: true }).click();
  await expect(view.dialog).toBeHidden();
  const file = await download;
  expect(file.suggestedFilename()).toBe(`encaissements-${from}-${to}.csv`);
  const csv = readFileSync((await file.path())!, 'utf8').replace(/^﻿/, '');
  expect(csv).toContain(invoice.number!);
  expect(csv).not.toContain(name);
  expect(csv).not.toContain('Théo');
  expect(csv.split(/\r?\n/)[0].split(';')).toHaveLength(5);
  expect(exports.at(-1)).toContain('identity=document_number');

  // « Nom complet » : la colonne du nom est présente.
  await view.exportButton.click();
  await expect(view.dialog).toBeVisible();
  await view.dialog.getByRole('radio', { name: 'Nom complet', exact: true }).check();
  const named = page.waitForEvent('download');
  await view.dialog.getByRole('button', { name: 'Exporter', exact: true }).click();
  const namedCsv = readFileSync((await (await named).path())!, 'utf8').replace(/^﻿/, '');
  expect(namedCsv.split(/\r?\n/)[0].split(';')).toHaveLength(6);
  expect(namedCsv).toContain(name);
  expect(exports.at(-1)).toContain('identity=full_name');
});

test('M15-20 fiche 37 : vide sur la période et sous filtre de mode (« Tous les modes ») ; sous 600 px, export dans le menu', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);
  const { month } = currentMonth();
  const account = await createAccount(request, 'm15-20.vide', 'psychologist');
  await signIn(page, account);

  const view = await openJournal(page, `?periode=${month}`);
  await expect(view.empty).toContainText('Aucun paiement sur cette période');
  await expect(view.summaryValue).toBeVisible();
  expect(squash(await view.summaryValue.textContent())).toBe(euros(0));
  await expect(view.exportButton).toBeVisible();
  await axeBothThemes(page);

  await page.goto(`/fr/facturation/paiements?periode=${month}&mode=cheque`);
  await expect(view.empty).toContainText('Aucun paiement par chèque sur cette période');
  await view.empty.getByRole('button', { name: 'Tous les modes' }).click();
  await expect(page).toHaveURL(new RegExp(`\\?periode=${month}$`));
  await expect(view.empty).toContainText('Aucun paiement sur cette période');

  // Sous 600 px : le total en tête, les modes dans une liste, l'export dans « Plus d'actions ».
  await page.setViewportSize({ width: 375, height: 800 });
  await expect(view.root.getByRole('combobox', { name: 'Mode de paiement' })).toBeVisible();
  await view.root.getByRole('button', { name: "Plus d'actions", exact: true }).click();
  await page.getByRole('menuitem', { name: 'Exporter le journal' }).click();
  await expect(view.dialog).toBeVisible();
  await axeBothThemes(page);
});
