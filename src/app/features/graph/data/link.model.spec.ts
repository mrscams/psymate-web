import { ENTRY_TYPES, EntryType } from '../../../shared/ui';
import { CATALOG, RETIRED_CATALOG } from './link.fixtures';
import {
  LinkEntry,
  linkEntryName,
  LinkTypeCode,
  orient,
  otherEnd,
  plainText,
  toCreateBody,
  typeAvailability,
} from './link.model';

const allowedCodes = (from: EntryType | null, to: EntryType | null): LinkTypeCode[] =>
  typeAvailability(CATALOG, from, to)
    .filter((item) => item.allowed)
    .map((item) => item.type.code);

describe('typeAvailability : filtrage des types par la matrice E5.3', () => {
  // Table de cas écrite à la main depuis E5.3 (docs/E-modele-donnees.md), pas recalculée.
  // Cinq types proposés (G Q85), dans l'ordre du catalogue : « traite » d'abord depuis un médicament,
  // le lien neutre « lié à » (co_occurs) toujours en dernier.
  it.each<[EntryType, EntryType, LinkTypeCode[]]>([
    ['event', 'feeling', ['triggers', 'worsens', 'relieves', 'co_occurs']],
    ['feeling', 'event', ['co_occurs']],
    ['medication', 'feeling', ['treats', 'worsens', 'relieves', 'co_occurs']],
    ['feeling', 'medication', ['co_occurs']],
    ['medication', 'situation', ['treats', 'worsens', 'relieves', 'co_occurs']],
    ['note', 'situation', ['co_occurs']],
    ['note', 'event', ['co_occurs']],
    ['note', 'note', ['co_occurs']],
    // Couples que seuls des types retirés reliaient (part_of) : plus aucun type proposé.
    ['event', 'session', []],
    ['note', 'session', []],
    ['session', 'feeling', ['triggers', 'relieves']],
    ['session', 'session', []],
    ['event', 'situation', ['triggers', 'worsens', 'relieves', 'co_occurs']],
  ])('%s → %s : %j', (from, to, expected) => {
    expect(allowedCodes(from, to)).toEqual(expected);
  });

  it('cible inconnue : seule la source filtre', () => {
    expect(allowedCodes('feeling', null)).toEqual(['co_occurs']);
    expect(allowedCodes('medication', null)).toEqual([
      'treats',
      'worsens',
      'relieves',
      'co_occurs',
    ]);
  });

  it('sens inconnu des deux côtés : tout est permis', () => {
    expect(allowedCodes(null, null)).toHaveLength(5);
  });

  it('les cinq types restent présents, dans l’ordre du catalogue (désactivés, pas masqués)', () => {
    const codes = typeAvailability(CATALOG, 'feeling', 'medication').map((item) => item.type.code);
    expect(codes).toEqual(['triggers', 'treats', 'worsens', 'relieves', 'co_occurs']);
  });

  it('aucun type retiré (caused_by, follows, part_of) n’est proposé, quel que soit le couple', () => {
    const retired = RETIRED_CATALOG.map((type) => type.code);
    expect(retired).toEqual(['caused_by', 'follows', 'part_of']);
    for (const from of ENTRY_TYPES) {
      for (const to of ENTRY_TYPES) {
        const codes = typeAvailability(CATALOG, from, to).map((item) => item.type.code);
        expect(codes.filter((code) => retired.includes(code))).toEqual([]);
      }
    }
  });

  it('raison du refus : source, cible, ou les deux ; « réversible » si l’autre sens est permis', () => {
    const treats = typeAvailability(CATALOG, 'feeling', 'situation').find(
      (item) => item.type.code === 'treats',
    );
    expect(treats?.reason).toEqual({ source: true, target: false, reversible: false });

    const triggers = typeAvailability(CATALOG, 'feeling', 'event').find(
      (item) => item.type.code === 'triggers',
    );
    expect(triggers?.reason).toEqual({ source: true, target: false, reversible: true });

    const relieves = typeAvailability(CATALOG, 'feeling', 'event').find(
      (item) => item.type.code === 'relieves',
    );
    expect(relieves?.reason).toEqual({ source: true, target: true, reversible: true });

    const coOccurs = typeAvailability(CATALOG, 'session', 'feeling').find(
      (item) => item.type.code === 'co_occurs',
    );
    // Symétrique : jamais « possible en inversant ».
    expect(coOccurs?.reason?.reversible).toBe(false);
  });
});

describe('orient, toCreateBody : inversion du sens', () => {
  it('sans inversion l’entrée ouverte est la source ; inversée, la cible le devient', () => {
    expect(orient('ouverte', 'autre', false)).toEqual({ from: 'ouverte', to: 'autre' });
    expect(orient('ouverte', 'autre', true)).toEqual({ from: 'autre', to: 'ouverte' });
  });

  it('inversé → direction incoming, le type reste le code actif ; justification nettoyée', () => {
    expect(
      toCreateBody({ targetId: 't', linkType: 'triggers', reversed: true, rationale: '  ' }),
    ).toEqual({ targetId: 't', linkType: 'triggers', direction: 'incoming' });
    expect(
      toCreateBody({
        targetId: 't',
        linkType: 'worsens',
        reversed: false,
        rationale: ' parce que ',
      }),
    ).toEqual({
      targetId: 't',
      linkType: 'worsens',
      direction: 'outgoing',
      rationale: 'parce que',
    });
  });

  it('otherEnd : l’autre extrémité vue depuis l’entrée', () => {
    expect(otherEnd({ sourceId: 'a', targetId: 'b' }, 'a')).toBe('b');
    expect(otherEnd({ sourceId: 'a', targetId: 'b' }, 'b')).toBe('a');
  });
});

describe('linkEntryName, plainText', () => {
  const entry = (overrides: Partial<LinkEntry>): LinkEntry => ({
    id: 'e-1',
    type: 'note',
    title: null,
    excerpt: null,
    occurredFrom: '2026-10-24T09:00:00Z',
    occurredTo: null,
    precision: 'day',
    ...overrides,
  });

  it('titre, sinon extrait coupé au mot, sinon le titre de repli « Note · 24 oct. »', () => {
    expect(linkEntryName(entry({ title: ' Anxiété ', excerpt: 'x' }), 'fr')).toBe('Anxiété');
    expect(linkEntryName(entry({ excerpt: 'court' }), 'fr')).toBe('court');
    expect(linkEntryName(entry({}), 'fr')).toMatch(/^Note · 24 oct\./);
  });

  it('retire les <mark> et décode les entités, sans interpréter de HTML', () => {
    expect(plainText('<mark>Anxiété</mark> &amp; insomnie &lt;b&gt;')).toBe(
      'Anxiété & insomnie <b>',
    );
    expect(plainText('l&#39;entretien &#x2014; fin')).toBe("l'entretien — fin");
    expect(plainText(null)).toBeNull();
    expect(plainText('   ')).toBeNull();
  });
});
