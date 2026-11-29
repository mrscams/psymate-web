import {
  amountInput,
  billingChanges,
  EMPTY_BILLING_PROFILE,
  formatAmount,
  parseEuros,
  toBillingFormValue,
  toBillingRequest,
} from './patient-billing.model';

const squash = (text: string) => text.replace(/[\s  ]+/g, ' ');

describe('patient-billing.model (M15-21)', () => {
  it.each([
    ['60', 6000],
    ['60,00', 6000],
    ['60.5', 6050],
    ['1 234,50', 123450],
    ['0', 0],
  ])('parseEuros(%s) → %i centimes', (input, cents) => {
    expect(parseEuros(input)).toBe(cents);
  });

  it.each(['', '-60', '60,005', 'abc', '60,0,0', '60 €'])('parseEuros(%s) → null', (input) => {
    expect(parseEuros(input)).toBeNull();
  });

  it('montants : formatés par la locale de formatage, saisie à deux décimales', () => {
    expect(squash(formatAmount(6000, 'fr'))).toBe('60,00 €');
    expect(formatAmount(6000, 'en')).toBe('€60.00');
    // Arabe : chiffres latins (Q73).
    expect(formatAmount(6000, 'ar')).toMatch(/60[.,]00/);
    expect(amountInput(7550, 'fr')).toBe('75,50');
    expect(amountInput(123450, 'fr')).toBe('1234,50');
  });

  it('profil lu → formulaire → corps du PUT : quatre champs, vides en null, tarif en centimes', () => {
    const value = toBillingFormValue(
      { rate: 6000, addressLines: '1 rue A', thirdPartyName: null, thirdPartyAddress: null },
      'fr',
    );
    expect(value).toEqual({
      rate: '60,00',
      addressLines: '1 rue A',
      thirdPartyName: '',
      thirdPartyAddress: '',
    });
    expect(toBillingRequest({ ...value, rate: '70', thirdPartyName: '  CE  ' })).toEqual({
      rate: 7000,
      addressLines: '1 rue A',
      thirdPartyName: 'CE',
      thirdPartyAddress: null,
    });
    expect(toBillingRequest({ ...value, rate: ' ', addressLines: '' })).toEqual(
      EMPTY_BILLING_PROFILE,
    );
  });

  it('billingChanges : compte les champs qui diffèrent du profil lu (60 = 60,00)', () => {
    const profile = {
      rate: 6000,
      addressLines: '1 rue A',
      thirdPartyName: null,
      thirdPartyAddress: null,
    };
    const value = toBillingFormValue(profile, 'fr');
    expect(billingChanges(profile, value)).toBe(0);
    expect(billingChanges(profile, { ...value, rate: '60' })).toBe(0);
    expect(billingChanges(profile, { ...value, rate: '65', thirdPartyName: 'CE' })).toBe(2);
  });
});
