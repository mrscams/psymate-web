import { LOCALE_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { InvoiceFiltersComponent } from './invoice-filters.component';

function render(inputs: Record<string, unknown> = {}, locale = 'fr') {
  TestBed.configureTestingModule({ providers: [{ provide: LOCALE_ID, useValue: locale }] });
  const fixture = TestBed.createComponent(InvoiceFiltersComponent);
  fixture.componentRef.setInput('months', ['2026-11', '2026-10']);
  for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const segments = () =>
    [...el.querySelectorAll<HTMLButtonElement>('.seg button')].map((b) => ({
      text: b.textContent?.replace(/[ \n\t]+/g, ' ').trim(),
      pressed: b.getAttribute('aria-pressed'),
    }));
  return { fixture, el, segments, component: fixture.componentInstance };
}

describe('InvoiceFiltersComponent (fiche 33, barre de filtres ; fiche 38, puce)', () => {
  it('groupe segmenté aria-pressed, compteur de « En retard » lu avec le libellé', () => {
    const { el, segments } = render({ status: 'late', lateCount: 3 });
    expect(el.querySelector('.seg')?.getAttribute('role')).toBe('group');
    expect(segments()).toEqual([
      { text: 'Toutes', pressed: 'false' },
      { text: 'Brouillons', pressed: 'false' },
      { text: 'À régler', pressed: 'false' },
      { text: 'En retard 3', pressed: 'true' },
      { text: 'Payées', pressed: 'false' },
      { text: 'Avoirs', pressed: 'false' },
    ]);
  });

  it('un clic émet le statut (null pour « Toutes ») ; recliquer le bouton pressé ne fait rien', () => {
    const { el, component } = render({ status: 'late' });
    const emitted: unknown[] = [];
    component.statusChange.subscribe((value) => emitted.push(value));
    const buttons = el.querySelectorAll<HTMLButtonElement>('.seg button');
    buttons[3].click();
    buttons[0].click();
    buttons[5].click();
    expect(emitted).toEqual([null, 'credit']);
  });

  it('champ de recherche : texte émis à chaque frappe, ↓ vers la première ligne', () => {
    const { el, component } = render({ query: 'F-2026' });
    const input = el.querySelector<HTMLInputElement>('input[type="search"]')!;
    expect(input.value).toBe('F-2026');
    expect(input.getAttribute('aria-label')).toBe('N° de facture ou patient…');
    const typed: string[] = [];
    let down = 0;
    component.queryChange.subscribe((value) => typed.push(value));
    component.arrowDown.subscribe(() => down++);
    input.value = 'Marie';
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }));
    expect(typed).toEqual(['Marie']);
    expect(down).toBe(1);
  });

  it('Période : « Toutes les dates » puis « Depuis {mois} » ; le choix est émis', () => {
    const { el, component } = render({ from: '2026-10' });
    const select = el.querySelector<HTMLSelectElement>('select')!;
    expect([...select.options].map((o) => o.textContent?.trim())).toEqual([
      'Toutes les dates',
      'Depuis novembre 2026',
      'Depuis octobre 2026',
    ]);
    expect(select.value).toBe('2026-10');
    expect(el.querySelector('label[for="pm-invoices-period"]')?.textContent?.trim()).toBe(
      'Période',
    );
    const emitted: unknown[] = [];
    component.fromChange.subscribe((value) => emitted.push(value));
    select.value = '';
    select.dispatchEvent(new Event('change'));
    expect(emitted).toEqual([null]);
  });

  it('liste d’un patient : la puce remplace le champ, nommée « Retirer le filtre : patient … »', () => {
    const { el, component } = render({ patientMode: true, patientName: 'Marie D.' });
    expect(el.querySelector('input[type="search"]')).toBeNull();
    const chip = el.querySelector<HTMLButtonElement>('button.pick')!;
    expect(chip.textContent?.replace(/[ \n\t]+/g, ' ').trim()).toBe('Patient : Marie D.');
    expect(chip.getAttribute('aria-label')).toBe('Retirer le filtre : patient Marie D.');
    let cleared = 0;
    component.clearPatient.subscribe(() => cleared++);
    chip.click();
    expect(cleared).toBe(1);
  });

  it('liste d’un patient : squelette de la puce tant que le nom n’est pas connu ; sans « Brouillons » s’il n’en a pas', () => {
    const { el, segments } = render({ patientMode: true, patientName: null, showDrafts: false });
    expect(el.querySelector('.skel-pill')).not.toBeNull();
    expect(segments().map((s) => s.text)).toEqual([
      'Toutes',
      'À régler',
      'En retard',
      'Payées',
      'Avoirs',
    ]);
  });

  it('← → passent d’un bouton à l’autre, inversées de droite à gauche (design/arabe.md §6)', () => {
    for (const [locale, next] of [
      ['fr', 'ArrowRight'],
      ['ar', 'ArrowLeft'],
    ]) {
      TestBed.resetTestingModule();
      const { el } = render({}, locale);
      document.body.appendChild(el);
      const buttons = el.querySelectorAll<HTMLButtonElement>('.seg button');
      buttons[0].focus();
      buttons[0].dispatchEvent(new KeyboardEvent('keydown', { key: next, bubbles: true }));
      expect(document.activeElement).toBe(buttons[1]);
      el.remove();
    }
  });
});
