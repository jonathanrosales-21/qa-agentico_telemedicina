import { test, expect, datoPrueba } from '../../../src/fixtures/wfm.fixtures';
import { GestionHorariosPage } from '../../../src/pages/wfm/GestionHorariosPage';
import {
  ACCIONES_HORARIOS,
  avisoSimulacion,
  expectSinAcciones,
} from '../../../src/components/wfm/AccionesTransaccionales';

/**
 * TL-T6555 - Consulta de la planificación con Rol de simulación en Gestión de Horarios (HU TL-8312).
 * Datos: WFM_PLAN_MES_ACTUAL (texto del plan del mes en curso en el listado).
 */
test('TL-T6555 Gestión de Horarios en modo simulación solo permite consultar @TL-T6555 @regression', async ({ abrirComo, pendientes }) => {
  const plan = datoPrueba('WFM_PLAN_MES_ACTUAL');
  const page = await abrirComo('SIMULACION');
  const horarios = new GestionHorariosPage(page);

  await test.step('Pasos 1-2: aviso de simulación y sin Crear Plan', async () => {
    await horarios.abrir();
    await expect(avisoSimulacion(page)).toBeVisible();
    await expect(horarios.botonCrearPlan).toHaveCount(0);
  });

  await test.step('Paso 3: cambio de pestañas Histórico de Planes / Planes Actuales', async () => {
    await horarios.pestana('Histórico de Planes').click();
    await expect(horarios.pestana('Histórico de Planes')).toHaveAttribute('aria-selected', 'true');
    await horarios.pestana('Planes Actuales').click();
    await expect(horarios.pestana('Planes Actuales')).toHaveAttribute('aria-selected', 'true');
    pendientes.add('Paso 3', 'buscador de planes por mes: etiqueta/placeholder no documentados');
  });

  await test.step('Paso 4: abrir el plan en Asignación de grupos', async () => {
    await horarios.abrirPlan(plan);
  });

  await test.step('Paso 5: Ver más disponible y sin Crear Grupo', async () => {
    await horarios.botonesVerMas.first().click();
    await expectSinAcciones(page, ['Crear Grupo']);
    pendientes.add('Paso 5', 'opción "ver la sanitización": nombre del control no documentado');
  });

  await test.step('Pasos 6-7: Asignación de horarios sin acciones de gestión', async () => {
    await page.keyboard.press('Escape');
    await horarios.avanzarAAsignacionHorarios();
    await expectSinAcciones(page, ACCIONES_HORARIOS);
    pendientes.add('Paso 7', 'buscador de doctores y ausencia del formulario de turno/almuerzos/descansos: selectores no confirmados');
  });

  pendientes.add('Pasos 8-10', 'menú de celda (Programar Evento, Eliminar bloques del día, Borrar planificación del día), detalle del horario y vista previa sin publicar/guardar: selector de celda y botones de vista previa no confirmados (D-9)');
  pendientes.cerrar();
});
