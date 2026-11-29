import { expect, Page, test } from '@playwright/test';

import { createAccount, signIn } from '../preferences/accounts';
import { uniqueEmail } from '../support/accounts';
import { adminApi } from '../flux-10-admin/helpers';
import { ADMIN_AVAILABLE, ADMIN_MISSING, approveAccount } from '../support/admin';
import { API, MAILPIT } from '../support/env';
import {
  axeBothThemes,
  billableIds,
  closedSession,
  completeSettings,
  createPatient,
  createPatientWithEmail,
  draft,
  draftFromSessions,
  euros,
  invoiceList,
  invoicePage,
  issue,
  mailTo,
  nextCreditNoteNumber,
  ok,
  parisDay,
  pay,
  readByNumber,
  squash,
} from './billing-api';

// M15-18, facture émise : paiement, avoir, envoi (fiche 36, maquette facturation/04) contre l'API
// réelle (contrat 0.17.0), jamais de mock du backend. Chaque test crée son compte jetable, ses
// réglages, ses patients et ses factures par l'API (la session du compte est portée par le contexte
// `request`) ; rien n'est écrit dans un compte du seed. Les valeurs attendues sont lues dans l'API,
// jamais recalculées : l'écran ne fait qu'afficher. Une écriture se vérifie par `expect.poll` sur
// l'API. axe-core en clair et en sombre, panneau et dialogues ouverts compris. Les champs sont visés
// dans leur panneau ou leur dialogue (la barre d'application a sa propre recherche).

const CLINICAL = 'Compte rendu confidentiel : sommeil difficile';

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
});

async function openInvoice(page: Page, number: string, query = '') {
  await page.goto(`/fr/facturation/${number}${query}`);
  const view = invoicePage(page);
  // Avec `?panneau=`, le panneau latéral partagé met la page en aria-hidden : le titre se lit par le
  // DOM, pas par l'arbre d'accessibilité. Le numéro vient de la réponse de l'API à l'émission.
  await expect(page.locator('pm-invoice-page h1')).toContainText(number);
  return view;
}

/** Requêtes d'écriture vers l'API (POST), pour vérifier qu'un refus sur le champ n'en part aucune. */
function watchPosts(page: Page, pattern: RegExp): string[] {
  const posts: string[] = [];
  page.on('request', (req) => {
    if (req.method() === 'POST' && pattern.test(new URL(req.url()).pathname)) posts.push(req.url());
  });
  return posts;
}

test('M15-18 fiche 36 critères 1 et 2 : aucun champ, ni « Modifier » ni « Supprimer » ; la feuille est le rendu de l’API, claire en sombre ; titre lu avec le statut ; introuvable ; axe-core clair et sombre', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);
  const account = await createAccount(request, 'm15-18.lecture', 'psychologist');
  await completeSettings(request);
  const patient = await createPatient(request, 'Léa Martin');
  const invoice = await issue(request, await draft(request, patient, 6000));
  const read = await readByNumber(request, invoice.number!);
  await signIn(page, account);

  const view = await openInvoice(page, invoice.number!);
  await expect(view.heading).toHaveAccessibleName(`Facture ${invoice.number}, à régler`);
  await expect(view.root.locator('input, select, textarea')).toHaveCount(0);
  await expect(view.root.getByRole('button', { name: /Modifier|Supprimer/ })).toHaveCount(0);
  await expect(view.root.getByRole('link', { name: /Modifier|Supprimer/ })).toHaveCount(0);

  // La feuille : numéro, destinataire, total servi par l'API, en français de gauche à droite.
  await expect(view.sheet).toHaveAttribute('lang', 'fr');
  await expect(view.sheet).toHaveAttribute('dir', 'ltr');
  await expect(view.sheet.locator('.p-title')).toContainText(`N° ${invoice.number}`);
  await expect(view.sheet.locator('.p-to')).toContainText(read.recipient.name);
  expect(squash(await view.sheet.locator('.p-tot .big .num').textContent())).toBe(
    euros(read.total),
  );
  expect(squash(await view.balance.textContent())).toBe(euros(read.balanceDue));

  await axeBothThemes(page);
  // En sombre, la feuille garde ses valeurs claires (tokens --paper-*).
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
  expect(await view.sheet.evaluate((node) => getComputedStyle(node).backgroundColor)).toBe(
    'rgb(255, 255, 255)',
  );
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'light'));

  // Introuvable : la phrase de la fiche et le retour à la liste.
  await page.goto('/fr/facturation/F-1999-9999');
  await expect(page.getByText("Cette facture n'existe pas")).toBeVisible();
  await page.getByRole('button', { name: 'Retour aux factures' }).click();
  await expect(page).toHaveURL(/\/fr\/facturation$/);
});

