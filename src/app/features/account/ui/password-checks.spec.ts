import { passesCommonAndPersonalRule } from './password-checks';

describe('passesCommonAndPersonalRule', () => {
  it('avant 12 caractères : non évaluée', () => {
    expect(passesCommonAndPersonalRule('', [])).toBe(false);
    expect(passesCommonAndPersonalRule('Onze-Signes', [])).toBe(false);
    expect(passesCommonAndPersonalRule('Douze-Signes', [])).toBe(true);
  });

  it('mot de passe courant de 12 caractères ou plus : refusé, casse ignorée', () => {
    expect(passesCommonAndPersonalRule('motdepasse1234', [])).toBe(false);
    expect(passesCommonAndPersonalRule('PasswordPassword', [])).toBe(false);
    // Un mot de passe courant suivi d'autre chose n'est plus celui de la liste (comme l'API).
    expect(passesCommonAndPersonalRule('motdepasse1234-et-la-suite', [])).toBe(true);
  });

  it('e-mail entier ou partie avant l’arobase : refusé, casse et espaces ignorés', () => {
    const personal = ['  Admin@PsyMate.test '];
    expect(passesCommonAndPersonalRule('Mon-ADMIN-secret-2026', personal)).toBe(false);
    expect(passesCommonAndPersonalRule('x-admin@psymate.test-x', personal)).toBe(false);
    expect(passesCommonAndPersonalRule('Fil-Rouge-Calme-2026', personal)).toBe(true);
  });

  it('prénom et nom : refusés à partir de 4 caractères, ignorés en dessous', () => {
    expect(passesCommonAndPersonalRule('Le-Martin-Pecheur-26', ['Camille', 'Martin'])).toBe(false);
    expect(passesCommonAndPersonalRule('Le-Roy-Du-Fil-2026', ['Léa', 'Roy'])).toBe(true);
    expect(passesCommonAndPersonalRule('Fil-Rouge-Calme-2026', ['', '   '])).toBe(true);
  });
});
