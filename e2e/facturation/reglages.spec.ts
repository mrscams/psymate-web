import { APIRequestContext, expect, Page, test } from '@playwright/test';

import { createAccount, signIn } from '../preferences/accounts';
import { expectNoAxeViolations } from '../support/axe';
import { API } from '../support/env';

// M15-15, réglages de facturation (fiche 39, maquette facturation/07) contre l'API réelle (contrat
// 0.17.0, seed small), jamais de mock du backend. Chaque test crée son compte jetable : les
// réglages du praticien du seed, dont les autres specs de facturation ont besoin complets, ne sont
// jamais écrits. Les écritures préparatoires (patient, factures, paiements) passent par l'API avec
// la session du compte (le contexte `request` la porte depuis la confirmation de l'e-mail).

const MENTION_EXEMPT = 'TVA non applicable, article 261-4-1° du Code général des impôts';
const MENTION_FRANCHISE = 'TVA non applicable, article 293 B du Code général des impôts';
/** IBAN d'exemple dont la clé mod 97 est juste ; le même avec la clé fausse. */
const IBAN = 'FR7630006000011234567890189';
const IBAN_BAD = 'FR7630006000011234567890188';
const PASSWORD = 'Fil-Rouge-Clinique-2026';

/** SIRET factice à clé de Luhn juste (14 chiffres), différent à chaque appel. */
function siret(): string {
  const base = Array.from({ length: 13 }, () => Math.floor(Math.random() * 10)).join('');
  for (let check = 0; check < 10; check++) {
    const digits = base + check;
    let sum = 0;
    [...digits].reverse().forEach((c, i) => {
      const n = Number(c) * (i % 2 ? 2 : 1);
      sum += n > 9 ? n - 9 : n;
    });
    if (sum % 10 === 0) return digits;
  }
  throw new Error('inatteignable');
}

/** Le même SIRET avec une clé de Luhn fausse. */
function badSiret(valid: string): string {
  return valid.slice(0, 13) + ((Number(valid[13]) + 1) % 10);
}

async function ok<T>(response: Promise<import('@playwright/test').APIResponse>): Promise<T> {
  const res = await response;
  expect(res.ok(), `${res.status()} ${await res.text()}`).toBe(true);
  return (res.status() === 204 ? undefined : await res.json()) as T;
}

interface Settings {
  identity: { name: string; title: string | null; professionalNumber: string | null };
  missing: string[];
  numbering: { invoicePrefix: string; locked: boolean };
  payment: { acceptedModes: string[]; ibanLast4: string | null };
}

const readSettings = (api: APIRequestContext) =>
  ok<Settings>(api.get(`${API}/api/me/billing-settings`));

/** Réglages complets par l'API (PUT remplace tout ; numbering toujours envoyé). */
async function completeSettings(api: APIRequestContext): Promise<void> {
  await ok(
    api.put(`${API}/api/me/billing-settings`, {
      data: {
        siret: siret(),
        addressLines: '12 rue des Lilas\n75011 Paris',
        numbering: { invoicePrefix: 'F', creditNotePrefix: 'AV' },
      },
    }),
  );
  await ok(
    api.post(`${API}/api/me/billing-services`, {
      data: { label: 'Séance de psychothérapie', durationMin: 50, price: 6000 },
    }),
  );
}

async function createPatient(api: APIRequestContext): Promise<string> {
  return (
    await ok<{ id: string }>(api.post(`${API}/api/patients`, { data: { displayName: 'Lou F.' } }))
  ).id;
}

interface Invoice {
  id: string;
  nextNumberPreview?: string;
  number?: string;
  issuer: { vatMention: string | null };
  lines: { unitPrice: number }[];
}

async function draft(
  api: APIRequestContext,
  patientId: string,
  line: { label: string; unitPrice: number; serviceId?: string } = {
    label: 'Séance de psychothérapie',
    unitPrice: 6000,
  },
): Promise<Invoice> {
  return ok<Invoice>(api.post(`${API}/api/invoices`, { data: { patientId, lines: [line] } }));
}

