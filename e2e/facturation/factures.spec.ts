import { expect, Page, test } from '@playwright/test';

import { createAccount, signIn } from '../preferences/accounts';
import { expectNoAxeViolations } from '../support/axe';
import {
  axeBothThemes,
  completeSettings,
  createPatient,
  creditFull,
  draft,
  euros,
  invoiceList,
  issue,
  issueOverdue,
  listInvoices,
  pay,
  readSummary,
  squash,
} from './billing-api';

// M15-16, liste des factures (fiche 33, maquette facturation/01) contre l'API réelle (contrat
// 0.17.0), jamais de mock du backend. Chaque test crée son compte jetable et ses factures par
// l'API (la session du compte est portée par le contexte `request`) ; rien n'est écrit dans un
// compte du seed. Les valeurs attendues sont lues dans l'API, jamais recalculées : l'écran ne fait
// qu'afficher. axe-core en clair et en sombre.

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
});

async function openList(page: Page, query = ''): Promise<ReturnType<typeof invoiceList>> {
  await page.goto(`/fr/facturation${query}`);
  const list = invoiceList(page);
  await expect(page.getByRole('heading', { level: 1, name: 'Facturation' })).toBeVisible();
  return list;
}

test('M15-16 fiche 33 : bandeau du serveur, ordre de l’API, sept statuts, brouillon sans numéro, annulée barrée ; axe-core clair et sombre', async ({
  page,
  request,
}) => {
  test.setTimeout(180_000);
  const account = await createAccount(request, 'm15-16.liste', 'psychologist');
  await completeSettings(request);
  const lou = await createPatient(request, 'Lou F.');
  const max = await createPatient(request, 'Max E.');
  // En retard d'abord : une date d'émission ne précède jamais la dernière de la suite.
  const late = await issueOverdue(request, lou);
  const due = await issue(request, await draft(request, lou));
  const partial = await issue(request, await draft(request, max, 12000));
  await pay(request, partial.id, 6000);
  const paid = await issue(request, await draft(request, max));
  await pay(request, paid.id, 6000);
  const voided = await issue(request, await draft(request, lou));
  const credit = await creditFull(request, voided.id);
  await draft(request, max, 9000);

  await signIn(page, account);
  // Critère 1 : le carreau « Facture » ouvre /facturation, onglet Factures courant.
  await page
    .locator('pm-nav-rail.app-rail')
    .getByRole('link', { name: 'Facture', exact: true })
    .click();
  await expect(page).toHaveURL(/\/fr\/facturation$/);
  await expect(
    page.getByRole('navigation', { name: 'Facturation' }).getByRole('link', { name: 'Factures' }),
  ).toHaveAttribute('aria-current', 'page');
  const list = invoiceList(page);

  // Critère 2 : les quatre chiffres de GET /api/billing/summary, sans calcul côté client.
  const summary = await readSummary(request);
  await expect(list.kpis).toHaveCount(4);
  const values = await list.kpis.locator('.val').allTextContents();
  expect(values.map(squash)).toEqual([
    euros(summary.collected),
    euros(summary.outstanding),
    euros(summary.overdue),
    `${summary.billableCount} ${summary.billableCount === 1 ? 'séance' : 'séances'}`,
  ]);

  // Critère 3 : l'ordre des lignes est exactement celui de l'API ; un brouillon n'a pas de numéro.
  const api = await listInvoices(request);
  await expect(list.links).toHaveText(api.map((i) => i.number ?? 'Brouillon'));
  await expect(list.links.first()).toHaveAccessibleName('Brouillon de Max E.');
  await expect(list.links.first()).toHaveAttribute('href', /\/fr\/facturation\/brouillons\//);
  await expect(page.locator('pm-invoices-page .foot .shown')).toHaveText(
    `${api.length} factures affichées`,
  );

  // Critère 4 : chaque statut avec son icône et son mot ; « En retard » en warning, pas en danger.
  const statusOf = (number: string) => list.row(number).locator('pm-invoice-status');
  await expect(list.rows.first().locator('pm-invoice-status')).toHaveText('Brouillon');
  await expect(statusOf(due.number!)).toHaveText('À régler');
  await expect(statusOf(partial.number!)).toHaveText('Payée en partie');
  await expect(statusOf(paid.number!)).toHaveText('Payée');
  await expect(list.row(paid.number!).locator('td.status')).toContainText('autre');
  await expect(statusOf(late.number!)).toHaveText('En retard');
  await expect(list.row(late.number!).locator('td.status')).toContainText(/\d+ jours?/);
  await expect(statusOf(voided.number!)).toHaveText('Annulée');
  await expect(statusOf(credit.number!)).toHaveText('Avoir');
  for (const chip of await list.table.locator('pm-invoice-status svg').all()) {
    await expect(chip).toHaveAttribute('aria-hidden', 'true');
  }
  const colors = await page.evaluate(() => {
    const chip = document.querySelector('pm-invoice-status .st.late')!;
    const probe = document.createElement('span');
    document.body.append(probe);
    probe.style.color = 'var(--warning)';
    const warning = getComputedStyle(probe).color;
    probe.style.color = 'var(--danger)';
    const danger = getComputedStyle(probe).color;
    probe.remove();
    return { chip: getComputedStyle(chip).color, warning, danger };
  });
  expect(colors.chip).toBe(colors.warning);
  expect(colors.chip).not.toBe(colors.danger);

  // Critère 5 : la facture annulée reste dans la liste, numéro barré, avec le numéro de son avoir.
  const voidedRow = list.row(voided.number!);
  await expect(voidedRow).toBeVisible();
  expect(
    await voidedRow
      .locator('.num-text')
      .evaluate((node) => getComputedStyle(node).textDecorationLine),
  ).toContain('line-through');
  await expect(voidedRow.locator('td.status')).toContainText(credit.number!);
  // Avoir : total négatif écrit « − … », lu « moins … » ; objet « Avoir · annule F-… ».
  const creditRow = list.row(credit.number!);
  expect(squash(await creditRow.locator('td.num').first().locator('.sr-only').textContent())).toBe(
    `moins ${euros(-credit.total)}`,
  );
  expect(
    squash(await creditRow.locator('td.num').first().locator('[aria-hidden="true"]').textContent()),
  ).toBe(`− ${euros(-credit.total)}`);
  await expect(creditRow.locator('td.subject')).toContainText(`annule ${voided.number}`);

  await axeBothThemes(page);
});

test('M15-16 fiche 33 : « En retard » met ?statut=late, recharger garde le filtre ; vide sous filtre et « Tout afficher »', async ({
  page,
  request,
}) => {
  test.setTimeout(150_000);
  const account = await createAccount(request, 'm15-16.filtres', 'psychologist');
  await completeSettings(request);
  const lou = await createPatient(request, 'Lou F.');
  const late = await issueOverdue(request, lou);
  const due = await issue(request, await draft(request, lou));
  await signIn(page, account);
  const list = await openList(page);
  await expect(list.links).toHaveCount(2);

  await list.segment('En retard').click();
  await expect(page).toHaveURL(/\/fr\/facturation\?statut=late$/);
  await expect(list.segment('En retard')).toHaveAttribute('aria-pressed', 'true');
  await expect(list.links).toHaveText([late.number!]);
  await page.reload();
  await expect(list.segment('En retard')).toHaveAttribute('aria-pressed', 'true');
  await expect(list.links).toHaveText([late.number!]);

  // Recherche : ?q= après la pause de frappe, combinée au statut ; aucun résultat : vide sous filtre.
  await page.getByRole('searchbox', { name: 'N° de facture ou patient…' }).fill('ZZ-inconnu');
  await expect(page).toHaveURL(/q=ZZ-inconnu/);
  const empty = page.locator('pm-invoices-page .list pm-state');
  await expect(empty).toContainText('Aucune facture pour ce filtre');
  // Le bandeau ne dépend pas des filtres.
  await expect(list.kpis).toHaveCount(4);
  await expectNoAxeViolations(page);
  await empty.getByRole('button', { name: 'Tout afficher' }).click();
  await expect(page).toHaveURL(/\/fr\/facturation$/);
  await expect(list.links).toHaveText([due.number!, late.number!]);
});

test('M15-16 fiche 33 : « Encaisser » seulement sur un reste dû positif, lien vers le panneau de paiement ; paiement par l’API, ligne et bandeau relus à l’arrivée sur l’onglet (panneau en M15-18)', async ({
  page,
  request,
}) => {
  test.setTimeout(150_000);
  const account = await createAccount(request, 'm15-16.encaisser', 'psychologist');
  await completeSettings(request);
  const lou = await createPatient(request, 'Lou F.');
  const due = await issue(request, await draft(request, lou));
  const paid = await issue(request, await draft(request, lou));
  await pay(request, paid.id, 6000);
  await draft(request, lou);
  await signIn(page, account);
  const list = await openList(page);

  const dueRow = list.row(due.number!);
  await dueRow.hover();
  const collect = dueRow.getByRole('link', { name: `Encaisser ${due.number}` });
  await expect(collect).toBeVisible();
  await expect(collect).toHaveAttribute('href', `/fr/facturation/${due.number}?panneau=paiement`);
  await expect(list.row(paid.number!).getByRole('link', { name: /^Encaisser/ })).toHaveCount(0);
  await expect(list.rows.first().getByRole('link', { name: /^Encaisser/ })).toHaveCount(0);
  // Au focus aussi : les actions apparaissent quand la ligne a le focus.
  await page.mouse.move(0, 0);
  await list.row(due.number!).getByRole('link', { name: due.number!, exact: true }).focus();
  await expect(dueRow.locator('.acts')).toHaveCSS('opacity', '1');

  // Le panneau de paiement arrive avec la facture (M15-18) : le paiement passe ici par l'API, puis
  // la liste et le bandeau relus par l'écran (aucun recalcul).
  const before = await readSummary(request);
  await pay(request, due.id, 6000);
  await expect
    .poll(async () => (await readSummary(request)).outstanding)
    .toBeLessThan(before.outstanding);
  await page
    .getByRole('navigation', { name: 'Facturation' })
    .getByRole('link', { name: 'Paiements' })
    .click();
  await page
    .getByRole('navigation', { name: 'Facturation' })
    .getByRole('link', { name: 'Factures' })
    .click();
  await expect(list.row(due.number!).locator('pm-invoice-status')).toHaveText('Payée');
  await expect(list.row(due.number!).getByRole('link', { name: /^Encaisser/ })).toHaveCount(0);
  const after = await readSummary(request);
  await expect(list.kpis.nth(1).locator('.val')).toHaveText(
    new RegExp(euros(after.outstanding).replace(/ /g, '\\s')),
  );
});

test('M15-16 fiche 33 : supprimer un brouillon demande confirmation ; « Supprimer » n’existe sur aucune facture émise', async ({
  page,
  request,
}) => {
  test.setTimeout(150_000);
  const account = await createAccount(request, 'm15-16.supprimer', 'psychologist');
  await completeSettings(request);
  const lou = await createPatient(request, 'Lou F.');
  const issued = await issue(request, await draft(request, lou));
  const kept = await draft(request, lou, 12000);
  await signIn(page, account);
  const list = await openList(page);
  await expect(list.links).toHaveText(['Brouillon', issued.number!]);

  // Facture émise : Envoyer par e-mail, Dupliquer, Créer un avoir ; pas de Supprimer.
  const issuedRow = list.row(issued.number!);
  await issuedRow.hover();
  await issuedRow.getByRole('button', { name: `Plus d'actions sur ${issued.number}` }).click();
  await expect(page.getByRole('menuitem')).toHaveText([
    'Envoyer par e-mail',
    'Dupliquer',
    'Créer un avoir',
  ]);
  await expectNoAxeViolations(page);
  await page.keyboard.press('Escape');

  // Brouillon : Dupliquer, Supprimer ; la suppression demande confirmation.
  const draftRow = list.rows.first();
  await draftRow.hover();
  await draftRow.getByRole('button', { name: "Plus d'actions sur le brouillon de Lou F." }).click();
  await expect(page.getByRole('menuitem')).toHaveText(['Dupliquer', 'Supprimer']);
  await page.getByRole('menuitem', { name: 'Supprimer' }).click();
  const dialog = page.getByRole('dialog', { name: 'Supprimer le brouillon ?' });
  await expect(dialog).toBeVisible();
  expect(squash(await dialog.textContent())).toContain(
    `Le brouillon de Lou F. (${euros(kept.total)}) sera supprimé.`,
  );
  await expectNoAxeViolations(page);
  await dialog.getByRole('button', { name: 'Annuler' }).click();
  await expect(dialog).toBeHidden();
  await expect(list.links).toHaveCount(2);

  await draftRow.hover();
  await draftRow.getByRole('button', { name: "Plus d'actions sur le brouillon de Lou F." }).click();
  await page.getByRole('menuitem', { name: 'Supprimer' }).click();
  await page
    .getByRole('dialog', { name: 'Supprimer le brouillon ?' })
    .getByRole('button', { name: 'Supprimer' })
    .click();
  await expect(list.links).toHaveText([issued.number!]);
  await expect
    .poll(async () => (await listInvoices(request)).map((i) => i.id))
    .toEqual([issued.id]);
});

test('M15-16 fiche 33 : compte sans facture, état vide avec la liste des réglages manquants ; axe-core', async ({
  page,
  request,
}) => {
  test.setTimeout(90_000);
  const account = await createAccount(request, 'm15-16.vide', 'psychologist');
  await signIn(page, account);
  await openList(page);
  const empty = page.locator('pm-invoices-page .list');
  await expect(empty).toContainText("Aucune facture pour l'instant");
  await expect(empty).toContainText(
    "Avant d'émettre la première, complétez ce qui doit figurer sur chaque facture.",
  );
  const siret = page.getByRole('link', { name: 'Renseigner : Numéro SIRET' });
  await expect(siret).toHaveAttribute('href', '/fr/facturation/reglages#identite');
  await expect(page.getByRole('link', { name: "Renseigner : Tarif d'une séance" })).toHaveAttribute(
    'href',
    '/fr/facturation/reglages#prestations',
  );
  // « Nouvelle facture » reste actif.
  await expect(page.getByRole('link', { name: /Nouvelle facture/ })).toHaveAttribute(
    'href',
    '/fr/facturation/nouvelle',
  );
  await axeBothThemes(page);
  await siret.click();
  await expect(page).toHaveURL(/\/fr\/facturation\/reglages#identite$/);
});

test('M15-16 fiche 33 : sous 600 px, cartes, deux chiffres, « Nouvelle facture » en bas ; aucun défilement horizontal', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);
  const account = await createAccount(request, 'm15-16.mobile', 'psychologist');
  await completeSettings(request);
  const lou = await createPatient(request, 'Lou F.');
  const issued = await issue(request, await draft(request, lou));
  await draft(request, lou);
  await signIn(page, account);
  await page.setViewportSize({ width: 375, height: 812 });
  await openList(page);

  await expect(page.locator('pm-invoice-table table')).toBeHidden();
  const cards = page.locator('pm-invoice-table .cards li');
  await expect(cards).toHaveCount(2);
  await expect(cards.nth(1)).toContainText(issued.number!);
  await expect(page.locator('pm-billing-kpis .kpi:visible')).toHaveCount(2);
  await expect(page.locator('pm-billing-kpis .kpi:visible').first()).toContainText('Encaissé en');
  const create = (await page.getByRole('link', { name: /Nouvelle facture/ }).boundingBox())!;
  expect(create.y + create.height).toBeGreaterThan(812 - 40);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
  await axeBothThemes(page);
});
