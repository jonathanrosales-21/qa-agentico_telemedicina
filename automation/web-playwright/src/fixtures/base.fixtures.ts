import { test as base, expect, type Browser, type BrowserContext, type Page } from '@playwright/test';
import * as fs from 'fs';
import * as path from 'path';
import { credencial, estadoSesion, HORAS_SESION, rutaSesion } from '../auth/credenciales';
import { BloqueoEntornoError, loginUsuario } from '../auth/login';

/**
 * Fixtures comunes para productos con login de USUARIO Y CONTRASEÑA.
 *   const page = await abrirComo('practica-medica', 'medico');
 * - Reutiliza la sesión guardada (.auth/) si tiene menos de QA_HORAS_SESION horas; si no, inicia sesión y la guarda.
 * - Sin credencial   → test.skip("MissingTestData: falta TEST_USER_…")   → Zephyr: MissingTestData
 * - Segundo factor   → test.skip("Bloqueo de entorno: …")                 → Zephyr: Blocked
 * Para productos con Google (WFM, HRIS) usa sesionGoogle() o su fixture propio.
 */
type BaseFixtures = {
  abrirComo: (codigo: string, rol?: string) => Promise<Page>;
};

/** Minutos mínimos de vida que debe tener el token (JWT en localStorage) de una sesión guardada para reutilizarla. */
const MINUTOS_MIN_TOKEN = 10;

export async function contextoUsuario(browser: Browser, baseURL: string | undefined, codigo: string, rol?: string): Promise<BrowserContext> {
  const ruta = rutaSesion(codigo, rol);
  const est = estadoSesion(ruta);
  if (est.existe && !est.vencida && est.horas < HORAS_SESION && est.tokenMinutos > MINUTOS_MIN_TOKEN) {
    return browser.newContext({ storageState: ruta, baseURL });
  }
  const { cred, faltantes } = credencial(codigo, rol);
  base.skip(!cred, `MissingTestData: falta credencial de ${codigo}${rol ? ` (${rol})` : ''}; define ${faltantes.join(' o ')} en .env`);
  const ctx = await browser.newContext({ baseURL });
  const page = await ctx.newPage();
  try {
    await iniciarSesion(page, codigo, rol);
  } catch (e) {
    await ctx.close();
    if (e instanceof BloqueoEntornoError) base.skip(true, `Bloqueo de entorno: ${e.message}`);
    throw e;
  }
  await page.close();
  return ctx;
}

/**
 * Inicia sesión (usuario/contraseña de .env) en la página dada y guarda el estado en .auth/.
 * Sirve también para re-autenticar a mitad de un test cuando el token caduca (p. ej. Central Services: 1 h).
 * Lanza Error si falta la credencial (no hace skip: puede llamarse dentro de un paso).
 */
export async function iniciarSesion(page: Page, codigo: string, rol?: string): Promise<void> {
  const { cred, faltantes } = credencial(codigo, rol);
  if (!cred) throw new Error(`MissingTestData: falta credencial de ${codigo}${rol ? ` (${rol})` : ''}; define ${faltantes.join(' o ')} en .env`);
  await loginUsuario(page, codigo, cred.usuario, cred.clave);
  const ruta = rutaSesion(codigo, rol);
  fs.mkdirSync(path.dirname(ruta), { recursive: true });
  await page.context().storageState({ path: ruta });
}

/** Abre un contexto con la sesión de Google guardada a mano (tools/sesion_tool.py google …). */
export async function sesionGoogle(browser: Browser, baseURL: string | undefined, codigo: string, perfil?: string) {
  const ruta = rutaSesion(codigo, perfil);
  const est = estadoSesion(ruta);
  const comando = `python -m tools.sesion_tool google --producto ${codigo}${perfil ? ` --perfil ${perfil}` : ''}`;
  base.skip(!est.existe, `MissingTestData: falta la sesión de Google de ${codigo}${perfil ? ` ${perfil}` : ''}. Genérala con: ${comando}`);
  base.skip(est.vencida, `Sesión vencida de ${codigo}${perfil ? ` ${perfil}` : ''}: genérala de nuevo con: ${comando}`);
  return browser.newContext({ storageState: ruta, baseURL });
}

export const test = base.extend<BaseFixtures>({
  abrirComo: async ({ browser, baseURL }, use) => {
    const contextos: BrowserContext[] = [];
    await use(async (codigo, rol) => {
      const ctx = await contextoUsuario(browser, baseURL, codigo, rol);
      contextos.push(ctx);
      const page = await ctx.newPage();
      await page.goto('/');
      return page;
    });
    for (const ctx of contextos) await ctx.close();
  },
});

export { expect };
