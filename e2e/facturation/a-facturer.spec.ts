import { APIRequestContext, expect, Page, test } from '@playwright/test';

import { createAccount, signIn } from '../preferences/accounts';
import { expectNoAxeViolations } from '../support/axe';
import { API } from '../support/env';
import {
  archivePatient,
  axeBothThemes,
  billableIds,
  closedSession,
  completeSettings,
  createPatient,
  draftFromSessions,
  euros,
  listInvoices,
  ok,
  parisDay,
  readInvoice,
  readSummary,
  squash,
} from './billing-api';

// M15-19, « À facturer » (fiche 34, maquette facturation/02) contre l'API réelle (contrat 0.17.0),
// jamais de mock du backend. Chaque test crée son compte jetable, ses réglages, ses patients et ses
// séances closes par l'API (la session du compte est portée par le contexte `request`) ; rien
// n'est écrit dans un compte du seed. Les valeurs attendues (ordre, tarifs, compteurs) sont lues
// dans l'API, jamais recalculées : l'écran ne fait qu'afficher, et n'additionne aucun montant
// (G Q69). Une écriture se vérifie par `expect.poll` sur l'API. Deux séances closes le même jour
// n'ont pas d'ordre garanti entre elles : les lignes se comparent à la réponse de l'API, jamais à
// un ordre supposé. axe-core en clair et en sombre. Les contrôles sont visés dans leur composant
// (la barre d'application a sa propre recherche).

/** Compte rendu de séance : ne doit jamais paraître ni être demandé (fiche 34, Accessibilité). */
const CLINICAL = 'Compte rendu confidentiel : deuil récent';

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
});

interface BillableRead {
  groups: {
    patient: { id: string; displayName: string; archived: boolean };
    rate: number | null;
    rateSource: string;
    sessions: {
      sessionEntryId: string;
      amount: number | null;
      serviceId: string | null;
      rateSource: string;
    }[];
  }[];
  dismissedCount: number;
}

const readBillable = (api: APIRequestContext) =>
  ok<BillableRead>(api.get(`${API}/api/billing/billable-sessions?until=${parisDay()}`));

/** Tarif du patient (profil de facturation, centimes). */
async function setPatientRate(api: APIRequestContext, id: string, rate: number): Promise<void> {
  await ok(api.put(`${API}/api/patients/${id}/billing-profile`, { data: { rate } }));
}

async function addService(api: APIRequestContext, label: string, price: number): Promise<string> {
  return (
    await ok<{ id: string }>(
      api.post(`${API}/api/me/billing-services`, { data: { label, durationMin: 60, price } }),
    )
  ).id;
}

/** L'écran « À facturer » : ses blocs, visés dans leur composant. */
function billable(page: Page) {
  const root = page.locator('pm-billable-page');
  const tabs = page.getByRole('navigation', { name: 'Facturation' });
  return {
    root,
    group: (name: string) => root.getByRole('region', { name, exact: true }),
    groups: root.locator('pm-billable-group section'),
    rows: root.locator('pm-billable-table tbody tr'),
    bar: root.locator('pm-billable-selection-bar'),
    status: root.locator('pm-billable-selection-bar [role="status"]'),
    rail: root.locator('pm-billable-rail'),
    created: root.locator('pm-billable-rail .created'),
    dismissed: root.locator('pm-billable-rail .dismissed'),
    state: root.locator('.main pm-state'),
    badge: tabs.getByRole('link', { name: /^À facturer/ }).locator('.badge'),
    button: (name: string) => root.getByRole('button', { name, exact: true }),
    toast: (text: string) => page.locator('pm-toast-outlet .toast').filter({ hasText: text }),
  };
}

async function open(page: Page, query = '') {
  await page.goto(`/fr/facturation/a-facturer${query}`);
  const view = billable(page);
  await expect(view.root.locator('pm-billable-toolbar')).toBeVisible();
  return view;
}

