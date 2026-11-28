import type { APIRequestContext } from '@playwright/test';
import { test, expect } from '../../../src/fixtures/directorio.fixtures';
import type { EstudioCs } from '../../../src/pages/cms/SucursalesPage';
import { dato } from '../../../src/utils/datos';
import { esperarReflejo, timeoutParaEsperas } from '../../../src/utils/sincronizacion';
import { paso } from '../../../src/utils/evidencia';
import type { Seccion } from '../../../src/pages/desarrollos-internos/DirectorioTerceriasPage';

/**
 * TL-T8187 - DirectorioTercerias - Sincronización con CS - Sección: ubicación según tipo de proveedor y estudios que atiende.
 * HU TL-12133. Entorno: STG (no hay DEV para este producto).
 * Datos: data/desarrollos-internos.stg.json (DIRTER_S2_NOMBRE, DIRTER_S2_PROVEEDOR, DIRTER_F1_NOMBRE).
 *
 * Presencia por sección: se lee /data.json del portal (la fuente que pinta el directorio) para esperar la
 * sincronización y contar apariciones exactas; la sección "Procedimientos" se valida además en la pantalla.
 * S2 se restaura a su configuración original (paso 7) si algún paso la cambió, aunque otro paso falle.
 * Evidencia: captura por paso (src/utils/evidencia.ts) + datos de /data.json en los pasos del portal.
 */
const COD = 'desarrollos-internos';
type Clave = 'FARMACIAS' | 'LABORATORIOS' | 'IMAGENES' | 'PROCEDIMIENTOS';
const CLAVE_ESTUDIO: Record<EstudioCs, Clave> = {
  'Estudios de Laboratorio': 'LABORATORIOS',
  'Estudios de Imagenología': 'IMAGENES',
  Procedimientos: 'PROCEDIMIENTOS',
};
const TODOS: Record<EstudioCs, boolean> = {
  'Estudios de Laboratorio': true,
  'Estudios de Imagenología': true,
  Procedimientos: true,
};

/** Apariciones de una sucursal (nombre exacto, sin espacios sobrantes) por sección en /data.json. */
async function apariciones(request: APIRequestContext, urlPortal: string, nombre: string): Promise<Record<Clave, number>> {
  const res = await request.get(new URL('/data.json', urlPortal).toString(), { headers: { 'Cache-Control': 'no-cache' } });
  expect(res.ok(), `/data.json respondió ${res.status()}`).toBeTruthy();
  const d = (await res.json()) as Record<string, { branchName?: string }[]>;
  const n = nombre.trim().toLowerCase();
  const contar = (k: Clave) => (d[k] ?? []).filter((s) => (s.branchName ?? '').trim().toLowerCase() === n).length;
  return { FARMACIAS: contar('FARMACIAS'), LABORATORIOS: contar('LABORATORIOS'), IMAGENES: contar('IMAGENES'), PROCEDIMIENTOS: contar('PROCEDIMIENTOS') };
}

