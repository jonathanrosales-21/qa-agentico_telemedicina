import { Then, When } from '@wdio/cucumber-framework';
import { expect } from '@wdio/globals';
import { paso } from '../../src/utils/evidencia';
import { volcarPantalla } from '../../src/utils/exploracion';
import { InicioScreen } from '../../src/screens/revamp/InicioScreen';
import { NotificacionesScreen } from '../../src/screens/revamp/NotificacionesScreen';

/**
 * Notificaciones del paciente (escenario solicitado por QA, @sin-tc: aún sin caso en Zephyr).
 * Abre y lee TODAS las no leídas de la cuenta de prueba (autorizado) y verifica que no quede ninguna.
 * Evidencia: results/artifacts/sin-tc-<escenario>/paso-NN-<pantalla>.png (antes y después).
 */
const inicio = new InicioScreen();
const notificaciones = new NotificacionesScreen();

const estado: { contadorAntes?: number; noLeidasAntes?: number; abiertas?: number; metodo?: string; noLeidasDespues?: number; contadorDespues?: number } = {};

When('paso 1: abre las notificaciones desde la campana de Inicio', async () => {
  for (const k of Object.keys(estado)) delete (estado as Record<string, unknown>)[k];
  await paso(
    '1. Abrir las notificaciones desde la campana de Inicio.',
    { pantallas: ['notificaciones-antes'], datos: () => ({ contador_campana_antes: estado.contadorAntes, no_leidas_antes: estado.noLeidasAntes }) },
    async (ctx) => {
      await inicio.esperarCargada(60_000);
      await volcarPantalla('inicio');
      estado.contadorAntes = await inicio.contadorNoLeidas();
      await ctx.capturar('inicio-antes');
      await inicio.abrirNotificaciones();
      await notificaciones.esperarCargada();
      await volcarPantalla('notificaciones');
      estado.noLeidasAntes = await notificaciones.contarNoLeidas();
    },
  );
});

When('paso 2: abre y lee cada notificación no leída hasta el final de la lista', async () => {
  await paso(
    '2. Abrir una a una las notificaciones no leídas, con scroll hasta el final de la lista.',
    { pantallas: ['notificaciones-leidas'], datos: () => ({ abiertas: estado.abiertas, metodo: estado.metodo }) },
    async () => {
      estado.abiertas = await notificaciones.leerTodasUnaAUna();
      estado.metodo = 'una a una';
      // Respaldo: "Marcar todas como leídas" solo si quedaron no leídas que no se pudieron abrir una a una.
      if ((await notificaciones.contarNoLeidas()) > 0 && (await notificaciones.marcarTodasDisponible())) {
        await notificaciones.marcarTodasComoLeidas();
        estado.metodo = 'una a una + "Marcar todas como leídas" (respaldo)';
      }
    },
  );
});

Then('paso 3: la lista no tiene notificaciones sin leer', async () => {
  await paso(
    '3. Verificar que en la lista no queda ninguna notificación sin leer.',
    {
      pantallas: ['notificaciones-despues'],
      preparar: () => notificaciones.irAlInicioDeLaLista(),
      datos: () => ({ no_leidas_antes: estado.noLeidasAntes, abiertas: estado.abiertas, no_leidas_despues: estado.noLeidasDespues }),
    },
    async () => {
      estado.noLeidasDespues = await notificaciones.contarNoLeidas();
      expect(estado.noLeidasDespues).toBe(0);
    },
  );
});

Then('paso 4: la campana de Inicio no muestra contador de no leídas', async () => {
  await paso(
    '4. Volver a Inicio y verificar que la campana no muestra contador de no leídas.',
    { pantallas: ['inicio-despues'], datos: () => ({ contador_campana_antes: estado.contadorAntes, contador_campana_despues: estado.contadorDespues }) },
    async () => {
      await notificaciones.volverAInicio();
      await inicio.esperarCargada();
      estado.contadorDespues = await inicio.contadorNoLeidas();
      expect(estado.contadorDespues).toBe(0);
    },
  );
});
