import { mkdtempSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { ADMIN_AVAILABLE, ADMIN_STATE_ENV, signInAdmin } from './admin';

/**
 * globalSetup de Playwright : ouvre la session de l'administrateur e2e une seule fois par lancement
 * et écrit son état dans un fichier temporaire, dont le chemin passe aux workers par une variable
 * d'environnement. `adminContext()` le relit dans chaque fichier de test, au lieu de reconnecter
 * l'administrateur avec un nouveau code TOTP (voir e2e/support/admin.ts).
 *
 * Sans administrateur e2e, rien n'est fait : les tests qui en dépendent sont ignorés.
 */
export default async function adminSetup(): Promise<void> {
  if (!ADMIN_AVAILABLE) return;
  let api;
  try {
    api = await signInAdmin();
  } catch {
    // Les deux pas TOTP voisins viennent de servir (lancement précédent) : on attend le suivant.
    await new Promise((resolve) => setTimeout(resolve, 31_000 - (Date.now() % 30_000)));
    api = await signInAdmin();
  }
  const file = path.join(mkdtempSync(path.join(os.tmpdir(), 'psymate-e2e-admin-')), 'state.json');
  await api.storageState({ path: file });
  await api.dispose();
  process.env[ADMIN_STATE_ENV] = file;
}
