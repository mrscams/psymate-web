import { Component, LOCALE_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { of } from 'rxjs';

import { ConfirmDialogService, ToastService } from '../../../shared/ui';
import { BillingSummaryApi } from '../data/billing-summary.api';
import { summaryFixture } from '../data/invoices.fixtures';
import { PaymentsApi } from '../data/payments.api';
import { JOURNAL_ROWS, pageFixture, totalsFixture } from '../data/payments.fixtures';
import { ExportInput } from '../data/payments.model';
import { PaymentsWriteApi } from '../data/payments-write.api';
import { BILLING_ROUTES } from '../index';
import { EXPORT_FROM_ID, EXPORT_TO_ID } from '../ui/payments/export-dialog.component';

@Component({ selector: 'pm-blank', template: '' })
class Blank {}

const never = () => new Promise<never>(() => undefined);
const problem = (status: number, code: string) => ({ status, code });
const squash = (text: string | null | undefined) => (text ?? '').replace(/[\s  ]+/g, ' ').trim();

interface Options {
  payments?: Partial<PaymentsApi>;
  writes?: Partial<PaymentsWriteApi>;
  confirm?: ReturnType<typeof vi.fn>;
  dialogResult?: ExportInput | undefined;
}

async function render(url = '/facturation/paiements?periode=2026-11', options: Options = {}) {
  const payments = { list: vi.fn().mockResolvedValue(pageFixture()), ...options.payments };
  const writes = { cancel: vi.fn(), receipt: vi.fn(), ...options.writes };
  const confirm = options.confirm ?? vi.fn().mockResolvedValue(true);
  // Le dialogue rend la demande une fois, puis se ferme sans demande (dialogue rouvert après 422).
  const open = vi
    .fn()
    .mockReturnValueOnce({ afterClosed: () => of(options.dialogResult) })
    .mockReturnValue({ afterClosed: () => of(undefined) });
  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        { path: 'facturation', children: BILLING_ROUTES },
        { path: 'patients', component: Blank },
      ]),
      { provide: LOCALE_ID, useValue: 'fr' },
      { provide: PaymentsApi, useValue: payments },
      { provide: PaymentsWriteApi, useValue: writes },
      {
        provide: BillingSummaryApi,
        useValue: { summary: vi.fn().mockResolvedValue(summaryFixture()), patient: never },
      },
      { provide: ConfirmDialogService, useValue: { confirm } },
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
  const router = TestBed.inject(Router);
  const group = (label: string) => el.querySelector(`[role="group"][aria-label="${label}"]`)!;
  const button = (groupLabel: string, text: string) =>
    [...group(groupLabel).querySelectorAll<HTMLButtonElement>('button')].find(
      (b) => squash(b.textContent) === text,
    )!;
  const toasts = () => TestBed.inject(ToastService).toasts();
  return { harness, el, settle, router, group, button, payments, writes, confirm, open, toasts };
}

