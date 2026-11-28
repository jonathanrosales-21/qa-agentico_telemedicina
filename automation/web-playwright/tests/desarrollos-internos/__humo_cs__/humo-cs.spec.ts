// TEMPORAL (humo del arreglo de sesión de CS): solo login y llegada a /dashboard; no edita nada. Se borra tras usarlo.
import { test, expect } from '../../../src/fixtures/directorio.fixtures';
import { SucursalesPage } from '../../../src/pages/cms/SucursalesPage';
import { iniciarSesion } from '../../../src/fixtures/base.fixtures';
import { urlProducto } from '../../../src/utils/entorno';

const VENCIDA = process.env.HUMO_SESION_VENCIDA as string;
test.describe.configure({ mode: 'serial' });

test('humo A: sesión vencida sin re-login falla rápido', async ({ browser }) => {
  const url = urlProducto('cms');
  const ctx = await browser.newContext({ storageState: VENCIDA, baseURL: url });
  const cs = new SucursalesPage(await ctx.newPage(), url);
  const t0 = Date.now();
  const err = await cs.asegurarSesion().then(() => null, (e: Error) => e);
  console.log(`A: ${((Date.now() - t0) / 1000).toFixed(1)} s -> ${err?.message.split('\n')[0]}`);
  expect(err?.message).toContain('Sesión de CS no iniciada');
  expect(Date.now() - t0).toBeLessThan(75_000);
  await ctx.close();
});

test('humo B: sesión vencida con re-login llega a /dashboard', async ({ browser }) => {
  const url = urlProducto('cms');
  const ctx = await browser.newContext({ storageState: VENCIDA, baseURL: url });
  const cs = new SucursalesPage(await ctx.newPage(), url, (p) => iniciarSesion(p, 'cms'));
  await cs.asegurarSesion();
  console.log(`B: ${new URL(cs.page.url()).pathname}`);
  expect(cs.page.url()).toMatch(/\/dashboard/);
  await ctx.close();
});

test('humo C: fixture cs con sesión guardada llega a /dashboard', async ({ cs }) => {
  await cs.asegurarSesion();
  console.log(`C: ${new URL(cs.page.url()).pathname}`);
  expect(cs.page.url()).toMatch(/\/dashboard/);
});
