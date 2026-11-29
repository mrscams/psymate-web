import { Component, LOCALE_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';

import { ConfirmDialogService, ToastService } from '../../../shared/ui';
import { BillingSettingsApi } from '../data/billing-settings.api';
import { settingsFixture } from '../data/billing-settings.fixtures';
import { BillingSummaryApi } from '../data/billing-summary.api';
import { InvoicesApi } from '../data/invoices.api';
import { INVOICE_ROWS, patientBillingFixture, summaryFixture } from '../data/invoices.fixtures';
import { BILLING_ROUTES } from '../index';
import { SEARCH_DEBOUNCE_MS } from './invoices.page';

@Component({ selector: 'pm-blank', template: '' })
class Blank {}

const UUID = '7c1e0000-0000-4000-8000-000000000001';
const never = () => new Promise<never>(() => undefined);
const page = (items = INVOICE_ROWS, nextCursor: string | null = null) => ({ items, nextCursor });
const problem = (status: number, code: string) => ({ status, code });

interface Apis {
  invoices?: Partial<InvoicesApi>;
  summary?: Partial<BillingSummaryApi>;
  settings?: Partial<BillingSettingsApi>;
  confirm?: ReturnType<typeof vi.fn>;
}

async function render(url = '/facturation', apis: Apis = {}) {
  const list = vi.fn().mockResolvedValue(page());
  const invoices = { list, ...apis.invoices };
  const summary = {
    summary: vi.fn().mockResolvedValue(summaryFixture()),
    patient: vi.fn().mockResolvedValue(patientBillingFixture()),
    ...apis.summary,
  };
  const confirm = apis.confirm ?? vi.fn().mockResolvedValue(true);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        { path: 'facturation', children: BILLING_ROUTES },
        { path: 'patients', component: Blank },
        { path: 'patients/:id', component: Blank },
      ]),
      { provide: LOCALE_ID, useValue: 'fr' },
      { provide: InvoicesApi, useValue: invoices },
      { provide: BillingSummaryApi, useValue: summary },
      {
        provide: BillingSettingsApi,
        useValue: {
          load: vi.fn().mockResolvedValue(settingsFixture()),
          listServices: never,
          ...apis.settings,
        },
      },
      { provide: ConfirmDialogService, useValue: { confirm } },
    ],
  });
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(url);
  const el = harness.fixture.nativeElement as HTMLElement;
  const settle = async () => {
    for (let i = 0; i < 4; i++) {
      await new Promise((resolve) => setTimeout(resolve, 0));
      await harness.fixture.whenStable();
    }
  };
  await settle();
  const router = TestBed.inject(Router);
  const text = (node: Element | null | undefined) =>
    node?.textContent?.replace(/[ \n\t]+/g, ' ').trim();
  const segment = (label: string) =>
    [...el.querySelectorAll<HTMLButtonElement>('.seg button')].find((b) =>
      text(b)?.startsWith(label),
    )!;
  const numbers = () =>
    [...el.querySelectorAll('pm-invoice-table table a.row-link')].map((a) => text(a));
  const toasts = () =>
    TestBed.inject(ToastService)
      .toasts()
      .map((t) => t.message);
  return {
    harness,
    el,
    settle,
    router,
    text,
    segment,
    numbers,
    toasts,
    invoices,
    summary,
    confirm,
  };
}

