import {
  barWidths,
  changeScope,
  displayedAmount,
  exportMaxTo,
  hasOtherMode,
  parseJournalFilters,
  parsePeriod,
  periodParam,
  periodRange,
  shiftPeriod,
  toPaymentQuery,
} from './payments.model';
import { totalsFixture } from './payments.fixtures';

const TODAY = new Date(2026, 10, 29); // 29 novembre 2026
const params = (values: Record<string, string>) => ({
  get: (name: string) => values[name] ?? null,
});

describe('payments.model (fiche 37)', () => {
  it('?periode= absent ou illisible : le mois courant ; AAAA-MM, AAAA-Tn, AAAA lus tels quels', () => {
    expect(parsePeriod(null, TODAY)).toEqual({ scope: 'month', year: 2026, index: 11 });
    expect(parsePeriod('2026-13', TODAY)).toEqual({ scope: 'month', year: 2026, index: 11 });
    expect(parsePeriod('2026-08', TODAY)).toEqual({ scope: 'month', year: 2026, index: 8 });
    expect(parsePeriod('2026-T4', TODAY)).toEqual({ scope: 'quarter', year: 2026, index: 4 });
    expect(parsePeriod('2025', TODAY)).toEqual({ scope: 'year', year: 2025, index: 1 });
    for (const value of ['2026-08', '2026-T4', '2025']) {
      expect(periodParam(parsePeriod(value, TODAY))).toBe(value);
    }
  });

  it('la période devient from et to (premier et dernier jour), le mode passe tel quel', () => {
    expect(periodRange(parsePeriod('2026-11', TODAY))).toEqual({
      from: '2026-11-01',
      to: '2026-11-30',
    });
    expect(periodRange(parsePeriod('2028-02', TODAY))).toEqual({
      from: '2028-02-01',
      to: '2028-02-29',
    });
    expect(periodRange(parsePeriod('2026-T4', TODAY))).toEqual({
      from: '2026-10-01',
      to: '2026-12-31',
    });
    expect(periodRange(parsePeriod('2026', TODAY))).toEqual({
      from: '2026-01-01',
      to: '2026-12-31',
    });
    const filters = parseJournalFilters(params({ periode: '2026-T4', mode: 'cheque' }), TODAY);
    expect(toPaymentQuery(filters)).toEqual({
      from: '2026-10-01',
      to: '2026-12-31',
      mode: 'cheque',
    });
    // Mode inconnu : tous les modes (aucun paramètre envoyé).
    const unknown = parseJournalFilters(params({ mode: 'bitcoin' }), TODAY);
    expect(unknown.mode).toBeNull();
    expect(toPaymentQuery(unknown)).toEqual({ from: '2026-11-01', to: '2026-11-30' });
  });

  it('précédent et suivant passent d’un mois, d’un trimestre ou d’une année à l’autre', () => {
    expect(periodParam(shiftPeriod(parsePeriod('2026-01', TODAY), -1))).toBe('2025-12');
    expect(periodParam(shiftPeriod(parsePeriod('2026-12', TODAY), 1))).toBe('2027-01');
    expect(periodParam(shiftPeriod(parsePeriod('2026-T1', TODAY), -1))).toBe('2025-T4');
    expect(periodParam(shiftPeriod(parsePeriod('2026-T4', TODAY), 1))).toBe('2027-T1');
    expect(periodParam(shiftPeriod(parsePeriod('2026', TODAY), -1))).toBe('2025');
  });

  it('Trimestre puis Année contiennent le mois ; revenir au mois prend aujourd’hui s’il y tombe, sinon le premier mois', () => {
    const november = parsePeriod('2026-11', TODAY);
    const quarter = changeScope(november, 'quarter', TODAY);
    expect(periodParam(quarter)).toBe('2026-T4');
    const year = changeScope(quarter, 'year', TODAY);
    expect(periodParam(year)).toBe('2026');
    expect(periodParam(changeScope(year, 'month', TODAY))).toBe('2026-11');
    expect(periodParam(changeScope(parsePeriod('2025', TODAY), 'month', TODAY))).toBe('2025-01');
    expect(periodParam(changeScope(parsePeriod('2025', TODAY), 'quarter', TODAY))).toBe('2025-T1');
  });

  it('un remboursement s’affiche négatif ; la ligne garde le montant positif de l’API', () => {
    expect(displayedAmount({ kind: 'refund', amount: 6000 })).toBe(-6000);
    expect(displayedAmount({ kind: 'payment', amount: 6000 })).toBe(6000);
  });

  it('barres proportionnelles au mode le plus élevé ; nul ou négatif : pas de barre ; positif : 1 % au moins', () => {
    expect(barWidths(totalsFixture().byMode)).toEqual([100, 61, 39, 17]);
    expect(
      barWidths([
        { mode: 'transfer', amount: 1104000 },
        { mode: 'other', amount: 12000 },
        { mode: 'cash', amount: 0 },
        { mode: 'card', amount: -6000 },
      ]),
    ).toEqual([100, 1, 0, 0]);
    expect(barWidths([])).toEqual([]);
  });

  it('« Autre » existe sur la période si totals.byMode le porte', () => {
    expect(hasOtherMode(totalsFixture())).toBe(false);
    expect(hasOtherMode(totalsFixture({ byMode: [{ mode: 'other', amount: 12000 }] }))).toBe(true);
  });

  it('export : un an au plus (du 1er janvier au 31 décembre permis ; un 29 février comme le serveur)', () => {
    expect(exportMaxTo('2026-01-01')).toBe('2026-12-31');
    expect(exportMaxTo('2026-11-01')).toBe('2027-10-31');
    expect(exportMaxTo('2028-02-29')).toBe('2029-02-27');
    expect(exportMaxTo('illisible')).toBeNull();
  });
});
