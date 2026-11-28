import { test } from '@playwright/test';
import * as fs from 'fs';
import * as path from 'path';

/**
 * Datos de prueba por producto y entorno: automation/web-playwright/data/<codigo>.<entorno>.json
 *   (p. ej. data/wfm.dev.json). No son secretos: se versionan y el equipo los mantiene.
 * - Las claves que empiezan con "_" son ayuda y se ignoran.
 * - Una variable de entorno con el mismo nombre tiene prioridad (útil para pruebas puntuales o CI).
 * - Si el dato falta o está vacío, el test se salta con "MissingTestData: …" → Zephyr: MissingTestData.
 * - Las credenciales NO van aquí: siguen en .env (TEST_USER_* / TEST_PASS_*).
 */
const ENTORNO = (process.env.QA_ENV ?? process.env.QA_DEFAULT_ENV ?? 'DEV').toLowerCase();
const DATA_DIR = path.resolve(__dirname, '../../data');
const cache = new Map<string, Record<string, unknown>>();

export function archivoDatos(codigo: string): string {
  return path.join(DATA_DIR, `${codigo}.${ENTORNO}.json`);
}

export function cargarDatos(codigo: string): Record<string, unknown> {
  if (!cache.has(codigo)) {
    const ruta = archivoDatos(codigo);
    let datos: Record<string, unknown> = {};
    if (fs.existsSync(ruta)) {
      const raw = JSON.parse(fs.readFileSync(ruta, 'utf-8')) as Record<string, unknown>;
      datos = Object.fromEntries(Object.entries(raw).filter(([k]) => !k.startsWith('_')));
    }
    cache.set(codigo, datos);
  }
  return cache.get(codigo)!;
}

function faltante(codigo: string, nombre: string): string {
  return `MissingTestData: falta el dato ${nombre} en data/${codigo}.${ENTORNO}.json`;
}

/** Valor de texto de un dato de prueba (o salta el test si falta). */
export function dato(codigo: string, nombre: string): string {
  const env = process.env[nombre]?.trim();
  const valor = env || cargarDatos(codigo)[nombre];
  const texto = Array.isArray(valor) ? valor.join('|') : valor === undefined || valor === null ? '' : String(valor).trim();
  test.skip(!texto, faltante(codigo, nombre));
  return texto;
}

/** Lista de valores: arreglo JSON, o texto separado por "|" (en variable de entorno). */
export function lista(codigo: string, nombre: string): string[] {
  const env = process.env[nombre]?.trim();
  const valor = env ? env.split('|') : cargarDatos(codigo)[nombre];
  const items = (Array.isArray(valor) ? valor : typeof valor === 'string' ? valor.split('|') : [])
    .map((v) => String(v).trim())
    .filter(Boolean);
  test.skip(items.length === 0, faltante(codigo, nombre));
  return items;
}
