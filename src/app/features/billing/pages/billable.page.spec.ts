import { Component, LOCALE_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';

import { ToastService } from '../../../shared/ui';
import { BillableApi } from '../data/billable.api';
import {
  dismissedFixture,
  groupFixture,
  HELENE,
  LEA,
  listFixture,
  SAMIR,
  sessionFixture,
} from '../data/billable.fixtures';
import { BillableList } from '../data/billable.model';
import { BillingSettingsApi } from '../data/billing-settings.api';
import { SERVICES } from '../data/billing-settings.fixtures';
import { BillingSummaryApi } from '../data/billing-summary.api';
import { InvoiceDraftApi } from '../data/invoice-draft.api';
import { summaryFixture } from '../data/invoices.fixtures';
import { BILLING_ROUTES } from '../index';

@Component({ selector: 'pm-blank', template: '' })
class Blank {}

const never = () => new Promise<never>(() => undefined);
const problem = (status: number, code: string, extra?: Record<string, unknown>) => ({
  status,
  code,
  ...(extra ? { extra } : {}),
});

async function render(
  url = '/facturation/a-facturer',
  api: Partial<BillableApi> = {},
  summary = vi.fn().mockResolvedValue(summaryFixture({ billableCount: 6 })),
) {
  type Fn = ReturnType<typeof vi.fn>;
  const billable = {
    ...api,
    list: (api.list ?? vi.fn().mockResolvedValue(listFixture())) as Fn,
    dismissed: (api.dismissed ?? vi.fn().mockResolvedValue([dismissedFixture()])) as Fn,
  };
  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        { path: 'facturation', children: BILLING_ROUTES },
        { path: 'patients/:id/timeline', component: Blank },
      ]),
      { provide: LOCALE_ID, useValue: 'fr' },
      { provide: BillableApi, useValue: billable },
      { provide: BillingSummaryApi, useValue: { summary, patient: never } },
      {
        provide: BillingSettingsApi,
        useValue: { load: never, listServices: vi.fn().mockResolvedValue(SERVICES) },
      },
      { provide: InvoiceDraftApi, useValue: { get: never, patient: never } },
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
    node?.textContent?.replace(/[\s  ]+/g, ' ').trim() ?? '';
  const groups = () => [...el.querySelectorAll<HTMLElement>('pm-billable-group section')];
  const group = (name: string) =>
    groups().find((g) => g.getAttribute('aria-label')?.startsWith(name))!;
  const groupBox = (name: string) =>
    group(name).querySelector<HTMLInputElement>('.grp-head input')!;
  const rowBoxes = (name: string) => [
    ...group(name).querySelectorAll<HTMLInputElement>('td.check input'),
  ];
  const click = async (node: HTMLElement) => {
    node.click();
    await settle();
  };
  const button = (label: string, root: ParentNode = el) =>
    [...root.querySelectorAll<HTMLButtonElement>('button')].find((b) => text(b) === label)!;
  const status = () => text(el.querySelector('pm-billable-selection-bar [role="status"]'));
  const toasts = () => TestBed.inject(ToastService).toasts();
  return {
    harness,
    el,
    settle,
    router,
    text,
    groups,
    group,
    groupBox,
    rowBoxes,
    click,
    button,
    status,
    toasts,
    billable,
    summary,
  };
}