/** Requêtes de la page vers le dossier clinique (entrées, séances, chronologie). */
function watchClinical(page: Page): string[] {
  const calls: string[] = [];
  page.on('request', (req) => {
    // La liste des patients (page d'arrivée après la connexion) lit les vues d'ensemble : seules
    // comptent les requêtes parties pendant qu'une page du module est affichée.
    if (!new URL(page.url()).pathname.includes('/facturation')) return;
    const path = new URL(req.url()).pathname;
    const clinical =
      /^\/api\/entries\b/.test(path) ||
      /^\/api\/sessions\/[^/]+$/.test(path) ||
      /^\/api\/patients\/[^/]+\/(entries|timeline|overview)/.test(path);
    if (clinical) calls.push(path);
  });
  return calls;
}

test('M15-19 fiche 34 critères 1 et 2 : une séance close d’un patient qui a un tarif apparaît, le compteur augmente de un, aucune facture ; ordre et tarifs de l’API ; rien de clinique ; axe-core clair et sombre', async ({
  page,
  request,
}) => {
  test.setTimeout(150_000);
  const account = await createAccount(request, 'm15-19.arrivee', 'psychologist');
  await completeSettings(request);
  const paul = await createPatient(request, 'Paul Renaud');
  const helene = await createPatient(request, 'Hélène Roussel');
  await setPatientRate(request, helene, 7000);
  await closedSession(request, paul, CLINICAL);
  await expect.poll(async () => (await readSummary(request)).billableCount).toBe(1);
  await signIn(page, account);

  const clinical = watchClinical(page);
  let view = await open(page);
  await expect(view.group('Paul Renaud')).toBeVisible();
  await expect(view.badge).toHaveText('1');

  // Critère 1 : clore une séance d'Hélène (tarif du patient) la fait arriver ; compteur + 1.
  await closedSession(request, helene, CLINICAL);
  await expect.poll(async () => (await readSummary(request)).billableCount).toBe(2);
  view = await open(page);
  await expect(view.group('Hélène Roussel')).toBeVisible();
  await expect(view.badge).toHaveText('2');
  expect(await listInvoices(request)).toEqual([]);

  // Critère 2 : ordre des groupes et des séances, tarifs et montants : ceux de l'API.
  const api = await readBillable(request);
  await expect(view.groups).toHaveCount(api.groups.length);
  for (const [index, group] of api.groups.entries()) {
    const region = view.groups.nth(index);
    await expect(region).toHaveAttribute('aria-label', group.patient.displayName);
    expect(squash(await region.locator('.grp-head').textContent())).toContain(
      `${euros(group.rate!)} la séance`,
    );
    const amounts = (await region.locator('tbody td.num').allTextContents()).map(squash);
    expect(amounts).toEqual(group.sessions.map((s) => euros(s.amount!)));
  }
  expect(api.groups.find((g) => g.patient.id === helene)?.rateSource).toBe('patient');

  // Aucun titre, note ou contenu de séance n'est affiché ni demandé.
  await expect(view.root).not.toContainText(CLINICAL);
  expect(clinical).toEqual([]);
  await axeBothThemes(page);
});

