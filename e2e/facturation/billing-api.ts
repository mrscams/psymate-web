import { APIRequestContext, APIResponse, expect, Page } from '@playwright/test';

import { expectNoAxeViolations } from '../support/axe';
import { API, MAILPIT } from '../support/env';

// Préparation des données de facturation par l'API réelle (contrat 0.17.0), avec la session du
// compte jetable que porte le contexte `request` : jamais de mock du backend. Partagé par les
// specs de la liste des factures (M15-16 : factures.spec.ts, patient.spec.ts).

export async function ok<T>(response: Promise<APIResponse>): Promise<T> {
  const res = await response;
  expect(res.ok(), `${res.status()} ${await res.text()}`).toBe(true);
  return (res.status() === 204 ? undefined : await res.json()) as T;
}

/** SIRET factice à clé de Luhn juste (14 chiffres), différent à chaque appel. */
export function siret(): string {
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

/** Jour civil à Paris (AAAA-MM-JJ), décalé de `days` jours. */
export function parisDay(days = 0): string {
  const date = new Date(Date.now() + days * 86_400_000);
  return date.toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });
}

/** Réglages complets (SIRET, adresse, une prestation) : l'émission n'est plus bloquée. */
export async function completeSettings(api: APIRequestContext): Promise<void> {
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

export async function createPatient(api: APIRequestContext, displayName: string): Promise<string> {
  return (await ok<{ id: string }>(api.post(`${API}/api/patients`, { data: { displayName } }))).id;
}

export async function archivePatient(api: APIRequestContext, id: string): Promise<void> {
  await ok(api.delete(`${API}/api/patients/${id}`));
}

export interface Invoice {
  id: string;
  number: string | null;
  nextNumberPreview?: string | null;
  status: string;
  total: number;
  balanceDue: number;
}

/** Brouillon d'une ligne libre (prix en centimes). */
export async function draft(
  api: APIRequestContext,
  patientId: string,
  unitPrice = 6000,
  label = 'Séance de psychothérapie',
): Promise<Invoice> {
  return ok<Invoice>(
    api.post(`${API}/api/invoices`, { data: { patientId, lines: [{ label, unitPrice }] } }),
  );
}

export async function issue(api: APIRequestContext, invoice: Invoice): Promise<Invoice> {
  return ok<Invoice>(
    api.post(`${API}/api/invoices/${invoice.id}/issue`, {
      data: { expectedNumber: invoice.nextNumberPreview },
    }),
  );
}

/**
 * Facture en retard : émise il y a vingt jours avec une échéance à quinze jours. À émettre avant
 * toute facture du jour (une date d'émission ne précède jamais la dernière de la même suite).
 */
export async function issueOverdue(api: APIRequestContext, patientId: string): Promise<Invoice> {
  const created = await draft(api, patientId);
  const patched = await ok<Invoice>(
    api.patch(`${API}/api/invoices/${created.id}`, {
      data: { issueDate: parisDay(-20), dueTerm: 'days_15' },
    }),
  );
  return issue(api, patched);
}

/** Paiement reçu ; `other` est toujours accepté (contrat). */
export async function pay(
  api: APIRequestContext,
  invoiceId: string,
  amount: number,
): Promise<void> {
  await ok(
    api.post(`${API}/api/invoices/${invoiceId}/payments`, {
      data: { amount, mode: 'other', receivedOn: parisDay() },
    }),
  );
}

/** Avoir total : la facture passe à « Annulée ». */
export async function creditFull(api: APIRequestContext, invoiceId: string): Promise<Invoice> {
  const settings = await ok<{ numbering: { nextCreditNoteNumber: string } }>(
    api.get(`${API}/api/me/billing-settings`),
  );
  return ok<Invoice>(
    api.post(`${API}/api/invoices/${invoiceId}/credit-notes`, {
      data: {
        scope: 'full',
        reasonCode: 'wrong_amount',
        expectedNumber: settings.numbering.nextCreditNoteNumber,
      },
    }),
  );
}

export interface InvoiceSummary {
  id: string;
  number: string | null;
  status: string;
  overdue: boolean;
  patient: { id: string; displayName: string };
  total: number;
  balanceDue: number;
}

export async function listInvoices(api: APIRequestContext, query = ''): Promise<InvoiceSummary[]> {
  return (
    await ok<{ items: InvoiceSummary[] }>(api.get(`${API}/api/invoices${query ? `?${query}` : ''}`))
  ).items;
}

export interface Summary {
  month: string;
  collected: number;
  paymentCount: number;
  outstanding: number;
  outstandingCount: number;
  overdue: number;
  overdueCount: number;
  billableCount: number;
}

export const readSummary = (api: APIRequestContext) =>
  ok<Summary>(api.get(`${API}/api/billing/summary`));

export interface PatientBilling {
  balanceDue: number;
  dueInvoiceCount: number;
  rate: number | null;
  rateSource: string;
  patient: { displayName: string; archived: boolean };
}

export const readPatientBilling = (api: APIRequestContext, id: string) =>
  ok<PatientBilling>(api.get(`${API}/api/patients/${id}/billing`));

/** Montant tel que l'écran l'affiche en français (centimes de l'API, Intl), espaces normalisés. */
export function euros(cents: number): string {
  return squash(
    new Intl.NumberFormat('fr', { style: 'currency', currency: 'EUR' }).format(cents / 100),
  );
}

/** Espaces (insécables compris) ramenés à une espace simple. */
export function squash(text: string | null | undefined): string {
  return (text ?? '').replace(/[\s  ]+/g, ' ').trim();
}

async function setTheme(page: Page, theme: 'light' | 'dark'): Promise<void> {
  await page.evaluate((value) => document.documentElement.setAttribute('data-theme', value), theme);
}

/** axe-core en clair puis en sombre. */
export async function axeBothThemes(page: Page): Promise<void> {
  await expectNoAxeViolations(page);
  await setTheme(page, 'dark');
  await expectNoAxeViolations(page);
  await setTheme(page, 'light');
}

/** Liste des factures : lignes du tableau, numéros (ou « Brouillon ») dans l'ordre affiché. */
export function invoiceList(page: Page) {
  const table = page.locator('pm-invoice-table table');
  return {
    table,
    rows: table.locator('tbody tr'),
    links: table.locator('tbody a.row-link'),
    row: (name: string | RegExp) =>
      table.locator('tbody tr').filter({ has: page.getByRole('link', { name, exact: true }) }),
    kpis: page.locator('pm-billing-kpis .kpi'),
    card: page.locator('pm-patient-billing-card section'),
    chip: page.locator('pm-invoice-filters button.pick'),
    segment: (name: string) =>
      page
        .getByRole('group', { name: 'Statut' })
        .getByRole('button', { name: new RegExp(`^${name}`) }),
    footer: page.locator('pm-invoices-page .foot .shown'),
  };
}

// --- Éditeur d'une facture (M15-17, fiche 35) ----------------------------------------------------

/**
 * Séance close du patient (démarrée puis clôturée maintenant), avec un compte rendu : la feuille de
 * facture ne doit jamais le montrer. Rend l'identifiant de la séance (entrée de type session).
 */
export async function closedSession(
  api: APIRequestContext,
  patientId: string,
  summary: string,
): Promise<string> {
  const started = await ok<{ id: string }>(
    api.post(`${API}/api/patients/${patientId}/sessions/start`, {
      data: { modality: 'in_person' },
    }),
  );
  await ok(
    api.post(`${API}/api/sessions/${started.id}/close`, { data: { durationMin: 50, summary } }),
  );
  return started.id;
}

export interface InvoiceLineRead {
  occurredOn: string | null;
  label: string;
  quantity: number;
  unitPrice: number;
  amount: number;
  sessionEntryId: string | null;
  serviceId: string | null;
}

export interface InvoiceRead extends Invoice {
  issueDate: string;
  subtotal: number;
  lines: InvoiceLineRead[];
  payments: { mode: string; amount: number; cancelledAt: string | null }[];
  recipient: { name: string; addressLines: string | null; patientName: string | null };
}

export const readInvoice = (api: APIRequestContext, id: string) =>
  ok<InvoiceRead>(api.get(`${API}/api/invoices/${id}`));

/** Brouillon d'un patient avec ses séances (comme « Facturer » depuis « À facturer », fiche 34). */
export async function draftFromSessions(
  api: APIRequestContext,
  patientId: string,
  sessionEntryIds: string[],
): Promise<InvoiceRead> {
  return ok<InvoiceRead>(api.post(`${API}/api/invoices`, { data: { patientId, sessionEntryIds } }));
}

/** Séances à facturer (état pending) d'un patient. */
export async function billableIds(api: APIRequestContext, patientId: string): Promise<string[]> {
  const dto = await ok<{ groups: { sessions: { sessionEntryId: string }[] }[] }>(
    api.get(`${API}/api/billing/billable-sessions?patientId=${patientId}`),
  );
  return dto.groups.flatMap((group) => group.sessions.map((session) => session.sessionEntryId));
}

/** L'éditeur (fiche 35) : ses champs, visés dans leur composant (la barre a sa propre recherche). */
export function invoiceEditor(page: Page) {
  const root = page.locator('pm-invoice-editor-page');
  return {
    root,
    bar: root.locator('pm-invoice-editor-bar'),
    saved: root.locator('pm-invoice-editor-bar [role="status"]'),
    patient: root.getByRole('combobox', { name: 'Patient' }),
    lines: root.locator('tr.line'),
    price: (n: number) => root.getByRole('textbox', { name: `Prix unitaire, ligne ${n}` }),
    // Le champ porte une liste de prestations (datalist) : son rôle est « combobox ».
    label: (n: number) => root.getByRole('combobox', { name: `Désignation, ligne ${n}` }),
    amount: (n: number) =>
      root
        .locator('tr.line')
        .nth(n - 1)
        .locator('.amount'),
    remove: (n: number) => root.getByRole('button', { name: `Retirer la ligne ${n}`, exact: true }),
    total: root.locator('.total-value'),
    sheet: root.locator('pm-invoice-sheet .paper'),
    sheetTotal: root.locator('pm-invoice-sheet .p-tot .big .num'),
    button: (name: string) => root.getByRole('button', { name, exact: true }),
  };
}

// --- Facture émise (M15-18, fiche 36) -------------------------------------------------------------

/** Patient avec une adresse e-mail dans sa fiche (champ « À » du dialogue d'envoi). */
export async function createPatientWithEmail(
  api: APIRequestContext,
  displayName: string,
  email: string,
): Promise<string> {
  return (
    await ok<{ id: string }>(api.post(`${API}/api/patients`, { data: { displayName, email } }))
  ).id;
}

export interface IssuedRead extends InvoiceRead {
  kind: string;
  paid: number;
  credited: number;
  refundDue: number;
  payments: {
    id: string;
    kind: string;
    mode: string;
    amount: number;
    cancelledAt: string | null;
  }[];
  creditNotes: { id: string; number: string; total: number }[];
  history: { kind: string; detail: Record<string, unknown> }[];
}

/** GET /api/invoices/by-number/{number} : facture ou avoir émis. */
export const readByNumber = (api: APIRequestContext, number: string) =>
  ok<IssuedRead>(api.get(`${API}/api/invoices/by-number/${encodeURIComponent(number)}`));

/** Prochain numéro d'avoir des réglages (expectedNumber du dialogue). */
export async function nextCreditNoteNumber(api: APIRequestContext): Promise<string> {
  const settings = await ok<{ numbering: { nextCreditNoteNumber: string } }>(
    api.get(`${API}/api/me/billing-settings`),
  );
  return settings.numbering.nextCreditNoteNumber;
}

/** La page d'une facture émise (fiche 36) : ses blocs, visés dans leur composant. */
export function invoicePage(page: Page) {
  const root = page.locator('pm-invoice-page');
  const rail = root.locator('pm-invoice-rail');
  const card = (title: string) =>
    rail
      .locator('section')
      .filter({ has: page.getByRole('heading', { name: title, exact: true }) });
  return {
    root,
    bar: root.locator('pm-invoice-bar'),
    heading: root.getByRole('heading', { level: 1 }),
    sheet: root.locator('pm-invoice-sheet .paper'),
    sheetTitle: root.locator('pm-invoice-sheet .p-title b'),
    stamp: root.locator('pm-invoice-sheet .stamp'),
    rail,
    card,
    balance: rail.locator('.balance-due'),
    refundDue: rail.locator('.refund-due'),
    payments: card('Paiements').locator('li'),
    history: card('Historique').locator('ol > li'),
    button: (name: string) => root.getByRole('button', { name, exact: true }),
    panel: page.getByRole('dialog', { name: 'Enregistrer un paiement' }),
    refundPanel: page.getByRole('dialog', { name: 'Enregistrer un remboursement' }),
    credit: page.getByRole('dialog', { name: 'Créer un avoir' }),
    send: page.getByRole('dialog', { name: 'Envoyer la facture' }),
  };
}

/** Message reçu par `to` dans Mailpit (attend jusqu'à 15 s) : destinataires et pièces jointes. */
export async function mailTo(
  api: APIRequestContext,
  to: string,
): Promise<{ To: { Address: string }[]; Subject: string; Attachments: { FileName: string }[] }> {
  for (let attempt = 0; attempt < 30; attempt++) {
    const search = await api.get(`${MAILPIT}/api/v1/search`, { params: { query: `to:${to}` } });
    const messages = ((await search.json()) as { messages?: { ID: string }[] }).messages ?? [];
    if (messages.length > 0) {
      const full = await api.get(`${MAILPIT}/api/v1/message/${messages[0].ID}`);
      return full.json();
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`aucun e-mail pour ${to} dans Mailpit`);
}
