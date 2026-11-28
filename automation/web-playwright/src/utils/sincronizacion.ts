import { expect, type TestInfo } from '@playwright/test';
import { numero } from './entorno';

/**
 * Ventanas de sincronización CS -> Directorio de Tercerías (TL-12133):
 * - Esperado: el cambio se ve antes de H + 15 min.
 * - Entre 15 y 30 min: se registra como observación para DEV (revisión de logs), no falla el paso.
 * - Sin reflejo a los 30 min: es defecto (el poll falla).
 * Los límites y el intervalo se pueden acortar por entorno solo para depurar el script.
 */
export const MIN = 60_000;
export const LIMITE_ESPERADO_MS = numero('DIRTER_SYNC_ESPERADO_MIN', 15) * MIN;
export const LIMITE_DEFECTO_MS = numero('DIRTER_SYNC_DEFECTO_MIN', 30) * MIN;
export const INTERVALO_MS = numero('DIRTER_SYNC_INTERVALO_SEG', 30) * 1000;

/** Timeout de test para N esperas de sincronización más un margen de operación. */
export function timeoutParaEsperas(esperas: number, margenMin = 15): number {
  return esperas * LIMITE_DEFECTO_MS + margenMin * MIN;
}

/**
 * Repite `condicion` (que debe recargar el portal) hasta que devuelva true o se cumpla H + 30 min.
 * @param h Instante (ms) en que se guardó el cambio en CS.
 */
export async function esperarReflejo(
  info: TestInfo,
  descripcion: string,
  h: number,
  condicion: () => Promise<boolean>,
): Promise<void> {
  const restante = Math.max(h + LIMITE_DEFECTO_MS - Date.now(), INTERVALO_MS);
  await expect
    .poll(condicion, {
      message: `${descripcion}: no se reflejó en el directorio antes de H + ${LIMITE_DEFECTO_MS / MIN} min`,
      timeout: restante,
      intervals: [INTERVALO_MS],
    })
    .toBe(true);
  const transcurrido = Date.now() - h;
  if (transcurrido > LIMITE_ESPERADO_MS) {
    info.annotations.push({
      type: 'observacion',
      description: `${descripcion}: se reflejó a los ${Math.round(transcurrido / MIN)} min (entre 15 y 30 min). Revisar logs con DEV.`,
    });
  }
}