test('M15-19 fiche 34 critères 3 et 4 : deux patients cochés → « Créer 2 brouillons », le rail les nomme, la région de statut annonce le nombre ; création : deux brouillons, liste et compteur relus, « Voir les brouillons »', async ({
  page,
  request,
}) => {
  test.setTimeout(150_000);
  const account = await createAccount(request, 'm15-19.lot', 'psychologist');
  await completeSettings(request);
  const lea = await createPatient(request, 'Léa Martin');
  const nour = await createPatient(request, 'Nour Khalil');
  await closedSession(request, lea, CLINICAL);
  await closedSession(request, lea, CLINICAL);
  await closedSession(request, nour, CLINICAL);
  // La clôture arrive dans « À facturer » en asynchrone (écouteur de l'API) : on l'attend.
  await expect.poll(() => billableIds(request, lea)).toHaveLength(2);
  await expect.poll(() => billableIds(request, nour)).toHaveLength(1);
  await signIn(page, account);

  const view = await open(page);
  await expect(view.badge).toHaveText('3');
  await expect(view.created).toContainText(
    'Sélectionnez des séances pour préparer leurs factures.',
  );
  await expect(view.status).toHaveText('');

  const leaBox = view.group('Léa Martin').getByRole('checkbox', { name: 'Léa Martin, 2 séances' });
  await leaBox.check();
  await expect(leaBox).toBeFocused();
  await view.group('Nour Khalil').getByRole('checkbox').nth(1).check();
  // La région de statut annonce le nombre ; le focus reste sur la case cochée.
  await expect(view.status).toHaveText('3 séances sélectionnées, 2 patients');
  await expect(view.group('Nour Khalil').getByRole('checkbox').nth(1)).toBeFocused();
  await expect(view.button('Créer 2 brouillons')).toBeVisible();
  await expect(view.created.locator('li')).toHaveCount(2);
  await expect(view.created.locator('li').nth(0)).toContainText('Léa Martin');
  await expect(view.created.locator('li').nth(1)).toContainText('Nour Khalil');
  await expect(view.created).toContainText('2 brouillons · 3 séances');
  // G Q69 : ni la barre ni le rail n'additionnent de montant.
  await expect(view.bar).not.toContainText('€');
  await expect(view.created).not.toContainText('€');
  await axeBothThemes(page);

  await view.button('Créer 2 brouillons').click();
  await expect.poll(async () => (await listInvoices(request, 'status=draft')).length).toBe(2);
  const drafts = await listInvoices(request, 'status=draft');
  expect(drafts.map((d) => d.patient.displayName).sort()).toEqual(['Léa Martin', 'Nour Khalil']);
  await expect.poll(() => billableIds(request, lea)).toEqual([]);
  await expect.poll(() => billableIds(request, nour)).toEqual([]);
  await expect(view.state).toContainText('Tout est facturé');
  await expect(view.badge).toHaveCount(0);
  const toast = view.toast('2 brouillons créés.');
  await expect(toast).toBeVisible();
  for (const draft of drafts) {
    await expect(toast).toContainText(`${draft.patient.displayName} (`);
  }
  await toast.getByRole('button', { name: 'Voir les brouillons' }).click();
  await expect(page).toHaveURL(/\/fr\/facturation\?statut=draft$/);
});

test('M15-19 fiche 34 critère 5 : « Facturer » sur un groupe ouvre l’éditeur avec ce patient et toutes ses séances en lignes', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);
  const account = await createAccount(request, 'm15-19.facturer', 'psychologist');
  await completeSettings(request);
  const patient = await createPatient(request, 'Camille Roy');
  const first = await closedSession(request, patient, CLINICAL);
  const second = await closedSession(request, patient, CLINICAL);
  await expect.poll(() => billableIds(request, patient)).toHaveLength(2);
  await signIn(page, account);

  const view = await open(page);
  await view.group('Camille Roy').getByRole('button', { name: 'Facturer Camille Roy' }).click();
  await expect(page).toHaveURL(/\/fr\/facturation\/brouillons\/[0-9a-f-]{36}$/);
  const id = page.url().split('/').pop()!;
  const draft = await readInvoice(request, id);
  expect(draft.status).toBe('draft');
  expect(draft.lines.map((line) => line.sessionEntryId).sort()).toEqual([first, second].sort());
  await expect(
    page.locator('pm-invoice-editor-page').getByRole('combobox', { name: 'Patient' }),
  ).toHaveValue('Camille Roy');
});

