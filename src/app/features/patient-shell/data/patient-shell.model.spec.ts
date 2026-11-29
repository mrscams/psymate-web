import {
  closeDefaultMode,
  closeOfferedModes,
  elapsedMinutes,
  inGrace,
  isBillableSession,
  overtimeMinutes,
  parisToday,
  proposedDuration,
} from './patient-shell.model';
import { closedSession, intakeSession, openSession } from './patient-shell.fixtures';

// Calculs purs de l'onglet Séance et du panneau de clôture (UX-S3, proposition 04b).

const start = '2026-11-12T08:08:00Z';
const at = (minutes: number) => new Date(Date.parse(start) + minutes * 60_000);

describe('elapsedMinutes / overtimeMinutes', () => {
  it('minutes entières écoulées, jamais négatives ; dépassement au-delà de la durée prévue', () => {
    expect(elapsedMinutes(start, at(12.9))).toBe(12);
    expect(elapsedMinutes(start, at(-5))).toBe(0);
    expect(elapsedMinutes('pas une date', at(10))).toBe(0);
    expect(overtimeMinutes(48, 50)).toBe(0);
    expect(overtimeMinutes(50, 50)).toBe(0);
    expect(overtimeMinutes(58, 50)).toBe(8);
  });
});

describe('proposedDuration', () => {
  it('le temps écoulé arrondi à 5 min, au moins 1', () => {
    expect(proposedDuration(48, 50, 180)).toBe(50);
    expect(proposedDuration(47, 50, 180)).toBe(45);
    expect(proposedDuration(1, 50, 180)).toBe(1);
    expect(proposedDuration(0, 50, 180)).toBe(1);
    expect(proposedDuration(2, 50, 180)).toBe(1);
    expect(proposedDuration(3, 50, 180)).toBe(5);
  });

  it('passé le seuil « non clôturée » (3 h) : la durée prévue, bornée par le contrat', () => {
    expect(proposedDuration(181, 50, 180)).toBe(50);
    expect(proposedDuration(180, 50, 180)).toBe(180);
    expect(proposedDuration(700, 50, 180)).toBe(50);
    expect(proposedDuration(700, 900, 180)).toBe(600);
  });
});

describe('inGrace', () => {
  it('moins de 75 min après l’enregistrement : « modifier » ; après : « corriger »', () => {
    expect(inGrace(start, at(74))).toBe(true);
    expect(inGrace(start, at(75))).toBe(false);
    expect(inGrace(null, at(1))).toBe(false);
    expect(inGrace('n/a', at(1))).toBe(false);
  });
});

describe('facturation à la clôture (M15-22)', () => {
  it('modes proposés : ceux des réglages plus « Autre », dans l’ordre de la maquette ; inconnus ignorés', () => {
    expect(closeOfferedModes(['transfer', 'cheque', 'cash'])).toEqual([
      'cash',
      'cheque',
      'transfer',
      'other',
    ]);
    expect(closeOfferedModes([])).toEqual(['other']);
    expect(closeOfferedModes(['card', 'bitcoin'])).toEqual(['card', 'other']);
  });

  it('mode choisi d’emblée : Espèces s’il est accepté (maquette 06), sinon le premier accepté, sinon « Autre »', () => {
    expect(closeDefaultMode(['cash', 'cheque', 'transfer', 'other'])).toBe('cash');
    expect(closeDefaultMode(['cheque', 'transfer', 'other'])).toBe('cheque');
    expect(closeDefaultMode(['card', 'other'])).toBe('card');
    expect(closeDefaultMode(['other'])).toBe('other');
  });

  it('seule une séance ordinaire se facture : ni l’accueil ni un contact', () => {
    expect(isBillableSession(openSession())).toBe(true);
    expect(isBillableSession(closedSession())).toBe(true);
    expect(isBillableSession(intakeSession())).toBe(false);
    expect(isBillableSession(openSession({ kind: 'contact' }))).toBe(false);
    expect(isBillableSession(null)).toBe(false);
  });

  it('jour de Paris : le 30 dès minuit à Paris, quelle que soit l’heure UTC', () => {
    expect(parisToday(new Date('2026-11-29T22:59:00Z'))).toBe('2026-11-29');
    expect(parisToday(new Date('2026-11-29T23:01:00Z'))).toBe('2026-11-30');
    expect(parisToday(new Date('2026-07-01T21:30:00Z'))).toBe('2026-07-01');
    expect(parisToday(new Date('2026-07-01T22:30:00Z'))).toBe('2026-07-02');
  });
});