test('M15-18 fiche 36 critères 3, 5 et 10 : ?panneau=paiement ouvre le panneau, reste dû proposé ; plus est refusé sans appel ; Échap ferme et retire le paramètre ; le solde rend la facture Payée et acquittée ; axe-core panneau ouvert', async ({
  page,
  request,
}) => {
  test.setTimeout(150_000);
  const account = await createAccount(request, 'm15-18.paiement', 'psychologist');
  await completeSettings(request);
  const patient = await createPatient(request, 'Hélène Roussel');
  const invoice = await issue(request, await draft(request, patient, 6000));
  await signIn(page, account);
  const posts = watchPosts(page, /\/api\/invoices\/[^/]+\/payments$/);

  const view = await openInvoice(page, invoice.number!, '?panneau=paiement');
  await expect(view.panel).toBeVisible();
  const amount = view.panel.getByRole('textbox', { name: 'Montant reçu' });
  await expect(amount).toHaveValue('60,00');
  await expect(amount).toBeFocused();
  await expect(view.panel).toContainText(`${invoice.number}`);
  await axeBothThemes(page);

  // Plus que le reste dû : refusé sur le champ, sans appel réseau.
  await amount.fill('70');
  await view.panel.getByRole('button', { name: 'Enregistrer le paiement' }).click();
  await expect(view.panel.getByText('Le reste dû est de 60,00 €')).toBeVisible();
  expect(posts).toHaveLength(0);

  // Échap ferme le panneau et retire ?panneau= de l'URL.
  await page.keyboard.press('Escape');
  await expect(view.panel).toBeHidden();
  await expect(page).toHaveURL(new RegExp(`/fr/facturation/${invoice.number}$`));

  // « Enregistrer un paiement » : le solde, en espèces.
  await view.button('Enregistrer un paiement').click();
  await expect(page).toHaveURL(new RegExp(`/fr/facturation/${invoice.number}\\?panneau=paiement$`));
  await expect(amount).toHaveValue('60,00');
  await view.panel.getByRole('radio', { name: 'Espèces' }).check();
  await expect(view.panel.getByText(/la facture sera payée/)).toBeVisible();
  await view.panel.getByRole('button', { name: 'Enregistrer le paiement' }).click();
  await expect(view.panel).toBeHidden();
  await expect(page.getByText('Paiement enregistré')).toBeVisible();
  await expect.poll(async () => (await readByNumber(request, invoice.number!)).status).toBe('paid');

  // Relu : feuille acquittée, tampon, bouton plein, focus sur l'action de Règlement.
  await expect(view.sheetTitle).toHaveText('Facture acquittée');
  await expect(view.stamp).toHaveText('Acquittée');
  const receipted = view.button('Télécharger la facture acquittée');
  await expect(receipted).toBeVisible();
  await expect(receipted).toBeFocused();
  await expect(view.heading).toHaveAccessibleName(`Facture ${invoice.number}, payée`);
  const download = page.waitForEvent('download');
  await receipted.click();
  expect((await download).suggestedFilename()).toBe(`${invoice.number}-acquittee.pdf`);
});