test('M15-19 fiche 34 critère 6 : un groupe sans tarif ne peut pas être coché, son avertissement décrit les cases, il mène aux réglages ; axe-core', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);
  // Ni prestation ni tarif du patient : rateSource none.
  const account = await createAccount(request, 'm15-19.sanstarif', 'psychologist');
  const patient = await createPatient(request, 'Samia Benali');
  await closedSession(request, patient, CLINICAL);
  await expect
    .poll(async () => (await readBillable(request)).groups[0]?.rateSource ?? null)
    .toBe('none');
  await signIn(page, account);

  const view = await open(page);
  const group = view.group('Samia Benali');
  const warning = group.locator('.warn');
  await expect(warning).toHaveText('Aucun tarif pour ce patient ni pour une séance');
  const boxes = group.getByRole('checkbox');
  await expect(boxes).toHaveCount(2);
  await expect(boxes.nth(0)).toBeDisabled();
  await expect(boxes.nth(1)).toBeDisabled();
  await expect(boxes.nth(1)).toHaveAccessibleDescription(
    'Aucun tarif pour ce patient ni pour une séance',
  );
  await expect(group.locator('td.num')).toHaveText('à fixer');
  await expect(group.getByRole('button', { name: /^Facturer/ })).toHaveCount(0);
  await expect(view.root.locator('pm-billable-toolbar').getByRole('checkbox')).toBeDisabled();
  await axeBothThemes(page);

  await group.getByRole('link', { name: 'Renseigner le tarif' }).click();
  await expect(page).toHaveURL(/\/fr\/facturation\/reglages#prestations$/);
});

test('M15-19 fiche 34 critère 7 : « Ne pas facturer » retire la séance, « Annuler » la remet ; elle se retrouve sous « Écartées », d’où « Remettre à facturer » la rend', async ({
  page,
  request,
}) => {
  test.setTimeout(150_000);
  const account = await createAccount(request, 'm15-19.ecarter', 'psychologist');
  await completeSettings(request);
  const patient = await createPatient(request, 'Théo Morel');
  await closedSession(request, patient, CLINICAL);
  await closedSession(request, patient, CLINICAL);
  await expect.poll(() => billableIds(request, patient)).toHaveLength(2);
  await signIn(page, account);

  const view = await open(page);
  const group = view.group('Théo Morel');
  await expect(group.locator('tbody tr')).toHaveCount(2);

  await group
    .getByRole('button', { name: /^Plus, séance du/ })
    .first()
    .click();
  await page.getByRole('menuitem', { name: 'Ne pas facturer' }).click();
  await expect.poll(async () => (await billableIds(request, patient)).length).toBe(1);
  await expect(group.locator('tbody tr')).toHaveCount(1);
  await expect(view.dismissed).toContainText(
    '1 séance marquée « ne pas facturer » ces 90 derniers jours.',
  );
  const toast = view.toast('marquée « ne pas facturer »');
  await expect(toast).toBeVisible();
  await toast.getByRole('button', { name: 'Annuler' }).click();
  await expect.poll(async () => (await billableIds(request, patient)).length).toBe(2);
  await expect(group.locator('tbody tr')).toHaveCount(2);

  // De nouveau écartée : « Les afficher » la montre, « Remettre à facturer » la rend.
  await group
    .getByRole('button', { name: /^Plus, séance du/ })
    .first()
    .click();
  await page.getByRole('menuitem', { name: 'Ne pas facturer' }).click();
  await expect.poll(async () => (await billableIds(request, patient)).length).toBe(1);
  await view.dismissed.getByRole('button', { name: 'Les afficher' }).click();
  const line = view.dismissed.locator('.ecart li');
  await expect(line).toHaveCount(1);
  await expect(line).toContainText('Théo Morel');
  await axeBothThemes(page);
  await line.getByRole('button', { name: /^Remettre à facturer/ }).click();
  await expect.poll(async () => (await billableIds(request, patient)).length).toBe(2);
  await expect(group.locator('tbody tr')).toHaveCount(2);
  await expect(view.dismissed.locator('pm-state')).toContainText('Aucune séance écartée');
});

