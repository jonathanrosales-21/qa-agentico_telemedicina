import * as fs from 'node:fs';
import * as path from 'node:path';

/**
 * Datos de prueba por producto y entorno: automation/mobile-wdio/data/<codigo>.<entorno>.json
 * (p. ej. data/revamp.dev.json). Mismo criterio que la suite web:
 * - Las claves que empiezan con "_" son ayuda y se ignoran.
 * - Una variable de entorno con el mismo nombre tiene prioridad.
 * - Las credenciales NUNCA van en el archivo: solo variables de entorno (REVAMP_APP_USER / REVAMP_APP_PASSWORD).
 */
const ENTORNO = (process.env.QA_ENV ?? process.env.QA_DEFAULT_ENV ?? 'DEV').toLowerCase();
const DATA_DIR = path.resolve(__dirname, '../../data');
const cache = new Map<string, Record<string, string>>();

function cargar(codigo: string): Record<string, string> {
  if (!cache.has(codigo)) {
    const ruta = path.join(DATA_DIR, `${codigo}.${ENTORNO}.json`);
    let datos: Record<string, string> = {};
    if (fs.existsSync(ruta)) {
      const raw = JSON.parse(fs.readFileSync(ruta, 'utf-8')) as Record<string, unknown>;
      datos = Object.fromEntries(
        Object.entries(raw).filter(([k]) => !k.startsWith('_')).map(([k, v]) => [k, String(v ?? '')]),
      );
    }
    cache.set(codigo, datos);
  }
  return cache.get(codigo)!;
}

/** Valor del dato (variable de entorno > archivo de datos) o undefined si falta o está vacío. */
export function datoOpcional(codigo: string, nombre: string): string | undefined {
  const v = process.env[nombre]?.trim() || cargar(codigo)[nombre]?.trim();
  return v ? v : undefined;
}

/** Nombres de los datos requeridos que faltan (para saltar el escenario con MissingTestData). */
export function faltantes(codigo: string, nombres: string[]): string[] {
  return nombres.filter((n) => !datoOpcional(codigo, n));
}

/** Valor del dato; lanza "MissingTestData: …" si falta. */
export function dato(codigo: string, nombre: string): string {
  const v = datoOpcional(codigo, nombre);
  if (!v) throw new Error(`MissingTestData: falta ${nombre} (variable de entorno o data/${codigo}.${ENTORNO}.json)`);
  return v;
}

/** Credencial solo desde variables de entorno (nunca desde archivos versionados). */
export function credencial(nombre: string): string {
  const v = process.env[nombre]?.trim();
  if (!v) throw new Error(`MissingTestData: falta la variable de entorno ${nombre}`);
  return v;
}