async function issue(api: APIRequestContext, invoice: Invoice): Promise<Invoice> {
  return ok<Invoice>(
    api.post(`${API}/api/invoices/${invoice.id}/issue`, {
      data: { expectedNumber: invoice.nextNumberPreview },
    }),
  );
}

const readInvoice = (api: APIRequestContext, id: string) =>
  ok<Invoice>(api.get(`${API}/api/invoices/${id}`));

async function setTheme(page: Page, theme: 'light' | 'dark'): Promise<void> {
  await page.evaluate((value) => document.documentElement.setAttribute('data-theme', value), theme);
}

async function axeBothThemes(page: Page): Promise<void> {
  await expectNoAxeViolations(page);
  await setTheme(page, 'dark');
  await expectNoAxeViolations(page);
  await setTheme(page, 'light');
}

function settingsPage(page: Page) {
  const form = page.locator('pm-billing-settings-page form.panel');
  return {
    form,
    toc: page.getByRole('navigation', { name: 'Rubriques des réglages' }),
    siret: page.getByLabel('N° SIRET'),
    address: page.getByLabel('Adresse du cabinet'),
    save: form.getByRole('button', { name: 'Enregistrer', exact: true }),
    bar: page.locator('.savebar [role="status"]'),
    preview: page.locator('pm-settings-preview'),
    mention: page.locator('[data-testid="preview-mention"]'),
    regime: (name: string) => page.getByRole('radio', { name }),
    error: (field: string) => page.locator(`#field-${field}-error`),
  };
}

async function open(page: Page, hash = ''): Promise<ReturnType<typeof settingsPage>> {
  await page.goto(`/fr/facturation/reglages${hash}`);
  const s = settingsPage(page);
  await expect(s.form).toBeVisible();
  return s;
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
});