test('M15-19 fiche 34 critère 8 : séance facturée depuis un autre onglet entre-temps : 409, toast, liste relue, aucun doublon', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);
  const account = await createAccount(request, 'm15-19.conflit', 'psychologist');
  await completeSettings(request);
  const patient = await createPatient(request, 'Marie Dubois');
  const session = await closedSession(request, patient, CLINICAL);
  await expect.poll(() => billableIds(request, patient)).toHaveLength(1);
  await signIn(page, account);

  const view = await open(page);
  const group = view.group('Marie Dubois');
  await group.getByRole('checkbox').nth(1).check();
  await expect(view.button('Créer le brouillon')).toBeVisible();

  // Un autre onglet (ici, l'API avec la même session) facture la séance.
  await draftFromSessions(request, patient, [session]);
  await view.button('Créer le brouillon').click();
  await expect(view.toast('facturée entre-temps')).toBeVisible();
  await expect(group).toHaveCount(0);
  await expect(view.state).toContainText('Tout est facturé');
  await expect(view.status).toHaveText('');
  expect(await listInvoices(request, 'status=draft')).toHaveLength(1);
});

test('M15-19 fiche 34 critère 9 : état vide « Tout est facturé », pas de compteur sur l’onglet ; axe-core', async ({
  page,
  request,
}) => {
  test.setTimeout(90_000);
  const account = await createAccount(request, 'm15-19.vide', 'psychologist');
  await signIn(page, account);
  const view = await open(page);
  await expect(view.state).toContainText('Tout est facturé');
  await expect(view.state).toContainText('Les prochaines séances terminées apparaîtront ici.');
  await expect(view.badge).toHaveCount(0);
  await expect(view.status).toHaveText('');
  await axeBothThemes(page);
});

