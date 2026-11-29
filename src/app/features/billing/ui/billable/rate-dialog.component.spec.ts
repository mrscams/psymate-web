import { LOCALE_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { sessionFixture } from '../../data/billable.fixtures';
import { BillableSession } from '../../data/billable.model';
import { SERVICES } from '../../data/billing-settings.fixtures';
import { RateDialogComponent } from './rate-dialog.component';

async function render(
  session: BillableSession,
  save = vi.fn().mockResolvedValue({ ok: true, value: undefined }),
  services = SERVICES,
  servicesStatus: 'loaded' | 'loading' | 'error' = 'loaded',
) {
  TestBed.configureTestingModule({ providers: [{ provide: LOCALE_ID, useValue: 'fr' }] });
  const fixture = TestBed.createComponent(RateDialogComponent);
  fixture.componentRef.setInput('session', session);
  fixture.componentRef.setInput('patientName', 'Paul R.');
  fixture.componentRef.setInput('rate', 6000);
  fixture.componentRef.setInput('services', services);
  fixture.componentRef.setInput('servicesStatus', servicesStatus);
  fixture.componentRef.setInput('save', save);
  const closed: boolean[] = [];
  fixture.componentInstance.closed.subscribe((saved) => closed.push(saved));
  fixture.detectChanges();
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
    await fixture.whenStable();
  };
  const amount = el.querySelector<HTMLInputElement>('input')!;
  const select = el.querySelector<HTMLSelectElement>('select')!;
  const button = (label: string) =>
    [...el.querySelectorAll<HTMLButtonElement>('button')].find(
      (b) => b.textContent?.trim() === label,
    )!;
  const type = async (value: string) => {
    amount.value = value;
    amount.dispatchEvent(new Event('input'));
    await settle();
  };
  return { fixture, el, settle, amount, select, button, type, save, closed };
}

describe('RateDialogComponent (fiche 34, Changer le tarif de cette séance)', () => {
  it('fenêtre nommée, montant servi prérempli et focus sur lui ; prestation de la séance choisie', async () => {
    const view = await render(sessionFixture({ serviceId: 's1', amount: 6000 }));
    const dialog = view.el.querySelector('[role="dialog"]');
    expect(dialog?.getAttribute('aria-label')).toBe('Changer le tarif de cette séance');
    expect(view.el.textContent).toContain('Paul R.');
    expect(view.amount.value).toBe('60,00');
    expect(document.activeElement).toBe(view.amount);
    expect(view.select.value).toBe('s1');
  });

  it('Q87 : une autre prestation reprend son prix et part avec le montant dans le même PATCH', async () => {
    const view = await render(sessionFixture({ serviceId: 's1', amount: 6000 }));
    view.select.value = 's3';
    view.select.dispatchEvent(new Event('change'));
    await view.settle();
    expect(view.amount.value).toBe('80,00');
    view.button('Enregistrer').click();
    await view.settle();
    expect(view.save).toHaveBeenCalledWith({ serviceId: 's3', amount: 8000 });
    expect(view.closed).toEqual([true]);
  });

  it('le montant seul change : PATCH { amount } en centimes ; rien de changé : aucun envoi', async () => {
    const view = await render(sessionFixture({ serviceId: 's1', amount: 6000 }));
    view.button('Enregistrer').click();
    await view.settle();
    expect(view.save).not.toHaveBeenCalled();
    expect(view.closed).toEqual([false]);
    await view.type('52,50');
    view.button('Enregistrer').click();
    await view.settle();
    expect(view.save).toHaveBeenCalledWith({ amount: 5250 });
  });

  it('montant vide ou nul : message sous le champ, aucun envoi', async () => {
    const view = await render(sessionFixture());
    await view.type('0');
    view.button('Enregistrer').click();
    await view.settle();
    expect(view.save).not.toHaveBeenCalled();
    const error = view.el.querySelector(`#${view.amount.getAttribute('aria-describedby')}`);
    expect(error?.textContent?.trim()).toBe(
      'Indiquez un montant supérieur à zéro, par exemple 60,00.',
    );
    expect(view.amount.getAttribute('aria-invalid')).toBe('true');
  });

  it('« Revenir au tarif calculé » : seulement sur une séance au montant fixé, envoie { amount: null, serviceId: null }', async () => {
    const plain = await render(sessionFixture({ rateSource: 'patient' }));
    expect(plain.el.textContent).not.toContain('Revenir au tarif calculé');
    TestBed.resetTestingModule();

    const view = await render(sessionFixture({ rateSource: 'session', amount: 5000 }));
    expect(
      view.el
        .querySelector('.hint')
        ?.textContent?.replace(/[\s  ]+/g, ' ')
        .trim(),
    ).toBe('Tarif calculé : 60,00 €. Revenir au tarif calculé');
    view.button('Revenir au tarif calculé').click();
    await view.settle();
    expect(view.save).toHaveBeenCalledWith({ amount: null, serviceId: null });
    expect(view.closed).toEqual([true]);
  });

  it('422 : le message du serveur sous son champ, la fenêtre reste ouverte', async () => {
    const save = vi.fn().mockResolvedValue({
      ok: false,
      problem: {
        status: 422,
        code: 'VALIDATION_FAILED',
        errors: [{ field: 'amount', code: 'OUT_OF_RANGE', message: 'Montant hors limites.' }],
      },
    });
    const view = await render(sessionFixture(), save);
    await view.type('99999999');
    view.button('Enregistrer').click();
    await view.settle();
    expect(view.closed).toEqual([]);
    const error = view.el.querySelector(`#${view.amount.getAttribute('aria-describedby')}`);
    expect(error?.textContent?.trim()).toBe('Montant hors limites.');
  });

  it('séance sans prestation : option « Aucune prestation » choisie ; la garder n’envoie que le montant', async () => {
    const view = await render(sessionFixture({ serviceId: null, serviceLabel: null }));
    expect(view.select.value).toBe('');
    expect(view.select.options[view.select.selectedIndex].textContent?.trim()).toBe(
      'Aucune prestation',
    );
    await view.type('65');
    view.button('Enregistrer').click();
    await view.settle();
    expect(view.save).toHaveBeenCalledWith({ amount: 6500 });
  });

  it('prestations non chargées : la fenêtre le dit, « Réessayer » relit ; le montant reste modifiable', async () => {
    const view = await render(sessionFixture(), undefined, [], 'error');
    // Seule la prestation de la séance reste proposée.
    expect([...view.select.options].map((o) => o.value)).toEqual(['svc-1']);
    const alert = view.el.querySelector('[role="alert"]');
    expect(alert?.textContent).toContain(
      "Les prestations n'ont pas pu être chargées : seul le montant peut être changé.",
    );
    const retried = vi.fn();
    view.fixture.componentInstance.retryServices.subscribe(retried);
    view.button('Réessayer').click();
    expect(retried).toHaveBeenCalledTimes(1);
    expect(view.amount.value).toBe('60,00');
  });

  it('Échap et « Annuler » ferment sans rien envoyer', async () => {
    const view = await render(sessionFixture());
    view.amount.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    view.button('Annuler').click();
    expect(view.closed).toEqual([false, false]);
    expect(view.save).not.toHaveBeenCalled();
  });
});
