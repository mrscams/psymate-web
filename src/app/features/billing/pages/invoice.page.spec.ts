import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { of } from 'rxjs';

import { ConfirmDialogService, SidePanelService, ToastService } from '../../../shared/ui';
import { BillingSettingsApi } from '../data/billing-settings.api';
import { settingsFixture } from '../data/billing-settings.fixtures';
import { Invoice } from '../data/invoice-draft.model';
import { InvoiceApi } from '../data/invoice.api';
import { creditFixture, paidFixture, partialFixture, voidFixture } from '../data/invoice.fixtures';
import { PaymentsWriteApi } from '../data/payments-write.api';
import { PaymentPanel, PaymentPanelData } from '../panels/payment.panel';
import { CreditNoteDialogComponent } from '../ui/invoice/credit-note-dialog.component';
import { SendDialogComponent, SendDialogData } from '../ui/invoice/send-dialog.component';
import { InvoicePage } from './invoice.page';

@Component({ selector: 'pm-blank', template: '' })
class Blank {}

const never = () => new Promise<never>(() => undefined);
const squash = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ').trim();

interface Options {
  url?: string;
  byNumber?: ReturnType<typeof vi.fn>;
  panelResult?: unknown;
  dialogResult?: unknown;
  confirm?: ReturnType<typeof vi.fn>;
  cancel?: ReturnType<typeof vi.fn>;
}

async function render({
  url = '/facturation/F-2026-0144',
  byNumber = vi.fn().mockResolvedValue(partialFixture()),
  panelResult,
  dialogResult,
  confirm = vi.fn().mockResolvedValue(true),
  cancel = vi.fn().mockResolvedValue(undefined),
}: Options = {}) {
  let resolvePanel: (value: unknown) => void = () => undefined;
  const panelOpen = vi.fn(() => ({
    closed:
      panelResult === 'manual'
        ? new Promise((resolve) => (resolvePanel = resolve))
        : Promise.resolve(panelResult),
  }));
  const dialogOpen = vi.fn(() => ({ afterClosed: () => of(dialogResult) }));
  const invoiceApi = {
    byNumber,
    pdf: vi.fn(),
    duplicate: vi.fn().mockResolvedValue('d1'),
    creditNote: vi.fn(),
    send: vi.fn(),
    patientEmail: vi.fn().mockResolvedValue('lea.m@example.test'),
  };
  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        { path: 'facturation', component: Blank },
        { path: 'facturation/brouillons/:id', component: Blank },
        { path: 'facturation/:numero', component: InvoicePage },
      ]),
      { provide: InvoiceApi, useValue: invoiceApi },
      { provide: PaymentsWriteApi, useValue: { record: vi.fn(), cancel, receipt: vi.fn() } },
      {
        provide: BillingSettingsApi,
        useValue: { load: vi.fn().mockResolvedValue(settingsFixture()) },
      },
      { provide: SidePanelService, useValue: { open: panelOpen } },
      { provide: MatDialog, useValue: { open: dialogOpen } },
      { provide: ConfirmDialogService, useValue: { confirm } },
    ],
  });
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(url);
  const el = harness.fixture.nativeElement as HTMLElement;
  const settle = async () => {
    for (let i = 0; i < 5; i++) {
      await new Promise((resolve) => setTimeout(resolve, 0));
      await harness.fixture.whenStable();
    }
  };
  await settle();
  const button = (text: string) =>
    [...el.querySelectorAll<HTMLButtonElement>('button')].find(
      (b) => squash(b.textContent) === text,
    );
  return {
    harness,
    el,
    settle,
    button,
    panelOpen,
    dialogOpen,
    invoiceApi,
    resolvePanel: (value: unknown) => resolvePanel(value),
    router: TestBed.inject(Router),
  };
}

