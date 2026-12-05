import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormControl, ReactiveFormsModule } from '@angular/forms';

import { EntryType } from '../../../shared/ui';
import { CANDIDATES, candidate, EMOTIONS, LINK_TYPES } from '../data/entry.fixtures';
import { LinkCandidate, RailLink } from '../data/entry.model';
import { candidateName, LinkRailComponent, railTitle } from './link-rail.component';

@Component({
  selector: 'pm-test-rail-host',
  imports: [ReactiveFormsModule, LinkRailComponent],
  template: `<pm-link-rail
    [formControl]="control"
    [candidates]="candidates()"
    [linkTypes]="types"
    [entryType]="entryType()"
    [emotions]="emotions"
  />`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class Host {
  readonly control = new FormControl<RailLink[]>([], { nonNullable: true });
  readonly candidates = signal<LinkCandidate[]>(CANDIDATES);
  readonly entryType = signal<EntryType>('feeling');
  readonly types = LINK_TYPES;
  readonly emotions = EMOTIONS;
}

function setup() {
  const fixture = TestBed.createComponent(Host);
  fixture.detectChanges();
  const element = fixture.nativeElement as HTMLElement;
  const rows = () => Array.from(element.querySelectorAll<HTMLElement>('.row'));
  const row = (name: string) => rows().find((item) => item.textContent?.includes(name))!;
  return { fixture, host: fixture.componentInstance, element, rows, row };
}

const text = (element: Element | null | undefined) =>
  (element?.textContent ?? '').replace(/\s+/g, ' ').trim();

describe('LinkRailComponent', () => {
  it('nom de la cible (titre saisi) dans son sens, ellipse en fin de titre (Q77, M16-19)', () => {
    const { row } = setup();
    const name = row('Entretien annuel').querySelector('.name')!;
    // dir="auto" sur la ligne du nom (pas de <bdi> : un isolat ltr dans une boîte rtl à ellipse
    // serait tronqué par son début).
    expect(name.getAttribute('dir')).toBe('auto');
    expect(name.querySelector('bdi')).toBeNull();
    expect(name.textContent).toBe('Entretien annuel');
  });

  it('une case avec label par cible, nom, contexte et type proposé par la matrice (pointillé)', () => {
    const { rows, row } = setup();
    expect(rows()).toHaveLength(3);
    const event = row('Entretien annuel');
    const box = event.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
    expect(event.querySelector(`label[for="${box.id}"]`)).not.toBeNull();
    expect(text(event.querySelector('.meta'))).toMatch(/^Événement · /);
    const select = event.querySelector<HTMLSelectElement>('select')!;
    expect(select.getAttribute('aria-label')).toBe('Type de lien avec « Entretien annuel »');
    expect(text(select.selectedOptions[0])).toBe('déclenché par');
    expect(select.classList.contains('confirmed')).toBe(false);
    // Ressenti sans titre : émotion du vocabulaire et intensité ; situation en cours signalée.
    expect(row('Anxiété 6/10')).toBeDefined();
    expect(text(row('Surcharge au travail').querySelector('.meta'))).toContain('en cours');
  });

  it('cocher (Espace sur la case = clic natif) pose le type proposé ; décocher le retire', () => {
    const { fixture, host, row } = setup();
    const box = row('Entretien annuel').querySelector<HTMLInputElement>('input')!;
    box.click();
    fixture.detectChanges();
    expect(host.control.value).toEqual([
      { targetId: 'c-event', linkType: 'triggers', direction: 'incoming' },
    ]);
    expect(row('Entretien annuel').classList.contains('checked')).toBe(true);
    expect(row('Entretien annuel').querySelector('select')!.classList.contains('confirmed')).toBe(
      true,
    );
    box.click();
    fixture.detectChanges();
    expect(host.control.value).toEqual([]);
  });

  it('changer le type confirme le lien avec ce type (sens compris)', () => {
    const { fixture, host, row } = setup();
    const select = row('Entretien annuel').querySelector<HTMLSelectElement>('select')!;
    const options = Array.from(select.options).map((option) => text(option));
    expect(options).toEqual(['déclenché par', 'aggravé par', 'soulagé par', 'lié à']);
    const index = options.indexOf('aggravé par');
    select.value = String(index);
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(host.control.value).toEqual([
      { targetId: 'c-event', linkType: 'worsens', direction: 'incoming' },
    ]);
    expect(row('Entretien annuel').querySelector<HTMLInputElement>('input')!.checked).toBe(true);
  });

  it('valeur écrite par le formulaire (brouillon) : case cochée, type rendu', () => {
    const { fixture, host, row } = setup();
    host.control.setValue([{ targetId: 'c-event', linkType: 'relieves', direction: 'incoming' }]);
    fixture.detectChanges();
    const event = row('Entretien annuel');
    expect(event.querySelector<HTMLInputElement>('input')!.checked).toBe(true);
    expect(text(event.querySelector<HTMLSelectElement>('select')!.selectedOptions[0])).toBe(
      'soulagé par',
    );
  });

  it('une cible sans type permis n’est pas proposée', () => {
    const { fixture, host, rows } = setup();
    host.candidates.set([candidate({ id: 'c-session', type: 'session', title: null })]);
    host.entryType.set('medication');
    fixture.detectChanges();
    expect(rows()).toHaveLength(0);
  });

  it('candidateName (barre de commande) : titre, sinon émotion et intensité, sinon type', () => {
    expect(candidateName(candidate(), EMOTIONS)).toBe('Entretien annuel');
    expect(
      candidateName(
        candidate({ type: 'feeling', title: null, emotionCode: 'anger', intensity: 3 }),
        EMOTIONS,
      ),
    ).toBe('Colère 3/10');
    expect(candidateName(candidate({ type: 'note', title: null }), EMOTIONS)).toBe('Note');
  });

  it('railTitle : titre, sinon « Anxiété 6/10 · 24 oct. », sinon « Note · 24 oct. » (UX-A5)', () => {
    expect(railTitle(candidate(), EMOTIONS, 'fr')).toBe('Entretien annuel');
    // L'année n'est écrite que hors de l'année en cours : on ne vérifie que le début.
    expect(
      railTitle(
        candidate({ type: 'feeling', title: null, emotionCode: 'anger', intensity: 3 }),
        EMOTIONS,
        'fr',
      ),
    ).toMatch(/^Colère 3\/10 · 18 oct\./);
    // Précision jour : la date se lit en UTC (pas de veille à l'ouest de Greenwich).
    expect(railTitle(candidate({ type: 'note', title: null }), EMOTIONS, 'fr')).toMatch(
      /^Note · 18 oct\./,
    );
    // Sans date (phase de vie) : le libellé du type seul.
    expect(
      railTitle(
        candidate({
          type: 'note',
          title: null,
          occurred: { from: null, to: null, precision: 'life_phase', label: 'enfance' },
        }),
        EMOTIONS,
        'fr',
      ),
    ).toBe('Note');
  });
});
