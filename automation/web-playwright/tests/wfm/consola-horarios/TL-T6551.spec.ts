import { test, datoPrueba } from '../../../src/fixtures/wfm.fixtures';
import { ConsolaHorariosPage } from '../../../src/pages/wfm/ConsolaHorariosPage';

/**
 * TL-T6551 - Restricción de acceso a perfiles médicos sin rol Supervisor (HU TL-8312).
 * Paso 1 (Catálogo de médicos de Práctica Médica) es verificación de precondición en otra
 * aplicación: se asume cumplida por los datos de prueba (perfiles COORDINADOR y MEDICO).
 * Datos: WFM_CONSOLA_HORARIOS_PATH (ruta de la consola, no documentada en la HU).
 */
test('TL-T6551 médicos sin rol Supervisor no acceden a la Consola de horarios @TL-T6551 @regression @smoke', async ({ abrirComo }) => {
  const rutaConsola = datoPrueba('WFM_CONSOLA_HORARIOS_PATH');
  test.info().annotations.push({
    type: 'precondicion',
    description: 'Paso 1: el rol del médico en Práctica Médica (no Supervisor) lo garantiza el dato de prueba',
  });

  for (const [perfil, pasos] of [['COORDINADOR', '2-3'], ['MEDICO', '4-5']] as const) {
    const page = await abrirComo(perfil);
    const consola = new ConsolaHorariosPage(page);

    await test.step(`Pasos ${pasos} (${perfil}): al iniciar sesión no se habilita la consola`, async () => {
      await consola.menu.expectAusente('Consola de horarios');
      await consola.expectConsolaNoVisible();
    });

    await test.step(`Pasos ${pasos} (${perfil}): acceso directo por URL no muestra la consola`, async () => {
      await consola.irPorUrl(rutaConsola);
      await consola.expectConsolaNoVisible();
    });
  }
});
