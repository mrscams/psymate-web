import { LOCALE_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormControl } from '@angular/forms';

import { BillableToolbarComponent } from './billable-toolbar.component';

function render(locale = 'fr') {
  TestBed.configureTestingModule({ providers: [{ provide: LOCALE_ID, useValue: locale }] });
  const fixture = TestBed.createComponent(BillableToolbarComponent);
  fixture.componentRef.setInput('until', '2026-11-22');
  fixture.componentRef.setInput('allState', 'some');
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const buttons = [...el.querySelectorAll<HTMLButtonElement>('.seg button')];
  const date = (fixture.componentInstance as unknown as { date: FormControl<string | null> }).date;
  return { fixture, el, buttons, date };
}

describe('BillableToolbarComponent (fiche 34, barre d’outils)', () => {
  it('« Tout sélectionner » mixte ; *Par patient · Par date* en aria-pressed ; nom du champ de date', () => {
    const { el, buttons } = render();
    const all = el.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
    expect(all.indeterminate).toBe(true);
    expect(el.querySelector('.seg')?.getAttribute('aria-label')).toBe('Regroupement');
    expect(buttons.map((b) => [b.textContent?.trim(), b.getAttribute('aria-pressed')])).toEqual([
      ['Par patient', 'true'],
      ['Par date', 'false'],
    ]);
    const input = el.querySelector<HTMLInputElement>('pm-date-field input')!;
    const label = el.querySelector(`label[for="${input.id}"]`);
    expect(label?.textContent?.replace(/\s+/g, ' ').trim()).toBe("Séances Jusqu'au");
  });

  it('la date reçue remplit le champ ; une autre date lisible part, la même non', () => {
    const { fixture, date } = render();
    expect(date.value).toBe('2026-11-22');
    const emitted: string[] = [];
    fixture.componentInstance.untilChange.subscribe((value) => emitted.push(value));
    date.setValue('2026-11-22');
    date.setValue('2026-11-15');
    expect(emitted).toEqual(['2026-11-15']);
  });

  it('←/→ passent d’un bouton à l’autre, inversées de droite à gauche (arabe.md §6)', () => {
    const { buttons } = render('ar');
    buttons[0].focus();
    buttons[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    expect(document.activeElement).toBe(buttons[1]);
    buttons[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(document.activeElement).toBe(buttons[0]);
  });
});