describe('BillablePage (fiche 34, À facturer)', () => {
  afterEach(() => TestBed.inject(ToastService).clear());

  it('trois états : chargement (squelette), puis erreur avec « Réessayer », qui relit', async () => {
    const list = vi
      .fn()
      .mockReturnValueOnce(never())
      .mockRejectedValueOnce(problem(500, 'INTERNAL_ERROR'))
      .mockResolvedValueOnce(listFixture());
    const view = await render('/facturation/a-facturer', { list });
    expect(view.el.querySelector('pm-billable-page pm-state [aria-busy="true"]')).not.toBeNull();

    await TestBed.inject(Router).navigateByUrl('/facturation/a-facturer?jusqu=2026-11-20');
    await view.settle();
    expect(view.text(view.el.querySelector('pm-billable-page pm-state'))).toContain(
      "Les séances à facturer n'ont pas pu être chargées",
    );
    await view.click(view.button('Réessayer'));
    expect(view.groups()).toHaveLength(3);
  });

  it('critère 9 : état vide « Tout est facturé », aucun compteur sur l’onglet', async () => {
    const view = await render(
      '/facturation/a-facturer',
      { list: vi.fn().mockResolvedValue({ groups: [], dismissedCount: 0 } satisfies BillableList) },
      vi.fn().mockResolvedValue(summaryFixture({ billableCount: 0 })),
    );
    const state = view.text(view.el.querySelector('pm-billable-page pm-state'));
    expect(state).toContain('Tout est facturé');
    expect(state).toContain('Les prochaines séances terminées apparaîtront ici.');
    expect(view.el.querySelector('nav.tabs .badge')).toBeNull();
  });

  it('critère 2 : ordre de l’API, tarif servi (rateSource), montant de chaque séance tel quel, aucun total de groupe', async () => {
    const view = await render();
    expect(view.billable.list).toHaveBeenCalledWith(expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/));
    expect(view.groups().map((g) => g.getAttribute('aria-label'))).toEqual([
      'Hélène R.',
      'Léa M.',
      'Camille B.',
    ]);
    const helene = view.group('Hélène R.');
    expect(view.text(helene.querySelector('.grp-head'))).toContain('60,00 € la séance');
    const amounts = [...helene.querySelectorAll('td.num')].map((td) => view.text(td));
    // La seconde séance a un montant fixé de 50,00 € : affiché tel que servi, jamais recalculé.
    expect(amounts).toEqual(['60,00 €', '50,00 €']);
    expect(view.text(helene.querySelector('.tot'))).toBe('2 séances Facturer');
    expect(view.text(view.group('Léa M.').querySelector('.grp-head'))).toContain(
      'dernière facture : F-2026-0144, octobre',
    );
    // Les lignes : date avec le jour, prestation, modalité et durée ; rien d'autre de la séance.
    const cells = [...helene.querySelectorAll('tbody tr:first-child td')].map((td) =>
      view.text(td),
    );
    expect(cells).toEqual(['', 'jeu. 05/11/2026', 'Séance · visio · 50 min', '60,00 €', '']);
    expect(view.el.querySelector('nav.tabs .badge')?.textContent?.trim()).toBe('6');
  });

  it('critère 3 : cocher deux patients affiche « Créer 2 brouillons », les deux lignes du rail ; la région de statut annonce le nombre sans prendre le focus', async () => {
    const view = await render();
    // Avant toute sélection : rail vide, barre absente, région de statut présente et vide.
    expect(view.text(view.el.querySelector('pm-billable-rail .created'))).toContain(
      'Sélectionnez des séances pour préparer leurs factures.',
    );
    expect(view.el.querySelector('pm-billable-selection-bar [role="status"]')).not.toBeNull();
    expect(view.status()).toBe('');

    const box = view.groupBox('Hélène R.');
    box.focus();
    await view.click(box);
    await view.click(view.rowBoxes('Léa M.')[0]);
    expect(document.activeElement).not.toBe(view.button('Créer 2 brouillons'));
    expect(view.status()).toBe('3 séances sélectionnées, 2 patients');
    expect(view.button('Créer 2 brouillons')).toBeTruthy();
    const rail = [...view.el.querySelectorAll('pm-billable-rail .who-list li')].map((li) =>
      [...li.querySelectorAll('span')].map((span) => view.text(span)),
    );
    expect(rail).toEqual([
      ['HR', 'Hélène R.', '2 séances'],
      ['LM', 'Léa M.', '1 séance'],
    ]);
    expect(view.text(view.el.querySelector('pm-billable-rail .totals'))).toBe(
      '2 brouillons · 3 séances',
    );
    // G Q69 : aucun montant additionné dans la barre ni dans le rail.
    expect(view.text(view.el.querySelector('pm-billable-selection-bar'))).not.toContain('€');
    expect(view.text(view.el.querySelector('pm-billable-rail .created'))).not.toContain('€');
    // Case du groupe de Léa M. : mixte.
    expect(view.groupBox('Léa M.').indeterminate).toBe(true);
    expect(view.groupBox('Hélène R.').checked).toBe(true);
    expect(view.group('Hélène R.').querySelector('tbody tr')?.classList).toContain('sel');
  });

  it('« Tout sélectionner » : mixte, puis toutes les séances cochables ; « Tout désélectionner »', async () => {
    const view = await render();
    const all = view.el.querySelector<HTMLInputElement>(
      'pm-billable-toolbar input[type="checkbox"]',
    )!;
    await view.click(view.rowBoxes('Hélène R.')[0]);
    expect(all.indeterminate).toBe(true);
    await view.click(all);
    expect(view.status()).toBe('5 séances sélectionnées, 2 patients');
    await view.click(view.button('Tout désélectionner'));
    expect(view.status()).toBe('');
    expect(view.el.querySelector('pm-billable-selection-bar .shown')).toBeNull();
  });

  it('critère 4 : « Créer 2 brouillons » envoie le lot, relit la liste et le compteur, toast « Voir les brouillons »', async () => {
    const batch = vi.fn().mockResolvedValue([
      { id: 'i1', patient: HELENE, total: 11000 },
      { id: 'i2', patient: LEA, total: 6000 },
    ]);
    const view = await render('/facturation/a-facturer', { batch });
    await view.click(view.groupBox('Hélène R.'));
    await view.click(view.rowBoxes('Léa M.')[1]);
    view.billable.list.mockResolvedValue(listFixture({ groups: listFixture().groups.slice(2) }));
    await view.click(view.button('Créer 2 brouillons'));
    expect(batch).toHaveBeenCalledWith(['h-1', 'h-2', 'l-2']);
    expect(view.billable.list).toHaveBeenCalledTimes(2);
    expect(view.summary).toHaveBeenCalledTimes(2);
    expect(view.groups().map((g) => g.getAttribute('aria-label'))).toEqual(['Camille B.']);
    expect(view.status()).toBe('');
    const [toast] = view.toasts();
    expect(toast.level).toBe('success');
    // Totaux des brouillons : ceux de la réponse de l'API.
    expect(toast.message.replace(/[\s  ]+/g, ' ')).toBe(
      '2 brouillons créés. Hélène R. (110,00 €) et Léa M. (60,00 €). Relisez-les, puis émettez-les.',
    );
    expect(toast.action?.label).toBe('Voir les brouillons');
    toast.action?.handler();
    await view.settle();
    expect(view.router.url).toBe('/facturation?statut=draft');
  });

  it('un seul patient coché : « Créer le brouillon » ouvre l’éditeur sur le brouillon', async () => {
    const batch = vi.fn().mockResolvedValue([{ id: 'draft-9', patient: LEA, total: 6000 }]);
    const view = await render('/facturation/a-facturer', { batch });
    await view.click(view.rowBoxes('Léa M.')[0]);
    await view.click(view.button('Créer le brouillon'));
    expect(view.router.url).toBe('/facturation/brouillons/draft-9');
  });

  it('critère 5 : « Facturer » crée le brouillon du patient avec toutes ses séances et ouvre l’éditeur', async () => {
    const createDraft = vi.fn().mockResolvedValue('draft-1');
    const view = await render('/facturation/a-facturer', { createDraft });
    const facturer = view.group('Léa M.').querySelector<HTMLButtonElement>('.act button')!;
    expect(facturer.getAttribute('aria-label')).toBe('Facturer Léa M.');
    await view.click(facturer);
    expect(createDraft).toHaveBeenCalledWith(LEA.id, ['l-1', 'l-2', 'l-3']);
    expect(view.router.url).toBe('/facturation/brouillons/draft-1');
  });

  it('critère 6 : un groupe sans tarif ne se coche pas, son avertissement décrit les cases et il mène aux réglages', async () => {
    const view = await render();
    const camille = view.group('Camille B.');
    const warning = camille.querySelector<HTMLElement>('.warn')!;
    expect(view.text(warning)).toBe('Aucun tarif pour ce patient ni pour une séance');
    expect(view.groupBox('Camille B.').disabled).toBe(true);
    const [box] = view.rowBoxes('Camille B.');
    expect(box.disabled).toBe(true);
    expect(box.getAttribute('aria-describedby')).toBe(warning.id);
    expect(view.text(camille.querySelector('td.num'))).toBe('à fixer');
    expect(camille.querySelector('.act a')?.getAttribute('href')).toBe(
      '/facturation/reglages#prestations',
    );
    expect(camille.querySelector('.act button')).toBeNull();
  });

  it('patient archivé : puce, région nommée, cases inactives, ni « Facturer » ni menu', async () => {
    const list = listFixture({ groups: [groupFixture({ patient: SAMIR })] });
    const view = await render('/facturation/a-facturer', { list: vi.fn().mockResolvedValue(list) });
    const samir = view.group('Samir B.');
    expect(samir.getAttribute('aria-label')).toBe('Samir B., patient archivé');
    expect(view.text(samir.querySelector('.chip'))).toBe('Patient archivé');
    expect(view.groupBox('Samir B.').disabled).toBe(true);
    expect(view.rowBoxes('Samir B.')[0].disabled).toBe(true);
    expect(samir.querySelector('.act button, .act a')).toBeNull();
    expect(samir.querySelector('button[data-more]')).toBeNull();
  });

  it('critère 7 : « Ne pas facturer » retire la séance, le toast « Annuler » la remet', async () => {
    const dismiss = vi.fn().mockResolvedValue(undefined);
    const restore = vi.fn().mockResolvedValue(undefined);
    const view = await render('/facturation/a-facturer', { dismiss, restore });
    await view.click(
      view.group('Léa M.').querySelector<HTMLButtonElement>('button[data-more="l-2"]')!,
    );
    const item = [...document.querySelectorAll<HTMLButtonElement>('[mat-menu-item]')].find(
      (b) => view.text(b) === 'Ne pas facturer',
    )!;
    await view.click(item);
    expect(dismiss).toHaveBeenCalledWith('l-2');
    expect(view.billable.list).toHaveBeenCalledTimes(2);
    expect(view.summary).toHaveBeenCalledTimes(2);
    const [toast] = view.toasts();
    expect(toast.message).toBe(
      'Séance de Léa M. du lun. 09/11/2026 marquée « ne pas facturer ». Elle reste sous « Écartées ».',
    );
    expect(toast.action?.label).toBe('Annuler');
    toast.action?.handler();
    await view.settle();
    expect(restore).toHaveBeenCalledWith('l-2');
    expect(view.billable.list).toHaveBeenCalledTimes(3);
  });

  it('« Ouvrir la séance dans le dossier » mène à la chronologie, sur la séance', async () => {
    const view = await render();
    await view.click(
      view.group('Hélène R.').querySelector<HTMLButtonElement>('button[data-more="h-1"]')!,
    );
    const link = [...document.querySelectorAll<HTMLAnchorElement>('a[mat-menu-item]')].find(
      (a) => view.text(a) === 'Ouvrir la séance dans le dossier',
    )!;
    expect(link.getAttribute('href')).toBe(`/patients/${HELENE.id}/timeline?focus=h-1`);
  });

  it('critère 8 : 409 SESSION_ALREADY_INVOICED : toast, liste relue, sélection réduite à ce qui reste', async () => {
    const batch = vi.fn().mockRejectedValue(problem(409, 'SESSION_ALREADY_INVOICED'));
    const view = await render('/facturation/a-facturer', { batch });
    await view.click(view.groupBox('Hélène R.'));
    await view.click(view.groupBox('Léa M.'));
    view.billable.list.mockResolvedValue(listFixture({ groups: listFixture().groups.slice(1) }));
    await view.click(view.button('Créer 2 brouillons'));
    expect(view.billable.list).toHaveBeenCalledTimes(2);
    expect(view.toasts()[0]).toMatchObject({ level: 'warning' });
    expect(view.toasts()[0].message).toContain('facturée entre-temps');
    expect(view.status()).toBe('3 séances sélectionnées, 1 patient');
    expect(view.button('Créer le brouillon')).toBeTruthy();
  });

  it('409 PATIENT_ARCHIVED : toast avec le nom ; le groupe relu passe en lecture seule', async () => {
    const createDraft = vi
      .fn()
      .mockRejectedValue(problem(409, 'PATIENT_ARCHIVED', { patientId: HELENE.id }));
    const view = await render('/facturation/a-facturer', { createDraft });
    const archived = listFixture();
    archived.groups[0] = { ...archived.groups[0], patient: { ...HELENE, archived: true } };
    view.billable.list.mockResolvedValue(archived);
    await view.click(view.group('Hélène R.').querySelector<HTMLButtonElement>('.act button')!);
    expect(view.toasts()[0].message).toBe(
      'Hélène R. est archivé : ses séances ne peuvent pas être facturées.',
    );
    expect(view.group('Hélène R.').getAttribute('aria-label')).toBe('Hélène R., patient archivé');
    expect(view.router.url).toBe('/facturation/a-facturer');
  });

  it('422 VALIDATION_FAILED sur sessionEntryIds (lot refusé) : avertissement dédié au-dessus de la liste', async () => {
    const batch = vi.fn().mockRejectedValue({
      status: 422,
      code: 'VALIDATION_FAILED',
      errors: [{ field: 'sessionEntryIds', code: 'OUT_OF_RANGE', message: 'Trop de séances.' }],
    });
    const view = await render('/facturation/a-facturer', { batch });
    await view.click(view.groupBox('Hélène R.'));
    await view.click(view.groupBox('Léa M.'));
    await view.click(view.button('Créer 2 brouillons'));
    expect(view.text(view.el.querySelector('pm-billable-page > .warning'))).toContain(
      'Ce lot ne peut pas être créé : 200 séances au plus, chacune une seule fois. Réduisez la sélection, puis réessayez.',
    );
    expect(view.toasts()).toEqual([]);
  });

  it('422 RATE_REQUIRED : message sur le groupe de la séance', async () => {
    const createDraft = vi
      .fn()
      .mockRejectedValue(problem(422, 'RATE_REQUIRED', { sessionEntryId: 'l-3' }));
    const view = await render('/facturation/a-facturer', { createDraft });
    await view.click(view.group('Léa M.').querySelector<HTMLButtonElement>('.act button')!);
    expect(view.text(view.group('Léa M.').querySelector('[role="alert"]'))).toBe(
      "Une séance n'a pas de tarif : renseignez-le avant de la facturer.",
    );
    expect(view.group('Hélène R.').querySelector('[role="alert"]')).toBeNull();
  });

  it('vue par date (?vue=date) : séances par date, le patient après la case ; ?jusqu= envoyé', async () => {
    const view = await render('/facturation/a-facturer?vue=date&jusqu=2026-11-22');
    expect(view.billable.list).toHaveBeenCalledWith('2026-11-22');
    expect(view.groups()).toHaveLength(0);
    const rows = [...view.el.querySelectorAll('pm-billable-table tbody tr')];
    expect(rows.map((tr) => view.text(tr.querySelector('.nm')))).toEqual([
      'Léa M.',
      'Hélène R.',
      'Léa M.',
      'Hélène R.',
      'Léa M.',
      'Camille B.',
    ]);
    // Sans en-tête de groupe, l'avertissement de tarif manquant est porté par la ligne (lu).
    const box = rows[5].querySelector<HTMLInputElement>('input')!;
    expect(box.disabled).toBe(true);
    const description = view.el.querySelector(`#${box.getAttribute('aria-describedby')}`);
    expect(view.text(description)).toBe('Aucun tarif pour ce patient ni pour une séance');
    expect(rows[0].querySelector('input')?.getAttribute('aria-label')).toBe(
      'Léa M., lun. 02/11/2026, Séance',
    );

    await view.click(view.button('Par patient'));
    expect(view.router.url).toBe('/facturation/a-facturer?jusqu=2026-11-22');
    expect(view.groups()).toHaveLength(3);
  });

  it('Écartées : le nombre servi (90 jours), « Les afficher » lit la liste, « Remettre à facturer » relit tout', async () => {
    const restore = vi.fn().mockResolvedValue(undefined);
    const view = await render('/facturation/a-facturer', { restore });
    const rail = view.el.querySelector('pm-billable-rail .dismissed')!;
    expect(view.text(rail)).toContain(
      '2 séances marquées « ne pas facturer » ces 90 derniers jours.',
    );
    const show = view.button('Les afficher', rail);
    expect(show.getAttribute('aria-expanded')).toBe('false');
    await view.click(show);
    expect(view.billable.dismissed).toHaveBeenCalledTimes(1);
    const line = rail.querySelector('.ecart li')!;
    expect(view.text(line)).toContain('Théo M.');
    expect(view.text(line)).toContain('ven. 13/11/2026 · Séance · visio · 50 min');
    const again = line.querySelector<HTMLButtonElement>('button')!;
    expect(again.getAttribute('aria-label')).toBe(
      'Remettre à facturer la séance de Théo M. du ven. 13/11/2026',
    );
    await view.click(again);
    expect(restore).toHaveBeenCalledWith('d-1');
    expect(view.billable.dismissed).toHaveBeenCalledTimes(2);
    expect(view.billable.list).toHaveBeenCalledTimes(2);
    expect(view.summary).toHaveBeenCalledTimes(2);
  });

  it('« Changer le tarif » : la fenêtre ancrée sous la ligne ; enregistrer relit la liste et le compteur', async () => {
    const update = vi.fn().mockResolvedValue(sessionFixture());
    const view = await render('/facturation/a-facturer', { update });
    await view.click(
      view.group('Hélène R.').querySelector<HTMLButtonElement>('button[data-more="h-1"]')!,
    );
    const item = [...document.querySelectorAll<HTMLButtonElement>('[mat-menu-item]')].find(
      (b) => view.text(b) === 'Changer le tarif de cette séance',
    )!;
    await view.click(item);
    const dialog = view.el.querySelector<HTMLElement>(
      '[role="dialog"][aria-label="Changer le tarif de cette séance"]',
    )!;
    expect(dialog).not.toBeNull();
    const amount = dialog.querySelector<HTMLInputElement>('input')!;
    expect(amount.value).toBe('60,00');
    amount.value = '55';
    amount.dispatchEvent(new Event('input'));
    await view.click(view.button('Enregistrer', dialog));
    expect(update).toHaveBeenCalledWith('h-1', { amount: 5500 });
    expect(view.billable.list).toHaveBeenCalledTimes(2);
    expect(view.summary).toHaveBeenCalledTimes(2);
    expect(view.el.querySelector('pm-billable-rate-dialog')).toBeNull();
  });

  it('aucun groupe de patient archivé ni sans tarif n’entre dans « Tout sélectionner »', async () => {
    const list = listFixture({
      groups: [groupFixture({ patient: SAMIR }), listFixture().groups[2]],
    });
    const view = await render('/facturation/a-facturer', { list: vi.fn().mockResolvedValue(list) });
    const all = view.el.querySelector<HTMLInputElement>(
      'pm-billable-toolbar input[type="checkbox"]',
    )!;
    expect(all.disabled).toBe(true);
  });
});
