import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';

import {
  ConfirmDialogService,
  SidePanelRef,
  SidePanelService,
  ToastService,
} from '../../../shared/ui';
import { BillingSettingsApi } from '../data/billing-settings.api';
import { SERVICES, settingsFixture } from '../data/billing-settings.fixtures';
import { BillingSettings, BillingSettingsInput } from '../data/billing-settings.model';
import { EmailTemplatePanelComponent } from '../ui/settings/email-template-panel.component';
import { ServicePanelComponent } from '../ui/settings/service-panel.component';
import { billingSettingsLeaveGuard } from './billing-settings.guard';
import { BillingSettingsPage } from './billing-settings.page';

@Component({ selector: 'pm-blank', template: '' })
class Blank {}

const never = () => new Promise<never>(() => undefined);

async function render(
  api: Partial<BillingSettingsApi>,
  url = '/facturation/reglages',
  confirm = vi.fn().mockResolvedValue(true),
) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        {
          path: 'facturation/reglages',
          component: BillingSettingsPage,
          canDeactivate: [billingSettingsLeaveGuard],
        },
        { path: 'patients', component: Blank },
      ]),
      {
        provide: BillingSettingsApi,
        useValue: { listServices: vi.fn().mockResolvedValue(SERVICES), ...api },
      },
      { provide: ConfirmDialogService, useValue: { confirm } },
    ],
  });
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(url);
  const el = harness.fixture.nativeElement as HTMLElement;
  const settle = async () => {
    for (let i = 0; i < 3; i++) {
      await new Promise((resolve) => setTimeout(resolve, 0));
      await harness.fixture.whenStable();
    }
  };
  await settle();
  const input = (id: string) => el.querySelector<HTMLInputElement>(`#${id}`)!;
  const type = async (id: string, value: string) => {
    const field = input(id);
    field.value = value;
    field.dispatchEvent(new Event('input'));
    field.dispatchEvent(new Event('blur'));
    await settle();
  };
  const button = (text: string) =>
    [...el.querySelectorAll<HTMLButtonElement>('button')].find(
      (b) => b.textContent?.trim() === text,
    )!;
  const click = async (target: HTMLElement) => {
    target.click();
    await settle();
  };
  const bar = () => el.querySelector('.savebar [role="status"]')?.textContent?.trim() ?? '';
  return {
    harness,
    el,
    settle,
    input,
    type,
    button,
    click,
    bar,
    confirm,
    router: TestBed.inject(Router),
  };
}

function loaded(settings: BillingSettings = settingsFixture()) {
  return { load: vi.fn().mockResolvedValue(settings) };
}

