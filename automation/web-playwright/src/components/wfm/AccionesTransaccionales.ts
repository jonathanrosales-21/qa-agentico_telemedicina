import { expect, type Locator, type Page } from '@playwright/test';

/**
 * Acciones transaccionales que el Rol de simulación debe ocultar (RN-11, CA-20).
 * Los nombres explícitos salen de los TCs TL-T6550/TL-T6553/TL-T6555.
 * El patrón genérico se deriva del texto de la HU ("crear, modificar, eliminar, aprobar,
 * rechazar o reasignar"); es heurístico y no sustituye la confirmación de D-9.
 */
export const ACCIONES_HORARIOS = [
  'Crear Plan',
  'Crear Grupo',
  'Publicar por demanda',
  'Limpiar calendario',
  'Mantenimiento de Eventos',
  'Configurar Asignación',
] as const;

export const ACCIONES_CELDA = [
  'Programar Evento',
  'Eliminar bloques del día',
  'Borrar planificación del día',
] as const;

export const PATRON_TRANSACCIONAL =
  /\b(crear|añadir|agregar|nuevo|nueva|modificar|editar|eliminar|borrar|aprobar|rechazar|reasignar|publicar|guardar)\b/i;

function accionesEn(scope: Page | Locator, nombre: string | RegExp): Locator {
  const opts = { name: nombre, exact: typeof nombre === 'string' } as const;
  return scope
    .getByRole('button', opts)
    .or(scope.getByRole('menuitem', opts))
    .or(scope.getByRole('link', opts));
}

export async function expectSinAcciones(scope: Page | Locator, nombres: readonly string[]): Promise<void> {
  for (const nombre of nombres) {
    await expect(accionesEn(scope, nombre), `No debe mostrarse "${nombre}"`).toHaveCount(0);
  }
}

/** Ninguna acción visible cuyo nombre accesible coincida con el patrón transaccional. */
export async function expectSinAccionesTransaccionales(scope: Page | Locator): Promise<void> {
  const visibles = await nombresTransaccionales(scope);
  expect(visibles, 'Acciones transaccionales visibles en modo simulación').toEqual([]);
}

/** Devuelve los nombres de las acciones visibles que parecen transaccionales. */
export async function nombresTransaccionales(scope: Page | Locator): Promise<string[]> {
  const candidatos = accionesEn(scope, PATRON_TRANSACCIONAL);
  const nombres: string[] = [];
  for (const loc of await candidatos.all()) {
    if (await loc.isVisible()) {
      const n = ((await loc.getAttribute('aria-label')) ?? (await loc.innerText())).trim();
      if (n) nombres.push(n);
    }
  }
  return [...new Set(nombres)];
}

/** Aviso de modo simulación. El texto exacto no está definido en la HU: se busca "simulación". */
export function avisoSimulacion(page: Page): Locator {
  return page.getByText(/modo (de )?simulaci[oó]n|rol de simulaci[oó]n/i).first();
}
