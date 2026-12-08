import { Then, When } from '@wdio/cucumber-framework';
import { expect } from '@wdio/globals';
import { paso } from '../../src/utils/evidencia';
import { volcarPantalla } from '../../src/utils/exploracion';
import { InicioScreen } from '../../src/screens/revamp/InicioScreen';
import { NotificacionesScreen } from '../../src/screens/revamp/NotificacionesScreen';

/**
 * Notificaciones del paciente (escenario solicitado por QA, @sin-tc: aún sin caso en Zephyr).
 * Abre y lee TODAS las no leídas de la cuenta de prueba (autorizado) y verifica que no quede ninguna:
 * ni en la lista (pestaña "Sin leer"), ni en el encabezado "N sin leer", ni en la campana de Inicio.
 * Evidencia: results/artifacts/sin-tc-<escenario>/paso-NN-<pantalla>.png (antes y después).
 * Los datos de apoyo solo llevan conteos (las tarjetas incluyen el nombre del paciente).
 */
const inicio = new InicioScreen();
const notificaciones = new NotificacionesScreen();

type Estado = {
  campanaAntes?: number; badgeAntes?: string | null; encabezadoAntes?: number; listaAntes?: number;
  abiertas?: number; metodo?: string;
  encabezadoDespues?: number; listaDespues?: number; campanaDespues?: number; badgeDespues?: string | null;
};
const estado: Estado = {};

const MIN = 60_000;

When('paso 1: abre las notificaciones desde la campana de Inicio', { timeout: 15 * MIN }, async () => {
  for (const k of Object.keys(estado)) delete (estado as Record<string, unknown>)[k];
  await paso(
    '1. Abrir las notificaciones desde la campana de Inicio.',
    {
      pantallas: ['notificaciones-antes'],
      preparar: () => notificaciones.irAlInicioDeLaLista(),
      datos: () => ({
        campana_no_leidas_antes: estado.campanaAntes, badge_antes: estado.badgeAntes,
        encabezado_sin_leer_antes: estado.encabezadoAntes, lista_no_leidas_antes: estado.listaAntes,
      }),
    },
    async (ctx) => {
      await inicio.esperarCargada(60_000);
      await volcarPantalla('inicio');
      estado.campanaAntes = await inicio.contadorNoLeidas();
      estado.badgeAntes = await inicio.textoContador();
      await ctx.capturar('inicio-antes');
      await inicio.abrirNotificaciones();
      await notificaciones.esperarCargada();
      await volcarPantalla('notificaciones');
      estado.encabezadoAntes = await notificaciones.contadorEncabezado();
      estado.listaAntes = await notificaciones.contarNoLeidasEnLista();
      console.log(`[notificaciones] antes: campana=${estado.campanaAntes} badge=${estado.badgeAntes} encabezado=${estado.encabezadoAntes} lista=${estado.listaAntes}`);
    },
  );
});

When('paso 2: abre y lee cada notificación no leída hasta el final de la lista', { timeout: 60 * MIN }, async () => {
  await paso(
    '2. Abrir una a una las notificaciones no leídas, con scroll hasta el final de la lista.',
    { pantallas: ['notificaciones-leidas'], datos: () => ({ abiertas: estado.abiertas, metodo: estado.metodo }) },
    async (ctx) => {
      estado.metodo = 'una a una';
      estado.abiertas = await notificaciones.leerTodasUnaAUna({
        reabrir: () => inicio.abrirNotificaciones(),
        alAbrirPrimera: () => ctx.capturar('primera-notificacion-abierta'),
      });
      console.log(`[notificaciones] abiertas una a una: ${estado.abiertas}`);
      // Respaldo: "Marcar todas como leídas" solo si quedaron no leídas que no se pudieron abrir una a una.
      if ((await notificaciones.contadorEncabezado()) > 0 && (await notificaciones.marcarTodasDisponible())) {
        await notificaciones.marcarTodasComoLeidas();
        estado.metodo = 'una a una + "Marcar todas como leídas" (respaldo)';
      }
    },
  );
});

Then('paso 3: la lista no tiene notificaciones sin leer', { timeout: 15 * MIN }, async () => {
  await paso(
    '3. Verificar que en la lista no queda ninguna notificación sin leer.',
    {
      pantallas: ['notificaciones-despues'],
      preparar: () => notificaciones.irAlInicioDeLaLista(),
      datos: () => ({
        encabezado_sin_leer_antes: estado.encabezadoAntes, lista_no_leidas_antes: estado.listaAntes,
        abiertas: estado.abiertas,
        encabezado_sin_leer_despues: estado.encabezadoDespues, lista_no_leidas_despues: estado.listaDespues,
      }),
    },
    async (ctx) => {
      // Pestaña "Leídas" como apoyo visual; luego se verifica en "Sin leer".
      await notificaciones.verLeidas();
      await ctx.capturar('notificaciones-leidas-tab');
      await notificaciones.verSinLeer();
      estado.listaDespues = await notificaciones.contarNoLeidasEnLista();
      estado.encabezadoDespues = await notificaciones.contadorEncabezado();
      console.log(`[notificaciones] después: encabezado=${estado.encabezadoDespues} lista=${estado.listaDespues}`);
      expect(estado.listaDespues).toBe(0);
      expect(estado.encabezadoDespues).toBe(0);
    },
  );
});

Then('paso 4: la campana de Inicio no muestra contador de no leídas', async () => {
  await paso(
    '4. Volver a Inicio y verificar que la campana no muestra contador de no leídas.',
    {
      pantallas: ['inicio-despues'],
      datos: () => ({
        campana_no_leidas_antes: estado.campanaAntes, badge_antes: estado.badgeAntes,
        campana_no_leidas_despues: estado.campanaDespues, badge_despues: estado.badgeDespues,
      }),
    },
    async () => {
      await notificaciones.volverAInicio();
      await inicio.esperarCargada();
      estado.campanaDespues = await inicio.contadorNoLeidas();
      estado.badgeDespues = await inicio.textoContador();
      console.log(`[notificaciones] campana después: ${estado.campanaDespues} badge=${estado.badgeDespues}`);
      expect(estado.badgeDespues).toBeNull();
      expect(estado.campanaDespues).toBe(0);
    },
  );
});
