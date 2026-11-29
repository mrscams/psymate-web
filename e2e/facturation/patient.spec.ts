import { expect, Page, test } from '@playwright/test';

import { createAccount, signIn } from '../preferences/accounts';
import { expectNoAxeViolations } from '../support/axe';
import {
  archivePatient,
  axeBothThemes,
  completeSettings,
  createPatient,
  draft,
  euros,
  invoiceList,
  issue,
  listInvoices,
  pay,
  readPatientBilling,
  squash,
} from './billing-api';

// M15-16, liste des factures filtrée sur un patient (fiche 38, « Structure de la liste filtrée »,
// « Interactions » ; maquette facturation/06) contre l'API réelle (contrat 0.17.0), jamais de mock
// du backend. Le lien « Voir les factures » de la fiche patient arrive avec M15-21 : l'écran est
// ouvert ici par son adresse, /facturation?patient=:id. Comptes et factures jetables, créés par
// l'API ; axe-core en clair et en sombre.

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
});

async function openPatient(
  page: Page,
  id: string,
  extra = '',
): Promise<ReturnType<typeof invoiceList>> {
  await page.goto(`/fr/facturation?patient=${id}${extra}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Facturation' })).toBeVisible();
  return invoiceList(page);
}

test('M15-16 fiche 38 : puce « Patient : … », carte du patient, tableau sans colonne Patient, seules ses factures ; « Nouvelle facture » avec ce patient ; axe-core', async ({
  page,
  request,
}) => {
  test.setTimeout(150_000);
  const account = await createAccount(request, 'm15-16.patient', 'psychologist');
  await completeSettings(request);
  const lou = await createPatient(request, 'Lou F.');
  const max = await createPatient(request, 'Max E.');
  const louDue = await issue(request, await draft(request, lou));
  const louPaid = await issue(request, await draft(request, lou));
  await pay(request, louPaid.id, 6000);
  await issue(request, await draft(request, max));
  await signIn(page, account);
  const list = await openPatient(page, lou);

  // Puce à la place du champ de recherche ; carte à la place du bandeau ; pas de colonne Patient.
  await expect(list.chip).toHaveText('Patient : Lou F.');
  await expect(list.chip).toHaveAccessibleName('Retirer le filtre : patient Lou F.');
  // La recherche globale de la barre d'application reste ; seul le champ des filtres disparaît.
  await expect(page.locator('pm-invoice-filters').getByRole('searchbox')).toHaveCount(0);
  await expect(page.locator('pm-billing-kpis')).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Lou F.' })).toBeVisible();
  await expect(list.table.getByRole('columnheader', { name: 'Patient' })).toHaveCount(0);

  // La carte affiche les valeurs de GET /api/patients/{id}/billing, sans calcul.
  const billing = await readPatientBilling(request, lou);
  const figures = list.card.locator('.kpi');
  expect(squash(await figures.nth(0).locator('.val').textContent())).toBe(
    euros(billing.balanceDue),
  );
  await expect(figures.nth(0).locator('.ctx')).toContainText(
    `${billing.dueInvoiceCount} facture${billing.dueInvoiceCount > 1 ? 's' : ''} à régler`,
  );
  expect(squash(await figures.nth(2).locator('.val').textContent())).toBe(euros(billing.rate!));
  await expect(figures.nth(2).locator('.ctx')).toHaveText('tarif par défaut');
  await expect(list.card.getByRole('link', { name: 'Ouvrir le dossier' })).toHaveAttribute(
    'href',
    `/fr/patients/${lou}`,
  );

  // La liste ne montre que les factures de ce patient, dans l'ordre de l'API.
  const api = await listInvoices(request, `patientId=${lou}`);
  await expect(list.links).toHaveText(api.map((i) => i.number!));
  expect(api.map((i) => i.id).sort()).toEqual([louDue.id, louPaid.id].sort());
  await expect(page.locator('[aria-live="polite"]').filter({ hasText: 'Factures de' })).toHaveText(
    'Factures de Lou F., 2 factures',
  );
  // Pas de brouillon pour ce patient : pas de « Brouillons ».
  await expect(list.segment('Brouillons')).toHaveCount(0);

  // « Nouvelle facture » (bouton et touche N) ouvre l'éditeur avec ce patient.
  await expect(page.getByRole('link', { name: /Nouvelle facture/ })).toHaveAttribute(
    'href',
    `/fr/facturation/nouvelle?patient=${lou}`,
  );
  await axeBothThemes(page);
  await page.locator('body').press('n');
  await expect(page).toHaveURL(new RegExp(`/fr/facturation/nouvelle\\?patient=${lou}$`));
  // L'éditeur (M15-17) préremplit le patient sans rien créer : l'URL reste celle-ci.
  await expect(
    page.locator('pm-invoice-editor-page').getByRole('combobox', { name: 'Patient' }),
  ).toHaveValue('Lou F.');
  await expect(page).toHaveURL(new RegExp(`/fr/facturation/nouvelle\\?patient=${lou}$`));
});

test('M15-16 fiche 38 : la croix de la puce rend la liste entière et le bandeau ; l’URL n’a plus ?patient= ; les autres filtres restent', async ({
  page,
  request,
}) => {
  test.setTimeout(150_000);
  const account = await createAccount(request, 'm15-16.croix', 'psychologist');
  await completeSettings(request);
  const lou = await createPatient(request, 'Lou F.');
  const max = await createPatient(request, 'Max E.');
  const louDue = await issue(request, await draft(request, lou));
  const maxDue = await issue(request, await draft(request, max));
  await signIn(page, account);
  const list = await openPatient(page, lou, '&statut=due');
  await expect(list.links).toHaveText([louDue.number!]);

  await list.chip.click();
  await expect(page).toHaveURL(/\/fr\/facturation\?statut=due$/);
  await expect(list.chip).toHaveCount(0);
  await expect(page.locator('pm-billing-kpis .kpi')).toHaveCount(4);
  await expect(list.table.getByRole('columnheader', { name: 'Patient' })).toHaveCount(1);
  // Deux factures du même jour : l'ordre entre elles est celui du serveur (identifiant), lu dans
  // l'API plutôt que supposé.
  const due = await listInvoices(request, 'status=due');
  expect(due.map((i) => i.id).sort()).toEqual([louDue.id, maxDue.id].sort());
  await expect(list.links).toHaveText(due.map((i) => i.number!));
  await expect(list.segment('À régler')).toHaveAttribute('aria-pressed', 'true');

  // Le filtre ne suit pas vers les autres onglets ; revenir sur Factures rend la liste entière.
  await page.goto(`/fr/facturation?patient=${lou}`);
  await expect(list.chip).toBeVisible();
  const tabs = page.getByRole('navigation', { name: 'Facturation' });
  await tabs.getByRole('link', { name: /^À facturer/ }).click();
  await expect(page).toHaveURL(/\/fr\/facturation\/a-facturer$/);
  await tabs.getByRole('link', { name: 'Factures' }).click();
  await expect(page).toHaveURL(/\/fr\/facturation$/);
  await expect(list.chip).toHaveCount(0);
});

test('M15-16 fiche 38 : patient archivé, la carte le dit, « Encaisser » reste, « Nouvelle facture » sans ce patient', async ({
  page,
  request,
}) => {
  test.setTimeout(150_000);
  const account = await createAccount(request, 'm15-16.archive', 'psychologist');
  await completeSettings(request);
  const sam = await createPatient(request, 'Samir B.');
  const due = await issue(request, await draft(request, sam));
  await archivePatient(request, sam);
  await signIn(page, account);
  const list = await openPatient(page, sam);

  await expect(list.card).toContainText('Patient archivé');
  const row = list.row(due.number!);
  await row.hover();
  await expect(row.getByRole('link', { name: `Encaisser ${due.number}` })).toBeVisible();
  await expect(page.getByRole('link', { name: /Nouvelle facture/ })).toHaveAttribute(
    'href',
    '/fr/facturation/nouvelle',
  );
  await axeBothThemes(page);
});

test('M15-16 fiche 38 : ?patient= inconnu, toast « Patient introuvable » et liste entière', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);
  const account = await createAccount(request, 'm15-16.inconnu', 'psychologist');
  await completeSettings(request);
  const lou = await createPatient(request, 'Lou F.');
  const due = await issue(request, await draft(request, lou));
  await signIn(page, account);
  await page.goto('/fr/facturation?patient=00000000-0000-4000-8000-000000000000&statut=due');

  await expect(page.getByText('Patient introuvable')).toBeVisible();
  await expect(page).toHaveURL(/\/fr\/facturation\?statut=due$/);
  const list = invoiceList(page);
  await expect(list.chip).toHaveCount(0);
  await expect(page.locator('pm-billing-kpis .kpi')).toHaveCount(4);
  await expect(list.links).toHaveText([due.number!]);
  await expectNoAxeViolations(page);
});

test('M15-16 fiche 38 : solde payé par l’API, relu à l’arrivée : la ligne passe à « Payée » et le reste dû de la carte tombe à zéro (panneau en M15-18)', async ({
  page,
  request,
}) => {
  test.setTimeout(150_000);
  const account = await createAccount(request, 'm15-16.solde', 'psychologist');
  await completeSettings(request);
  const lou = await createPatient(request, 'Lou F.');
  const due = await issue(request, await draft(request, lou));
  await signIn(page, account);
  const list = await openPatient(page, lou);
  const row = list.row(due.number!);
  await row.hover();
  await expect(row.getByRole('link', { name: `Encaisser ${due.number}` })).toHaveAttribute(
    'href',
    `/fr/facturation/${due.number}?panneau=paiement`,
  );

  // Le panneau de paiement arrive avec la facture (M15-18) : le solde est payé ici par l'API, puis
  // l'écran relit la carte et la liste (aucun recalcul).
  await pay(request, due.id, 6000);
  await expect.poll(async () => (await readPatientBilling(request, lou)).balanceDue).toBe(0);
  await page.reload();
  await expect(list.row(due.number!).locator('pm-invoice-status')).toHaveText('Payée');
  expect(squash(await list.card.locator('.kpi').first().locator('.val').textContent())).toBe(
    euros(0),
  );
  await expect(list.card.locator('.kpi').first().locator('.ctx')).toHaveText('rien à régler');
});

test('M15-16 fiche 38 : liste vide d’un patient, « Aucune facture pour ce patient » et « Nouvelle facture »', async ({
  page,
  request,
}) => {
  test.setTimeout(90_000);
  const account = await createAccount(request, 'm15-16.patient-vide', 'psychologist');
  const cam = await createPatient(request, 'Camille B.');
  await signIn(page, account);
  await openPatient(page, cam);
  const empty = page.locator('pm-invoices-page .list pm-state');
  await expect(empty).toContainText('Aucune facture pour ce patient');
  await axeBothThemes(page);
  await empty.getByRole('button', { name: 'Nouvelle facture' }).click();
  await expect(page).toHaveURL(new RegExp(`/fr/facturation/nouvelle\\?patient=${cam}$`));
  // L'éditeur (M15-17) préremplit le patient sans rien créer : l'URL reste celle-ci.
  await expect(
    page.locator('pm-invoice-editor-page').getByRole('combobox', { name: 'Patient' }),
  ).toHaveValue('Camille B.');
  await expect(page).toHaveURL(new RegExp(`/fr/facturation/nouvelle\\?patient=${cam}$`));
});
