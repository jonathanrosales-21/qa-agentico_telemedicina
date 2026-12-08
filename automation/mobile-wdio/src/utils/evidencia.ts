import * as fs from 'node:fs';
import * as path from 'node:path';

/**
 * Evidencia paso a paso para WebdriverIO + Cucumber (equivalente móvil de
 * automation/web-playwright/src/utils/evidencia.ts).
 *
 * `paso()` ejecuta el paso del TC con el mismo número y título que en Zephyr ("3. …") y, pase o falle,
 * captura la pantalla del dispositivo como `paso-NN-<pantalla>.png` (y `paso-NN-datos.json` si hay datos).
 *
 * Dónde quedan los archivos: `<QA_ARTIFACTS_DIR>/<TL-Txxxx>/paso-NN-<pantalla>.png`.
 *  - runner_tool pasa QA_ARTIFACTS_DIR = artifacts/<run_id>/mobile y busca evidencias cuyo path contenga la
 *    clave del TC; por eso la carpeta lleva la clave. evidencia_tool asocia los archivos al paso por el
 *    patrón `paso-(\d+)-<nombre>.(png|json)`.
 *  - Sin runner_tool (ejecución local) se usa results/artifacts.
 *  - Además se escribe `<TL-Txxxx>/pasos.json` con el resultado de cada paso (título, estado, error), que
 *    hoy runner_tool no lee para mobile (ver README, "Qué falta").
 *
 * La clave del TC la fija el hook Before (step-definitions/comun/hooks.steps.ts) a partir del tag @TL-Txxxx
 * del escenario, con `iniciarEvidencia()`.
 *
 * Ejemplo:
 *   await paso('6. Revisar la pantalla de confirmación.', { pantallas: ['confirmacion'],
 *     datos: () => ({ medico }) }, async () => { ... });
 */
export type OpcionesPaso = {
  /** Nombres cortos de las pantallas a capturar al terminar el paso (una captura por nombre). */
  pantallas: string[];
  /** Deja la pantalla mostrando lo validado (p. ej. scroll a la sección) antes de capturar. No falla el paso. */
  preparar?: () => Promise<void>;
  /** Datos de apoyo del paso (se guardan como paso-NN-datos.json). Sin credenciales ni datos de pacientes. */
  datos?: () => Promise<unknown> | unknown;
};

/** Permite capturar a mitad del paso (p. ej. Inicio y luego Agenda en el mismo paso). */
export type ContextoPaso = { capturar: (pantalla: string) => Promise<void> };

type ResultadoPaso = { numero: number; titulo: string; estado: 'Pass' | 'Fail'; error: string | null; evidencias: string[] };

const NUM_RE = /^\s*(\d+)\s*[.)-]/;
const TC_RE = /^@?(TL-T\d+)$/i;

let tcActual: string | null = null;
/** Carpeta de evidencia: la clave del TC o, si el escenario aún no tiene TC (@sin-tc), `sin-tc-<escenario>`. */
let carpetaActual = 'sin-tc';
let pasos: ResultadoPaso[] = [];

function baseDir(): string {
  return process.env.QA_ARTIFACTS_DIR ?? path.resolve(__dirname, '../../results/artifacts');
}

function carpetaTc(): string {
  const dir = path.join(baseDir(), carpetaActual);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/**
 * Fija el TC del escenario a partir de sus tags. Devuelve la clave o null si el escenario no tiene @TL-T.
 * Sin @TL-T (escenarios @sin-tc, aún sin caso en Zephyr) la evidencia va a `sin-tc-<nombre-del-escenario>`.
 */
export function iniciarEvidencia(tags: string[], escenario = ''): string | null {
  const tc = tags.map((t) => TC_RE.exec(t.trim())?.[1]).find(Boolean);
  tcActual = tc ? tc.toUpperCase() : null;
  carpetaActual = tcActual ?? `sin-tc-${nombreSeguro(escenario || 'escenario').slice(0, 60)}`;
  pasos = [];
  // Limpia capturas de una corrida local anterior del mismo TC/escenario para no mezclar evidencias.
  const dir = carpetaTc();
  for (const f of fs.readdirSync(dir)) if (/^paso(-\d+-[\w-]+\.(png|json)|s\.json)$/i.test(f)) fs.rmSync(path.join(dir, f));
  return tcActual;
}

/** Escribe <carpeta>/pasos.json con el resultado de cada paso (llamado por el hook After). */
export function cerrarEvidencia(): void {
  const archivo = path.join(carpetaTc(), 'pasos.json');
  fs.writeFileSync(archivo, JSON.stringify({ tc_key: tcActual, escenario: carpetaActual, pasos }, null, 2), 'utf-8');
}

export async function paso<T>(titulo: string, opciones: OpcionesPaso, fn: (ctx: ContextoPaso) => Promise<T>): Promise<T> {
  const m = NUM_RE.exec(titulo);
  if (!m) throw new Error(`El título del paso debe empezar con su número ("3. …"): ${titulo}`);
  const numero = Number(m[1]);
  const nn = m[1].padStart(2, '0');
  const evidencias: string[] = [];
  const ctx: ContextoPaso = { capturar: async (pantalla) => { await captura(nn, pantalla, evidencias); } };
  let error: unknown = null;
  try {
    return await fn(ctx);
  } catch (e) {
    error = e;
    throw e;
  } finally {
    if (opciones.preparar) await opciones.preparar().catch(() => undefined);
    for (const pantalla of opciones.pantallas) await captura(nn, pantalla, evidencias);
    if (opciones.datos) await guardarDatos(nn, opciones.datos, evidencias);
    pasos.push({
      numero,
      titulo,
      estado: error ? 'Fail' : 'Pass',
      error: error ? String((error as Error)?.message ?? error).slice(0, 1500) : null,
      evidencias,
    });
  }
}

function nombreSeguro(pantalla: string): string {
  return pantalla.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase();
}

async function captura(nn: string, pantalla: string, evidencias: string[]): Promise<void> {
  const archivo = path.join(carpetaTc(), `paso-${nn}-${nombreSeguro(pantalla)}.png`);
  try {
    await browser.saveScreenshot(archivo);
    evidencias.push(archivo);
  } catch {
    // Una captura fallida no debe tapar el resultado real del paso.
  }
}

async function guardarDatos(nn: string, datos: NonNullable<OpcionesPaso['datos']>, evidencias: string[]): Promise<void> {
  try {
    const archivo = path.join(carpetaTc(), `paso-${nn}-datos.json`);
    fs.writeFileSync(archivo, JSON.stringify(await datos(), null, 2), 'utf-8');
    evidencias.push(archivo);
  } catch {
    /* sin datos de apoyo */
  }
}