describe('InvoicePage (/facturation/:numero, fiche 36)', () => {
  afterEach(() => TestBed.inject(ToastService).clear());

  it('chargement : squelettes de la feuille et du rail', async () => {
    const { el } = await render({ byNumber: vi.fn(never) });
    expect(el.querySelectorAll('pm-state')).toHaveLength(2);
    expect(el.querySelector('pm-invoice-sheet')).toBeNull();
  });

  it('introuvable : « Cette facture n’existe pas » et le retour à la liste', async () => {
    const { el, router, settle } = await render({
      byNumber: vi.fn().mockRejectedValue({ status: 404, code: 'INVOICE_NOT_FOUND' }),
    });
    expect(squash(el.querySelector('pm-state')?.textContent)).toContain(
      "Cette facture n'existe pas",
    );
    [...el.querySelectorAll<HTMLButtonElement>('pm-state button')]
      .find((b) => squash(b.textContent) === 'Retour aux factures')!
      .click();
    await settle();
    expect(router.url).toBe('/facturation');
  });

  it('erreur : « Réessayer » relit la facture', async () => {
    const byNumber = vi
      .fn()
      .mockRejectedValueOnce({ status: 0, code: 'NETWORK_ERROR' })
      .mockResolvedValueOnce(partialFixture());
    const { el, settle } = await render({ byNumber });
    expect(squash(el.querySelector('pm-state')?.textContent)).toContain(
      "La facture n'a pas pu être chargée",
    );
    [...el.querySelectorAll<HTMLButtonElement>('pm-state button')]
      .find((b) => squash(b.textContent) === 'Réessayer')!
      .click();
    await settle();
    expect(byNumber).toHaveBeenCalledTimes(2);
    expect(el.querySelector('pm-invoice-sheet')).not.toBeNull();
  });

  it('une facture émise n’expose aucun champ, aucun « Modifier », aucun « Supprimer » ; titre lu avec le statut', async () => {
    const { el } = await render();
    expect(el.querySelectorAll('input, select, textarea')).toHaveLength(0);
    const actions = [...el.querySelectorAll('button, a')].map((node) => squash(node.textContent));
    expect(actions.some((text) => /Modifier|Supprimer/.test(text))).toBe(false);
    expect(squash(el.querySelector('h1')?.textContent)).toContain(
      'Facture F-2026-0144, payée en partie',
    );
    expect(document.title).toBe('Facture F-2026-0144, payée en partie · PsyMate');
    const bar = [...el.querySelectorAll('pm-invoice-bar button')].map((b) => squash(b.textContent));
    expect(bar).toEqual(['Envoyer', 'Télécharger le PDF', '']);
    expect(el.querySelector('pm-invoice-sheet .paper')?.getAttribute('lang')).toBe('fr');
  });

  it('?panneau=paiement ouvre le panneau directement ; sa fermeture retire le paramètre (remplacement)', async () => {
    const { panelOpen, router, settle, resolvePanel } = await render({
      url: '/facturation/F-2026-0144?panneau=paiement',
      panelResult: 'manual',
    });
    expect(panelOpen).toHaveBeenCalledTimes(1);
    const [component, options] = panelOpen.mock.calls[0] as unknown as [
      unknown,
      { data: PaymentPanelData },
    ];
    expect(component).toBe(PaymentPanel);
    expect(options.data.invoice.number).toBe('F-2026-0144');
    expect(options.data.modes).toEqual(['cash', 'cheque', 'transfer', 'other']);
    expect(router.url).toBe('/facturation/F-2026-0144?panneau=paiement');
    const navigate = vi.spyOn(router, 'navigate');
    resolvePanel(undefined);
    await settle();
    expect(router.url).toBe('/facturation/F-2026-0144');
    expect(navigate).toHaveBeenCalledWith(
      [],
      expect.objectContaining({ replaceUrl: true, queryParams: { panneau: null } }),
    );
    expect(panelOpen).toHaveBeenCalledTimes(1);
  });

  it('« Enregistrer un paiement » passe par ?panneau=paiement ; succès : toast « Paiement enregistré »', async () => {
    const { button, panelOpen, settle, router } = await render({ panelResult: 'recorded' });
    button('Enregistrer un paiement')!.click();
    await settle();
    expect(panelOpen).toHaveBeenCalledTimes(1);
    expect(router.url).toBe('/facturation/F-2026-0144');
    expect(
      TestBed.inject(ToastService)
        .toasts()
        .map((toast) => toast.message),
    ).toContain('Paiement enregistré');
  });

  it('?panneau=paiement sur une facture payée : rien ne s’ouvre, le paramètre est retiré', async () => {
    const { panelOpen, router } = await render({
      url: '/facturation/F-2026-0146?panneau=paiement',
      byNumber: vi.fn().mockResolvedValue(paidFixture()),
    });
    expect(panelOpen).not.toHaveBeenCalled();
    expect(router.url).toBe('/facturation/F-2026-0146');
  });

  it('?panneau=avoir ouvre « Créer un avoir » avec le prochain numéro d’avoir des réglages', async () => {
    const { dialogOpen } = await render({ url: '/facturation/F-2026-0144?panneau=avoir' });
    expect(dialogOpen).toHaveBeenCalledTimes(1);
    const [component, config] = dialogOpen.mock.calls[0] as unknown as [
      unknown,
      { data: { number: string } },
    ];
    expect(component).toBe(CreditNoteDialogComponent);
    expect(config.data.number).toBe('AV-2026-0003');
  });

  it('avoir émis : toast « Avoir AV-… émis » avec « Ouvrir l’avoir »', async () => {
    const { settle, router } = await render({
      url: '/facturation/F-2026-0144?panneau=avoir',
      dialogResult: { kind: 'issued', creditNote: creditFixture({ number: 'AV-2026-0004' }) },
    });
    const toast = TestBed.inject(ToastService)
      .toasts()
      .find((item) => item.message === 'Avoir AV-2026-0004 émis')!;
    expect(toast.action?.label).toBe("Ouvrir l'avoir");
    toast.action!.handler();
    await settle();
    expect(router.url).toBe('/facturation/AV-2026-0004');
  });

  it('?panneau=envoi ouvre « Envoyer la facture » avec l’adresse de la fiche ; succès : toast', async () => {
    const { dialogOpen } = await render({
      url: '/facturation/F-2026-0144?panneau=envoi',
      dialogResult: { to: 'lea.m@example.test' },
    });
    const [component, config] = dialogOpen.mock.calls[0] as unknown as [
      unknown,
      { data: SendDialogData },
    ];
    expect(component).toBe(SendDialogComponent);
    expect(config.data.email).toBe('lea.m@example.test');
    expect(config.data.template).toBe('invoice');
    expect(
      TestBed.inject(ToastService)
        .toasts()
        .map((toast) => toast.message),
    ).toContain('Facture envoyée à lea.m@example.test');
  });

  it('annuler un paiement : confirmation partagée, puis relecture', async () => {
    const confirm = vi.fn().mockResolvedValue(true);
    const cancel = vi.fn().mockResolvedValue(undefined);
    const { el, settle, invoiceApi } = await render({ confirm, cancel });
    el.querySelector<HTMLButtonElement>('pm-invoice-rail li button')!.click();
    await settle();
    [...document.querySelectorAll<HTMLButtonElement>('[mat-menu-item]')]
      .find((b) => squash(b.textContent) === 'Annuler le paiement')!
      .click();
    await settle();
    const options = confirm.mock.calls[0][0] as { title: string; description: string };
    expect(squash(options.title)).toBe('Annuler ce paiement de 120,00 € ?');
    expect(options.description).toBe("Il restera visible, barré, dans l'historique.");
    expect(cancel).toHaveBeenCalledWith('p1');
    expect(invoiceApi.byNumber).toHaveBeenCalledTimes(2);
  });

  it('relecture en échec après une écriture : la facture reste affichée, un bandeau le dit, « Réessayer » relit', async () => {
    const byNumber = vi
      .fn()
      .mockResolvedValueOnce(partialFixture())
      .mockRejectedValueOnce({ status: 0, code: 'NETWORK_ERROR' })
      .mockResolvedValueOnce(partialFixture());
    const { el, settle } = await render({ byNumber });
    expect(el.querySelector('pm-status-banner')).toBeNull();
    el.querySelector<HTMLButtonElement>('pm-invoice-rail li button')!.click();
    await settle();
    [...document.querySelectorAll<HTMLButtonElement>('[mat-menu-item]')]
      .find((b) => squash(b.textContent) === 'Annuler le paiement')!
      .click();
    await settle();
    expect(byNumber).toHaveBeenCalledTimes(2);
    // La dernière facture lue reste à l'écran ; le bandeau dit qu'elle peut ne plus être à jour.
    expect(el.querySelector('pm-invoice-sheet')).not.toBeNull();
    const banner = el.querySelector('pm-status-banner')!;
    expect(squash(banner.textContent)).toContain(
      "La facture n'a pas pu être relue : elle peut ne plus être à jour.",
    );
    [...banner.querySelectorAll<HTMLButtonElement>('button')]
      .find((b) => squash(b.textContent) === 'Réessayer')!
      .click();
    await settle();
    expect(byNumber).toHaveBeenCalledTimes(3);
    expect(el.querySelector('pm-status-banner')).toBeNull();
  });

  it('facture annulée : ni « Envoyer » ni « Créer un avoir », tampon sur la feuille', async () => {
    const { el } = await render({
      url: '/facturation/F-2026-0138',
      byNumber: vi.fn().mockResolvedValue(voidFixture()),
    });
    const bar = [...el.querySelectorAll('pm-invoice-bar button')].map((b) => squash(b.textContent));
    expect(bar).toEqual(['Télécharger le PDF', '']);
    expect(squash(el.querySelector('pm-invoice-sheet .stamp')?.textContent)).toBe(
      'Annulée par AV-2026-0003',
    );
  });

  it('avoir : « Télécharger le PDF » seul ; la facture qu’il annule dans le rail', async () => {
    const invoice: Invoice = creditFixture();
    const { el } = await render({
      url: '/facturation/AV-2026-0003',
      byNumber: vi.fn().mockResolvedValue(invoice),
    });
    const bar = [...el.querySelectorAll('pm-invoice-bar button')].map((b) => squash(b.textContent));
    expect(bar).toEqual(['Télécharger le PDF']);
    expect(squash(el.querySelector('h1')?.textContent)).toContain('Avoir AV-2026-0003');
    expect(squash(el.querySelector('pm-invoice-rail')?.textContent)).toContain('Facture annulée');
  });
});