test('M15-18 fiche 36 critères 4 et 6 : paiement partiel → Payée en partie, reste dû de l’API ; annuler un paiement demande confirmation, il reste barré, le reste dû remonte', async ({
  page,
  request,
}) => {
  test.setTimeout(150_000);
  const account = await createAccount(request, 'm15-18.partiel', 'psychologist');
  await completeSettings(request);
  const patient = await createPatient(request, 'Léa Martin');
  const invoice = await issue(request, await draft(request, patient, 12000));
  await signIn(page, account);

  const view = await openInvoice(page, invoice.number!);
  await view.button('Enregistrer un paiement').click();
  await view.panel.getByRole('textbox', { name: 'Montant reçu' }).fill('50');
  await view.panel.getByRole('radio', { name: 'Chèque' }).check();
  await view.panel.getByRole('textbox', { name: 'Référence (facultatif)' }).fill('0004512');
  await expect(view.panel.getByText(/payée en partie/)).toBeVisible();
  await view.panel.getByRole('button', { name: 'Enregistrer le paiement' }).click();
  await expect(view.panel).toBeHidden();

  await expect
    .poll(async () => (await readByNumber(request, invoice.number!)).status)
    .toBe('partial');
  const partial = await readByNumber(request, invoice.number!);
  await expect
    .poll(async () => squash(await view.balance.textContent()))
    .toBe(euros(partial.balanceDue));
  await expect(view.bar.locator('pm-invoice-status')).toHaveText('Payée en partie');
  await expect(view.payments.first()).toContainText('Chèque');
  await expect(view.payments.first()).toContainText('0004512');
  expect(squash(await view.history.first().textContent())).toContain(
    'Paiement de 50,00 € par chèque',
  );
  // La feuille ajoute « Déjà réglé » et « Reste à régler » (valeur de l'API).
  await expect(view.sheet.locator('.p-tot')).toContainText('Déjà réglé (chèque,');
  await expect(view.sheet.locator('.p-tot')).toContainText('Reste à régler');

  // Annuler le paiement : dialogue de confirmation partagé, puis relecture.
  await view.payments
    .first()
    .getByRole('button', { name: /^Reçu, annuler le paiement du/ })
    .click();
  await page.getByRole('menuitem', { name: 'Annuler le paiement' }).click();
  const confirm = page.getByRole('dialog', { name: /Annuler ce paiement de 50,00/ });
  await expect(confirm).toBeVisible();
  await expect(confirm).toContainText("Il restera visible, barré, dans l'historique.");
  await axeBothThemes(page);
  await confirm.getByRole('button', { name: 'Annuler le paiement' }).click();
  await expect
    .poll(async () => (await readByNumber(request, invoice.number!)).payments[0].cancelledAt)
    .not.toBeNull();
  const restored = await readByNumber(request, invoice.number!);
  expect(restored.balanceDue).toBe(restored.total);
  await expect(view.payments.first()).toHaveClass(/cancelled/);
  await expect(view.payments.first()).toContainText('Annulé le');
  expect(
    await view.payments
      .first()
      .locator('.amount')
      .evaluate((node) => getComputedStyle(node).textDecorationLine),
  ).toContain('line-through');
  await expect
    .poll(async () => squash(await view.balance.textContent()))
    .toBe(euros(restored.balanceDue));
});

