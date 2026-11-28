import { test } from '@playwright/test';

/**
 * Entorno de ejecución y datos de prueba (Proyecto Telemedicina).
 * Convención de qa-config.yaml: URL por producto y entorno en BASE_URL_<CODIGO>_<ENTORNO>
 * (CODIGO en mayúsculas, '_' en vez de '-'). Nada de URLs ni credenciales en el código.
 */
export const ENTORNO = (process.env.QA_ENV ?? process.env.QA_DEFAULT_ENV ?? 'DEV').toUpperCase();

/** Lee una variable de entorno; si falta, salta el test con el motivo (no inventa valores). */
export function variable(nombre: string): string {
  const valor = process.env[nombre];
  test.skip(!valor, `Falta la variable de entorno ${nombre}`);
  return valor as string;
}

/** URL del producto en el entorno activo, p. ej. urlProducto('desarrollos-internos') -> BASE_URL_DESARROLLOS_INTERNOS_STG. */
export function urlProducto(codigo: string): string {
  return variable(`BASE_URL_${codigo.toUpperCase().replace(/-/g, '_')}_${ENTORNO}`);
}

/** Variable numérica opcional con valor por defecto (solo para tiempos, nunca para datos de negocio). */
export function numero(nombre: string, porDefecto: number): number {
  const valor = Number(process.env[nombre]);
  return Number.isFinite(valor) && valor > 0 ? valor : porDefecto;
}

/** Nombre único y genérico para registros de prueba creados por los scripts. */
export function nombreUnico(prefijo: string): string {
  const sello = new Date().toISOString().replace(/[-:T.Z]/g, '').slice(0, 14);
  return `${prefijo} ${sello}`;
}
