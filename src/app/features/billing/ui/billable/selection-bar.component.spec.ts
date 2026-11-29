import { TestBed } from '@angular/core/testing';

import { HELENE, LEA } from '../../data/billable.fixtures';
import { SelectionSummary } from '../../data/billable.model';
import { SelectionBarComponent } from './selection-bar.component';

function render(selection: SelectionSummary, busy = false) {
  const fixture = TestBed.createComponent(SelectionBarComponent);
  fixture.componentRef.setInput('selection', selection);
  fixture.componentRef.setInput('busy', busy);
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const text = (node: Element | null) => node?.textContent?.replace(/[\s  ]+/g, ' ').trim() ?? '';
  const buttons = () => [...el.querySelectorAll('button')].map((b) => text(b));
  return { fixture, el, text, buttons };
}

describe('SelectionBarComponent (fiche 34, barre flottante)', () => {
  it('sans sélection : la région de statut existe, vide ; ni texte ni bouton', () => {
    const view = render({ sessionCount: 0, patients: [], ids: [] });
    const status = view.el.querySelector('[role="status"]');
    expect(status).not.toBeNull();
    expect(view.text(status)).toBe('');
    expect(view.buttons()).toEqual([]);
    expect(view.el.querySelector('.floatbar.shown')).toBeNull();
  });

  it('plusieurs patients : nombres annoncés, « Tout désélectionner », « Créer 2 brouillons » ; aucun montant', () => {
    const view = render({
      sessionCount: 5,
      patients: [
        { patient: HELENE, sessionCount: 2 },
        { patient: LEA, sessionCount: 3 },
      ],
      ids: ['a', 'b', 'c', 'd', 'e'],
    });
    expect(view.text(view.el.querySelector('[role="status"]'))).toBe(
      '5 séances sélectionnées, 2 patients',
    );
    expect(view.buttons()).toEqual(['Tout désélectionner', 'Créer 2 brouillons']);
    expect(view.text(view.el)).not.toContain('€');
  });

  it('plus de 200 séances : « Créer n brouillons » inactif, la raison dite et reliée au bouton', () => {
    const ids = Array.from({ length: 201 }, (_, i) => `s${i}`);
    const view = render({
      sessionCount: 201,
      patients: [
        { patient: HELENE, sessionCount: 101 },
        { patient: LEA, sessionCount: 100 },
      ],
      ids,
    });
    const create = [...view.el.querySelectorAll('button')].find(
      (b) => view.text(b) === 'Créer 2 brouillons',
    )!;
    expect(create.getAttribute('aria-disabled')).toBe('true');
    const reason = view.el.querySelector(`#${create.getAttribute('aria-describedby')}`);
    expect(view.text(reason)).toBe('200 séances au plus par lot : réduisez la sélection.');
    const emitted = vi.fn();
    view.fixture.componentInstance.create.subscribe(emitted);
    create.click();
    expect(emitted).not.toHaveBeenCalled();
  });

  it('un patient, une séance : singuliers et « Créer le brouillon » ; inactif pendant une écriture', () => {
    const view = render(
      { sessionCount: 1, patients: [{ patient: LEA, sessionCount: 1 }], ids: ['a'] },
      true,
    );
    expect(view.text(view.el.querySelector('[role="status"]'))).toBe(
      '1 séance sélectionnée, 1 patient',
    );
    const create = [...view.el.querySelectorAll('button')].find(
      (b) => view.text(b) === 'Créer le brouillon',
    )!;
    expect(create.getAttribute('aria-disabled')).toBe('true');
    const emitted = vi.fn();
    view.fixture.componentInstance.create.subscribe(emitted);
    create.click();
    expect(emitted).not.toHaveBeenCalled();
  });
});
