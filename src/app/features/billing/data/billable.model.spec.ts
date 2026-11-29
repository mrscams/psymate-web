import { groupFixture, listFixture, SAMIR, sessionFixture } from './billable.fixtures';
import {
  allSelectableIds,
  byDate,
  checkState,
  groupOf,
  isSelectable,
  lacksRate,
  localDay,
  parseUntil,
  parseView,
  pruneSelection,
  selectionSummary,
} from './billable.model';

describe('billable.model (fiche 34)', () => {
  it('?vue= : date, sinon par patient', () => {
    expect(parseView('date')).toBe('date');
    expect(parseView('patient')).toBe('patient');
    expect(parseView(null)).toBe('patient');
    expect(parseView('autre')).toBe('patient');
  });

  it('?jusqu= : une date réelle AAAA-MM-JJ, sinon null (aujourd’hui)', () => {
    expect(parseUntil('2026-11-22')).toBe('2026-11-22');
    expect(parseUntil('2026-02-30')).toBeNull();
    expect(parseUntil('22/11/2026')).toBeNull();
    expect(parseUntil(null)).toBeNull();
    expect(localDay(new Date(2026, 10, 5))).toBe('2026-11-05');
  });

  it('une séance se coche avec un tarif servi et un patient non archivé', () => {
    const list = listFixture();
    const [helene, , camille] = list.groups;
    expect(isSelectable(helene, helene.sessions[0])).toBe(true);
    expect(isSelectable(camille, camille.sessions[0])).toBe(false);
    expect(lacksRate(camille)).toBe(true);
    expect(lacksRate(helene)).toBe(false);
    const archived = groupFixture({ patient: SAMIR });
    expect(isSelectable(archived, archived.sessions[0])).toBe(false);
    expect(allSelectableIds(list.groups)).toEqual(['h-1', 'h-2', 'l-1', 'l-2', 'l-3']);
  });

  it('checkState : vide, mixte, cochée', () => {
    expect(checkState(['a', 'b'], new Set())).toBe('none');
    expect(checkState(['a', 'b'], new Set(['a']))).toBe('some');
    expect(checkState(['a', 'b'], new Set(['a', 'b', 'z']))).toBe('all');
  });

  it('selectionSummary : un brouillon par patient dans l’ordre des groupes, des comptes, aucun montant', () => {
    const summary = selectionSummary(listFixture().groups, new Set(['l-2', 'h-1', 'h-2', 'c-1']));
    expect(summary.sessionCount).toBe(3);
    expect(summary.patients.map((p) => [p.patient.displayName, p.sessionCount])).toEqual([
      ['Hélène R.', 2],
      ['Léa M.', 1],
    ]);
    // La séance sans tarif n'entre pas, même si elle est dans l'ensemble.
    expect(summary.ids).toEqual(['h-1', 'h-2', 'l-2']);
    expect(Object.keys(summary)).not.toContain('total');
  });

  it('pruneSelection : après relecture, seules les séances encore cochables restent', () => {
    const groups = listFixture().groups.slice(1);
    expect([...pruneSelection(groups, new Set(['h-1', 'l-1', 'c-1']))]).toEqual(['l-1']);
  });

  it('byDate : par date, tri stable (deux séances du même jour gardent l’ordre de l’API)', () => {
    const groups = [
      groupFixture({
        sessions: [
          sessionFixture({ sessionEntryId: 'a', occurredOn: '2026-11-09' }),
          sessionFixture({ sessionEntryId: 'b', occurredOn: '2026-11-12' }),
        ],
      }),
      groupFixture({
        patient: { id: 'p2', displayName: 'Zoé', archived: false },
        sessions: [
          sessionFixture({ sessionEntryId: 'c', occurredOn: '2026-11-02' }),
          sessionFixture({ sessionEntryId: 'd', occurredOn: '2026-11-09' }),
        ],
      }),
    ];
    expect(byDate(groups).map((row) => row.session.sessionEntryId)).toEqual(['c', 'a', 'd', 'b']);
    expect(byDate(groups)[0].group.patient.displayName).toBe('Zoé');
  });

  it('groupOf : le groupe d’une séance (422 RATE_REQUIRED)', () => {
    const groups = listFixture().groups;
    expect(groupOf(groups, 'l-3')?.patient.displayName).toBe('Léa M.');
    expect(groupOf(groups, 'inconnue')).toBeNull();
  });
});
