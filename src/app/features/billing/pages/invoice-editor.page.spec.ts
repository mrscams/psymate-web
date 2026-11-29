import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { from } from 'rxjs';

import { ConfirmDialogService, ToastService } from '../../../shared/ui';
import { BillingSettingsApi } from '../data/billing-settings.api';
import { SERVICES, settingsFixture } from '../data/billing-settings.fixtures';
import { InvoiceDraftApi } from '../data/invoice-draft.api';
import {
  BILLABLE,
  DRAFT_ID,
  draftFixture,
  PATIENT_ID,
  patientFixture,
  sessionLine,
} from '../data/invoice-draft.fixtures';
import { InvoicesApi } from '../data/invoices.api';
import { IssueDialogData } from '../ui/editor/issue-dialog.component';
import { InvoiceEditorPage, invoiceEditorMatcher } from './invoice-editor.page';

@Component({ selector: 'pm-blank', template: '' })
class Blank {}

const never = () => new Promise<never>(() => undefined);
const squash = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ').trim();
const problem = (status: number, code: string, extra?: Record<string, unknown>) => ({
  status,
  code,
  extra,
});

interface Options {
  api?: Partial<InvoiceDraftApi>;
  url?: string;
  confirm?: ReturnType<typeof vi.fn>;
  dialogResult?: unknown;
}

async function render({
  api = {},
  url = `/facturation/brouillons/${DRAFT_ID}`,
  confirm,
  dialogResult,
}: Options) {
  const open = vi.fn((_component: unknown, config: { data: IssueDialogData }) => ({
    afterClosed: () =>
      from(
        Promise.resolve(
          typeof dialogResult === 'function' ? dialogResult(config.data) : dialogResult,
        ),
      ),
  }));
  const draftApi = {
    get: vi.fn().mockResolvedValue(draftFixture()),
    patient: vi.fn().mockResolvedValue(patientFixture()),
    update: vi.fn().mockResolvedValue(draftFixture()),
    create: vi.fn(),
    remove: vi.fn().mockResolvedValue(undefined),
    issue: vi.fn(),
    send: vi.fn().mockResolvedValue(undefined),
    billableSessions: vi.fn().mockResolvedValue(BILLABLE),
    searchPatients: vi.fn().mockResolvedValue([{ id: PATIENT_ID, displayName: 'Nour Khalil' }]),
    ...api,
  };
  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        { path: 'facturation', component: Blank },
        {
          path: 'facturation',
          children: [{ matcher: invoiceEditorMatcher, component: InvoiceEditorPage }],
        },
        { path: 'facturation/:numero', component: Blank },
        { path: 'patients/:id/fiche', component: Blank },
      ]),
      { provide: InvoiceDraftApi, useValue: draftApi },
      {
        provide: BillingSettingsApi,
        useValue: {
          load: vi.fn().mockResolvedValue(settingsFixture()),
          listServices: vi.fn().mockResolvedValue(SERVICES),
        },
      },
      { provide: InvoicesApi, useValue: { pdf: never } },
      {
        provide: ConfirmDialogService,
        useValue: { confirm: confirm ?? vi.fn().mockResolvedValue(true) },
      },
      { provide: MatDialog, useValue: { open } },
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
  const field = (id: string) => el.querySelector<HTMLInputElement>(`[id="${id}"]`)!;
  const type = async (id: string, value: string) => {
    const input = field(id);
    input.value = value;
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new Event('blur'));
    await settle();
  };
  const button = (text: string) =>
    [...el.querySelectorAll<HTMLButtonElement>('button')].find(
      (b) => squash(b.textContent) === text,
    )!;
  const click = async (target: HTMLElement) => {
    target.click();
    await settle();
  };
  return {
    harness,
    el,
    settle,
    field,
    type,
    button,
    click,
    api: draftApi,
    open,
    router: TestBed.inject(Router),
  };
}