describe('BillingSettingsPage (fiche 39)', () => {
  afterEach(() => TestBed.inject(ToastService).clear());

  it('chargement : squelette ; erreur : « Réessayer » relance la lecture ; pas d’état vide', async () => {
    const load = vi
      .fn()
      .mockRejectedValueOnce({ status: 500, code: 'INTERNAL_ERROR' })
      .mockResolvedValueOnce(settingsFixture());
    const { el, button, click } = await render({ load });
    expect(el.querySelector('pm-state [role="alert"]')?.textContent).toContain(
      'Impossible de charger les réglages',
    );
    await click(button('Réessayer'));
    expect(load).toHaveBeenCalledTimes(2);
    expect(el.querySelector('pm-state')?.children.length ?? 0).toBe(0);
    expect(el.querySelector('form.panel')).not.toBeNull();

    TestBed.resetTestingModule();
    const pending = await render({ load: vi.fn(never), listServices: vi.fn(never) });
    expect(pending.el.querySelector('pm-state [aria-busy="true"]')).not.toBeNull();
    expect(pending.el.querySelector('form.panel')).toBeNull();
  });

  it('sommaire, six rubriques titrées, mise en page de la maquette', async () => {
    const { el } = await render(loaded());
    const nav = el.querySelector('nav[aria-label="Rubriques des réglages"]')!;
    expect([...nav.querySelectorAll('a')].map((a) => a.textContent?.trim())).toEqual([
      'Identité',
      'TVA',
      'Numérotation',
      'Prestations et tarifs',
      'Règlement',
      'E-mails',
    ]);
    expect(nav.querySelector('a[aria-current="true"]')?.textContent?.trim()).toBe('Identité');
    expect([...el.querySelectorAll('section.sect h2')].map((h) => h.textContent?.trim())).toEqual([
      'Identité sur les factures',
      'TVA',
      'Numérotation',
      'Prestations et tarifs',
      'Règlement',
      'E-mails',
    ]);
    expect(el.querySelector('aside pm-settings-preview figcaption')?.textContent?.trim()).toBe(
      "Aperçu sur une facture d'exemple",
    );
  });

  it('critère 1 : nom, titre et numéro professionnel affichés verrouillés, valeurs du dossier', async () => {
    const { input } = await render(loaded());
    const cases: [string, string][] = [
      ['pm-identity-name', 'Claire Moreau'],
      ['pm-identity-title', 'Psychologue clinicienne'],
      ['pm-identity-number', '759300000'],
    ];
    for (const [id, value] of cases) {
      const field = input(id);
      expect(field.value).toBe(value);
      expect(field.readOnly).toBe(true);
      expect(field.tabIndex).toBe(0);
      expect(field.getAttribute('aria-describedby')).toBe('pm-locked-help');
      expect(field.closest('.mf')?.classList).toContain('ro');
    }
    expect(document.getElementById('pm-locked-help')?.textContent?.trim()).toBe(
      'Se modifie dans votre dossier professionnel',
    );
  });

  it('critère 2 : un SIRET qui n’a pas 14 chiffres est refusé sous le champ, sans appel', async () => {
    const save = vi.fn();
    const { el, type, button, click } = await render({ ...loaded(), save });
    await type('field-siret', '1234567890123');
    await click(button('Enregistrer'));
    expect(save).not.toHaveBeenCalled();
    expect(el.querySelector('#field-siret-error')?.textContent?.trim()).toBe('Format invalide.');
    expect(document.activeElement?.id).toBe('field-siret');
  });

  it('critère 2 : SIRET_INVALID (clé de Luhn) du serveur s’affiche sous le champ', async () => {
    const save = vi.fn().mockRejectedValue({
      status: 422,
      code: 'VALIDATION_FAILED',
      errors: [{ field: 'siret', code: 'SIRET_INVALID', message: 'SIRET invalide.' }],
    });
    const { el, type, button, click } = await render({ ...loaded(), save });
    await type('field-siret', '12345678901234');
    await click(button('Enregistrer'));
    expect(save).toHaveBeenCalledTimes(1);
    expect(el.querySelector('#field-siret-error')?.textContent?.trim()).toBe('SIRET invalide.');
    expect(el.querySelector('#field-siret')?.getAttribute('aria-invalid')).toBe('true');
  });

  it('critère 2 : un SIRET valide s’enregistre ; toast, barre neutre, réglages relus (missing vide)', async () => {
    const saved = settingsFixture({ siret: '73282932000074', missing: [] });
    const save = vi.fn().mockResolvedValue(saved);
    const { el, type, button, click, bar } = await render({ ...loaded(), save });
    await type('field-siret', '732 829 320 00074');
    expect(bar()).toBe('Modifications non enregistrées : N° SIRET');
    await click(button('Enregistrer'));
    const body = save.mock.calls[0][0] as BillingSettingsInput;
    expect(body.siret).toBe('732 829 320 00074');
    expect(
      TestBed.inject(ToastService)
        .toasts()
        .map((t) => t.message),
    ).toContain('Réglages enregistrés');
    expect(bar()).toBe('');
    expect((el.querySelector('#field-siret') as HTMLInputElement).value).toBe('73282932000074');
    expect(el.querySelector('[data-testid="preview-siret"]')?.textContent).toBe(
      'SIRET 732 829 320 00074',
    );
  });

  it('PUT : tous les blocs (numbering compris), aucun champ en lecture seule', async () => {
    const save = vi.fn().mockResolvedValue(settingsFixture());
    const { type, button, click } = await render({ ...loaded(), save });
    await type('field-displayPhone', '01 23 45 67 89');
    await click(button('Enregistrer'));
    const body = save.mock.calls[0][0] as Record<string, unknown>;
    expect(body['numbering']).toEqual({ invoicePrefix: 'F', creditNotePrefix: 'AV' });
    expect(body['emailTemplates']).toBeDefined();
    for (const key of ['identity', 'missing']) expect(key in body).toBe(false);
    expect(JSON.stringify(body)).not.toMatch(/mention|nextInvoiceNumber|locked|ibanLast4/);
  });

  it('critère 3 : « Franchise en base » change la mention de l’aperçu immédiatement ; celle du régime enregistré vient de l’API', async () => {
    const api = settingsFixture({
      vat: {
        regime: 'health_exempt',
        rateBp: null,
        vatNumber: null,
        mention: 'Mention lue dans l’API',
      },
    });
    const { el, click, bar } = await render(loaded(api));
    const mention = () => el.querySelector('[data-testid="preview-mention"]')?.textContent;
    expect(mention()).toBe('Mention lue dans l’API.');
    expect(el.querySelector('#pm-vat-health_exempt-d')?.textContent).toContain(
      'Mention lue dans l’API',
    );
    await click(el.querySelector<HTMLInputElement>('#pm-vat-franchise')!);
    expect(mention()).toBe('TVA non applicable, article 293 B du Code général des impôts.');
    expect(el.querySelector('label.rcard.on')?.textContent).toContain('Franchise en base');
    expect(bar()).toBe('Modifications non enregistrées : TVA');
  });

  it('TVA assujettie : Taux et N° révélés ; VAT_NUMBER_REQUIRED « Obligatoire pour ce régime. » sous le champ ; pas de mention', async () => {
    const save = vi.fn().mockRejectedValue({
      status: 422,
      code: 'VALIDATION_FAILED',
      errors: [
        { field: 'vat.vatNumber', code: 'VAT_NUMBER_REQUIRED', message: 'Requis.' },
        { field: 'vat.rateBp', code: 'VAT_RATE_REQUIRED', message: 'Requis.' },
      ],
    });
    const { el, click, button } = await render({ ...loaded(), save });
    expect(el.querySelector('#field-vat-rateBp')).toBeNull();
    await click(el.querySelector<HTMLInputElement>('#pm-vat-liable')!);
    expect(el.querySelector('#field-vat-rateBp')).not.toBeNull();
    expect(el.querySelector('#field-vat-vatNumber')).not.toBeNull();
    expect(el.querySelector('[data-testid="preview-mention"]')).toBeNull();
    expect(el.querySelector('pm-settings-preview')?.textContent).toContain('Total TTC');
    await click(button('Enregistrer'));
    expect((save.mock.calls[0][0] as BillingSettingsInput).vat).toEqual({ regime: 'liable' });
    expect(el.querySelector('#field-vat-vatNumber-error')?.textContent?.trim()).toBe(
      'Obligatoire pour ce régime.',
    );
    expect(el.querySelector('#field-vat-rateBp-error')?.textContent?.trim()).toBe(
      'Obligatoire pour ce régime.',
    );
  });

  it('critère 4 : numérotation verrouillée, préfixes en lecture seule, aucun champ de numéro', async () => {
    const { el, input } = await render(loaded());
    expect(input('field-numbering-invoicePrefix').readOnly).toBe(true);
    expect(input('field-numbering-creditNotePrefix').readOnly).toBe(true);
    expect(el.querySelectorAll('#numerotation .lock')).toHaveLength(2);
    expect(el.querySelector('[data-testid="next-number"]')?.textContent).toBe('F-2026-0148');
    // Deux champs seulement dans la rubrique : les préfixes.
    expect(el.querySelectorAll('#numerotation input')).toHaveLength(2);
    expect(el.querySelector('#numerotation')?.textContent).not.toContain('Modifiables tant');
  });

  it('numérotation avant la première facture : préfixes modifiables, sans cadenas', async () => {
    const settings = settingsFixture();
    settings.numbering = { ...settings.numbering, locked: false, nextInvoiceNumber: 'F-2026-0001' };
    const { el, input } = await render(loaded(settings));
    expect(input('field-numbering-invoicePrefix').readOnly).toBe(false);
    expect(el.querySelectorAll('#numerotation .lock')).toHaveLength(0);
    expect(el.querySelector('#numerotation .hint')?.textContent?.trim()).toBe(
      "Modifiables tant qu'aucune facture n'est émise.",
    );
  });

  it('409 NUMBERING_LOCKED : toast, préfixes relus et verrouillés, le reste de la saisie gardé', async () => {
    const before = settingsFixture();
    before.numbering = { ...before.numbering, locked: false };
    const after = settingsFixture();
    const load = vi.fn().mockResolvedValueOnce(before).mockResolvedValueOnce(after);
    const save = vi.fn().mockRejectedValue({ status: 409, code: 'NUMBERING_LOCKED' });
    const { input, type, button, click, bar } = await render({ load, save });
    await type('field-numbering-invoicePrefix', 'FA');
    await type('field-displayPhone', '01 23 45 67 89');
    await click(button('Enregistrer'));
    expect(TestBed.inject(ToastService).toasts()[0]).toMatchObject({ level: 'warning' });
    expect(input('field-numbering-invoicePrefix').value).toBe('F');
    expect(input('field-numbering-invoicePrefix').readOnly).toBe(true);
    expect(input('field-displayPhone').value).toBe('01 23 45 67 89');
    expect(bar()).toBe('Modifications non enregistrées : Téléphone affiché (facultatif)');
  });

  it('critère 7 : décocher « Carte » (ou un autre mode) part dans le PUT', async () => {
    const settings = settingsFixture();
    settings.payment = {
      ...settings.payment,
      acceptedModes: ['transfer', 'cheque', 'cash', 'card', 'other'],
    };
    const save = vi.fn().mockResolvedValue(settings);
    const { button, click, bar } = await render({ ...loaded(settings), save });
    const card = button('Carte');
    expect(card.getAttribute('aria-pressed')).toBe('true');
    await click(card);
    expect(card.getAttribute('aria-pressed')).toBe('false');
    expect(bar()).toBe('Modifications non enregistrées : Modes de paiement acceptés');
    await click(button('Enregistrer'));
    expect((save.mock.calls[0][0] as BillingSettingsInput).payment.acceptedModes).toEqual([
      'transfer',
      'cheque',
      'cash',
      'other',
    ]);
  });

  it('critère 8 : l’IBAN n’est montré que masqué (quatre derniers caractères), lu « IBAN se terminant par »', async () => {
    const { el } = await render(loaded());
    expect(el.querySelector('[data-testid="iban-masked"]')?.textContent).toBe(
      '•••• •••• •••• •••• •••• 0034',
    );
    expect(el.querySelector('.iban .sr-only')?.textContent?.trim()).toBe(
      'IBAN se terminant par 0034',
    );
    expect(el.querySelector('.iban button')?.getAttribute('aria-label')).toBe("Modifier l'IBAN");
  });

  it('IBAN masqué seulement quand l’interrupteur est activé', async () => {
    const settings = settingsFixture();
    settings.payment = { ...settings.payment, showBankDetails: false };
    const { el } = await render(loaded(settings));
    expect(el.querySelector('.iban')).toBeNull();
  });

  it('critère 9 : quitter avec des modifications demande confirmation ; « Annuler » garde la page', async () => {
    const confirm = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    const { type, router, settle } = await render(loaded(), '/facturation/reglages', confirm);
    await type('field-siret', '73282932000074');
    await router.navigateByUrl('/patients');
    await settle();
    expect(confirm).toHaveBeenCalledWith({
      title: 'Quitter sans enregistrer ?',
      description: 'Modifications non enregistrées : N° SIRET',
      confirmLabel: 'Quitter',
    });
    expect(router.url).toBe('/facturation/reglages');
    await router.navigateByUrl('/patients');
    expect(router.url).toBe('/patients');
  });

  it('sans modification, quitter ne demande rien ; « Annuler » de la barre rend les valeurs lues', async () => {
    const { type, button, click, input, router, confirm, bar } = await render(loaded());
    await type('field-displayEmail', 'autre@example.test');
    await click(button('Annuler'));
    expect(input('field-displayEmail').value).toBe('claire.moreau@example.test');
    expect(bar()).toBe('');
    await router.navigateByUrl('/patients');
    expect(confirm).not.toHaveBeenCalled();
    expect(router.url).toBe('/patients');
  });

  it('arrivée depuis un avertissement (#identite) : rubrique en vue, focus sur le premier champ de missing', async () => {
    const { el } = await render(loaded(), '/facturation/reglages#identite');
    expect(document.activeElement?.id).toBe('field-siret');
    expect(el.querySelector('nav a[aria-current="true"]')?.textContent?.trim()).toBe('Identité');
  });

  it('arrivée sur #prestations sans prestation : focus sur « Ajouter une prestation »', async () => {
    const { el } = await render(
      {
        ...loaded(settingsFixture({ missing: ['siret', 'service'] })),
        listServices: vi.fn().mockResolvedValue([]),
      },
      '/facturation/reglages#prestations',
    );
    expect(document.activeElement?.textContent?.trim()).toBe('Ajouter une prestation');
    expect(el.querySelector('nav a[aria-current="true"]')?.textContent?.trim()).toBe(
      'Prestations et tarifs',
    );
    expect(el.querySelector('pm-services-table [role="status"]')?.textContent).toContain(
      'Aucune prestation',
    );
  });

  it('prestations : tableau de la maquette ; le bouton radio d’une autre prestation la rend par défaut', async () => {
    const updateService = vi.fn().mockResolvedValue(SERVICES[1]);
    const { el, click } = await render({ ...loaded(), updateService });
    const rows = [...el.querySelectorAll('pm-services-table tbody tr')];
    expect(rows.map((r) => r.querySelector('td')?.textContent?.trim())).toEqual([
      'Séance de psychothérapie',
      'Première consultation',
      'Séance de couple',
    ]);
    expect(rows[2].textContent?.replace(/ /g, ' ')).toContain('75 min');
    expect(rows[2].textContent).toContain('80,00');
    const radios = el.querySelectorAll<HTMLInputElement>('pm-services-table input[type="radio"]');
    expect(radios[0].checked).toBe(true);
    await click(radios[1]);
    expect(updateService).toHaveBeenCalledWith('s2', { isDefault: true });
  });

  it('bouton radio « Par défaut » : un PATCH à la fois, le dernier choix fait pendant l’envoi part ensuite, le focus reste', async () => {
    let release!: () => void;
    const updateService = vi
      .fn()
      .mockImplementationOnce(
        () => new Promise((resolve) => (release = () => resolve(SERVICES[1]))),
      )
      .mockResolvedValue(SERVICES[2]);
    const { el, settle } = await render({ ...loaded(), updateService });
    const radios = () => [
      ...el.querySelectorAll<HTMLInputElement>('pm-services-table input[type="radio"]'),
    ];
    const [, second, third] = radios();
    second.focus();
    second.click();
    await settle();
    expect(updateService).toHaveBeenCalledTimes(1);
    expect(updateService).toHaveBeenLastCalledWith('s2', { isDefault: true });
    // Pendant l'envoi : aucun bouton radio désactivé, le focus est resté.
    expect(radios().every((radio) => !radio.disabled)).toBe(true);
    expect(document.activeElement).toBe(second);
    // Flèche (choix natif du groupe) vers la troisième, puis retour : rien ne part pendant l'appel.
    third.focus();
    third.click();
    second.click();
    third.click();
    await settle();
    expect(updateService).toHaveBeenCalledTimes(1);
    release();
    await settle();
    await settle();
    // Seul le dernier choix part, une fois.
    expect(updateService).toHaveBeenCalledTimes(2);
    expect(updateService).toHaveBeenLastCalledWith('s3', { isDefault: true });
    expect((document.activeElement as HTMLElement | null)?.getAttribute('data-service')).toBe('s3');
  });

  it('prestations : « Ajouter » et le crayon ouvrent le panneau partagé', async () => {
    const { el, button, click } = await render(loaded());
    const open = vi.spyOn(TestBed.inject(SidePanelService), 'open').mockReturnValue(null);
    await click(button('Ajouter une prestation'));
    expect(open).toHaveBeenCalledWith(ServicePanelComponent, { data: { service: null } });
    await click(el.querySelector<HTMLButtonElement>('pm-services-table .icon-btn')!);
    expect(open).toHaveBeenLastCalledWith(ServicePanelComponent, {
      data: { service: SERVICES[0] },
    });
  });

  it('modèle d’e-mail : le panneau rend le modèle à la barre d’enregistrement, envoyé par le PUT', async () => {
    const save = vi.fn().mockResolvedValue(settingsFixture());
    const { el, click, button, bar } = await render({ ...loaded(), save });
    const template = { subject: 'Facture {numéro}', body: 'Bonjour' };
    const open = vi.spyOn(TestBed.inject(SidePanelService), 'open').mockReturnValue({
      closed: Promise.resolve(template),
    } as unknown as SidePanelRef<unknown>);
    await click(el.querySelector<HTMLButtonElement>('#field-emailTemplates-invoice')!);
    expect(open.mock.calls[0][0]).toBe(EmailTemplatePanelComponent);
    expect(open.mock.calls[0][1]).toEqual({
      data: { title: "Envoi d'une facture", template: settingsFixture().emailTemplates.invoice },
    });
    expect(bar()).toBe("Modifications non enregistrées : Envoi d'une facture");
    expect(el.querySelector('#emails li')?.textContent).toContain('Facture {numéro}');
    await click(button('Enregistrer'));
    expect((save.mock.calls[0][0] as BillingSettingsInput).emailTemplates.invoice).toEqual(
      template,
    );
  });

  it('erreur réseau à l’enregistrement : message dans la barre, saisie gardée', async () => {
    const save = vi.fn().mockRejectedValue({ status: 0, code: 'NETWORK_ERROR' });
    const { el, type, button, click, input } = await render({ ...loaded(), save });
    await type('field-displayPhone', '02 00 00 00 00');
    await click(button('Enregistrer'));
    expect(el.querySelector('.savebar [role="alert"]')?.textContent).toContain(
      'Enregistrement impossible',
    );
    expect(input('field-displayPhone').value).toBe('02 00 00 00 00');
  });
});
