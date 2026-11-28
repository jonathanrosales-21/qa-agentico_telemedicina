import * as fs from 'fs';
import * as path from 'path';

/**
 * Credenciales y sesiones de prueba por producto, rol y entorno (Proyecto Telemedicina).
 *
 * Orden de búsqueda de una credencial (la primera que exista gana):
 *   TEST_USER_<PRODUCTO>_<ROL>_<ENTORNO>  →  TEST_USER_<PRODUCTO>_<ROL>
 *   TEST_USER_<PRODUCTO>_<ENTORNO>        →  TEST_USER_<PRODUCTO>
 * (igual para TEST_PASS_…). PRODUCTO = código del producto en mayúsculas con "_" (PRACTICA_MEDICA).
 *
 * Sesiones guardadas (login con Google o sesión reutilizada de usuario/contraseña):
 *   automation/web-playwright/.auth/<codigo>[-<rol>]-<entorno>.json   (gitignored)
 *   Para Google se puede forzar otra ruta con TEST_USER_<PRODUCTO>_<ROL>_STATE.
 */
export const ENTORNO = (process.env.QA_ENV ?? process.env.QA_DEFAULT_ENV ?? 'DEV').toUpperCase();
export const AUTH_DIR = path.resolve(__dirname, '../../.auth');

/** Horas que se reutiliza una sesión de usuario/contraseña antes de volver a iniciar sesión. */
export const HORAS_SESION = Number(process.env.QA_HORAS_SESION ?? 8);

const norm = (s: string) => s.toUpperCase().replace(/[-\s]+/g, '_');

function candidatos(prefijo: 'TEST_USER' | 'TEST_PASS', codigo: string, rol?: string): string[] {
  const p = `${prefijo}_${norm(codigo)}`;
  const r = rol ? `_${norm(rol)}` : '';
  return rol
    ? [`${p}${r}_${ENTORNO}`, `${p}${r}`, `${p}_${ENTORNO}`, `${p}`]
    : [`${p}_${ENTORNO}`, `${p}`];
}

export interface Credencial {
  usuario: string;
  clave: string;
  variable: string;
}

/** Devuelve la credencial o null; `faltantes` sirve para el mensaje de MissingTestData. */
export function credencial(codigo: string, rol?: string): { cred: Credencial | null; faltantes: string[] } {
  const users = candidatos('TEST_USER', codigo, rol);
  const passes = candidatos('TEST_PASS', codigo, rol);
  for (let i = 0; i < users.length; i++) {
    const u = process.env[users[i]]?.trim();
    const c = process.env[passes[i]];
    if (u && c) return { cred: { usuario: u, clave: c, variable: users[i] }, faltantes: [] };
  }
  return { cred: null, faltantes: users };
}

export function rutaSesion(codigo: string, rol?: string): string {
  const forzada = process.env[`TEST_USER_${norm(codigo)}${rol ? `_${norm(rol)}` : ''}_STATE`];
  if (forzada) return path.isAbsolute(forzada) ? forzada : path.resolve(__dirname, '../../../../', forzada);
  const nombre = `${codigo.toLowerCase()}${rol ? `-${rol.toLowerCase()}` : ''}-${ENTORNO.toLowerCase()}.json`;
  return path.join(AUTH_DIR, nombre);
}

/** `exp` (segundos epoch) de un valor con forma de JWT (header.payload.firma), o null si no lo es. */
function expJwt(valor: string): number | null {
  const partes = valor.split('.');
  if (partes.length !== 3) return null;
  try {
    const payload = JSON.parse(Buffer.from(partes[1].replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf-8'));
    return typeof payload?.exp === 'number' ? payload.exp : null;
  } catch {
    return null;
  }
}

/**
 * Estado de una sesión guardada: existe, edad en horas, si las cookies con vencimiento ya vencieron y
 * `tokenMinutos`: minutos que le quedan al primer JWT que venza en localStorage (p. ej. `access_token` de
 * Central Services, que dura 1 h); Infinity si no hay JWT. Muchas apps guardan la sesión en localStorage y no
 * en cookies: sin este dato una sesión con el token vencido parecía vigente (corrida 20261128-TL-T8187-d).
 */
export function estadoSesion(ruta: string): { existe: boolean; horas: number; vencida: boolean; tokenMinutos: number } {
  if (!fs.existsSync(ruta)) return { existe: false, horas: Infinity, vencida: true, tokenMinutos: 0 };
  const horas = (Date.now() - fs.statSync(ruta).mtimeMs) / 3_600_000;
  let vencida = false;
  let tokenMinutos = Infinity;
  try {
    const data = JSON.parse(fs.readFileSync(ruta, 'utf-8')) as {
      cookies?: { expires?: number }[];
      origins?: { localStorage?: { name: string; value: string }[] }[];
    };
    const ahora = Date.now() / 1000;
    const conVenc = (data.cookies ?? []).filter((c) => (c.expires ?? -1) > 0);
    vencida = conVenc.length > 0 && conVenc.every((c) => (c.expires as number) < ahora);
    for (const o of data.origins ?? []) {
      for (const kv of o.localStorage ?? []) {
        const exp = expJwt(kv.value);
        if (exp !== null) tokenMinutos = Math.min(tokenMinutos, (exp - ahora) / 60);
      }
    }
  } catch {
    vencida = true;
  }
  return { existe: true, horas, vencida, tokenMinutos };
}
