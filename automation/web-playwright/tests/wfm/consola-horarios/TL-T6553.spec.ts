import { test } from '../../../src/fixtures/wfm.fixtures';

/**
 * TL-T6553 - Visualización y actualización de horarios, cambios y bloqueos (HU TL-8312).
 * PENDIENTE: el caso exige que el administrador registre un bloqueo ("Programar Evento") y borre la
 * planificación de un día ("Borrar planificación del día") sobre celdas concretas del calendario,
 * y comparar colores e indicadores en la consola tras "Actualizar". La estructura de la grilla, el
 * formulario de evento y los indicadores no están confirmados contra la app, y el mecanismo de
 * actualización depende de D-3. No se implementa para no inventar selectores ni modificar datos a ciegas.
 */
test.fixme('TL-T6553 consola refleja cambios y bloqueos tras Actualizar @TL-T6553 @regression', async () => {
  // Implementar con ConsolaHorariosPage.botonActualizar y GestionHorariosPage cuando se confirmen
  // los selectores de celda/evento y la respuesta a D-3.
});
