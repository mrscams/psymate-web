import { sessionLine } from './invoice-draft.fixtures';
import {
  isDiscount,
  LineFormValue,
  lineFromForm,
  parseLinePrice,
  parseQuantity,
  priceProblem,
  sessionLineLabel,
  toLineInput,
} from './invoice-draft.model';

const free = (overrides: Partial<LineFormValue> = {}): LineFormValue => ({
  sessionEntryId: null,
  serviceId: null,
  discount: false,
  occurredOn: '',
  label: 'Bilan',
  quantity: '1',
  unitPrice: '60,00',
  ...overrides,
});

describe('invoice-draft.model (fiche 35)', () => {
  it('désignation d’une ligne de séance, comme le serveur l’écrit (en français)', () => {
    expect(sessionLineLabel('2026-11-12', 'Séance de psychothérapie')).toBe(
      'Séance de psychothérapie du 12/11/2026',
    );
    expect(sessionLineLabel('2026-10-29', null)).toBe('Séance du 29/10/2026');
  });

  it('prix saisi : centimes entiers, signe moins typographique, remise toujours négative', () => {
    expect(parseLinePrice('60,00', false)).toBe(6000);
    expect(parseLinePrice('− 10,00', false)).toBe(-1000);
    expect(parseLinePrice('10', true)).toBe(-1000);
    expect(parseLinePrice('-10', true)).toBe(-1000);
    expect(parseLinePrice('dix', false)).toBeNull();
    expect(parseQuantity('2')).toBe(2);
    expect(parseQuantity('0')).toBeNull();
    expect(parseQuantity('1000')).toBeNull();
    expect(parseQuantity('1,5')).toBeNull();
  });

  it('forme d’un prix : nul refusé ; négatif refusé sur une ligne de séance ou de prestation, permis sur une ligne libre', () => {
    expect(priceProblem(free({ unitPrice: '0' }))).toBe('positive');
    expect(priceProblem(free({ unitPrice: '-10', sessionEntryId: 'e1' }))).toBe('positive');
    expect(priceProblem(free({ unitPrice: '-10', serviceId: 's1' }))).toBe('positive');
    expect(priceProblem(free({ unitPrice: '-10' }))).toBeNull();
    expect(priceProblem(free({ unitPrice: '' }))).toBe('format');
    expect(priceProblem(free({ unitPrice: '200000,00' }))).toBe('format');
  });

  it('ligne envoyée : sans id, position, montant ni « credited » ; rien si la forme est mauvaise', () => {
    expect(lineFromForm(free({ occurredOn: '2026-11-02', quantity: '2' }))).toEqual({
      label: 'Bilan',
      quantity: 2,
      unitPrice: 6000,
      occurredOn: '2026-11-02',
    });
    expect(lineFromForm(free({ label: '  ' }))).toBeNull();
    expect(lineFromForm(free({ quantity: '0' }))).toBeNull();
    const served = sessionLine(1, '2026-11-12');
    expect(toLineInput(served)).toEqual({
      label: served.label,
      quantity: 1,
      unitPrice: 6000,
      sessionEntryId: 'e1',
      serviceId: 's1',
      occurredOn: '2026-11-12',
    });
  });

  it('remise : ligne libre à prix négatif (le contrat n’a pas d’autre marque)', () => {
    expect(isDiscount({ unitPrice: -1000, sessionEntryId: null, serviceId: null })).toBe(true);
    expect(isDiscount({ unitPrice: -1000, sessionEntryId: 'e1', serviceId: null })).toBe(false);
    expect(isDiscount({ unitPrice: 1000, sessionEntryId: null, serviceId: null })).toBe(false);
  });
});
