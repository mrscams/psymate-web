#!/usr/bin/env node
// Crée l'administrateur des e2e contre l'API locale et écrit ses trois variables d'environnement
// (PSYMATE_E2E_ADMIN_EMAIL, _PASSWORD, _TOTP_SECRET ; voir e2e/support/admin.ts).
//
// Ce que fait le script, dans l'ordre (c'est le parcours d'un administrateur, ../psymate-api
// docs/ops/admin.md) :
//   1. lance la commande de création de l'API (--create-admin, profils local et cli), qui affiche
//      une seule fois un mot de passe à usage unique ;
//   2. remplace ce mot de passe (POST /api/auth/password/change) par un mot de passe aléatoire ;
//   3. se connecte, active la double authentification (POST /api/me/2fa/enable) et la confirme avec
//      un code TOTP calculé ici (POST /api/me/2fa/verify) ;
//   4. écrit les trois variables, sans jamais les afficher.
//
// Usage :
//   node tools/e2e-admin.mjs --github-env            en CI : variables ajoutées à $GITHUB_ENV, masquées
//   node tools/e2e-admin.mjs --out .e2e-admin.env    en local : fichier KEY=VALUE, ignoré par git
// Options : --api-dir <dossier de psymate-api> (défaut ../psymate-api, ou PSYMATE_API_DIR),
//           --email <adresse> (défaut : une adresse unique en @example.test).
// L'API doit tourner (E2E_API_URL, défaut http://localhost:8080) sur la même base que la commande.
// Compte jetable, pour une base de développement ou de CI seulement.
import { spawnSync } from 'node:child_process';
import { createHmac, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const API = process.env.E2E_API_URL ?? 'http://localhost:8080';

function fail(message) {
  console.error(`[e2e-admin] ${message}`);
  process.exit(1);
}

function option(name) {
  const index = process.argv.indexOf(name);
  return index < 0 ? undefined : process.argv[index + 1];
}

const githubEnv = process.argv.includes('--github-env');
const out = option('--out');
if (!githubEnv && !out) fail('indiquer --github-env (CI) ou --out <fichier> (local).');
if (githubEnv && !process.env.GITHUB_ENV) fail('--github-env demande la variable GITHUB_ENV.');

const apiDir = path.resolve(
  root,
  option('--api-dir') ?? process.env.PSYMATE_API_DIR ?? '../psymate-api',
);
if (!fs.existsSync(path.join(apiDir, 'pom.xml'))) fail(`psymate-api introuvable dans ${apiDir}.`);
const email = option('--email') ?? `admin.e2e.${Date.now()}@example.test`;

// ---- 1. création du compte par la commande de l'API

/** Jar exécutable construit par `./mvnw package`, s'il existe (CI) ; sinon Maven (poste local). */
function executableJar() {
  const target = path.join(apiDir, 'target');
  if (!fs.existsSync(target)) return null;
  const jar = fs
    .readdirSync(target)
    .find((name) => /^psymate-api-.*\.jar$/.test(name) && !name.endsWith('-plain.jar'));
  return jar ? path.join(target, jar) : null;
}

function createAdmin() {
  const jar = executableJar();
  const windows = process.platform === 'win32';
  const [command, args] = jar
    ? ['java', ['-jar', jar, '--spring.profiles.active=local,cli', `--create-admin=${email}`]]
    : [
        windows ? 'mvnw.cmd' : './mvnw',
        [
          '-q',
          'spring-boot:run',
          '-Dspring-boot.run.profiles=local,cli',
          `-Dspring-boot.run.arguments=--create-admin=${email}`,
        ],
      ];
  const run = spawnSync(command, args, {
    cwd: apiDir,
    encoding: 'utf8',
    shell: windows && !jar,
    timeout: 300_000,
  });
  const match = /Mot de passe : (\S+)/.exec(run.stdout ?? '');
  if (run.status !== 0 || !match) {
    // La sortie standard porte le mot de passe : seule la sortie d'erreur est montrée.
    fail(
      `la création du compte a échoué (code ${run.status}).\n${(run.stderr ?? '').slice(-2000)}`,
    );
  }
  return match[1];
}

// ---- TOTP (RFC 6238, SHA1, 6 chiffres, pas de 30 s), comme e2e/support/totp.ts

const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function base32Decode(secret) {
  const clean = secret.replace(/=+$/, '').replace(/\s+/g, '').toUpperCase();
  let bits = 0;
  let value = 0;
  const bytes = [];
  for (const char of clean) {
    const index = BASE32.indexOf(char);
    if (index < 0) fail('secret TOTP illisible.');
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

function totp(secret) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 1000 / 30)));
  const hmac = createHmac('sha1', base32Decode(secret)).update(counter).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code = (hmac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000;
  return String(code).padStart(6, '0');
}

// ---- appels à l'API, avec le cookie de session

let cookie = '';

async function call(method, route, body) {
  const response = await fetch(API + route, {
    method,
    headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  for (const header of response.headers.getSetCookie()) {
    const pair = header.split(';')[0];
    if (pair.startsWith('SESSION=')) cookie = pair;
  }
  const text = await response.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  return { status: response.status, json };
}

function expectOk(step, response) {
  if (response.status < 200 || response.status >= 300) {
    fail(`${step} : ${response.status} ${response.json?.code ?? ''}`);
  }
}

// ---- 2 à 4

const oneTimePassword = createAdmin();
// Conforme à la politique de mot de passe de l'API : longueur, casse, chiffre, symbole.
const password = `Adm-${randomBytes(12).toString('base64url')}-9xQ`;

expectOk(
  'changement du mot de passe',
  await call('POST', '/api/auth/password/change', {
    email,
    currentPassword: oneTimePassword,
    newPassword: password,
  }),
);
expectOk('connexion', await call('POST', '/api/auth/login', { email, password }));
const enable = await call('POST', '/api/me/2fa/enable');
expectOk('activation de la 2FA', enable);
const secret = enable.json?.secret;
if (!secret) fail('la réponse de /api/me/2fa/enable ne porte pas de secret.');
expectOk(
  'confirmation de la 2FA',
  await call('POST', '/api/me/2fa/verify', { code: totp(secret) }),
);

const variables = {
  PSYMATE_E2E_ADMIN_EMAIL: email,
  PSYMATE_E2E_ADMIN_PASSWORD: password,
  PSYMATE_E2E_ADMIN_TOTP_SECRET: secret,
};
const lines = Object.entries(variables).map(([key, value]) => `${key}=${value}`);
if (githubEnv) {
  // Masquées dans les journaux du job avant d'être passées aux étapes suivantes.
  console.log(`::add-mask::${password}`);
  console.log(`::add-mask::${secret}`);
  fs.appendFileSync(process.env.GITHUB_ENV, `${lines.join('\n')}\n`);
}
if (out) fs.writeFileSync(path.resolve(root, out), `${lines.join('\n')}\n`);
console.log('[e2e-admin] administrateur e2e créé, 2FA active, variables écrites.');
