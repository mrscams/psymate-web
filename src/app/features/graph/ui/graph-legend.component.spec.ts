import { LOCALE_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { CATALOG, RETIRED_CATALOG } from '../data/link.fixtures';
import { LinkTypeOption } from '../data/link.model';
import { GraphLegendComponent } from './graph-legend.component';

const text = (el: Element | null | undefined) =>
  (el?.textContent ?? '').replace(/\s+/g, ' ').trim();

function render(linkTypes: readonly LinkTypeOption[], locale = 'fr') {
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({ matches: false })),
  );
  TestBed.configureTestingModule({ providers: [{ provide: LOCALE_ID, useValue: locale }] });
  const fixture = TestBed.createComponent(GraphLegendComponent);
  fixture.componentRef.setInput('linkTypes', linkTypes);
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const lines = () => [...el.querySelectorAll('ul:nth-of-type(2) li')];
  return { el, fixture, lines };
}

describe('GraphLegendComponent (fiche 04, G Q85)', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('cinq types proposés : un trait par type, dans l’ordre du catalogue, « lié à » en dernier', () => {
    const { lines } = render(CATALOG);
    expect(lines().map(text)).toEqual([
      'trait plein : déclenche',
      'trait double : traite',
      'tirets longs : aggrave',
      'tirets courts : soulage',
      'pointillé sans flèche : lié à',
    ]);
    // Aucun libellé de type retiré quand le graphe n'en contient pas.
    expect(text(lines()[0].parentElement)).not.toMatch(/causé|fait suite|fait partie/);
  });

  it('échantillons dessinés comme sur le canevas : plein, double, tirets, pointillé', () => {
    const { lines } = render(CATALOG);
    const drawing = lines().map((line) => {
      const paths = [...line.querySelectorAll('svg path')];
      return paths.map((path) =>
        [path.getAttribute('stroke-width'), path.getAttribute('stroke-dasharray')].join('|'),
      );
    });
    expect(drawing).toEqual([['1.5|'], ['1|'], ['1.5|9 5'], ['1.5|4 4'], ['1.5|1.5 3']]);
    // Trait double : deux lignes parallèles dans un seul tracé.
    expect(lines()[1].querySelector('path')?.getAttribute('d')).toBe('M0 2.5h28M0 5.5h28');
    // L'échantillon est décoratif : le nom du trait est lu à sa place.
    expect(lines()[0].querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
    expect(text(lines()[0].querySelector('.sr-only'))).toBe('trait plein :');
  });

  it.each([
    [
      'caused_by',
      [
        'trait plein : déclenche, est causé par',
        'trait double : traite',
        'tirets longs : aggrave',
        'tirets courts : soulage',
        'pointillé sans flèche : lié à',
      ],
    ],
    [
      'follows',
      [
        'trait plein : déclenche',
        'trait double : traite',
        'tirets longs : aggrave',
        'tirets courts : soulage',
        'pointillé sans flèche : lié à',
        'trait fin : fait suite à',
      ],
    ],
    [
      'part_of',
      [
        'trait plein : déclenche',
        'trait double : traite',
        'tirets longs : aggrave',
        'tirets courts : soulage',
        'pointillé sans flèche : lié à',
        'trait fin : fait partie de',
      ],
    ],
  ] as const)(
    'lien ancien %s présent : son libellé rejoint son trait d’origine',
    (code, expected) => {
      const retired = RETIRED_CATALOG.filter((type) => type.code === code);
      const { lines } = render([...CATALOG, ...retired]);
      expect(lines().map(text)).toEqual(expected);
    },
  );

  it('les trois types retirés présents : « trait fin » partagé, une seule ligne par trait', () => {
    const { lines } = render([...CATALOG, ...RETIRED_CATALOG]);
    expect(lines().map(text)).toEqual([
      'trait plein : déclenche, est causé par',
      'trait double : traite',
      'tirets longs : aggrave',
      'tirets courts : soulage',
      'pointillé sans flèche : lié à',
      'trait fin : fait suite à, fait partie de',
    ]);
    const thin = lines()[5].querySelector('path')!;
    expect(thin.getAttribute('stroke-width')).toBe('1');
    expect(thin.getAttribute('stroke-dasharray')).toBeNull();
  });

  it('catalogue pas encore lu : les formes seulement, aucune ligne de trait', () => {
    const { el, lines } = render([]);
    expect(lines()).toHaveLength(0);
    expect(el.querySelectorAll('ul:nth-of-type(1) li').length).toBeGreaterThan(0);
  });

  it('/ar/ : plusieurs types sur un trait sont listés à l’arabe, sans virgule latine', () => {
    const { lines } = render([...CATALOG, ...RETIRED_CATALOG], 'ar');
    const solid = text(lines()[0]);
    expect(solid).toContain('déclenche');
    expect(solid).toContain('est causé par');
    expect(solid).not.toContain(', ');
  });

  it('mise à jour : un type retiré arrive avec un graphe relu, la légende suit', () => {
    const { fixture, lines } = render(CATALOG);
    expect(lines()).toHaveLength(5);
    fixture.componentRef.setInput('linkTypes', [...CATALOG, RETIRED_CATALOG[2]]);
    fixture.detectChanges();
    expect(text(lines()[5])).toBe('trait fin : fait partie de');
  });
});