test('M15-18 fiche 36 critère 7 : avoir partiel sur une ligne : numéro AV-…, reste dû en baisse, la séance revient dans « À facturer » ; l’avoir à sa route ; axe-core dialogue ouvert', async ({
  page,
  request,
}) => {
  test.setTimeout(180_000);
  const account = await createAccount(request, 'm15-18.avoir', 'psychologist');
  await completeSettings(request);
  const patient = await createPatient(request, 'Samir Benali');
  const first = await closedSession(request, patient, CLINICAL);
  const second = await closedSession(request, patient, CLINICAL);
  await expect.poll(async () => (await billableIds(request, patient)).length).toBe(2);
  const created = await draftFromSessions(request, patient, [first, second]);
  const invoice = await issue(request, created);
  await expect.poll(() => billableIds(request, patient)).toEqual([]);
  const before = await readByNumber(request, invoice.number!);
  const expected = await nextCreditNoteNumber(request);
  await signIn(page, account);

  const view = await openInvoice(page, invoice.number!, '?panneau=avoir');
  await expect(view.credit).toBeVisible();
  await expect(view.credit.getByRole('radio', { name: /Annuler toute la facture/ })).toBeFocused();
  await view.credit.getByRole('radio', { name: /Annuler certaines lignes/ }).check();
  const lines = view.credit.getByRole('group', { name: 'Lignes à annuler' });
  await lines.getByRole('checkbox').nth(1).check();
  await expect(view.credit.locator('.banner')).toContainText(expected);
  await axeBothThemes(page);
  await view.credit.getByRole('button', { name: "Émettre l'avoir" }).click();
  await expect(view.credit).toBeHidden();
  await expect(page.locator('pm-toast-outlet').getByText(`Avoir ${expected} émis`)).toBeVisible();
  await expect(page.getByRole('button', { name: "Ouvrir l'avoir" })).toBeVisible();

  await expect
    .poll(async () => (await readByNumber(request, invoice.number!)).creditNotes.length)
    .toBe(1);
  const after = await readByNumber(request, invoice.number!);
  expect(after.creditNotes[0].number).toBe(expected);
  // Le reste dû baisse exactement du montant de l'avoir (total négatif servi par l'API) ; aucun
  // paiement : rien n'est à rembourser.
  const note = await readByNumber(request, expected);
  expect(note.total).toBeLessThan(0);
  expect(after.credited).toBe(-note.total);
  expect(after.balanceDue).toBe(before.balanceDue + note.total);
  expect(note.refundDue).toBe(0);
  expect(after.status).not.toBe('void');
  await expect
    .poll(async () => squash(await view.balance.textContent()))
    .toBe(euros(after.balanceDue));
  // La ligne cochée (la deuxième, dans l'ordre servi) : sa séance revient dans « À facturer ».
  const returned = before.lines[1].sessionEntryId;
  expect([first, second]).toContain(returned);
  await expect.poll(() => billableIds(request, patient)).toEqual([returned]);

  // L'avoir à sa propre route (lien de la carte Règlement) : sa feuille, la facture qu'il annule.
  await view.card('Règlement').getByRole('link', { name: expected }).click();
  await expect(page).toHaveURL(new RegExp(`/fr/facturation/${expected}$`));
  await expect(view.sheetTitle).toHaveText('Avoir');
  await expect(view.card('Facture annulée')).toContainText(invoice.number!);
  await expect(view.root.getByRole('button', { name: 'Enregistrer un paiement' })).toHaveCount(0);
  await axeBothThemes(page);
});

