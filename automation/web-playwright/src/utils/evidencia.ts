import { test, type Page } from '@playwright/test';

/**
 * Evidencia paso a paso (obligatoria en todos los specs).
 *
 * `paso()` reemplaza a `test.step()`: ejecuta el paso con el mismo título numerado ("3. …") y, pase o falle,
 * toma una captura de cada pantalla indicada. Las capturas quedan como `paso-03-<pantalla>.png` en la carpeta
 * de salida del test y como adjunto del reporte; runner_tool las asocia al paso y arma el PDF de evidencia.
 *
 * Ejemplo:
 *   await paso('3. S2 aparece en Procedimientos', { pantallas: { directorio: directorio.page },
 *     preparar: async () => { await directorio.abrir(); await directorio.irASeccion('Procedimientos'); } },
 *     async () => { ... });
 */
export type OpcionesPaso = {
  /** Pantallas a capturar al terminar el paso: nombre corto -> página. */
  pantallas: Record<string, Page | undefined>;
  /** Deja la pantalla mostrando lo que se valida (p. ej. abrir la sección) antes de capturar. No falla el paso. */
  preparar?: () => Promise<void>;
  /** Datos de apoyo del paso (JSON) que se adjuntan como evidencia textual. */
  datos?: () => Promise<unknown> | unknown;
  /** Página completa (true) o solo lo visible (false). Por defecto true. */
  paginaCompleta?: boolean;
};

const NUM_RE = /^\s*(\d+)\s*[.)-]/;

export async function paso<T>(titulo: string, opciones: OpcionesPaso, fn: () => Promise<T>): Promise<T> {
  const m = NUM_RE.exec(titulo);
  if (!m) throw new Error(`El título del paso debe empezar con su número ("3. …"): ${titulo}`);
  const nn = m[1].padStart(2, '0');
  return test.step(titulo, async () => {
    try {
      return await fn();
    } finally {
      await capturar(nn, opciones);
    }
  });
}

async function capturar(nn: string, o: OpcionesPaso): Promise<void> {
  const info = test.info();
  if (o.preparar) await o.preparar().catch(() => undefined);
  for (const [nombre, page] of Object.entries(o.pantallas)) {
    if (!page || page.isClosed()) continue;
    const archivo = info.outputPath(`paso-${nn}-${nombre}.png`);
    try {
      await page.screenshot({ path: archivo, fullPage: o.paginaCompleta ?? true, timeout: 15_000 });
      await info.attach(`paso-${nn}-${nombre}`, { path: archivo, contentType: 'image/png' });
    } catch {
      // Una captura fallida no debe tapar el resultado real del paso.
    }
  }
  if (o.datos) {
    try {
      const datos = await o.datos();
      const archivo = info.outputPath(`paso-${nn}-datos.json`);
      const { writeFile } = await import('node:fs/promises');
      await writeFile(archivo, JSON.stringify(datos, null, 2), 'utf-8');
      await info.attach(`paso-${nn}-datos`, { path: archivo, contentType: 'application/json' });
    } catch {
      /* sin datos de apoyo */
    }
  }
}
