import { amountInput, formatAmount, formatSignedAmount, parseAmount } from './money';

describe('money (G Q69 : centimes entiers, lecture et affichage seulement)', () => {
  it('parseAmount lit une saisie à deux décimales au plus, en centimes entiers', () => {
    expect(parseAmount('60,00')).toBe(6000);
    expect(parseAmount('60')).toBe(6000);
    expect(parseAmount('60,5')).toBe(6050);
    expect(parseAmount('60.05')).toBe(6005);
    expect(parseAmount(' 1 234,50 ')).toBe(123450);
    expect(parseAmount('1\u202f234,50')).toBe(123450);
    expect(parseAmount('0,1')).toBe(10);
    // Pas d'erreur d'arrondi d'un nombre à virgule flottante (0,29 × 100 = 28,999…).
    expect(parseAmount('0,29')).toBe(29);
    expect(parseAmount('-15,00')).toBe(-1500);
  });

  it('parseAmount refuse une saisie vide ou illisible', () => {
    for (const input of ['', ' ', '60,001', '6O', '60,', ',5', '60,00 €', '1.234,50', '--5']) {
      expect(parseAmount(input), input).toBeNull();
    }
  });

  it('formatAmount affiche des centimes avec la devise, par la locale de formatage', () => {
    expect(formatAmount(6000, 'fr')).toBe('60,00\u00a0€');
    expect(formatAmount(123450, 'fr')).toBe('1\u202f234,50\u00a0€');
    expect(formatAmount(6000, 'en')).toBe('€60.00');
    // Arabe : chiffres latins (locale de formatage de core/i18n, G Q73), jamais arabo-indiens.
    expect(formatAmount(6000, 'ar')).toMatch(/60[.,٫]00/);
    expect(formatAmount(6000, 'ar')).not.toMatch(/[٠-٩]/);
  });

  it('formatSignedAmount écrit le signe d’un montant négatif (avoir), sans rien calculer', () => {
    expect(formatSignedAmount(6000, 'fr')).toBe('60,00 €');
    expect(formatSignedAmount(-6000, 'fr')).toBe('− 60,00 €');
    expect(formatSignedAmount(-6000, 'en')).toBe('− €60.00');
    expect(formatSignedAmount(0, 'fr')).toBe('0,00 €');
  });

  it('amountInput rend une valeur de champ relue par parseAmount', () => {
    expect(amountInput(6000, 'fr')).toBe('60,00');
    expect(amountInput(8050, 'en')).toBe('80.50');
    expect(amountInput(123450, 'fr')).toBe('1234,50');
    expect(parseAmount(amountInput(123450, 'fr'))).toBe(123450);
  });
});