describe('PaymentsPage (journal des encaissements, fiche 37)', () => {
  it('chargement : squelettes du résumé et du tableau ; aucune ligne', async () => {
    const { el } = await render('/facturation/paiements', { payments: { list: never } });
    expect(el.querySelectorAll('pm-payments-page pm-state [aria-busy="true"]').length).toBe(2);
    expect(el.querySelector('pm-payments-table')).toBeNull();
  });

  it('erreur : bloc d’erreur avec « Réessayer », qui relit la liste', async () => {
    const list = vi
      .fn()
      .mockRejectedValueOnce(problem(500, 'INTERNAL_ERROR'))
      .mockResolvedValueOnce(pageFixture());
    const { el, settle } = await render(undefined, { payments: { list } });
    const alert = el.querySelector('.journal pm-state [role="alert"]')!;
    expect(alert.textContent).toContain("Les paiements n'ont pas pu être chargés");
    expect(el.querySelector('pm-payments-summary')).toBeNull();
    [...alert.querySelectorAll('button')]
      .find((b) => squash(b.textContent) === 'Réessayer')!
      .click();
    await settle();
    expect(list).toHaveBeenCalledTimes(2);
    expect(el.querySelector('pm-payments-table')).not.toBeNull();
  });

  it('vide sur la période : « Aucun paiement sur cette période », résumé de totals sans répartition', async () => {
    const empty = pageFixture([], null, { amount: 0, paymentCount: 0, refundCount: 0, byMode: [] });
    const { el } = await render('/facturation/paiements?periode=2026-08', {
      payments: { list: vi.fn().mockResolvedValue(empty) },
    });
    expect(squash(el.querySelector('.journal pm-state [role="status"]')?.textContent)).toContain(
      'Aucun paiement sur cette période',
    );
    expect(el.querySelector('.journal pm-state button')).toBeNull();
    expect(squash(el.querySelector('pm-payments-summary .lbl')?.textContent)).toBe(
      'Encaissé en août 2026',
    );
    expect(el.querySelector('pm-payments-summary ul.bars')).toBeNull();
    // « Exporter le journal » reste disponible.
    expect(el.querySelector('pm-payments-toolbar .btn.outline')).not.toBeNull();
  });

  it('vide sous filtre de mode : « Aucun paiement par chèque sur cette période » et « Tous les modes » retire ?mode=', async () => {
    const empty = pageFixture([], null, { amount: 0, paymentCount: 0, refundCount: 0, byMode: [] });
    const { el, router, settle } = await render(
      '/facturation/paiements?periode=2026-07&mode=cheque',
      {
        payments: { list: vi.fn().mockResolvedValue(empty) },
      },
    );
    const state = el.querySelector('.journal pm-state')!;
    expect(squash(state.textContent)).toContain('Aucun paiement par chèque sur cette période');
    [...state.querySelectorAll('button')]
      .find((b) => squash(b.textContent) === 'Tous les modes')!
      .click();
    await settle();
    expect(router.url).toBe('/facturation/paiements?periode=2026-07');
  });

  it('le journal : période en from et to, total et répartition de totals même avec plusieurs pages', async () => {
    const totals = totalsFixture({ amount: 1234500, paymentCount: 120 });
    const { el, payments, button, settle } = await render(undefined, {
      payments: {
        list: vi
          .fn()
          .mockResolvedValueOnce(pageFixture(JOURNAL_ROWS.slice(0, 2), 'c2', totals))
          .mockResolvedValueOnce(pageFixture(JOURNAL_ROWS.slice(2), null, totals)),
      },
    });
    expect(payments.list).toHaveBeenCalledWith({ from: '2026-11-01', to: '2026-11-30' }, null);
    expect(squash(el.querySelector('pm-payments-summary .val')?.textContent)).toBe('12 345,00 €');
    expect(squash(el.querySelector('tfoot td.num')?.textContent)).toBe('12 345,00 €');
    expect(squash(el.querySelector('.foot .shown')?.textContent)).toBe('2 paiements affichés');
    expect(squash(el.querySelector('pm-payments-toolbar .current')?.textContent)).toBe(
      'Novembre 2026',
    );
    expect(button('Mode de paiement', 'Tous').getAttribute('aria-pressed')).toBe('true');
    // Page suivante : mêmes totaux, servis par l'API.
    [...el.querySelectorAll<HTMLButtonElement>('.foot .pg')].at(-1)!.click();
    await settle();
    expect(payments.list).toHaveBeenLastCalledWith({ from: '2026-11-01', to: '2026-11-30' }, 'c2');
    expect(squash(el.querySelector('.foot .shown')?.textContent)).toBe('3 paiements affichés');
    expect(squash(el.querySelector('tfoot td.num')?.textContent)).toBe('12 345,00 €');
  });

  it('filtrer sur « Chèque » met ?mode=cheque et relit avec ce mode ; le total est celui du filtre', async () => {
    const list = vi
      .fn()
      .mockResolvedValueOnce(pageFixture())
      .mockResolvedValue(
        pageFixture(
          JOURNAL_ROWS.slice(2, 3),
          null,
          totalsFixture({
            amount: 66000,
            paymentCount: 11,
            refundCount: 0,
            byMode: [{ mode: 'cheque', amount: 66000 }],
          }),
        ),
      );
    const { el, router, button, settle } = await render(undefined, { payments: { list } });
    button('Mode de paiement', 'Chèque').click();
    await settle();
    expect(router.url).toBe('/facturation/paiements?periode=2026-11&mode=cheque');
    expect(list).toHaveBeenLastCalledWith(
      { from: '2026-11-01', to: '2026-11-30', mode: 'cheque' },
      null,
    );
    expect(button('Mode de paiement', 'Chèque').getAttribute('aria-pressed')).toBe('true');
    expect(squash(el.querySelector('pm-payments-summary .val')?.textContent)).toBe('660,00 €');
    expect(el.querySelectorAll('pm-payments-table tbody tr')).toHaveLength(1);
  });

  it('Trimestre puis Année relisent la liste et les totaux pour l’étendue ; les flèches changent de nom', async () => {
    const { el, router, button, settle, payments } = await render();
    button('Étendue', 'Trimestre').click();
    await settle();
    expect(router.url).toBe('/facturation/paiements?periode=2026-T4');
    expect(payments.list).toHaveBeenLastCalledWith({ from: '2026-10-01', to: '2026-12-31' }, null);
    expect(squash(el.querySelector('pm-payments-toolbar .current')?.textContent)).toBe(
      '4ᵉ trimestre 2026',
    );
    const arrows = [...el.querySelectorAll('pm-payments-toolbar .arrow')];
    expect(arrows.map((a) => a.getAttribute('aria-label'))).toEqual([
      'Trimestre précédent',
      'Trimestre suivant',
    ]);
    button('Étendue', 'Année').click();
    await settle();
    expect(router.url).toBe('/facturation/paiements?periode=2026');
    expect(payments.list).toHaveBeenLastCalledWith({ from: '2026-01-01', to: '2026-12-31' }, null);
    // Mois précédent : depuis l'année, flèche « Année précédente ».
    (el.querySelector('pm-payments-toolbar .arrow') as HTMLButtonElement).click();
    await settle();
    expect(router.url).toBe('/facturation/paiements?periode=2025');
  });

  it('les flèches du mois sont nommées ; le libellé courant est annoncé (aria-live)', async () => {
    const { el, router, settle } = await render();
    const arrows = [...el.querySelectorAll<HTMLButtonElement>('pm-payments-toolbar .arrow')];
    expect(arrows.map((a) => a.getAttribute('aria-label'))).toEqual([
      'Mois précédent',
      'Mois suivant',
    ]);
    expect(el.querySelector('pm-payments-toolbar .current')?.getAttribute('aria-live')).toBe(
      'polite',
    );
    arrows[1].click();
    await settle();
    expect(router.url).toBe('/facturation/paiements?periode=2026-12');
  });

  it('sans « Autre » sur la période : Tous, Virement, Chèque, Espèces, Carte', async () => {
    const { el } = await render();
    expect(
      [...el.querySelectorAll('[aria-label="Mode de paiement"] button')].map((b) =>
        squash(b.textContent),
      ),
    ).toEqual(['Tous', 'Virement', 'Chèque', 'Espèces', 'Carte']);
  });

  it('« Autre » apparaît quand totals.byMode le porte (lecture sans filtre de mode)', async () => {
    const withOther = totalsFixture({ byMode: [{ mode: 'other', amount: 12000 }] });
    const { el } = await render('/facturation/paiements?periode=2026', {
      payments: { list: vi.fn().mockResolvedValue(pageFixture(JOURNAL_ROWS, null, withOther)) },
    });
    expect(
      [...el.querySelectorAll('[aria-label="Mode de paiement"] button')].map((b) =>
        squash(b.textContent),
      ),
    ).toEqual(['Tous', 'Virement', 'Chèque', 'Espèces', 'Carte', 'Autre']);
  });

  it('annuler un paiement : confirmation partagée, POST cancel, puis relecture de la liste et des totaux', async () => {
    const list = vi
      .fn()
      .mockResolvedValueOnce(pageFixture())
      .mockResolvedValueOnce(pageFixture(JOURNAL_ROWS, null, totalsFixture({ amount: 228000 })));
    const cancel = vi.fn().mockResolvedValue(undefined);
    const { el, confirm, settle, harness } = await render(undefined, {
      payments: { list },
      writes: { cancel },
    });
    el.querySelectorAll('tbody tr')[0].querySelectorAll<HTMLButtonElement>('button')[1].click();
    harness.fixture.detectChanges();
    await settle();
    const item = [...document.querySelectorAll<HTMLElement>('[mat-menu-item]')].find(
      (i) => squash(i.textContent) === 'Annuler le paiement',
    )!;
    item.click();
    await settle();
    expect(squash(confirm.mock.calls[0][0].title)).toBe('Annuler ce paiement de 60,00 € ?');
    expect(cancel).toHaveBeenCalledWith('p-145');
    expect(list).toHaveBeenCalledTimes(2);
    expect(squash(el.querySelector('tfoot td.num')?.textContent)).toBe('2 280,00 €');
  });

  it('annulation refusée (409 PAYMENT_NOT_CANCELLABLE) : avertissement, rien n’est relu', async () => {
    const cancel = vi.fn().mockRejectedValue(problem(409, 'PAYMENT_NOT_CANCELLABLE'));
    const { el, settle, harness, payments } = await render(undefined, { writes: { cancel } });
    el.querySelectorAll('tbody tr')[0].querySelectorAll<HTMLButtonElement>('button')[1].click();
    harness.fixture.detectChanges();
    await settle();
    [...document.querySelectorAll<HTMLElement>('[mat-menu-item]')]
      .find((i) => squash(i.textContent) === 'Annuler le paiement')!
      .click();
    await settle();
    expect(squash(el.querySelector('.warning')?.textContent)).toContain(
      'Ce paiement ne peut plus être annulé',
    );
    expect(payments.list).toHaveBeenCalledTimes(1);
  });

  it('exporter : dialogue prérempli avec la période, focus initial sur Du ; le fichier est enregistré', async () => {
    const exported = {
      blob: new Blob(['csv']),
      fileName: 'encaissements-2026-11-01-2026-11-30.csv',
    };
    const input: ExportInput = {
      from: '2026-11-01',
      to: '2026-11-30',
      format: 'csv',
      identity: 'document_number',
    };
    const exportFn = vi.fn().mockResolvedValue(exported);
    const createUrl = vi.fn().mockReturnValue('blob:x');
    const revoke = vi.fn();
    Object.assign(URL, { createObjectURL: createUrl, revokeObjectURL: revoke });
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined);
    const { el, open, settle } = await render(undefined, {
      payments: { export: exportFn },
      dialogResult: input,
    });
    (el.querySelector('pm-payments-toolbar .btn.outline') as HTMLButtonElement).click();
    await settle();
    expect(open).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        data: { from: '2026-11-01', to: '2026-11-30' },
        autoFocus: `#${EXPORT_FROM_ID}`,
      }),
    );
    expect(exportFn).toHaveBeenCalledWith(input);
    expect(createUrl).toHaveBeenCalledWith(exported.blob);
    expect(click).toHaveBeenCalled();
    click.mockRestore();
  });

  it('export en échec : toast avec « Réessayer », qui relance le même export', async () => {
    const input: ExportInput = {
      from: '2026-11-01',
      to: '2026-11-30',
      format: 'pdf',
      identity: 'full_name',
    };
    const exportFn = vi.fn().mockRejectedValue(problem(500, 'PDF_UNAVAILABLE'));
    const { el, settle, toasts } = await render(undefined, {
      payments: { export: exportFn },
      dialogResult: input,
    });
    (el.querySelector('pm-payments-toolbar .btn.outline') as HTMLButtonElement).click();
    await settle();
    const toast = toasts().at(-1)!;
    expect(toast.message).toBe("Le journal n'a pas pu être exporté.");
    expect(toast.action?.label).toBe('Réessayer');
    toast.action!.handler();
    await settle();
    expect(exportFn).toHaveBeenCalledTimes(2);
    expect(exportFn).toHaveBeenLastCalledWith(input);
  });

  it('export refusé (422 VALIDATION_FAILED) : pas de « Réessayer », le dialogue est rouvert avec la saisie et l’erreur', async () => {
    const input: ExportInput = {
      from: '2026-01-15',
      to: '2027-01-15',
      format: 'csv',
      identity: 'full_name',
    };
    const refused = {
      status: 422,
      code: 'VALIDATION_FAILED',
      errors: [{ field: 'to', code: 'OUT_OF_RANGE', message: 'Un an au plus.' }],
    };
    const exportFn = vi.fn().mockRejectedValue(refused);
    const { el, settle, toasts, open } = await render(undefined, {
      payments: { export: exportFn },
      dialogResult: input,
    });
    (el.querySelector('pm-payments-toolbar .btn.outline') as HTMLButtonElement).click();
    await settle();
    expect(exportFn).toHaveBeenCalledTimes(1);
    expect(toasts().some((t) => t.action?.label === 'Réessayer')).toBe(false);
    expect(open).toHaveBeenCalledTimes(2);
    expect(open.mock.calls[1][1]).toEqual(
      expect.objectContaining({
        data: expect.objectContaining({ previous: input, problem: refused }),
        autoFocus: `#${EXPORT_TO_ID}`,
      }),
    );
  });

  it('aucun bouton ne crée un paiement sur cet écran', async () => {
    const { el } = await render();
    const page = el.querySelector('pm-payments-page')!;
    const actions = [...page.querySelectorAll('button, a')].map((n) => squash(n.textContent));
    expect(actions.some((text) => /Enregistrer|paiement$|Encaisser|Nouveau/.test(text))).toBe(
      false,
    );
  });
});