test('M15-15 critères 1, 2, 3 et 4 : identité verrouillée, SIRET, prestation, franchise en base, numérotation verrouillée ; axe-core clair et sombre', async ({
  page,
  request,
}) => {
  test.setTimeout(150_000);
  const account = await createAccount(request, 'm15-15.reglages', 'psychologist');
  const before = await readSettings(request);
  expect(before.missing).toContain('siret');
  await signIn(page, account);

  // Arrivée depuis un avertissement (#identite) : rubrique en vue, focus sur le SIRET manquant.
  const s = await open(page, '#identite');
  await expect(s.siret).toBeFocused();
  await expect(s.toc.getByRole('link', { name: 'Identité' })).toHaveAttribute(
    'aria-current',
    'true',
  );
  await expect(page).toHaveTitle('Réglages · Facturation · PsyMate');
  await axeBothThemes(page);

  // Critère 1 : nom, titre et numéro professionnel du dossier, verrouillés.
  const name = page.getByLabel('Nom', { exact: true });
  await expect(name).toHaveValue(before.identity.name);
  await expect(name).toHaveAttribute('readonly', '');
  await expect(name).toHaveAccessibleDescription('Se modifie dans votre dossier professionnel');
  await expect(page.getByLabel('Titre', { exact: true })).toHaveValue(before.identity.title ?? '');
  await expect(page.getByLabel('N° ADELI ou RPPS')).toHaveValue(
    before.identity.professionalNumber ?? '',
  );
  await expect(page.getByLabel('N° ADELI ou RPPS')).toHaveAttribute('readonly', '');

  // Critère 2 : un SIRET qui n'a pas 14 chiffres est refusé sous le champ.
  const valid = siret();
  await s.siret.fill(valid.slice(0, 13));
  await expect(s.bar).toHaveText('Modifications non enregistrées : N° SIRET');
  await s.save.click();
  await expect(s.error('siret')).toHaveText('Format invalide.');
  // 14 chiffres, clé de Luhn fausse : SIRET_INVALID du serveur, sous le champ.
  await s.siret.fill(badSiret(valid));
  await s.save.click();
  await expect(s.error('siret')).not.toBeEmpty();
  await expect(s.siret).toHaveAttribute('aria-invalid', 'true');
  // Valide : enregistré, retiré de missing ; la barre revient à l'état neutre.
  await s.siret.fill(valid);
  await s.address.fill('12 rue des Lilas\n75011 Paris');
  await s.save.click();
  await expect(page.getByText('Réglages enregistrés')).toBeVisible();
  await expect(s.bar).toHaveText('');
  expect((await readSettings(request)).missing).not.toContain('siret');

  // Prestation ajoutée par le panneau (enregistrée tout de suite), puis relue dans la liste.
  await page.getByRole('button', { name: 'Ajouter une prestation' }).click();
  const panel = page.getByRole('dialog', { name: 'Ajouter une prestation' });
  await panel.getByLabel('Désignation sur la facture').fill('Séance de psychothérapie');
  await panel.getByLabel('Durée (facultatif)').fill('50');
  await panel.getByLabel('Tarif').fill('60,00');
  await expectNoAxeViolations(page);
  await panel.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(panel).toBeHidden();
  await expect(page.locator('pm-services-table tbody tr')).toHaveCount(1);
  await expect(page.locator('pm-services-table tbody')).toContainText('60,00');
  expect((await readSettings(request)).missing).toEqual([]);

  // Critère 2 (suite) : l'émission n'est plus bloquée.
  const patientId = await createPatient(request);
  const first = await issue(request, await draft(request, patientId));
  expect(first.number).toMatch(/^F-\d{4}-0001$/);
  expect(first.issuer.vatMention).toBe(MENTION_EXEMPT);

  // Critère 3 : « Franchise en base » change la mention de l'aperçu immédiatement…
  await page.reload();
  await expect(s.form).toBeVisible();
  await expect(s.mention).toHaveText(`${MENTION_EXEMPT}.`);
  // La feuille reste en clair en thème sombre (tokens --paper-*), comme le PDF ; la carte, non.
  const colors = () =>
    page.evaluate(() => {
      const paper = getComputedStyle(document.querySelector('pm-settings-preview .paper')!);
      const card = getComputedStyle(document.querySelector('pm-billing-settings-page form.panel')!);
      return { paper: paper.backgroundColor, text: paper.color, card: card.backgroundColor };
    });
  const light = await colors();
  expect(light.paper).toBe('rgb(255, 255, 255)');
  await setTheme(page, 'dark');
  const dark = await colors();
  expect(dark.paper).toBe('rgb(255, 255, 255)');
  expect(dark.text).toBe(light.text);
  expect(dark.card).not.toBe(light.card);
  await setTheme(page, 'light');
  await s.regime('Franchise en base').check();
  await expect(s.mention).toHaveText(`${MENTION_FRANCHISE}.`);
  await expect(s.bar).toHaveText('Modifications non enregistrées : TVA');
  await s.save.click();
  await expect(page.getByText('Réglages enregistrés')).toBeVisible();
  // … et dans les factures émises ensuite ; la facture déjà émise garde sa mention.
  const second = await issue(request, await draft(request, patientId));
  expect(second.issuer.vatMention).toBe(MENTION_FRANCHISE);
  expect((await readInvoice(request, first.id)).issuer.vatMention).toBe(MENTION_EXEMPT);

  // Critère 4 : après une première émission, préfixes verrouillés ; aucun champ de numéro.
  await page.reload();
  await expect(s.form).toBeVisible();
  const numbering = page.locator('#numerotation');
  await expect(numbering.getByLabel('Factures')).toHaveAttribute('readonly', '');
  await expect(numbering.getByLabel('Avoirs')).toHaveAttribute('readonly', '');
  await expect(numbering.locator('input')).toHaveCount(2);
  await expect(page.locator('[data-testid="next-number"]')).toHaveText(/^F-\d{4}-0003$/);
  await axeBothThemes(page);
});

