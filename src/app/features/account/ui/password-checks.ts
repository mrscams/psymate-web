import { PASSWORD_MIN_LENGTH } from '../../../shared/forms';

/**
 * Vérification, dans le navigateur, de la troisième règle du mot de passe : « pas un mot de passe
 * courant, ni votre nom ni votre e-mail » (G Q83). C'est une avance sur la réponse du serveur, pour
 * cocher la règle au fil de la saisie : le serveur reste juge, et son 422 PASSWORD_POLICY l'emporte.
 *
 * Copie de `PasswordPolicy` de psymate-api (com.psymate.identity.auth.model), réduite à ce qui peut
 * concerner un mot de passe de 12 caractères ou plus : sur les 10 000 mots de passe courants de
 * l'API (security/common-passwords.txt), dix seulement ont cette longueur, plus ses huit variantes
 * francophones. Si l'API allonge sa liste, cette copie est à compléter ; d'ici là, un mot de passe
 * que seule l'API connaît est coché ici puis refusé à l'envoi, avec son message.
 */
const COMMON_LONG_PASSWORDS: ReadonlySet<string> = new Set([
  'masterbating',
  'unbelievable',
  'businessbabe',
  'contortionist',
  'masterbaiting',
  'masturbation',
  'pornographic',
  'scandinavian',
  'films+pic+galeries',
  'motherfucker',
  'password2026!',
  'password1234!',
  'motdepasse123',
  'motdepasse1234',
  'azertyuiop123',
  '123456789012',
  'qwertyuiop12',
  'passwordpassword',
]);

/** Longueur minimale d'une donnée personnelle pour qu'elle compte (comme l'API). */
const PERSONAL_MIN_LENGTH = 4;

/**
 * Vrai quand le mot de passe passe la troisième règle telle que le navigateur peut la vérifier.
 * `personal` : l'e-mail du compte et, quand l'écran les connaît, le prénom et le nom ; d'un e-mail,
 * la partie avant l'arobase compte aussi. Avant 12 caractères la règle n'est pas évaluée : la liste
 * ci-dessus ne dit rien des mots de passe plus courts.
 */
export function passesCommonAndPersonalRule(
  password: string,
  personal: readonly string[],
): boolean {
  if (password.length < PASSWORD_MIN_LENGTH) return false;
  const lower = password.toLowerCase();
  if (COMMON_LONG_PASSWORDS.has(lower)) return false;
  return !personalParts(personal).some((part) => lower.includes(part));
}

function personalParts(personal: readonly string[]): string[] {
  const parts: string[] = [];
  for (const value of personal) {
    const clean = value.trim().toLowerCase();
    parts.push(clean);
    const at = clean.indexOf('@');
    if (at > 0) parts.push(clean.slice(0, at));
  }
  return parts.filter((part) => part.length >= PERSONAL_MIN_LENGTH);
}