test('M15-18 fiche 36 critère 8 : avoir total → Annulée, reste dans la liste, numéro barré ; l’avoir à rembourser s’enregistre depuis sa page (remboursement)', async ({
  page,
  request,
}) => {
  test.setTimeout(180_000);
  const account = await createAccount(request, 'm15-18.total', 'psychologist');
  await completeSettings(request);
  const patient = await createPatient(request, 'Samir Benali');
  const invoice = await issue(request, await draft(request, patient, 6000));
  await pay(request, invoice.id, 6000);
  const expected = await nextCreditNoteNumber(request);
  await signIn(page, account);

  const view = await openInvoice(page, invoice.number!);
  await view.bar.getByRole('button', { name: 'Plus : dupliquer, créer un avoir' }).click();
  await page.getByRole('menuitem', { name: 'Créer un avoir' }).click();
  await expect(view.credit).toBeVisible();
  await view.credit.getByRole('combobox', { name: "Motif (figure sur l'avoir)" }).selectOption({
    label: 'Erreur de destinataire',
  });
  // Facture payée : l'avoir est à rembourser (encart warning).
  await expect(view.credit.locator('.banner.warn')).toContainText('sont à rembourser');
  await view.credit.getByRole('button', { name: "Émettre l'avoir" }).click();
  await expect(view.credit).toBeHidden();

  await expect.poll(async () => (await readByNumber(request, invoice.number!)).status).toBe('void');
  await expect(view.stamp).toHaveText(`Annulée par ${expected}`);
  await expect(view.root.getByRole('button', { name: 'Enregistrer un paiement' })).toHaveCount(0);
  await expect(view.bar.getByRole('button', { name: 'Envoyer' })).toHaveCount(0);

  // La facture annulée reste dans la liste, numéro barré.
  await page.goto('/fr/facturation');
  const list = invoiceList(page);
  const row = list.row(invoice.number!);
  await expect(row).toBeVisible();
  await expect(row.locator('pm-invoice-status')).toHaveText('Annulée');
  expect(
    await row.locator('.num-text').evaluate((node) => getComputedStyle(node).textDecorationLine),
  ).toContain('line-through');

  // L'avoir : « À rembourser » servi, « Enregistrer un remboursement », même panneau.
  const creditNote = await readByNumber(request, expected);
  expect(creditNote.refundDue).toBeGreaterThan(0);
  await openInvoice(page, expected);
  expect(squash(await view.refundDue.textContent())).toBe(euros(creditNote.refundDue));
  await view.button('Enregistrer un remboursement').click();
  await expect(view.refundPanel).toBeVisible();
  await expect(view.refundPanel.getByRole('textbox', { name: 'Montant remboursé' })).toHaveValue(
    '60,00',
  );
  // Un remboursement n'est pas soumis aux modes acceptés : la carte est proposée.
  await view.refundPanel.getByRole('radio', { name: 'Carte' }).check();
  await axeBothThemes(page);
  await view.refundPanel.getByRole('button', { name: 'Enregistrer le remboursement' }).click();
  await expect(view.refundPanel).toBeHidden();
  await expect(page.getByText('Remboursement enregistré')).toBeVisible();
  await expect.poll(async () => (await readByNumber(request, expected)).refundDue).toBe(0);
  await expect(view.payments.first()).toContainText('remboursement');
  await expect(view.button('Enregistrer un remboursement')).toHaveCount(0);
});

test('fiche 36 critère 9, sans compte validé (contrat 0.17.2) : le dialogue propose l’adresse du patient et le PDF ; « Envoyer » répond que l’envoi attend la validation du dossier, rien n’est envoyé ni inscrit ; sans adresse, « À » est vide et bloque l’envoi ; axe-core', async ({
  page,
  request,
}) => {
  test.setTimeout(150_000);
  // Un compte tout juste inscrit est docs_pending : l'API refuse l'envoi (403 ACCOUNT_NOT_APPROVED).
  const account = await createAccount(request, 'audit-m6.envoi', 'psychologist');
  await completeSettings(request);
  const email = uniqueEmail('audit-m6.patient');
  const patient = await createPatientWithEmail(request, 'Léa Martin', email);
  const withoutEmail = await createPatient(request, 'Nour Khalil');
  const invoice = await issue(request, await draft(request, patient, 6000));
  const silent = await issue(request, await draft(request, withoutEmail, 6000));
  await signIn(page, account);

  const view = await openInvoice(page, invoice.number!);
  await view.bar.getByRole('button', { name: 'Envoyer' }).click();
  await expect(view.send).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`\\?panneau=envoi$`));
  const to = view.send.getByRole('textbox', { name: 'À', exact: true });
  await expect(to).toHaveValue(email);
  await expect(to).toBeFocused();
  await expect(view.send).toContainText(`${invoice.number}.pdf`);
  await view.send.getByRole('button', { name: 'Envoyer' }).click();
  await expect(view.send.getByRole('alert')).toHaveText(
    "L'envoi par e-mail est ouvert une fois votre dossier professionnel validé. D'ici là, téléchargez le PDF. Rien n'a été envoyé.",
  );
  await expect(view.send).toBeVisible();
  await axeBothThemes(page);
  expect((await readByNumber(request, invoice.number!)).history.map((e) => e.kind)).not.toContain(
    'sent',
  );
  const search = await request.get(`${MAILPIT}/api/v1/search`, {
    params: { query: `to:${email}` },
  });
  expect(((await search.json()) as { messages?: unknown[] }).messages ?? []).toHaveLength(0);

  // Sans adresse dans la fiche : « À » vide, l'envoi est bloqué sur le champ, rien ne part.
  const posts = watchPosts(page, /\/api\/invoices\/[^/]+\/send$/);
  await openInvoice(page, silent.number!, '?panneau=envoi');
  await expect(view.send).toBeVisible();
  await expect(view.send.getByRole('textbox', { name: 'À', exact: true })).toHaveValue('');
  await view.send.getByRole('button', { name: 'Envoyer' }).click();
  await expect(view.send.getByText("Indiquez l'adresse e-mail du destinataire.")).toBeVisible();
  expect(posts).toHaveLength(0);
  expect((await readByNumber(request, silent.number!)).history.map((e) => e.kind)).not.toContain(
    'sent',
  );
});

