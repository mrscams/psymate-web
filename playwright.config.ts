import { defineConfig, devices } from '@playwright/test';

import { API, WEB } from './e2e/support/env';

/**
 * e2e Playwright contre l'API réelle (CLAUDE.md, handbook §10) : jamais de mock du backend.
 *
 * Deux serveurs avant les tests :
 * - psymate-api sur :8080, lancée à part (../psymate-api : make up && make run, puis
 *   make seed SIZE=small ; en CI, le job e2e). Playwright attend /actuator/health.
 * - l'application construite (pnpm build), servie avec ses trois langues sous /fr/, /en/ et /ar/
 *   et le proxy /api → :8080 par tools/serve-dist.mjs. pnpm e2e reconstruit avant de lancer.
 * Adresses : E2E_API_URL, E2E_MAILPIT_URL, E2E_WEB_URL (e2e/support/env.ts).
 *
 * pnpm e2e et la CI passent par tools/e2e.mjs : d'abord les tests étiquetés @mesure (durée mesurée
 * dans le navigateur), seuls, un worker ; puis tout le reste avec les workers ci-dessous.
 */
const CI = !!process.env['CI'];
const API_HEALTH = `${API}/actuator/health`;
const WEB_PORT = new URL(WEB).port || '80';

export default defineConfig({
  testDir: 'e2e',
  // Session de l'administrateur e2e ouverte une fois par lancement (sans effet s'il est absent).
  globalSetup: './e2e/support/admin.setup.ts',
  fullyParallel: true,
  forbidOnly: CI,
  retries: CI ? 1 : 0,
  // 4 workers en CI (ubuntu-latest : 4 vCPU) ; en local, Playwright choisit selon la machine.
  workers: CI ? 4 : undefined,
  reporter: CI
    ? [['github'], ['html', { open: 'never' }]]
    : [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: WEB,
    locale: 'fr-FR',
    timezoneId: 'Europe/Paris',
    trace: 'on-first-retry',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      name: 'psymate-api',
      command: 'node tools/wait-api.mjs',
      url: API_HEALTH,
      reuseExistingServer: true,
      timeout: 120_000,
      stdout: 'pipe',
    },
    {
      name: 'psymate-web',
      command: 'node tools/serve-dist.mjs',
      env: { PORT: WEB_PORT, API_URL: API },
      url: `${WEB}/fr/`,
      reuseExistingServer: !CI,
      timeout: 30_000,
    },
  ],
});
