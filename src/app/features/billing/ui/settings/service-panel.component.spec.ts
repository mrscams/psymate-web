import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { TestBed } from '@angular/core/testing';

import { ConfirmDialogService } from '../../../../shared/ui';
import { BillingSettingsApi } from '../../data/billing-settings.api';
import { SERVICES } from '../../data/billing-settings.fixtures';
import { BillingService } from '../../data/billing-settings.model';
import { ServicePanelComponent } from './service-panel.component';

async function render(
  service: BillingService | null,
  api: Partial<BillingSettingsApi>,
  confirm = vi.fn().mockResolvedValue(true),
) {
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      { provide: DIALOG_DATA, useValue: { service } },
      { provide: DialogRef, useValue: { close } },
      {
        provide: BillingSettingsApi,
        useValue: { listServices: vi.fn().mockResolvedValue(SERVICES), ...api },
      },
      { provide: ConfirmDialogService, useValue: { confirm } },
    ],
  });
  const fixture = TestBed.createComponent(ServicePanelComponent);
  const el = fixture.nativeElement as HTMLElement;
  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
  };
  await settle();
  const type = async (id: string, value: string) => {
    const input = el.querySelector<HTMLInputElement>(`#${id}`)!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    await settle();
  };
  const button = (text: string) =>
    [...el.querySelectorAll<HTMLButtonElement>('button')].find(
      (b) => b.textContent?.trim() === text,
    )!;
  const submit = async () => {
    el.querySelector('form')!.dispatchEvent(new Event('submit'));
    await settle();
    await settle();
  };
  return { el, close, type, button, submit, settle, confirm };
}

describe('ServicePanelComponent (panneau d’une prestation, fiche 39)', () => {
  it('ajouter : champs de la maquette, encart, POST en centimes puis fermeture', async () => {
    const createService = vi.fn().mockResolvedValue(SERVICES[2]);
    const { el, type, submit, close, button } = await render(null, { createService });
    expect(el.querySelector('h2')?.textContent?.trim()).toBe('Ajouter une prestation');
    expect(button('Retirer')).toBeUndefined();
    expect(el.textContent).toContain(
      "Le nouveau tarif s'applique aux prochaines factures. Les factures déjà émises et les brouillons en cours ne changent pas.",
    );
    await type('field-service-label', 'Séance de couple');
    await type('field-service-durationMin', '75');
    await type('field-service-price', '80,50');
    await submit();
    expect(createService).toHaveBeenCalledWith({
      label: 'Séance de couple',
      durationMin: 75,
      price: 8050,
      isDefault: false,
    });
    expect(close).toHaveBeenCalledWith(true);
  });

  it('forme : désignation obligatoire, tarif supérieur à zéro ; rien n’est envoyé', async () => {
    const createService = vi.fn();
    const { el, type, submit } = await render(null, { createService });
    await type('field-service-price', '0');
    await submit();
    expect(createService).not.toHaveBeenCalled();
    expect(el.querySelector('#field-service-label-error')?.textContent?.trim()).toBe(
      'Ce champ est obligatoire.',
    );
    expect(el.querySelector('#field-service-price-error')?.textContent?.trim()).toBe(
      'Format invalide.',
    );
  });

  it('modifier : valeurs reprises, PATCH sans isDefault quand rien ne change ; durée vidée → null', async () => {
    const updateService = vi.fn().mockResolvedValue(SERVICES[1]);
    const { el, type, submit } = await render(SERVICES[1], { updateService });
    expect(el.querySelector('h2')?.textContent?.trim()).toBe('Modifier la prestation');
    expect(el.querySelector<HTMLInputElement>('#field-service-price')!.value).toBe('70,00');
    await type('field-service-durationMin', '');
    await type('field-service-price', '72');
    await submit();
    expect(updateService).toHaveBeenCalledWith('s2', {
      label: 'Première consultation',
      durationMin: null,
      price: 7200,
    });
  });

  it('la prestation par défaut garde sa case cochée (le contrat refuse isDefault: false)', async () => {
    const { el } = await render(SERVICES[0], {});
    const box = el.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
    expect(box.checked).toBe(true);
    expect(box.disabled).toBe(true);
  });

  it('critère 6 : retirer la prestation par défaut → 409 SERVICE_IS_DEFAULT, message dans le panneau', async () => {
    const archiveService = vi.fn().mockRejectedValue({ status: 409, code: 'SERVICE_IS_DEFAULT' });
    const { el, button, settle, close, confirm } = await render(SERVICES[0], { archiveService });
    button('Retirer').click();
    await settle();
    await settle();
    expect(confirm).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Retirer « Séance de psychothérapie » ?',
        destructive: true,
      }),
    );
    expect(archiveService).toHaveBeenCalledWith('s1');
    expect(el.querySelector('[role="alert"]')?.textContent).toContain(
      "C'est la prestation par défaut : choisissez d'abord une autre prestation par défaut.",
    );
    expect(close).not.toHaveBeenCalled();
  });

  it('retirer : confirmation refusée, rien n’est envoyé ; acceptée, DELETE puis fermeture', async () => {
    const archiveService = vi.fn().mockResolvedValue(undefined);
    const confirm = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    const { button, settle, close } = await render(SERVICES[2], { archiveService }, confirm);
    button('Retirer').click();
    await settle();
    expect(archiveService).not.toHaveBeenCalled();
    button('Retirer').click();
    await settle();
    await settle();
    expect(archiveService).toHaveBeenCalledWith('s3');
    expect(close).toHaveBeenCalledWith(true);
  });

  it('SERVICE_LIMIT_REACHED (sans errors[]) : message dans le panneau ; 422 par champ sous le champ', async () => {
    const createService = vi
      .fn()
      .mockRejectedValueOnce({ status: 422, code: 'SERVICE_LIMIT_REACHED' })
      .mockRejectedValueOnce({
        status: 422,
        code: 'VALIDATION_FAILED',
        errors: [{ field: 'durationMin', code: 'OUT_OF_RANGE', message: 'De 1 à 600 minutes.' }],
      });
    const { el, type, submit } = await render(null, { createService });
    await type('field-service-label', 'Atelier');
    await type('field-service-price', '40');
    await submit();
    expect(el.querySelector('[role="alert"]')?.textContent).toContain(
      'Vous avez déjà 50 prestations',
    );
    await type('field-service-durationMin', '900');
    await submit();
    expect(el.querySelector('#field-service-durationMin-error')?.textContent?.trim()).toBe(
      'De 1 à 600 minutes.',
    );
    expect(el.querySelector('[role="alert"]')).toBeNull();
  });
});
