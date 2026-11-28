import { defineConfig, devices, type PlaywrightTestProject } from '@playwright/test';
import * as dotenv from 'dotenv';
import * as path from 'path';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

/**
 * Un proyecto de Playwright por producto web del Proyecto Telemedicina.
 * - Los specs de cada producto viven en tests/<codigo>/... (codigo = productos.<p>.codigo en config/qa-config.yaml).
 * - URL por producto y entorno: BASE_URL_<CODIGO>_<ENTORNO> en .env (p. ej. BASE_URL_WFM_DEV).
 * - Un producto sin URL no rompe la configuración: se omite y se avisa en consola.
 */
const ENV = (process.env.QA_ENV ?? process.env.QA_DEFAULT_ENV ?? 'DEV').toUpperCase();

const PRODUCTOS_WEB = [
  'practica-medica',
  'wfm',
  'cms',
  'erp',
  'portal-dispensacion',
  'portal-tercerias',
  'portal-operadores',
  'visitadores',
  'hris',
  'desarrollos-internos', // portal público del Directorio de Tercerías
] as const;

const envName = (codigo: string) => `BASE_URL_${codigo.toUpperCase().replace(/-/g, '_')}_${ENV}`;

const sinUrl: string[] = [];
const projects: PlaywrightTestProject[] = [];
for (const codigo of PRODUCTOS_WEB) {
  const baseURL = process.env[envName(codigo)]?.trim().replace(/\/+$/, '');
  if (!baseURL) {
    sinUrl.push(envName(codigo));
    continue;
  }
  projects.push({
    name: codigo,
    testDir: `./tests/${codigo}`,
    use: { ...devices['Desktop Chrome'], baseURL },
  });
}

if (sinUrl.length && !process.env.QA_SILENCIAR_URLS) {
  console.warn(`[playwright] Entorno ${ENV}: productos omitidos por falta de URL en .env → ${sinUrl.join(', ')}`);
}
if (projects.length === 0) {
  // Sin ninguna URL la configuración igual carga (el editor no marca error); los tests no se ejecutan.
  projects.push({ name: 'sin-url', testDir: './tests/__sin_url__' });
}

const RESULTADOS = process.env.QA_RESULTS_DIR ?? 'results';

export default defineConfig({
  testDir: './tests',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  retries: 0, // los reintentos de flaky los decide el Gestor de Defectos, no Playwright
  workers: process.env.CI ? 2 : 4,
  outputDir: process.env.QA_ARTIFACTS_DIR ?? 'test-results',
  // QA_RESULTS_DIR lo fija runner_tool por corrida (artifacts/<run>/results-web): varias corridas a la vez no se pisan
  reporter: [
    ['list'],
    ['junit', { outputFile: `${RESULTADOS}/junit.xml` }],
    ['json', { outputFile: `${RESULTADOS}/results.json` }],
    ['html', { outputFolder: process.env.QA_RESULTS_DIR ? `${RESULTADOS}/html` : 'playwright-report', open: 'never' }],
  ],
  use: {
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    // QA_VIDEO=on graba todos los tests (lo activa runner_tool --visible); por defecto solo los fallidos
    video: process.env.QA_VIDEO === 'on' ? 'on' : 'retain-on-failure',
    // QA_SLOWMO=<ms> ralentiza cada acción para seguirla en pantalla (runner_tool --visible --lento 500)
    launchOptions: { slowMo: Number(process.env.QA_SLOWMO ?? 0) },
    locale: 'es-SV',
    timezoneId: 'America/El_Salvador',
    actionTimeout: 15_000,
  },
  projects,
});