test('M15-15 : préfixes modifiables avant la première facture ; 409 NUMBERING_LOCKED les verrouille', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);
  const account = await createAccount(request, 'm15-15.numerotation', 'psychologist');
  await completeSettings(request);
  await signIn(page, account);
  const s = await open(page, '#numerotation');
  const prefix = page.locator('#numerotation').getByLabel('Factures');
  await expect(prefix).not.toHaveAttribute('readonly', '');
  await expect(page.getByText("Modifiables tant qu'aucune facture n'est émise.")).toBeVisible();
  await expect(page.locator('[data-testid="next-number"]')).toHaveText(/^F-\d{4}-0001$/);
  await axeBothThemes(page);

  await prefix.fill('FA');
  await expect(s.bar).toHaveText('Modifications non enregistrées : Numérotation');
  // Une première facture est émise entre-temps (autre onglet).
  await issue(request, await draft(request, await createPatient(request)));
  await s.save.click();
  await expect(
    page.getByText("Une première facture vient d'être émise : les préfixes ne se modifient plus."),
  ).toBeVisible();
  await expect(prefix).toHaveValue('F');
  await expect(prefix).toHaveAttribute('readonly', '');
  expect((await readSettings(request)).numbering).toMatchObject({
    invoicePrefix: 'F',
    locked: true,
  });
});

test('M15-15 critères 5 et 6 : prestation par défaut, tarif changé sans toucher aux factures', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);
  const account = await createAccount(request, 'm15-15.prestations', 'psychologist');
  await completeSettings(request);
  const couple = await ok<{ id: string }>(
    request.post(`${API}/api/me/billing-services`, {
      data: { label: 'Séance de couple', durationMin: 75, price: 8000 },
    }),
  );
  const patientId = await createPatient(request);
  const issued = await issue(
    request,
    await draft(request, patientId, {
      label: 'Séance de couple',
      unitPrice: 8000,
      serviceId: couple.id,
    }),
  );
  const open_ = await draft(request, patientId, {
    label: 'Séance de couple',
    unitPrice: 8000,
    serviceId: couple.id,
  });
  await signIn(page, account);
  await open(page, '#prestations');

  // Critère 6 : la prestation par défaut ne se retire pas (409 SERVICE_IS_DEFAULT, dans le panneau).
  const rows = page.locator('pm-services-table tbody tr');
  await expect(rows).toHaveCount(2);
  const radio = (label: string) =>
    page.getByRole('radio', { name: `Prestation par défaut : ${label}` });
  await expect(radio('Séance de psychothérapie')).toBeChecked();
  await page.getByRole('button', { name: 'Modifier Séance de psychothérapie' }).click();
  const panel = page.getByRole('dialog', { name: 'Modifier la prestation' });
  await expect(panel.getByRole('checkbox')).toBeDisabled();
  await panel.getByRole('button', { name: 'Retirer' }).click();
  await page
    .getByRole('dialog', { name: /Retirer/ })
    .getByRole('button', { name: 'Retirer' })
    .click();
  await expect(panel.getByRole('alert')).toHaveText(
    "C'est la prestation par défaut : choisissez d'abord une autre prestation par défaut.",
  );
  await expectNoAxeViolations(page);
  await panel.getByRole('button', { name: 'Annuler' }).click();
  await expect(rows).toHaveCount(2);

  // En choisir une autre par défaut déplace le bouton radio (relu du serveur).
  await radio('Séance de couple').check();
  await expect(radio('Séance de couple')).toBeChecked();
  await expect(radio('Séance de psychothérapie')).not.toBeChecked();
  // Le bouton est coché dès le clic, avant la réponse du PATCH : on attend que le serveur l'ait pris.
  await expect
    .poll(async () => {
      const services = await ok<{ services: { label: string; isDefault: boolean }[] }>(
        request.get(`${API}/api/me/billing-services`),
      );
      return services.services[0];
    })
    .toMatchObject({ label: 'Séance de couple', isDefault: true });

  // Critère 5 : changer un tarif ne modifie ni la facture émise ni le brouillon en cours.
  await page.getByRole('button', { name: 'Modifier Séance de couple' }).click();
  const edit = page.getByRole('dialog', { name: 'Modifier la prestation' });
  await edit.getByLabel('Tarif').fill('95,00');
  await edit.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(edit).toBeHidden();
  await expect(rows.first()).toContainText('95,00');
  expect((await readInvoice(request, issued.id)).lines[0].unitPrice).toBe(8000);
  expect((await readInvoice(request, open_.id)).lines[0].unitPrice).toBe(8000);
  // La prestation ajoutée est proposée à l'éditeur (fiche 35) : liste des prestations actives.
  const after = await ok<{ services: { label: string; price: number }[] }>(
    request.get(`${API}/api/me/billing-services`),
  );
  expect(after.services.find((x) => x.label === 'Séance de couple')?.price).toBe(9500);
});