test('M15-18 fiche 36 critère 9, compte validé : « Envoyer » inscrit l’envoi dans l’historique, e-mail lu dans Mailpit (destinataire, PDF joint) ; axe-core', async ({
  page,
  request,
}) => {
  // L'envoi demande un compte validé par l'administration (contrat 0.17.2) : sans administrateur
  // e2e, ce test est ignoré, comme les autres tests qui en dépendent. Le reste du critère 9
  // (dialogue, adresse proposée, « À » vide) est couvert par le test précédent, sans administrateur.
  test.skip(!ADMIN_AVAILABLE, ADMIN_MISSING);
  test.setTimeout(180_000);
  const account = await createAccount(request, 'm15-18.envoi', 'psychologist');
  // adminApi : si un autre fichier vient de consommer le pas TOTP de l'administrateur, on attend
  // le suivant.
  const admin = await adminApi();
  await approveAccount(admin, request);
  await admin.dispose();
  await completeSettings(request);
  const email = uniqueEmail('m15-18.patient');
  const withEmail = await createPatientWithEmail(request, 'Léa Martin', email);
  const invoice = await issue(request, await draft(request, withEmail, 6000));
  await signIn(page, account);

  const view = await openInvoice(page, invoice.number!);
  await view.bar.getByRole('button', { name: 'Envoyer' }).click();
  await expect(view.send).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`\\?panneau=envoi$`));
  const to = view.send.getByRole('textbox', { name: 'À', exact: true });
  await expect(to).toHaveValue(email);
  await expect(to).toBeFocused();
  await expect(view.send).toContainText(`${invoice.number}.pdf`);
  await axeBothThemes(page);
  await view.send.getByRole('button', { name: 'Envoyer' }).click();
  await expect(view.send).toBeHidden();
  await expect(page.getByText(`Facture envoyée à ${email}`)).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/fr/facturation/${invoice.number}$`));
  await expect(view.history.first()).toContainText(`Envoyée à ${email}`);
  const sent = await readByNumber(request, invoice.number!);
  expect(sent.history.at(-1)).toEqual(
    expect.objectContaining({ kind: 'sent', detail: expect.objectContaining({ to: email }) }),
  );
  const mail = await mailTo(request, email);
  expect(mail.To.map((recipient) => recipient.Address)).toEqual([email]);
  expect(mail.Attachments.map((file) => file.FileName)).toEqual([`${invoice.number}.pdf`]);
});

test('M15-18 fiche 39 critère 7 : un mode décoché dans les réglages n’est plus proposé dans le panneau de paiement ; l’API refuse MODE_NOT_ACCEPTED', async ({
  page,
  request,
}) => {
  test.setTimeout(150_000);
  const account = await createAccount(request, 'm15-18.modes', 'psychologist');
  await completeSettings(request);
  const invoice = await issue(
    request,
    await draft(request, await createPatient(request, 'Lou F.')),
  );
  await signIn(page, account);

  // Modes par défaut (virement, chèque, espèces) plus « Autre » ; jamais la carte non acceptée.
  const view = await openInvoice(page, invoice.number!, '?panneau=paiement');
  const modes = view.panel.getByRole('radiogroup', { name: 'Mode de paiement' }).getByRole('radio');
  await expect(modes).toHaveCount(4);
  await expect(view.panel.getByRole('radio', { name: 'Chèque' })).toBeVisible();
  await expect(view.panel.getByRole('radio', { name: 'Carte' })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(view.panel).toBeHidden();

  // Décocher « Chèque » dans les réglages (fiche 39).
  await page.goto('/fr/facturation/reglages#reglement');
  const form = page.locator('pm-billing-settings-page form.panel');
  await expect(form).toBeVisible();
  const cheque = form.getByRole('button', { name: 'Chèque', exact: true });
  await expect(cheque).toHaveAttribute('aria-pressed', 'true');
  await cheque.click();
  await expect(cheque).toHaveAttribute('aria-pressed', 'false');
  await form.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(page.getByText('Réglages enregistrés')).toBeVisible();

  await openInvoice(page, invoice.number!, '?panneau=paiement');
  await expect(view.panel).toBeVisible();
  await expect(modes).toHaveCount(3);
  await expect(view.panel.getByRole('radio', { name: 'Chèque' })).toHaveCount(0);
  await expect(view.panel.getByRole('radio', { name: 'Autre' })).toBeVisible();

  // L'API refuse le mode décoché, sous le champ `mode`.
  const refused = await request.post(`${API}/api/invoices/${invoice.id}/payments`, {
    data: { amount: 6000, mode: 'cheque', receivedOn: parisDay() },
  });
  expect(refused.status()).toBe(422);
  const problem = (await refused.json()) as { errors?: { field: string; code: string }[] };
  expect(problem.errors).toContainEqual(
    expect.objectContaining({ field: 'mode', code: 'MODE_NOT_ACCEPTED' }),
  );
});

test('M15-18 fiche 36 : « Encaisser » dans la liste ouvre le panneau ; sous 900 px le rail passe sous la feuille ; Dupliquer ouvre un brouillon', async ({
  page,
  request,
}) => {
  test.setTimeout(150_000);
  const account = await createAccount(request, 'm15-18.liste', 'psychologist');
  await completeSettings(request);
  const patient = await createPatient(request, 'Lou F.');
  const invoice = await issue(request, await draft(request, patient, 6000));
  await signIn(page, account);

  await page.goto('/fr/facturation');
  const list = invoiceList(page);
  const row = list.row(invoice.number!);
  await row.hover();
  await row.getByRole('link', { name: `Encaisser ${invoice.number}` }).click();
  const view = invoicePage(page);
  await expect(view.panel).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/fr/facturation/${invoice.number}\\?panneau=paiement$`));
  await view.panel.getByRole('button', { name: 'Annuler', exact: true }).click();
  await expect(view.panel).toBeHidden();
  await expect(page).toHaveURL(new RegExp(`/fr/facturation/${invoice.number}$`));

  // Sous 900 px : les cartes du rail sous la feuille, Règlement d'abord.
  await page.setViewportSize({ width: 860, height: 1000 });
  const sheet = await view.sheet.boundingBox();
  const settle = await view.card('Règlement').boundingBox();
  expect(settle!.y).toBeGreaterThan(sheet!.y + sheet!.height - 1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  await axeBothThemes(page);

  // Dupliquer : un brouillon avec les mêmes lignes, dans l'éditeur.
  await page.setViewportSize({ width: 1440, height: 900 });
  await view.bar.getByRole('button', { name: 'Plus : dupliquer, créer un avoir' }).click();
  await page.getByRole('menuitem', { name: 'Dupliquer' }).click();
  await expect(page).toHaveURL(/\/fr\/facturation\/brouillons\/[0-9a-f-]{36}$/);
  const id = page.url().split('/').pop()!;
  const copy = await ok<{ status: string; lines: { label: string }[] }>(
    request.get(`${API}/api/invoices/${id}`),
  );
  expect(copy.status).toBe('draft');
  expect(copy.lines.map((line) => line.label)).toEqual(['Séance de psychothérapie']);
});