describe('InvoiceEditorPage (fiche 35)', () => {
  afterEach(() => TestBed.inject(ToastService).clear());

  it('/facturation/nouvelle n’envoie aucun POST tant qu’aucun patient n’est choisi ; le choisir crée le brouillon et l’URL devient la sienne', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const create = vi.fn().mockResolvedValue(draftFixture());
      const { el, field, settle, api, router } = await render({
        url: '/facturation/nouvelle',
        api: { create },
      });
      expect(create).not.toHaveBeenCalled();
      expect(api.get).not.toHaveBeenCalled();
      // Éditeur vide : Supprimer et Aperçu PDF inactifs, « Ajouter une séance » aussi.
      const inactive = [...el.querySelectorAll('[aria-disabled="true"]')].map((n) =>
        squash(n.textContent),
      );
      expect(inactive).toEqual(['Supprimer le brouillon', 'Aperçu PDF', 'Ajouter une séance']);
      // L'en-tête de la feuille vient des réglages.
      expect(squash(el.querySelector('pm-invoice-sheet .p-who b')?.textContent)).toBe(
        'Claire Moreau',
      );

      const input = field('pm-ed-patient-field');
      input.value = 'Nour';
      input.dispatchEvent(new Event('input'));
      await vi.advanceTimersByTimeAsync(400);
      await settle();
      el.querySelector<HTMLElement>('[role="option"]')!.click();
      await settle();
      expect(create).toHaveBeenCalledWith(PATIENT_ID, []);
      expect(router.url).toBe(`/facturation/brouillons/${DRAFT_ID}`);
      expect(api.get).not.toHaveBeenCalled();
      expect(el.querySelectorAll('tr.line')).toHaveLength(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('?patient= préremplit le patient sans aucun POST ; la première action (ligne libre) crée le brouillon et l’URL devient la sienne', async () => {
    const create = vi.fn().mockResolvedValue(draftFixture());
    const view = await render({
      url: `/facturation/nouvelle?patient=${PATIENT_ID}`,
      api: { create },
    });
    expect(view.api.patient).toHaveBeenCalledWith(PATIENT_ID);
    expect(view.field('pm-ed-patient-field').value).toBe('Nour Khalil');
    expect(create).not.toHaveBeenCalled();
    expect(view.router.url).toBe(`/facturation/nouvelle?patient=${PATIENT_ID}`);
    // « Ajouter une séance » est proposé : le patient est connu.
    expect(view.button('Ajouter une séance').getAttribute('aria-disabled')).toBeNull();
    await view.click(view.button('Ligne libre'));
    expect(create).toHaveBeenCalledTimes(1);
    expect(create).toHaveBeenCalledWith(PATIENT_ID, []);
    expect(view.router.url).toBe(`/facturation/brouillons/${DRAFT_ID}`);
  });

  it('?patient= : « Ajouter une séance » crée le brouillon puis ouvre la liste ; saisir un champ le crée aussi', async () => {
    const create = vi.fn().mockResolvedValue(draftFixture({ lines: [] }));
    const view = await render({
      url: `/facturation/nouvelle?patient=${PATIENT_ID}`,
      api: { create },
    });
    await view.click(view.button('Ajouter une séance'));
    expect(create).toHaveBeenCalledTimes(1);
    expect(view.api.billableSessions).toHaveBeenCalledWith(PATIENT_ID);
    expect(view.el.querySelector('pm-billing-session-list [role="dialog"]')).not.toBeNull();
    TestBed.resetTestingModule();

    const create2 = vi.fn().mockResolvedValue(draftFixture({ lines: [] }));
    const typed = await render({
      url: `/facturation/nouvelle?patient=${PATIENT_ID}`,
      api: { create: create2 },
    });
    expect(create2).not.toHaveBeenCalled();
    const note = typed.field('field-footerNote');
    note.value = 'Mutuelle';
    note.dispatchEvent(new Event('input'));
    await typed.settle();
    expect(create2).toHaveBeenCalledTimes(1);
    expect(typed.router.url).toBe(`/facturation/brouillons/${DRAFT_ID}`);
  });

  it('?patient= introuvable : message sous le champ, rien n’est créé', async () => {
    const create = vi.fn();
    const missing = await render({
      url: '/facturation/nouvelle?patient=inconnu',
      api: { create, patient: vi.fn().mockRejectedValue(problem(400, 'MALFORMED_REQUEST')) },
    });
    await missing.click(missing.button('Ligne libre'));
    expect(create).not.toHaveBeenCalled();
    expect(squash(missing.el.querySelector('#pm-ed-patient-error')?.textContent)).toBe(
      "Ce patient n'est plus accessible : choisissez-en un autre.",
    );
  });

  it('« Émettre la facture » sans patient : message sous le champ Patient, rien n’est envoyé', async () => {
    const { el, button, click, open } = await render({ url: '/facturation/nouvelle' });
    await click(button('Émettre la facture'));
    expect(squash(el.querySelector('#pm-ed-patient-error')?.textContent)).toBe(
      'Choisissez le patient à qui adresser la facture.',
    );
    expect(open).not.toHaveBeenCalled();
  });

  it('ouvert depuis « À facturer » : le patient et une ligne par séance, datée, au tarif de l’API ; total de l’API', async () => {
    const { el } = await render({});
    expect(el.querySelector<HTMLInputElement>('#pm-ed-patient-field')?.value).toBe('Nour Khalil');
    const rows = [...el.querySelectorAll('tr.line')];
    expect(rows).toHaveLength(2);
    expect(squash(rows[0].querySelector('.ro')?.textContent)).toBe('12/11/2026');
    expect(rows[0].querySelector<HTMLInputElement>('input[id$="unitPrice"]')?.value).toBe('60,00');
    expect(squash(rows[0].querySelector('.amount')?.textContent)).toBe('60,00 €');
    expect(squash(el.querySelector('.total-value')?.textContent)).toBe('120,00 €');
    expect(squash(el.querySelector('pm-invoice-editor-bar [role="status"]')?.textContent)).toMatch(
      /^Enregistré à \d\d:\d\d$/,
    );
    expect(squash(el.querySelector('.sect .hint')?.textContent)).toContain(
      'Adresse de facturation : 8 avenue Parmentier, 75011 Paris · Modifier dans la fiche',
    );
    // Aide de la maquette 03, mêmes mots.
    const hints = [...el.querySelectorAll('.sect .hint')].map((p) => squash(p.textContent));
    expect(hints).toContain(
      'Les deux lignes viennent des séances du 12 et du 19 novembre. Retirer une ligne renvoie la séance dans « À facturer ».',
    );
    // Noms accessibles des champs du tableau : colonne et rang.
    expect(rows[1].querySelector('input[id$="unitPrice"]')?.getAttribute('aria-label')).toBe(
      'Prix unitaire, ligne 2',
    );
    expect(rows[1].querySelector('.icon-btn')?.getAttribute('aria-label')).toBe(
      'Retirer la ligne 2',
    );
  });

  it('modifier un prix unitaire : PATCH en centimes entiers, puis montant, total et feuille de la réponse', async () => {
    const update = vi.fn().mockResolvedValue(
      draftFixture({
        lines: [
          sessionLine(1, '2026-11-12', { unitPrice: 5000, amount: 5000 }),
          sessionLine(2, '2026-11-19'),
        ],
        total: 11000,
      }),
    );
    const { el, type } = await render({ api: { update } });
    await type('field-lines-0-unitPrice', '50');
    expect(update).toHaveBeenCalledTimes(1);
    const body = update.mock.calls[0][1];
    expect(body.lines[0]).toEqual({
      label: 'Séance de psychothérapie du 12/11/2026',
      quantity: 1,
      unitPrice: 5000,
      sessionEntryId: 'e1',
      serviceId: 's1',
      occurredOn: '2026-11-12',
    });
    expect(squash(el.querySelector('tr.line .amount')?.textContent)).toBe('50,00 €');
    expect(squash(el.querySelector('.total-value')?.textContent)).toBe('110,00 €');
    expect(squash(el.querySelector('pm-invoice-sheet .p-tot')?.textContent)).toBe('Total110,00 €');
  });

  it('prix à zéro : message sous la ligne, rien n’est envoyé', async () => {
    const update = vi.fn();
    const { el, type } = await render({ api: { update } });
    await type('field-lines-0-unitPrice', '0');
    expect(update).not.toHaveBeenCalled();
    expect(squash(el.querySelector('tr.line-error')?.textContent)).toBe(
      'Indiquez un prix supérieur à zéro, ou retirez la ligne.',
    );
  });

  it('une ligne pas encore valide n’est pas effacée quand un autre champ s’enregistre', async () => {
    const update = vi.fn().mockResolvedValue(draftFixture({ footerNote: 'Mutuelle' }));
    const { el, button, click, type } = await render({ api: { update } });
    await click(button('Ligne libre'));
    await click(button('Remise'));
    expect(el.querySelectorAll('tr.line')).toHaveLength(4);
    await type('field-footerNote', 'Mutuelle');
    expect(update).toHaveBeenCalledWith(DRAFT_ID, { footerNote: 'Mutuelle' });
    // Les deux lignes sans prix restent à l'écran, et la mention relue aussi.
    expect(el.querySelectorAll('tr.line')).toHaveLength(4);
    expect(el.querySelector<HTMLInputElement>('#field-lines-3-label')?.value).toBe('Remise');
    expect(el.querySelector<HTMLTextAreaElement>('#field-footerNote')?.value).toBe('Mutuelle');
  });

  it('changement de patient refusé : le champ revient au patient du brouillon', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const update = vi.fn().mockRejectedValue({
        status: 422,
        code: 'VALIDATION_FAILED',
        errors: [
          { field: 'patientId', code: 'INVALID_VALUE', message: 'Lignes de séance présentes.' },
        ],
      });
      const searchPatients = vi.fn().mockResolvedValue([{ id: 'p2', displayName: 'Léa Martin' }]);
      const { el, field, settle } = await render({ api: { update, searchPatients } });
      const input = field('pm-ed-patient-field');
      input.value = 'Léa';
      input.dispatchEvent(new Event('input'));
      await vi.advanceTimersByTimeAsync(400);
      await settle();
      el.querySelector<HTMLElement>('[role="option"]')!.click();
      await settle();
      expect(update).toHaveBeenCalledWith(DRAFT_ID, { patientId: 'p2' });
      expect(field('pm-ed-patient-field').value).toBe('Nour Khalil');
      expect(squash(el.querySelector('#pm-ed-patient-error')?.textContent)).toBe(
        'Lignes de séance présentes.',
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it('« Déjà réglée » sans « Reçu le » : message sous le champ, pas de dialogue', async () => {
    const { el, button, click, type, open } = await render({});
    await click(el.querySelector<HTMLElement>('.check.paid input')!);
    await type('field-alreadyPaid-receivedOn', '');
    await click(button('Émettre la facture'));
    expect(open).not.toHaveBeenCalled();
    expect(squash(el.querySelector('#field-alreadyPaid-receivedOn-error')?.textContent)).toBe(
      'Indiquez la date de réception du paiement.',
    );
  });

  it('retirer une ligne de séance : PATCH des lignes sans elle (la séance revient dans « À facturer »)', async () => {
    const update = vi
      .fn()
      .mockResolvedValue(draftFixture({ lines: [sessionLine(1, '2026-11-19')], total: 6000 }));
    const { el, click } = await render({ api: { update } });
    await click(el.querySelectorAll<HTMLElement>('tr.line .icon-btn')[0]);
    expect(
      update.mock.calls[0][1].lines.map((l: { sessionEntryId: string }) => l.sessionEntryId),
    ).toEqual(['e2']);
    expect(el.querySelectorAll('tr.line')).toHaveLength(1);
  });

  it('« Ajouter une séance » : séances non facturées du patient ; un choix ajoute la ligne de séance', async () => {
    const update = vi.fn().mockResolvedValue(draftFixture());
    const { el, button, click, api } = await render({ api: { update } });
    await click(button('Ajouter une séance'));
    expect(api.billableSessions).toHaveBeenCalledWith(PATIENT_ID);
    const list = el.querySelector('pm-billing-session-list [role="dialog"]')!;
    expect(list.getAttribute('aria-label')).toBe('Séances non facturées de Nour Khalil');
    expect(squash(list.querySelector('.pick')?.textContent)).toContain('Séance de psychothérapie');
    await click(list.querySelector<HTMLElement>('.pick')!);
    const sent = update.mock.calls[0][1].lines;
    expect(sent[2]).toEqual({
      label: 'Séance de psychothérapie du 29/10/2026',
      quantity: 1,
      unitPrice: 6000,
      sessionEntryId: 'e9',
      serviceId: 's1',
      occurredOn: '2026-10-29',
    });
  });

  it('« Remise » : une ligne libre à prix négatif, en montant', async () => {
    const update = vi.fn().mockResolvedValue(draftFixture());
    const { button, click, type } = await render({ api: { update } });
    await click(button('Remise'));
    await type('field-lines-2-unitPrice', '10');
    expect(update.mock.calls[0][1].lines[2]).toEqual({
      label: 'Remise',
      quantity: 1,
      unitPrice: -1000,
    });
  });

  it('erreur 422 sur un champ : le message du serveur sous ce champ', async () => {
    const update = vi.fn().mockRejectedValue({
      status: 422,
      code: 'VALIDATION_FAILED',
      errors: [
        { field: 'lines[1].label', code: 'OUT_OF_RANGE', message: '200 caractères au plus.' },
      ],
    });
    const { el, type } = await render({ api: { update } });
    await type('field-lines-1-label', 'Bilan complet');
    expect(squash(el.querySelectorAll('tr.line-error')[0]?.textContent)).toBe(
      '200 caractères au plus.',
    );
    expect(el.querySelector('#field-lines-1-label')?.getAttribute('aria-invalid')).toBe('true');
    // Un refus du serveur n'est pas « Non enregistré ».
    expect(el.querySelector('pm-invoice-editor-bar .saved-err')).toBeNull();
  });

  it('échec d’un enregistrement : « Non enregistré » et « Réessayer », qui renvoie le PATCH', async () => {
    const update = vi
      .fn()
      .mockRejectedValueOnce(problem(0, 'NETWORK_ERROR'))
      .mockResolvedValueOnce(draftFixture({ footerNote: 'Mutuelle' }));
    const { el, type, click } = await render({ api: { update } });
    await type('field-footerNote', 'Mutuelle');
    expect(squash(el.querySelector('pm-invoice-editor-bar [role="status"]')?.textContent)).toBe(
      'Non enregistré Réessayer',
    );
    await click(el.querySelector<HTMLElement>('pm-invoice-editor-bar .retry')!);
    expect(update).toHaveBeenCalledTimes(2);
    expect(update).toHaveBeenLastCalledWith(DRAFT_ID, { footerNote: 'Mutuelle' });
    expect(el.querySelector('pm-invoice-editor-bar .saved-err')).toBeNull();
  });

  it('« Émettre la facture » ouvre le dialogue avec nextNumberPreview ; Annuler ne change rien', async () => {
    const issue = vi.fn();
    const { button, click, open } = await render({ api: { issue }, dialogResult: undefined });
    await click(button('Émettre la facture'));
    const data = open.mock.calls[0][1].data as IssueDialogData;
    expect(data).toMatchObject({
      number: 'F-2026-0148',
      date: '22 novembre 2026',
      total: '120,00 €',
      recipient: 'Nour Khalil',
      email: 'nour.k@example.test',
    });
    expect(issue).not.toHaveBeenCalled();
  });

  it('émission « Déjà réglée » : alreadyPaid part avec /issue ; succès : e-mail envoyé, toast, la facture', async () => {
    const issued = draftFixture({ status: 'paid', number: 'F-2026-0148' });
    const issue = vi.fn().mockResolvedValue(issued);
    const { el, button, click, api, router } = await render({
      api: { issue },
      dialogResult: async (data: IssueDialogData) => {
        const outcome = await data.issue(data.number);
        return outcome.kind === 'issued'
          ? { kind: 'issued', invoice: outcome.invoice, send: true }
          : undefined;
      },
    });
    const box = el.querySelector<HTMLInputElement>('.check.paid input')!;
    box.click();
    await click(button('Émettre la facture'));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(issue.mock.calls[0][0]).toBe(DRAFT_ID);
    expect(issue.mock.calls[0][1]).toBe('F-2026-0148');
    expect(issue.mock.calls[0][2]).toMatchObject({ mode: 'transfer' });
    expect(api.send).toHaveBeenCalledWith(
      DRAFT_ID,
      'nour.k@example.test',
      'Votre facture {numéro}',
      expect.any(String),
    );
    expect(router.url).toBe('/facturation/F-2026-0148');
    expect(
      TestBed.inject(ToastService)
        .toasts()
        .map((t) => t.message),
    ).toContain('Facture F-2026-0148 émise');
  });

  it('réglages incomplets : bandeau qui nomme ce qui manque, lien vers les réglages, brouillon intact', async () => {
    const { el, button, click } = await render({
      dialogResult: {
        kind: 'refused',
        problem: {
          status: 422,
          code: 'BILLING_SETTINGS_INCOMPLETE',
          errors: [{ field: 'siret', code: 'REQUIRED', message: '' }],
        },
      },
    });
    await click(button('Émettre la facture'));
    const banner = el.querySelector('pm-status-banner')!;
    expect(squash(banner.textContent)).toContain(
      'Votre numéro SIRET manque. Une facture ne peut pas être émise sans lui. Le brouillon est conservé.',
    );
    expect(banner.querySelector('a')?.getAttribute('href')).toBe('/facturation/reglages');
    expect(el.querySelectorAll('tr.line')).toHaveLength(2);
  });

  it('supprimer le brouillon : confirmation, DELETE, retour à la liste', async () => {
    const confirm = vi.fn().mockResolvedValue(true);
    const { button, click, api, router } = await render({ confirm });
    await click(button('Supprimer le brouillon'));
    expect(confirm).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Supprimer le brouillon ?',
        description: 'Le brouillon sera supprimé. Ses séances reviennent dans « À facturer ».',
        destructive: true,
      }),
    );
    expect(api.remove).toHaveBeenCalledWith(DRAFT_ID);
    expect(router.url).toBe('/facturation');
  });

  it('trois états du brouillon : chargement, erreur avec « Réessayer », introuvable', async () => {
    const loadingView = await render({ api: { get: vi.fn(never) } });
    expect(loadingView.el.querySelector('pm-state [aria-busy="true"]')).not.toBeNull();
    TestBed.resetTestingModule();

    const get = vi
      .fn()
      .mockRejectedValueOnce(problem(500, 'INTERNAL_ERROR'))
      .mockResolvedValueOnce(draftFixture());
    const errorView = await render({ api: { get } });
    expect(squash(errorView.el.querySelector('pm-state [role="alert"]')?.textContent)).toContain(
      "Le brouillon n'a pas pu être chargé",
    );
    await errorView.click(errorView.button('Réessayer'));
    expect(errorView.el.querySelectorAll('tr.line')).toHaveLength(2);
    TestBed.resetTestingModule();

    const missing = await render({
      api: { get: vi.fn().mockRejectedValue(problem(404, 'INVOICE_NOT_FOUND')) },
    });
    expect(squash(missing.el.querySelector('pm-state')?.textContent)).toContain(
      "Ce brouillon n'existe plus",
    );
    await missing.click(missing.button('Retour aux factures'));
    expect(missing.router.url).toBe('/facturation');
  });
});