test('M15-15 critère 7 : décocher « Carte » retire ce mode des paiements acceptés', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);
  const account = await createAccount(request, 'm15-15.modes', 'psychologist');
  await completeSettings(request);
  const invoice = await issue(request, await draft(request, await createPatient(request)));
  await signIn(page, account);
  const s = await open(page, '#reglement');
  const card = page.getByRole('button', { name: 'Carte', exact: true });

  await card.click();
  await expect(card).toHaveAttribute('aria-pressed', 'true');
  await s.save.click();
  await expect(page.getByText('Réglages enregistrés')).toBeVisible();
  expect((await readSettings(request)).payment.acceptedModes).toContain('card');

  await card.click();
  await expect(card).toHaveAttribute('aria-pressed', 'false');
  await expect(s.bar).toHaveText('Modifications non enregistrées : Modes de paiement acceptés');
  await s.save.click();
  await expect(s.bar).toHaveText('');
  expect((await readSettings(request)).payment.acceptedModes).not.toContain('card');
  // Le panneau de paiement (fiche 36) suit les modes acceptés : l'API refuse la carte.
  const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });
  const refused = await request.post(`${API}/api/invoices/${invoice.id}/payments`, {
    data: { amount: 6000, mode: 'card', receivedOn: today },
  });
  expect(refused.status()).toBe(422);
  expect(JSON.stringify(await refused.json())).toContain('MODE_NOT_ACCEPTED');
});

test('M15-15 critère 8 : « Modifier » l’IBAN demande le mot de passe ; l’IBAN n’apparaît jamais en clair', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);
  const account = await createAccount(request, 'm15-15.iban', 'psychologist');
  await signIn(page, account);
  const s = await open(page, '#reglement');
  await page
    .getByRole('switch', { name: 'Afficher mes coordonnées bancaires sur les factures' })
    .click();
  await expect(page.getByText('Aucun IBAN enregistré')).toBeVisible();
  await page.getByRole('button', { name: "Modifier l'IBAN" }).click();

  const dialog = page.getByRole('dialog', { name: "Modifier l'IBAN" });
  const iban = dialog.getByLabel('Nouvel IBAN');
  const password = dialog.getByLabel('Mot de passe du compte');
  await expect(password).toHaveAttribute('type', 'password');
  // Sans mot de passe, rien n'est envoyé.
  await iban.fill(IBAN);
  await dialog.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(dialog.locator('#field-iban-currentPassword-error')).toHaveText(
    'Ce champ est obligatoire.',
  );
  // 422 IBAN_INVALID sous l'IBAN.
  await iban.fill(IBAN_BAD);
  await password.fill(PASSWORD);
  await dialog.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(dialog.locator('#field-iban-iban-error')).toHaveText('IBAN invalide.');
  await expectNoAxeViolations(page);
  // 403 PASSWORD_INVALID sous le mot de passe.
  await iban.fill(IBAN);
  await password.fill('Pas-le-bon-mot-de-passe');
  await dialog.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(dialog.locator('#field-iban-currentPassword-error')).toHaveText(
    'Mot de passe incorrect.',
  );
  await setTheme(page, 'dark');
  await expectNoAxeViolations(page);
  await setTheme(page, 'light');
  // Enregistré : seul le masque, quatre derniers caractères, jamais l'IBAN en clair.
  await password.fill(PASSWORD);
  await dialog.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText('IBAN enregistré')).toBeVisible();
  await expect(page.locator('[data-testid="iban-masked"]')).toHaveText(
    '•••• •••• •••• •••• •••• 0189',
  );
  await expect(page.getByText('IBAN se terminant par 0189')).toBeAttached();
  expect(await page.content()).not.toContain(IBAN);
  expect(await page.content()).not.toContain('3000 6000');
  const settings = await readSettings(request);
  expect(settings.payment.ibanLast4).toBe('0189');
  expect(JSON.stringify(settings)).not.toContain(IBAN);
  // L'interrupteur, lui, attend la barre d'enregistrement.
  await expect(s.bar).toHaveText('Modifications non enregistrées : Coordonnées bancaires');
});

