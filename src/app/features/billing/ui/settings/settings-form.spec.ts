import { settingsFixture } from '../../data/billing-settings.fixtures';
import { toFormValue } from '../../data/billing-settings.model';
import { changedFields, joinLabels, previewOf, siretShape } from './settings-form';

describe('settings-form', () => {
  const base = () => toFormValue(settingsFixture(), 'fr');

  it('changedFields : libellés dans l’ordre de la page ; une rubrique TVA ou Numérotation compte une fois', () => {
    const after = base();
    after.siret = '73282932000074';
    after.vat = { regime: 'liable', rateBp: '20', vatNumber: 'FR1' };
    after.numbering.invoicePrefix = 'FA';
    after.payment.acceptedModes = ['cash', 'cheque', 'transfer'];
    expect(changedFields(base(), after)).toEqual(['N° SIRET', 'TVA', 'Numérotation']);
    after.payment.acceptedModes = ['cash'];
    after.emailTemplates.reminder.body = 'Autre';
    expect(changedFields(base(), after)).toEqual([
      'N° SIRET',
      'TVA',
      'Numérotation',
      'Modes de paiement acceptés',
      "Relance d'une facture en retard",
    ]);
    expect(changedFields(base(), base())).toEqual([]);
  });

  it('joinLabels : liste à la façon de la locale', () => {
    expect(joinLabels(['N° SIRET', 'TVA'], 'fr')).toBe('N° SIRET et TVA');
  });

  it('siretShape : 14 chiffres (espaces admis) ; vide permis', () => {
    expect(siretShape({ value: '' })).toBeNull();
    expect(siretShape({ value: '732 829 320 00074' })).toBeNull();
    expect(siretShape({ value: '7328293200007' })).toEqual({ pattern: true });
    expect(siretShape({ value: '7328293200007A' })).toEqual({ pattern: true });
  });

  it('previewOf : la saisie, la mention de l’API pour le régime enregistré', () => {
    const settings = settingsFixture();
    const value = base();
    value.siret = '123';
    expect(previewOf(settings, value)).toMatchObject({
      name: 'Claire Moreau',
      siret: '123',
      mention: settings.vat.mention,
      invoicePrefix: 'F',
      numberSuffix: '-2026-',
    });
    value.vat.regime = 'franchise';
    expect(previewOf(settings, value).mention).toBe(
      'TVA non applicable, article 293 B du Code général des impôts',
    );
  });
});