describe('InvoicesPage (fiche 33 ; liste filtrée, fiche 38)', () => {
  it('le bandeau affiche les quatre chiffres du serveur ; les lignes sont dans l’ordre de l’API', async () => {
    const reversed = [...INVOICE_ROWS].reverse();
    const { el, text, numbers, invoices } = await render('/facturation', {
      invoices: { list: vi.fn().mockResolvedValue(page(reversed)) },
    });
    expect(el.querySelectorAll('pm-billing-kpis .kpi')).toHaveLength(4);
    expect(text(el.querySelector('pm-billing-kpis .val'))).toBe('2 340,00 €');
    expect(numbers()[0]).toBe('F-2026-0138');
    expect(numbers().at(-1)).toBe('Brouillon');
    expect(invoices.list).toHaveBeenCalledWith({}, null);
    expect(text(el.querySelector('.foot .shown'))).toBe('10 factures affichées');
    // Colonne Patient et compteur de « En retard » (overdueCount) sur la liste du cabinet.
    expect(text(el.querySelector('th.col-patient'))).toBe('Patient');
  });

  it('l’erreur du bandeau n’empêche pas la liste de s’afficher', async () => {
    const { el, numbers } = await render('/facturation', {
      summary: { summary: vi.fn().mockRejectedValue(problem(500, 'INTERNAL_ERROR')) },
    });
    expect(el.querySelector('pm-billing-kpis [role="alert"]')?.textContent).toContain(
      "Les chiffres n'ont pas pu être chargés",
    );
    expect(numbers()).toHaveLength(10);
  });

  it('erreur de la liste : « Réessayer » relit ; une erreur de rechargement garde la liste sous un bandeau', async () => {
    const list = vi
      .fn()
      .mockRejectedValueOnce(problem(500, 'INTERNAL_ERROR'))
      .mockResolvedValueOnce(page())
      .mockRejectedValueOnce(problem(500, 'INTERNAL_ERROR'));
    const { el, settle, numbers, segment } = await render('/facturation', { invoices: { list } });
    const alert = el.querySelector('.list pm-state [role="alert"]');
    expect(alert?.textContent).toContain("Les factures n'ont pas pu être chargées");
    alert!.querySelector('button')!.click();
    await settle();
    expect(numbers()).toHaveLength(10);
    // Nouvelle lecture en échec : la liste déjà affichée reste visible, sous un bandeau.
    segment('Brouillons').click();
    await settle();
    expect(el.querySelector('.banner[role="alert"]')?.textContent).toContain(
      "Les factures n'ont pas pu être chargées",
    );
    expect(numbers()).toHaveLength(10);
  });

  it('« En retard » met ?statut=late dans l’URL ; recharger la page garde le filtre (overdue=true)', async () => {
    const { router, settle, segment, invoices, harness } = await render();
    expect(segment('En retard').textContent).toContain('3');
    segment('En retard').click();
    await settle();
    expect(router.url).toBe('/facturation?statut=late');
    expect(invoices.list).toHaveBeenLastCalledWith({ overdue: true }, null);
    expect(segment('En retard').getAttribute('aria-pressed')).toBe('true');
    // Arrivée directe sur l'URL filtrée (rechargement).
    await harness.navigateByUrl('/facturation?statut=credit&depuis=2026-10');
    await settle();
    expect(invoices.list).toHaveBeenLastCalledWith(
      { kind: 'credit_note', from: '2026-10-01' },
      null,
    );
    expect(segment('Avoirs').getAttribute('aria-pressed')).toBe('true');
  });

  it('recherche temporisée : ?q= après la pause, deux caractères au moins', async () => {
    const { el, router, settle, invoices } = await render();
    const input = el.querySelector<HTMLInputElement>('pm-invoice-filters input')!;
    input.value = 'F';
    input.dispatchEvent(new Event('input'));
    await new Promise((resolve) => setTimeout(resolve, SEARCH_DEBOUNCE_MS + 20));
    await settle();
    expect(router.url).toBe('/facturation');
    input.value = 'F-2026';
    input.dispatchEvent(new Event('input'));
    await new Promise((resolve) => setTimeout(resolve, SEARCH_DEBOUNCE_MS + 20));
    await settle();
    expect(router.url).toBe('/facturation?q=F-2026');
    expect(invoices.list).toHaveBeenLastCalledWith({ q: 'F-2026' }, null);
  });

  it('vide sous filtre : « Aucune facture pour ce filtre » ; « Tout afficher » retire les filtres', async () => {
    const list = vi
      .fn()
      .mockImplementation((query: object) =>
        Promise.resolve(page(Object.keys(query).length ? [] : INVOICE_ROWS)),
      );
    const { el, router, settle, text, numbers } = await render(
      '/facturation?q=F-2026-02&statut=due&depuis=2026-10',
      { invoices: { list } },
    );
    const empty = el.querySelector('.list pm-state [role="status"]');
    expect(text(empty)).toContain('Aucune facture pour ce filtre');
    // Le bandeau ne dépend pas des filtres : il reste affiché.
    expect(el.querySelectorAll('pm-billing-kpis .kpi')).toHaveLength(4);
    empty!.querySelector('button')!.click();
    await settle();
    expect(router.url).toBe('/facturation');
    expect(numbers()).toHaveLength(10);
  });

  it('compte sans facture : « Aucune facture pour l’instant » et ce qui manque aux réglages', async () => {
    const { el, text } = await render('/facturation', {
      invoices: { list: vi.fn().mockResolvedValue(page([])) },
      settings: {
        load: vi.fn().mockResolvedValue(settingsFixture({ missing: ['siret', 'service'] })),
      },
    });
    expect(text(el.querySelector('.list pm-state [role="status"]'))).toContain(
      "Aucune facture pour l'instant",
    );
    const items = [...el.querySelectorAll('.todo li')].map((li) => text(li));
    expect(items).toEqual([
      'Nom et adresse du cabinet',
      'Numéro SIRETRenseigner',
      "Tarif d'une séanceRenseigner",
    ]);
    const links = [...el.querySelectorAll('.todo a')].map((a) => a.getAttribute('href'));
    expect([...el.querySelectorAll('.todo a')].map((a) => a.getAttribute('aria-label'))).toEqual([
      'Renseigner : Numéro SIRET',
      "Renseigner : Tarif d'une séance",
    ]);
    expect(links).toEqual(['/facturation/reglages#identite', '/facturation/reglages#prestations']);
    // « Nouvelle facture » reste actif.
    expect(el.querySelector('pm-billing-header a.new')?.getAttribute('href')).toBe(
      '/facturation/nouvelle',
    );
  });

  it('supprimer un brouillon : confirmation, DELETE, liste et bandeau relus', async () => {
    const remove = vi.fn().mockResolvedValue(undefined);
    const { el, settle, confirm, invoices, summary } = await render('/facturation', {
      invoices: { remove },
    });
    el.querySelectorAll<HTMLButtonElement>('tbody tr')[0].querySelectorAll('button')[1].click();
    await settle();
    [...document.querySelectorAll<HTMLButtonElement>('.mat-mdc-menu-panel [mat-menu-item]')]
      .find((item) => item.textContent?.trim() === 'Supprimer')!
      .click();
    await settle();
    expect(confirm).toHaveBeenCalledWith({
      title: 'Supprimer le brouillon ?',
      description:
        'Le brouillon de Nour K. (2 séances, 120,00 €) sera supprimé. Ses séances reviennent dans « À facturer ».',
      confirmLabel: 'Supprimer',
      destructive: true,
    });
    expect(remove).toHaveBeenCalledWith('d1');
    expect(invoices.list).toHaveBeenCalledTimes(2);
    expect(summary.summary).toHaveBeenCalledTimes(2);
    document.querySelectorAll('.cdk-overlay-container').forEach((node) => node.remove());
  });

  it('suppression annulée : aucun appel', async () => {
    const remove = vi.fn();
    const { el, settle } = await render('/facturation', {
      invoices: { remove },
      confirm: vi.fn().mockResolvedValue(false),
    });
    el.querySelectorAll<HTMLButtonElement>('tbody tr')[1].querySelectorAll('button')[1].click();
    await settle();
    [...document.querySelectorAll<HTMLButtonElement>('.mat-mdc-menu-panel [mat-menu-item]')]
      .find((item) => item.textContent?.trim() === 'Supprimer')!
      .click();
    await settle();
    expect(remove).not.toHaveBeenCalled();
    document.querySelectorAll('.cdk-overlay-container').forEach((node) => node.remove());
  });

  it('dupliquer : POST …/duplicate puis l’éditeur du brouillon ; 409 PATIENT_ARCHIVED en avertissement', async () => {
    const duplicate = vi
      .fn()
      .mockResolvedValueOnce('new-draft')
      .mockRejectedValueOnce(problem(409, 'PATIENT_ARCHIVED'));
    const { el, settle, router, invoices, summary } = await render('/facturation', {
      invoices: { duplicate },
    });
    // L'éditeur (M15-17) n'existe pas encore : la navigation est seulement observée.
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const run = async () => {
      el.querySelectorAll<HTMLButtonElement>('tbody tr')[2].querySelectorAll('button')[1].click();
      await settle();
      [
        ...[...document.querySelectorAll('.mat-mdc-menu-panel')]
          .at(-1)!
          .querySelectorAll<HTMLButtonElement>('[mat-menu-item]'),
      ]
        .find((item) => item.textContent?.trim() === 'Dupliquer')!
        .click();
      await settle();
    };
    await run();
    expect(duplicate).toHaveBeenCalledWith('i147');
    expect(navigate).toHaveBeenCalledWith(['/facturation', 'brouillons', 'new-draft']);
    // Relecture après l'écriture, avant de quitter la liste : liste et chiffres relus.
    expect(invoices.list).toHaveBeenCalledTimes(2);
    expect(summary.summary).toHaveBeenCalledTimes(2);
    expect(vi.mocked(invoices.list).mock.invocationCallOrder[1]).toBeLessThan(
      navigate.mock.invocationCallOrder[0],
    );
    await run();
    expect(invoices.list).toHaveBeenCalledTimes(2);
    expect(el.querySelector('.warning')?.textContent).toContain('Ce patient est archivé');
    document.querySelectorAll('.cdk-overlay-container').forEach((node) => node.remove());
  });

  it('?patient= : carte du patient au lieu du bandeau, puce, colonne Patient masquée, « Nouvelle facture » avec ?patient=', async () => {
    const { el, text, invoices, summary } = await render(`/facturation?patient=${UUID}`);
    expect(summary.patient).toHaveBeenCalledWith(UUID);
    expect(el.querySelector('pm-billing-kpis')).toBeNull();
    expect(el.querySelector('pm-patient-billing-card section')?.getAttribute('aria-label')).toBe(
      'Marie D.',
    );
    expect(text(el.querySelector('button.pick'))).toBe('Patient : Marie D.');
    expect(el.querySelector('pm-invoice-filters input')).toBeNull();
    expect(el.querySelector('th.col-patient')).toBeNull();
    expect(invoices.list).toHaveBeenCalledWith({ patientId: UUID }, null);
    expect(el.querySelector('pm-billing-header a.new')?.getAttribute('href')).toBe(
      `/facturation/nouvelle?patient=${UUID}`,
    );
    expect(text(el.querySelector('[aria-live="polite"]'))).toBe(
      'Factures de Marie D., 10 factures',
    );
  });

  it('la croix de la puce retire ?patient= et garde les autres filtres ; le bandeau revient', async () => {
    const { el, router, settle, invoices } = await render(
      `/facturation?patient=${UUID}&statut=late`,
    );
    el.querySelector<HTMLButtonElement>('button.pick')!.click();
    await settle();
    expect(router.url).toBe('/facturation?statut=late');
    expect(invoices.list).toHaveBeenLastCalledWith({ overdue: true }, null);
    expect(el.querySelector('pm-billing-kpis .kpis')).not.toBeNull();
    expect(el.querySelector('th.col-patient')).not.toBeNull();
  });

  it('?patient= inconnu (404) : liste entière et toast « Patient introuvable »', async () => {
    const { el, router, toasts, invoices } = await render(
      `/facturation?patient=${UUID}&statut=due`,
      {
        summary: { patient: vi.fn().mockRejectedValue(problem(404, 'PATIENT_NOT_FOUND')) },
        invoices: {
          list: vi
            .fn()
            .mockImplementation((query: { patientId?: string }) =>
              query.patientId
                ? Promise.reject(problem(404, 'PATIENT_NOT_FOUND'))
                : Promise.resolve(page()),
            ),
        },
      },
    );
    expect(toasts()).toEqual(['Patient introuvable']);
    expect(router.url).toBe('/facturation?statut=due');
    expect(invoices.list).toHaveBeenLastCalledWith({ status: 'due' }, null);
    expect(el.querySelector('button.pick')).toBeNull();
    expect(el.querySelector('pm-billing-kpis')).not.toBeNull();
  });

  it('?patient= illisible : pas d’appel, liste entière et toast', async () => {
    const { router, toasts, summary } = await render('/facturation?patient=abc');
    expect(summary.patient).not.toHaveBeenCalled();
    expect(toasts()).toEqual(['Patient introuvable']);
    expect(router.url).toBe('/facturation');
  });

  it('patient archivé : la carte le dit, « Nouvelle facture » n’est pas prérempli, « Encaisser » reste', async () => {
    const { el, text } = await render(`/facturation?patient=${UUID}`, {
      summary: {
        patient: vi.fn().mockResolvedValue(
          patientBillingFixture({
            patient: { id: UUID, displayName: 'Samir B.', archived: true },
          }),
        ),
      },
    });
    expect(text(el.querySelector('pm-patient-billing-card .chip'))).toBe('Patient archivé');
    expect(el.querySelector('pm-billing-header a.new')?.getAttribute('href')).toBe(
      '/facturation/nouvelle',
    );
    expect(el.querySelectorAll('tbody a.btn').length).toBeGreaterThan(0);
  });

  it('liste vide d’un patient : « Aucune facture pour ce patient », « Nouvelle facture » avec ce patient ; sans « Brouillons »', async () => {
    const { el, text, router, settle } = await render(`/facturation?patient=${UUID}`, {
      invoices: { list: vi.fn().mockResolvedValue(page([])) },
    });
    const empty = el.querySelector('.list pm-state [role="status"]');
    expect(text(empty)).toContain('Aucune facture pour ce patient');
    expect([...el.querySelectorAll('.seg button')].map((b) => text(b))).not.toContain('Brouillons');
    empty!.querySelector('button')!.click();
    await settle();
    expect(router.url).toBe(`/facturation/nouvelle?patient=${UUID}`);
  });
});