test('M15-15 critère 9 : quitter avec des modifications non enregistrées demande confirmation', async ({
  page,
  request,
}) => {
  test.setTimeout(90_000);
  const account = await createAccount(request, 'm15-15.quitter', 'psychologist');
  await signIn(page, account);
  const s = await open(page);
  await s.siret.fill('732 829 320 00074');
  const tabs = page.getByRole('navigation', { name: 'Facturation' });

  await tabs.getByRole('link', { name: 'Paiements', exact: true }).click();
  const confirm = page.getByRole('dialog', { name: 'Quitter sans enregistrer ?' });
  await expect(confirm).toBeVisible();
  await expect(confirm).toContainText('Modifications non enregistrées : N° SIRET');
  await expectNoAxeViolations(page);
  await confirm.getByRole('button', { name: 'Annuler' }).click();
  await expect(page).toHaveURL(/\/fr\/facturation\/reglages$/);
  await expect(s.siret).toHaveValue('732 829 320 00074');

  await tabs.getByRole('link', { name: 'Paiements', exact: true }).click();
  await confirm.getByRole('button', { name: 'Quitter' }).click();
  await expect(page).toHaveURL(/\/fr\/facturation\/paiements$/);
});

test('M15-15 : TVA assujettie, VAT_NUMBER_REQUIRED sous le champ ; sous 900 px, sommaire en rangée', async ({
  page,
  request,
}) => {
  test.setTimeout(90_000);
  const account = await createAccount(request, 'm15-15.tva', 'psychologist');
  await signIn(page, account);
  const s = await open(page, '#tva');
  await s.regime('Assujettie à la TVA').check();
  await expect(page.getByLabel('Taux', { exact: true })).toBeVisible();
  await page.getByLabel('Taux', { exact: true }).fill('20');
  await expect(s.mention).toHaveCount(0);
  await expect(s.preview).toContainText('Total TTC');
  await s.save.click();
  await expect(s.error('vat-vatNumber')).toHaveText('Obligatoire pour ce régime.');
  await expect(page.getByLabel('N° de TVA intracommunautaire')).toBeFocused();
  await axeBothThemes(page);

  // Sous 900 px : sommaire au-dessus du formulaire, aperçu sous la carte, rien ne déborde.
  await page.setViewportSize({ width: 860, height: 900 });
  const toc = (await s.toc.boundingBox())!;
  const form = (await s.form.boundingBox())!;
  const preview = (await s.preview.boundingBox())!;
  expect(toc.y + toc.height).toBeLessThanOrEqual(form.y);
  expect(preview.y).toBeGreaterThanOrEqual(form.y + form.height);
  await page.setViewportSize({ width: 375, height: 812 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
  await expectNoAxeViolations(page);
});
