import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';

import { BillingSettingsApi } from '../../data/billing-settings.api';
import { settingsFixture } from '../../data/billing-settings.fixtures';
import { IbanDialogComponent } from './iban-dialog.component';

async function render(api: Partial<BillingSettingsApi>, hasIban = true) {
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      { provide: MAT_DIALOG_DATA, useValue: { hasIban } },
      { provide: MatDialogRef, useValue: { close } },
      {
        provide: BillingSettingsApi,
        useValue: { load: vi.fn().mockResolvedValue(settingsFixture()), ...api },
      },
    ],
  });
  const fixture = TestBed.createComponent(IbanDialogComponent);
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
    );
  const submit = async () => {
    el.querySelector('form')!.dispatchEvent(new Event('submit'));
    await settle();
    await settle();
  };
  return { el, close, type, button, submit, settle };
}

describe('IbanDialogComponent (« Modifier l’IBAN », fiche 39)', () => {
  it('critère 8 : le mot de passe est demandé ; sans lui, rien n’est envoyé', async () => {
    const saveIban = vi.fn();
    const { el, type, submit } = await render({ saveIban });
    expect(el.querySelector('h2')?.textContent?.trim()).toBe("Modifier l'IBAN");
    expect(el.querySelector('#field-iban-currentPassword')?.getAttribute('type')).toBe('password');
    await type('field-iban-iban', 'FR7630006000011234567890189');
    await submit();
    expect(saveIban).not.toHaveBeenCalled();
    expect(el.querySelector('#field-iban-currentPassword-error')?.textContent?.trim()).toBe(
      'Ce champ est obligatoire.',
    );
  });

  it('enregistré : PUT { iban, currentPassword }, relecture, fermeture « saved »', async () => {
    const saveIban = vi.fn().mockResolvedValue(undefined);
    const load = vi.fn().mockResolvedValue(settingsFixture());
    const { type, submit, close } = await render({ saveIban, load });
    await type('field-iban-iban', ' FR76 3000 6000 0112 3456 7890 189 ');
    await type('field-iban-currentPassword', 'Mot-de-passe-2026');
    await submit();
    expect(saveIban).toHaveBeenCalledWith('FR76 3000 6000 0112 3456 7890 189', 'Mot-de-passe-2026');
    expect(load).toHaveBeenCalled();
    expect(close).toHaveBeenCalledWith('saved');
  });

  it('403 PASSWORD_INVALID : « Mot de passe incorrect. » sous le mot de passe', async () => {
    const saveIban = vi.fn().mockRejectedValue({ status: 403, code: 'PASSWORD_INVALID' });
    const { el, type, submit, close } = await render({ saveIban });
    await type('field-iban-iban', 'FR7630006000011234567890189');
    await type('field-iban-currentPassword', 'faux');
    await submit();
    expect(el.querySelector('#field-iban-currentPassword-error')?.textContent?.trim()).toBe(
      'Mot de passe incorrect.',
    );
    expect(close).not.toHaveBeenCalled();
  });

  it('422 IBAN_INVALID : « IBAN invalide. » sous l’IBAN', async () => {
    const saveIban = vi.fn().mockRejectedValue({
      status: 422,
      code: 'VALIDATION_FAILED',
      errors: [{ field: 'iban', code: 'IBAN_INVALID', message: 'Clé fausse.' }],
    });
    const { el, type, submit } = await render({ saveIban });
    await type('field-iban-iban', 'FR7630006000011234567890188');
    await type('field-iban-currentPassword', 'Mot-de-passe-2026');
    await submit();
    expect(el.querySelector('#field-iban-iban-error')?.textContent?.trim()).toBe('IBAN invalide.');
    expect(el.querySelector('#field-iban-iban')?.getAttribute('aria-invalid')).toBe('true');
  });

  it('429 TOO_MANY_ATTEMPTS : message dans le dialogue, avec le délai', async () => {
    const saveIban = vi
      .fn()
      .mockRejectedValue({ status: 429, code: 'TOO_MANY_ATTEMPTS', retryAfterSeconds: 600 });
    const { el, type, submit } = await render({ saveIban });
    await type('field-iban-iban', 'FR7630006000011234567890189');
    await type('field-iban-currentPassword', 'Mot-de-passe-2026');
    await submit();
    expect(el.querySelector('[role="alert"]')?.textContent?.trim()).toBe(
      "Trop d'essais du mot de passe. Réessayez dans 10 min.",
    );
  });

  it('« Retirer l’IBAN » : DELETE avec le seul mot de passe, fermeture « removed » ; absent sans IBAN', async () => {
    const removeIban = vi.fn().mockResolvedValue(undefined);
    const { type, button, settle, close } = await render({ removeIban });
    await type('field-iban-currentPassword', 'Mot-de-passe-2026');
    button("Retirer l'IBAN")!.click();
    await settle();
    await settle();
    expect(removeIban).toHaveBeenCalledWith('Mot-de-passe-2026');
    expect(close).toHaveBeenCalledWith('removed');

    TestBed.resetTestingModule();
    const without = await render({}, false);
    expect(without.button("Retirer l'IBAN")).toBeUndefined();
  });
});