test('TL-T8187 sección del directorio según tipo de proveedor y estudios que atiende @TL-T8187 @regression', async ({ cs, directorio }, info) => {
  test.setTimeout(timeoutParaEsperas(3));
  const s2 = dato(COD, 'DIRTER_S2_NOMBRE');
  const proveedor = dato(COD, 'DIRTER_S2_PROVEEDOR');
  const f1 = dato(COD, 'DIRTER_F1_NOMBRE');

  await directorio.abrir();
  const urlPortal = directorio.page.url();
  const req = directorio.page.request;
  const abrirS2 = async () => {
    await cs.abrir();
    await cs.filtrarProveedor(proveedor);
    await cs.editar(s2);
  };

  const enCs = { pantallas: { cs: cs.page } };
  const verSeccion = (seccion: Seccion) => ({
    pantallas: { directorio: directorio.page },
    preparar: async () => {
      await directorio.abrir();
      await directorio.irASeccion(seccion);
    },
  });
  const datosDe = (nombre: string) => async () => ({ sucursal: nombre, apariciones: await apariciones(req, urlPortal, nombre) });

  let original: Record<EstudioCs, boolean> | undefined;
  let modificado = false; // solo se restaura si se guardó algún cambio en CS
  await paso('1. En CS editar S2 y anotar sus tipos de estudio', enCs, async () => {
    await abrirS2();
    original = await cs.leerEstudios();
    info.annotations.push({ type: 'configuracion-original', description: JSON.stringify(original) });
    if (Object.values(original).every(Boolean)) {
      info.annotations.push({
        type: 'observacion',
        description: 'S2 ya tenía los tres tipos de estudio activos en CS antes de la prueba (incluido Procedimientos).',
      });
    }
  });

  try {
    const h1 = await paso('2. Activar los tres tipos de estudio en S2 y guardar (H1)', enCs, async () => {
      const cambio = await cs.fijarEstudios(TODOS);
      const h = await cs.guardar();
      expect(h, 'Central Services no permitió guardar S2').not.toBeNull();
      modificado ||= cambio;
      return h as number;
    });

    await paso('3. S2 aparece una sola vez en Laboratorios, Imágenes y Procedimientos (y no en Farmacias)', { ...verSeccion('Procedimientos'), datos: datosDe(s2) }, async () => {
      await esperarReflejo(info, 'S2 con los tres tipos de estudio', h1, async () => {
        const c = await apariciones(req, urlPortal, s2);
        return c.LABORATORIOS === 1 && c.IMAGENES === 1 && c.PROCEDIMIENTOS === 1;
      });
      expect((await apariciones(req, urlPortal, s2)).FARMACIAS, 'S2 no debe aparecer en Farmacias').toBe(0);
      await directorio.abrir();
      await directorio.irASeccion('Procedimientos');
      expect(await directorio.total(), 'Procedimientos sigue en "Mostrando 0 de 0"').toBeGreaterThan(0);
      await expect(directorio.apariciones(s2.trim())).toHaveCount(1);
    });

    const h2 = await paso('4. Desactivar solo Procedimientos en S2 y guardar (H2)', enCs, async () => {
      await abrirS2();
      const cambio = await cs.fijarEstudios({ Procedimientos: false, 'Estudios de Laboratorio': true, 'Estudios de Imagenología': true });
      const h = await cs.guardar();
      expect(h, 'Central Services no permitió guardar S2').not.toBeNull();
      modificado ||= cambio;
      return h as number;
    });

    await paso('5. S2 deja Procedimientos y se mantiene una vez en Laboratorios e Imágenes', { ...verSeccion('Laboratorios clínicos'), datos: datosDe(s2) }, async () => {
      await esperarReflejo(info, 'S2 sin Procedimientos', h2, async () => {
        const c = await apariciones(req, urlPortal, s2);
        return c.PROCEDIMIENTOS === 0 && c.LABORATORIOS === 1 && c.IMAGENES === 1;
      });
    });

    await paso('6. F1 aparece solo en Farmacias', { ...verSeccion('Farmacias'), datos: datosDe(f1) }, async () => {
      const c = await apariciones(req, urlPortal, f1);
      expect(c, `Apariciones de ${f1} por sección`).toEqual({ FARMACIAS: 1, LABORATORIOS: 0, IMAGENES: 0, PROCEDIMIENTOS: 0 });
    });
  } finally {
    if (original && !modificado) {
      // No se guardó nada en CS: solo se cierra el formulario abierto, sin tapar el error original.
      await cs.abrir().catch(() => undefined);
    }
    if (original && modificado) {
      await paso('7. Restaurar en CS la configuración original de S2 y verificar el portal', { pantallas: { cs: cs.page, directorio: directorio.page }, datos: datosDe(s2) }, async () => {
        await abrirS2();
        await cs.fijarEstudios(original as Record<EstudioCs, boolean>);
        const h3 = await cs.guardar();
        expect(h3, 'No se pudo restaurar S2 en Central Services: restaurar a mano').not.toBeNull();
        await esperarReflejo(info, 'S2 restaurada', h3 as number, async () => {
          const c = await apariciones(req, urlPortal, s2);
          return (Object.keys(CLAVE_ESTUDIO) as EstudioCs[]).every(
            (e) => c[CLAVE_ESTUDIO[e]] === ((original as Record<EstudioCs, boolean>)[e] ? 1 : 0),
          );
        });
      });
    }
  }
});
