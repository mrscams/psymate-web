# psymate-web

Frontend de PsyMate : Angular 22 (standalone, zoneless, signaux), Angular Material 22 (M3),
`@angular/localize` (français d'abord, anglais), pnpm. Parle uniquement à `psymate-api` par le
contrat OpenAPI épinglé. Règles et commandes : [`CLAUDE.md`](CLAUDE.md) ; référence : [`docs/`](docs/README.md).

## Prérequis

- Node **24.22.2** (`.nvmrc`, G Q50). pnpm télécharge lui-même ce Node pour les scripts
  (`devEngines.runtime` de `package.json`) : un Node 24 plus ancien sur le poste suffit à lancer pnpm.
- pnpm **12.18.0** (`packageManager`) : `corepack enable`.
- Pour `pnpm start` et `pnpm e2e` : l'API locale (`../psymate-api` : `make up && make run`, puis
  `make seed SIZE=small`), qui écoute sur http://localhost:8080.

## Commandes

```bash
pnpm install
```

```bash
pnpm start
```

Serveur de développement sur http://localhost:4200, en français ; `/api` est relayé vers :8080
(`proxy.conf.json`). Pour voir la version anglaise : `pnpm start --configuration en`. Le serveur de
développement ne sert qu'une langue à la fois ; la bascule FR ⇄ EN s'essaie sur le build
(`pnpm build`, puis `node tools/serve-dist.mjs` : http://localhost:4200/fr/ et /en/).

Prérendu (M5-05) : `pnpm build` prérend les pages publiques `/annuaire` et `/comment-ca-marche`
(Angular SSR, `outputMode: static`, `src/app/app.routes.server.ts`). Chaque langue contient alors
`index.csr.html` (coquille de l'application, à servir pour toute route sans fichier) et
`annuaire/index.html`, `comment-ca-marche/index.html` (pages prérendues, à servir telles quelles) ;
il n'y a plus d'`index.html` à la racine de la langue. Un hébergement statique doit suivre la même
règle que `tools/serve-dist.mjs`.

| Commande            | Rôle                                                                                       |
| ------------------- | ------------------------------------------------------------------------------------------ |
| `pnpm lint`         | ESLint (frontières entre features, `no-hardcoded-color`), fixtures ESLint, Prettier        |
| `pnpm check:tokens` | Contraste des couples de couleurs déclarés, thèmes clair, sombre et doux                   |
| `pnpm test`         | Vitest (tests unitaires et de composants)                                                  |
| `pnpm build`        | Build de production, un bundle par langue (`dist/psymate-web/browser/fr` et `/en`)         |
| `pnpm e2e`          | Build puis Playwright + axe-core contre l'API réelle (attend `:8080/actuator/health`)      |
| `pnpm extract-i18n` | Régénère `src/locale/messages.fr.xlf` (source) ; reporter les nouveaux messages en anglais |
| `pnpm format`       | Prettier sur tout le dépôt                                                                 |

Adresses des e2e (`e2e/support/env.ts`), pour jouer contre une seconde pile locale : `E2E_API_URL` (défaut `http://localhost:8080`), `E2E_MAILPIT_URL` (défaut `http://localhost:8025`), `E2E_WEB_URL` (défaut `http://localhost:4200`, son port sert aussi à `tools/serve-dist.mjs`).

### Administrateur e2e

Une quarantaine de tests (flux 10, compte suspendu, fiche publique d'un praticien validé, envoi d'une facture par e-mail) ont besoin d'un administrateur. Il n'est pas dans le seed. Sans lui, ces tests sont ignorés avec un message.

- **En CI** : le job `e2e` joue d'abord toute la suite sans administrateur (ces tests y sont ignorés), puis crée l'administrateur dans la base jetable du job (`tools/e2e-admin.mjs --github-env`) et rejoue les fichiers vérifiés verts avec lui : `facturation/facture`, `compte-suspendu`, `flux-10-admin/admin`, `flux-10-admin/mise-en-page`, `arabe/libelles-catalogue`. Restent hors de cette liste, à regarder un par un avant d'y entrer (constat du 29 novembre 2026, base neuve et seed `small`) : `flux-10-admin/clavier` (vert seul ; dans un lancement complet, son dossier n'est pas retrouvé dans la file) ; `arabe/admin`, test du recours (délai dépassé sur une mesure de position, et deux recours au même texte quand il est rejoué sur la même base) ; `flux-8-profil-public/profil-public`, test de publication (l'interrupteur « Afficher l'e-mail » ne change pas d'état) ; `flux-8-profil-public/clavier` (vert seul ; en local il butait sur le plafond de 60 requêtes par minute de l'annuaire public, que la CI relève) ; `flux-7-visiteur/visiteur`, dont le test du plafond de 5 messages par heure et par IP partage ce budget avec les autres envois du même lancement.
- **En local**, l'API lancée et sa base prête :

  ```bash
  node tools/e2e-admin.mjs --out .e2e-admin.env
  set -a; . ./.e2e-admin.env; set +a
  pnpm e2e
  ```

  Le script lance la commande de création de l'API (`--create-admin`, profils `local` et `cli`), remplace le mot de passe à usage unique, active la double authentification et écrit `PSYMATE_E2E_ADMIN_EMAIL`, `PSYMATE_E2E_ADMIN_PASSWORD` et `PSYMATE_E2E_ADMIN_TOTP_SECRET` dans `.e2e-admin.env`, ignoré par git. Le compte ne vaut que pour cette base : après un `make db-reset`, relancer le script.

Les fichiers de test partagent une seule session d'administrateur, ouverte une fois par lancement (`e2e/support/admin.setup.ts`) : un code TOTP ne sert qu'une fois, et des connexions en parallèle verrouillaient le compte.

## Arborescence

Voir `docs/handbook/architecture-frontend.html` §3.

- `src/app/core/` transverse (auth, http, i18n, préférences, raccourcis, thème) ;
- `src/app/api/` client généré par `pnpm contract:pull` (M0-07), jamais édité ;
- `src/app/shared/` composants et utilitaires partagés (fiche 00, M0-09) ;
- `src/app/features/` une feature lazy par contexte, frontières vérifiées par ESLint ;
- `src/theme/tokens.css` couleurs de l'étude Nordique, seule source ; `src/theme/material.scss`
  thème Material construit dessus ;
- `src/locale/` `messages.fr.xlf` (source) et `messages.en.xlf` ;
- `e2e/` Playwright, un dossier par flux ;
- `tools/` `check-tokens.mjs`, règles et fixtures ESLint, `serve-dist.mjs`, `api-reference.mjs`.
