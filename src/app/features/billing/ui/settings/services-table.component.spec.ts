import { TestBed } from '@angular/core/testing';

import { failed, loaded, loading } from '../../../../shared/util';
import { SERVICES } from '../../data/billing-settings.fixtures';
import { BillingService } from '../../data/billing-settings.model';
import { ServicesTableComponent } from './services-table.component';
import { Loadable } from '../../../../shared/util';

function render(services: Loadable<BillingService[]>) {
  const fixture = TestBed.createComponent(ServicesTableComponent);
  fixture.componentRef.setInput('services', services);
  fixture.componentRef.setInput('locale', 'fr');
  fixture.detectChanges();
  return { fixture, el: fixture.nativeElement as HTMLElement };
}

describe('ServicesTableComponent (trois états)', () => {
  it('chargement : squelette', () => {
    const { el } = render(loading());
    expect(el.querySelector('pm-state [aria-busy="true"]')).not.toBeNull();
    expect(el.querySelector('table')).toBeNull();
  });

  it('erreur : « Réessayer » émis', () => {
    const { fixture, el } = render(failed({ status: 500, code: 'INTERNAL_ERROR' }));
    const retry = vi.fn();
    fixture.componentInstance.retry.subscribe(retry);
    expect(el.querySelector('pm-state [role="alert"]')?.textContent).toContain(
      'Impossible de charger les prestations',
    );
    el.querySelector<HTMLButtonElement>('pm-state button')!.click();
    expect(retry).toHaveBeenCalled();
  });

  it('vide : « Aucune prestation », « Ajouter une prestation » reste proposé', () => {
    const { el } = render(loaded([]));
    expect(el.querySelector('pm-state [role="status"]')?.textContent).toContain(
      'Aucune prestation',
    );
    expect(el.querySelector('.add button')?.textContent?.trim()).toBe('Ajouter une prestation');
  });

  it('données : colonnes de la maquette, montants par money.ts, bouton radio de la prestation par défaut', () => {
    const { fixture, el } = render(loaded(SERVICES));
    expect([...el.querySelectorAll('th')].map((th) => th.textContent?.trim())).toEqual([
      'Désignation sur la facture',
      'Durée',
      'Tarif',
      'Par défaut',
      'Actions',
    ]);
    const first = el.querySelector('tbody tr')!;
    expect(first.querySelector('td.num')?.textContent).toBe('60,00\u00a0€');
    expect(first.querySelector('td.nm')?.getAttribute('dir')).toBe('auto');
    const radios = el.querySelectorAll<HTMLInputElement>('input[type="radio"]');
    expect([...radios].map((r) => r.checked)).toEqual([true, false, false]);
    const chosen = vi.fn();
    fixture.componentInstance.makeDefault.subscribe(chosen);
    radios[0].dispatchEvent(new Event('change'));
    expect(chosen).not.toHaveBeenCalled();
    radios[2].dispatchEvent(new Event('change'));
    expect(chosen).toHaveBeenCalledWith(SERVICES[2]);
  });

  it('pendant un envoi, les boutons radio restent actifs (le focus ne se perd pas) ; le tarif garde le côté de fin', () => {
    const { fixture, el } = render(loaded(SERVICES));
    fixture.componentRef.setInput('busy', true);
    fixture.detectChanges();
    expect(
      [...el.querySelectorAll<HTMLInputElement>('input[type="radio"]')].some((r) => r.disabled),
    ).toBe(false);
    expect(el.querySelector('tbody')?.getAttribute('aria-busy')).toBe('true');
    // dir="ltr" sur le montant, pas sur la cellule alignée en fin (côté gauche en arabe).
    const cell = el.querySelector('tbody td.num')!;
    expect(cell.hasAttribute('dir')).toBe(false);
    expect(cell.querySelector('span')?.getAttribute('dir')).toBe('ltr');
  });
});
