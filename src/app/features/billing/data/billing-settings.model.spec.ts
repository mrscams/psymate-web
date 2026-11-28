import { settingsFixture } from './billing-settings.fixtures';
import {
  formatDuration,
  formatRate,
  numberSuffix,
  orderModes,
  parseRate,
  toFormValue,
  toInput,
  vatMention,
  VAT_MENTIONS_FR,
} from './billing-settings.model';

describe('billing-settings.model', () => {
  it('toInput : tous les blocs, numbering compris, sans aucun champ en lecture seule du GET', () => {
    const input = toInput(toFormValue(settingsFixture(), 'fr'));
    expect(Object.keys(input).sort()).toEqual(
      [
        'addressLines',
        'displayEmail',
        'displayPhone',
        'emailTemplates',
        'footerNote',
        'numbering',
        'payment',
        'siret',
        'vat',
      ].sort(),
    );
    expect(input.numbering).toEqual({ invoicePrefix: 'F', creditNotePrefix: 'AV' });
    expect(input.vat).toEqual({ regime: 'health_exempt' });
    expect(input.payment).toEqual({
      dueTerm: 'on_receipt',
      chequePayee: 'Claire Moreau',
      acceptedModes: ['transfer', 'cheque', 'cash'],
      showBankDetails: true,
    });
    const json = JSON.stringify(input);
    for (const readOnly of [
      'identity',
      'mention',
      'nextInvoiceNumber',
      'locked',
      'ibanLast4',
      'missing',
    ]) {
      expect(json).not.toContain(readOnly);
    }
    // Textes vides : absents (effacés par le serveur).
    expect('siret' in JSON.parse(json)).toBe(false);
    expect('footerNote' in JSON.parse(json)).toBe(false);
  });

  it('toInput : taux en points de base et numéro de TVA en régime assujetti seulement', () => {
    const value = toFormValue(settingsFixture(), 'fr');
    value.vat = { regime: 'liable', rateBp: '5,5', vatNumber: ' FR00123456789 ' };
    expect(toInput(value).vat).toEqual({
      regime: 'liable',
      rateBp: 550,
      vatNumber: 'FR00123456789',
    });
    value.vat = { regime: 'liable', rateBp: '', vatNumber: '' };
    expect(toInput(value).vat).toEqual({ regime: 'liable' });
    value.vat = { regime: 'franchise', rateBp: '20', vatNumber: 'FR00' };
    expect(toInput(value).vat).toEqual({ regime: 'franchise' });
  });

  it('toFormValue : taux en pourcentage, chaînes vides à la place de null', () => {
    const value = toFormValue(
      settingsFixture({ vat: { regime: 'liable', rateBp: 2000, vatNumber: 'FR1', mention: null } }),
      'fr',
    );
    expect(value.vat).toEqual({ regime: 'liable', rateBp: '20', vatNumber: 'FR1' });
    expect(value.siret).toBe('');
    expect(value.footerNote).toBe('');
  });

  it('les modes que l’écran ne propose pas (other) sont gardés ; ordre canonique', () => {
    expect(orderModes(['card', 'other', 'transfer'])).toEqual(['transfer', 'card', 'other']);
  });

  it('parseRate, formatRate : pourcentage ↔ points de base', () => {
    expect(parseRate('20')).toBe(2000);
    expect(parseRate('5,5')).toBe(550);
    expect(parseRate('')).toBeNull();
    expect(parseRate('vingt')).toBeNull();
    expect(formatRate(2000, 'fr')).toBe('20');
    expect(formatRate(550, 'fr')).toBe('5,5');
    expect(formatRate(550, 'en')).toBe('5.5');
  });

  it('numberSuffix : partie fixe du numéro lue dans le prochain numéro', () => {
    expect(numberSuffix('F', 'F-2026-0148')).toBe('-2026-');
    expect(numberSuffix('AV', 'AV-2026-0003')).toBe('-2026-');
    expect(numberSuffix('F', null, new Date('2027-03-01'))).toBe('-2027-');
  });

  it('vatMention : celle de l’API pour le régime enregistré, le texte connu sinon, null en assujetti', () => {
    const saved = {
      regime: 'franchise' as const,
      rateBp: null,
      vatNumber: null,
      mention: 'Texte API',
    };
    expect(vatMention('franchise', saved)).toBe('Texte API');
    expect(vatMention('health_exempt', saved)).toBe(VAT_MENTIONS_FR.health_exempt);
    expect(vatMention('liable', saved)).toBeNull();
  });

  it('formatDuration : « 75 min »', () => {
    expect(formatDuration(75, 'fr').replace(/ /g, ' ')).toBe('75 min');
    expect(formatDuration(50, 'ar')).not.toMatch(/[٠-٩]/);
  });
});
