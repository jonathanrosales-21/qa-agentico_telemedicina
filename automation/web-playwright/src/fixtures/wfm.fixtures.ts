import { test as base, expect, type Browser, type Page, type TestInfo } from '@playwright/test';
import { sesionGoogle } from './base.fixtures';
import { dato, lista } from '../utils/datos';

/**
 * Fixtures WFM (Proyecto Telemedicina).
 *
 * Autenticación: WFM usa "Acceder con Google" (SSO). No se automatiza el login de Google;
 * cada perfil usa un storageState generado fuera del código y guardado en `.auth/` (gitignored).
 * La RUTA del archivo llega por variable de entorno TEST_USER_WFM_<PERFIL>_STATE.
 * Nunca se escriben credenciales en el código.
 */
export type PerfilWfm =
  | 'ADMIN'
  | 'SUPERVISOR'
  | 'COORDINADOR'
  | 'MEDICO'
  | 'SIMULACION'
  | 'PRUEBA';

/** Dato de prueba de WFM: data/wfm.<entorno>.json (o variable de entorno con el mismo nombre). */
export function datoPrueba(nombre: string): string {
  return dato('wfm', nombre);
}

/** Lista de WFM: arreglo en data/wfm.<entorno>.json (o texto separado por '|' en variable de entorno). */
export function listaPrueba(nombre: string): string[] {
  return lista('wfm', nombre);
}

/**
 * Registro de pasos pendientes (dudas D-x o selectores no confirmados contra la app).
 * Al final del test, si hay pendientes, el test se marca fixme: nunca da un Pass parcial.
 */
export class Pendientes {
  private readonly items: string[] = [];
  constructor(private readonly info: TestInfo) {}

  add(paso: string, motivo: string): void {
    const texto = `${paso}: ${motivo}`;
    this.items.push(texto);
    this.info.annotations.push({ type: 'pendiente', description: texto });
  }

  /** Llamar al final del test, después de todas las aserciones implementadas. */
  cerrar(): void {
    base.fixme(this.items.length > 0, `Pasos pendientes: ${this.items.join(' | ')}`);
  }
}

type WfmFixtures = {
  /** Abre una página autenticada con el storageState del perfil indicado. */
  abrirComo: (perfil: PerfilWfm) => Promise<Page>;
  pendientes: Pendientes;
};

async function nuevaPagina(browser: Browser, baseURL: string | undefined, perfil: PerfilWfm) {
  // Sesión de Google guardada a mano: python -m tools.sesion_tool google --producto wfm --perfil <PERFIL>
  // (ruta por convención .auth/wfm-<perfil>-<entorno>.json, o TEST_USER_WFM_<PERFIL>_STATE si se define)
  return sesionGoogle(browser, baseURL, 'wfm', perfil.toLowerCase());
}

export const test = base.extend<WfmFixtures>({
  abrirComo: async ({ browser, baseURL }, use) => {
    const contextos: Awaited<ReturnType<Browser['newContext']>>[] = [];
    await use(async (perfil) => {
      const ctx = await nuevaPagina(browser, baseURL, perfil);
      contextos.push(ctx);
      const page = await ctx.newPage();
      await page.goto('/');
      return page;
    });
    for (const ctx of contextos) await ctx.close();
  },
  pendientes: async ({}, use, testInfo) => {
    await use(new Pendientes(testInfo));
  },
});

export { expect };
