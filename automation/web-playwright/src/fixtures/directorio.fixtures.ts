import { test as base, expect, type BrowserContext } from '@playwright/test';
import { Pendientes } from './wfm.fixtures';
import { DirectorioTerceriasPage } from '../pages/desarrollos-internos/DirectorioTerceriasPage';
import { SucursalesPage } from '../pages/cms/SucursalesPage';
import { urlProducto, variable } from '../utils/entorno';
import { contextoUsuario, iniciarSesion } from './base.fixtures';

/**
 * Fixtures del Directorio de Tercerías (HU TL-12133, producto "Desarrollos Internos").
 *
 * Variables de entorno (valores en .env, nunca en el código):
 * - BASE_URL_DESARROLLOS_INTERNOS_<ENTORNO>: portal del directorio (público).
 * - BASE_URL_CMS_<ENTORNO>: Central Services.
 * - TEST_USER_CMS[_<ENTORNO>] / TEST_PASS_CMS[_<ENTORNO>]: usuario de prueba de CS (U1) con permiso para
 *   crear, editar e inactivar sucursales y asuetos. Login automático (src/auth/login.ts, selectores 'cms').
 * - DIRTER_GEO_LAT / DIRTER_GEO_LNG (opcionales): ubicación simulada para "ubicación permitida".
 * - TEST_DATA_DIRTER_*: datos de prueba genéricos (ver `datosDirectorio`).
 */
export const datosDirectorio = {
  proveedorFarmacia: () => variable('TEST_DATA_DIRTER_PROVEEDOR_FARMACIA'),
  proveedorLaboratorio: () => variable('TEST_DATA_DIRTER_PROVEEDOR_LAB'),
  direccion: () => variable('TEST_DATA_DIRTER_DIRECCION'),
  departamento: () => variable('TEST_DATA_DIRTER_DEPARTAMENTO'),
  municipio: () => variable('TEST_DATA_DIRTER_MUNICIPIO'),
  latitud: () => variable('TEST_DATA_DIRTER_LATITUD'),
  longitud: () => variable('TEST_DATA_DIRTER_LONGITUD'),
  telefono: () => variable('TEST_DATA_DIRTER_TELEFONO'),
  /** Nombre de una sucursal existente de uso exclusivo para pruebas (S1, S2, S3, F1, S7...). */
  sucursal: (id: string) => variable(`TEST_DATA_DIRTER_SUCURSAL_${id}`),
  /** Zona o localidad para "Buscar por Zona, Localidad" de una sucursal existente. */
  localidad: (id: string) => variable(`TEST_DATA_DIRTER_LOCALIDAD_${id}`),
};

type DirectorioFixtures = {
  directorio: DirectorioTerceriasPage;
  cs: SucursalesPage;
  pendientes: Pendientes;
};

export const test = base.extend<DirectorioFixtures>({
  directorio: async ({ browser }, use) => {
    const url = urlProducto('desarrollos-internos');
    const lat = Number(process.env.DIRTER_GEO_LAT);
    const lng = Number(process.env.DIRTER_GEO_LNG);
    const geo = Number.isFinite(lat) && Number.isFinite(lng) && process.env.DIRTER_GEO_LAT && process.env.DIRTER_GEO_LNG;
    const ctx: BrowserContext = await browser.newContext({
      permissions: ['geolocation'],
      ...(geo ? { geolocation: { latitude: lat, longitude: lng } } : {}),
    });
    const page = await ctx.newPage();
    await use(new DirectorioTerceriasPage(page, url));
    await ctx.close();
  },
  cs: async ({ browser }, use) => {
    // Login de Central Services con TEST_USER_CMS[_<ENTORNO>] / TEST_PASS_CMS[_<ENTORNO>] (src/auth)
    const url = urlProducto('cms');
    // El access_token de CS dura 1 h y el test puede durar más: si CS vuelve a pedir login, se re-autentica una vez.
    const ctx = await contextoUsuario(browser, url, 'cms');
    const page = await ctx.newPage();
    await page.goto(url);
    await use(new SucursalesPage(page, url, (p) => iniciarSesion(p, 'cms')));
    await ctx.close();
  },
  pendientes: async ({}, use, testInfo) => {
    await use(new Pendientes(testInfo));
  },
});

export { expect };
