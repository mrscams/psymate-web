import { groupFixture, sessionFixture } from '../../data/billable.fixtures';
import {
  digits,
  groupDetails,
  missingRateMessage,
  sessionCheckLabel,
  sessionView,
  weekday,
} from './billable-format';

const squash = (text: string) => text.replace(/[\s  ]+/g, ' ');

describe('billable-format (fiche 34)', () => {
  it('date d’une séance : le jour en lettres et la date en chiffres (jour civil, sans glissement)', () => {
    expect(weekday('2026-11-05', 'fr')).toBe('jeu.');
    expect(digits('2026-11-05', 'fr')).toBe('05/11/2026');
    expect(digits('2026-11-05', 'en')).toBe('11/05/2026');
  });

  it('arabe : chiffres latins, sans marques de sens dans la date en chiffres', () => {
    const text = digits('2026-11-05', 'ar');
    expect(text).not.toMatch(/[\u200e\u200f\u061c]/);
    expect(text).toMatch(/^[0-9/]+$/);
  });

  it('ligne : prestation servie (sinon « Séance »), modalité et durée, montant tel quel ou « à fixer »', () => {
    const view = sessionView(sessionFixture({ amount: 5000, rateSource: 'session' }), 'fr');
    expect(view.label).toBe('Séance');
    expect(squash(view.sub)).toBe('visio · 50 min');
    expect(squash(view.amount!)).toBe('50,00 €');
    expect(sessionCheckLabel(view)).toBe('jeu. 05/11/2026, Séance');
    const none = sessionView(
      sessionFixture({ serviceLabel: null, amount: null, modality: null, durationMin: null }),
      'fr',
    );
    expect(none.label).toBe('Séance');
    expect(none.sub).toBe('');
    expect(none.amount).toBeNull();
  });

  it('ligne secondaire d’un groupe : tarif servi, dernière facture (mois, année si autre), brouillons en cours', () => {
    const group = groupFixture({
      rate: 6000,
      lastInvoice: { number: 'F-2026-0144', issueDate: '2026-10-31' },
      openDraftCount: 1,
    });
    expect(groupDetails(group, 'fr', new Date(2026, 10, 22)).map(squash)).toEqual([
      '60,00 € la séance',
      'dernière facture : F-2026-0144, octobre',
      '1 brouillon en cours',
    ]);
    expect(groupDetails(group, 'fr', new Date(2027, 0, 5))[1]).toBe(
      'dernière facture : F-2026-0144, octobre 2026',
    );
    expect(groupDetails(groupFixture({ rate: null, openDraftCount: 2 }), 'fr')).toEqual([
      '2 brouillons en cours',
    ]);
  });

  it('avertissement sans tarif : la prestation servie nommée, sinon « une séance »', () => {
    const named = groupFixture({
      sessions: [sessionFixture({ amount: null, serviceLabel: 'Séance de couple' })],
    });
    expect(missingRateMessage(named)).toBe(
      'Aucun tarif pour ce patient ni pour « Séance de couple »',
    );
    const unnamed = groupFixture({
      sessions: [sessionFixture({ amount: null, serviceLabel: null })],
    });
    expect(missingRateMessage(unnamed)).toBe('Aucun tarif pour ce patient ni pour une séance');
  });
});