test('M15-19 fiche 34 : vue par date (?vue=date), ?jusqu=, tarif d’une séance (Q87, retour au calcul), patient archivé en lecture seule ; axe-core fenêtre ouverte', async ({
  page,
  request,
}) => {
  test.setTimeout(180_000);
  const account = await createAccount(request, 'm15-19.vues', 'psychologist');
  await completeSettings(request);
  const bilan = await addService(request, 'Bilan psychologique', 9000);
  const ines = await createPatient(request, 'Inès Garnier');
  await setPatientRate(request, ines, 7000);
  const yanis = await createPatient(request, 'Yanis Perrin');
  const samir = await createPatient(request, 'Samir Bouzid');
  const session = await closedSession(request, ines, CLINICAL);
  await closedSession(request, yanis, CLINICAL);
  await closedSession(request, samir, CLINICAL);
  await expect.poll(() => billableIds(request, ines)).toHaveLength(1);
  await expect.poll(() => billableIds(request, yanis)).toHaveLength(1);
  await expect.poll(() => billableIds(request, samir)).toHaveLength(1);
  await archivePatient(request, samir);
  await signIn(page, account);

  // Patient archivé : son groupe reste, en lecture seule.
  let view = await open(page);
  const archived = view.group('Samir Bouzid, patient archivé');
  await expect(archived).toBeVisible();
  await expect(archived.locator('.chip')).toHaveText('Patient archivé');
  await expect(archived.getByRole('checkbox').nth(0)).toBeDisabled();
  await expect(archived.getByRole('checkbox').nth(1)).toBeDisabled();
  await expect(archived.getByRole('button')).toHaveCount(0);

  // Vue par date : mêmes séances, sans regroupement, le patient après la case.
  await view.root
    .getByRole('group', { name: 'Regroupement' })
    .getByRole('button', { name: 'Par date' })
    .click();
  await expect(page).toHaveURL(/\/fr\/facturation\/a-facturer\?vue=date$/);
  await expect(view.groups).toHaveCount(0);
  await expect(view.rows).toHaveCount(3);
  expect((await view.rows.locator('.nm').allTextContents()).sort()).toEqual([
    'Inès Garnier',
    'Samir Bouzid',
    'Yanis Perrin',
  ]);
  await axeBothThemes(page);

  // ?jusqu= : les séances d'aujourd'hui sont hors de la liste d'hier.
  view = await open(page, `?vue=date&jusqu=${parisDay(-1)}`);
  await expect(view.state).toContainText('Tout est facturé');
  view = await open(page);

  // Changer le tarif : une autre prestation reprend son prix, envoyé avec elle (Q87).
  const group = view.group('Inès Garnier');
  await group.getByRole('button', { name: /^Plus, séance du/ }).click();
  await page.getByRole('menuitem', { name: 'Changer le tarif de cette séance' }).click();
  const dialog = group.getByRole('dialog', { name: 'Changer le tarif de cette séance' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('textbox', { name: 'Montant' })).toBeFocused();
  await expect(dialog.getByRole('textbox', { name: 'Montant' })).toHaveValue('70,00');
  await dialog
    .getByRole('combobox', { name: 'Prestation' })
    .selectOption({ label: 'Bilan psychologique' });
  await expect(dialog.getByRole('textbox', { name: 'Montant' })).toHaveValue('90,00');
  await axeBothThemes(page);
  await dialog.getByRole('button', { name: 'Enregistrer' }).click();
  await expect
    .poll(async () => {
      const read = await readBillable(request);
      const s = read.groups.flatMap((g) => g.sessions).find((x) => x.sessionEntryId === session);
      return [s?.amount, s?.serviceId, s?.rateSource];
    })
    .toEqual([9000, bilan, 'session']);
  await expect(dialog).toHaveCount(0);
  await expect
    .poll(async () => squash(await group.locator('td.num').textContent()))
    .toBe(euros(9000));

  // « Revenir au tarif calculé » : le tarif du patient (7000), tel que l'API le relit.
  await group.getByRole('button', { name: /^Plus, séance du/ }).click();
  await page.getByRole('menuitem', { name: 'Changer le tarif de cette séance' }).click();
  await expect
    .poll(async () => squash(await dialog.locator('.hint').textContent()))
    .toContain(`Tarif calculé : ${euros(7000)}.`);
  await dialog.getByRole('button', { name: 'Revenir au tarif calculé' }).click();
  await expect
    .poll(async () => {
      const read = await readBillable(request);
      const s = read.groups.flatMap((g) => g.sessions).find((x) => x.sessionEntryId === session);
      return [s?.amount, s?.rateSource];
    })
    .toEqual([7000, 'patient']);
  await expect(dialog).toHaveCount(0);
});

test('M15-19 fiche 34 : sous 600 px, une carte par patient, barre de sélection en bas, « Écartées » sous la liste ; aucun défilement horizontal ; axe-core', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);
  const account = await createAccount(request, 'm15-19.mobile', 'psychologist');
  await completeSettings(request);
  const patient = await createPatient(request, 'Hugo Lefèvre');
  await closedSession(request, patient, CLINICAL);
  await expect.poll(() => billableIds(request, patient)).toHaveLength(1);
  await signIn(page, account);
  await page.setViewportSize({ width: 375, height: 800 });

  const view = await open(page);
  const group = view.group('Hugo Lefèvre');
  await expect(group).toBeVisible();
  await expect(view.created).toBeHidden();
  await expect(view.dismissed).toBeVisible();
  await group.getByRole('checkbox').nth(1).check();
  await expect(view.status).toHaveText('1 séance sélectionnée, 1 patient');
  await expect(view.button('Créer le brouillon')).toBeVisible();
  await expect(group.getByRole('button', { name: 'Facturer Hugo Lefèvre' })).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth,
  );
  expect(overflow).toBe(true);
  await expectNoAxeViolations(page);
});
