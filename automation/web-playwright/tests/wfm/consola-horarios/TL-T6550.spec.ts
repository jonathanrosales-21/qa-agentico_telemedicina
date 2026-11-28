import { test, expect, datoPrueba, listaPrueba } from '../../../src/fixtures/wfm.fixtures';
import { ConsolaHorariosPage } from '../../../src/pages/wfm/ConsolaHorariosPage';
import { GestionHorariosPage } from '../../../src/pages/wfm/GestionHorariosPage';
import {
  ACCIONES_CELDA,
  expectSinAcciones,
  expectSinAccionesTransaccionales,
} from '../../../src/components/wfm/AccionesTransaccionales';

/**
 * TL-T6550 - Acceso del Médico Supervisor y consulta mensual del grupo asignado (HU TL-8312).
 * Datos de prueba por entorno: WFM_PLAN_MES_ACTUAL, WFM_SUP_GRUPO, WFM_SUP_INTEGRANTES (separados por '|'),
 * WFM_SUP_INTEGRANTE_SIN_HORARIO, WFM_SUP_INTEGRANTE_CON_HORARIO, WFM_OTRO_GRUPO_MEDICO_NOMBRE.
 */
test('TL-T6550 Médico Supervisor accede a la Consola de horarios y consulta solo su grupo @TL-T6550 @regression @smoke @e2e-critico', async ({ abrirComo, pendientes }) => {
  const plan = datoPrueba('WFM_PLAN_MES_ACTUAL');
  const grupo = datoPrueba('WFM_SUP_GRUPO');
  const integrantes = listaPrueba('WFM_SUP_INTEGRANTES');
  const sinHorario = datoPrueba('WFM_SUP_INTEGRANTE_SIN_HORARIO');
  const conHorario = datoPrueba('WFM_SUP_INTEGRANTE_CON_HORARIO');
  const otroGrupo = datoPrueba('WFM_OTRO_GRUPO_MEDICO_NOMBRE');

  await test.step('Pasos 1-4: administrador abre el plan del mes en Asignación de horarios', async () => {
    const admin = await abrirComo('ADMIN');
    const horarios = new GestionHorariosPage(admin);
    await horarios.abrir();
    await horarios.abrirPlan(plan);
    await horarios.avanzarAAsignacionHorarios();
    await expect(admin.getByText(grupo, { exact: true }).first()).toBeVisible();
    pendientes.add('Paso 4', 'registro de la programación por integrante en la grilla de Gestión de Horarios: estructura DOM no confirmada');
  });

  const page = await abrirComo('SUPERVISOR');
  const consola = new ConsolaHorariosPage(page);

  await test.step('Paso 5: el Supervisor llega directo a la Consola de horarios', async () => {
    await consola.expectConsolaVisible();
    pendientes.add('Paso 5', 'panel lateral con nombre, rol "Supervisor" y código: selectores no confirmados');
  });

  await test.step('Paso 6: menú limitado a Consola de horarios', async () => {
    await consola.menu.expectVisible('Consola de horarios');
    for (const modulo of ['Gestión de Horarios', 'Gestión de cupos', 'Gestión de Equipos']) {
      await consola.menu.expectAusente(modulo);
    }
    pendientes.add('Paso 6', 'nombres exactos de notificaciones/agenda/estadísticas y de la opción de cerrar sesión no documentados (D-7, D-10)');
  });

  await test.step('Paso 7: encabezado con el grupo asignado', async () => {
    await expect(page.getByText(grupo, { exact: true }).first()).toBeVisible();
    pendientes.add('Paso 7', 'formato de mes/año, número de integrantes, estado del plan y ausencia de selector de mes/vistas no definidos (D-5)');
  });

  await test.step('Paso 8: solo integrantes del grupo, incluido el Supervisor', async () => {
    await consola.expectRecursosVisibles(integrantes);
    pendientes.add('Paso 8', 'comparación de la programación celda a celda con Gestión de Horarios (D-10 para la propia del Supervisor)');
  });

  await test.step('Paso 9: médico de otro grupo no aparece', async () => {
    await consola.expectRecursoAusente(otroGrupo);
  });

  await test.step('Paso 10: integrante sin programación indica "Sin horario"', async () => {
    await expect(consola.recurso(sinHorario).first()).toBeVisible();
    await expect(consola.indicadorSinHorario.first()).toBeVisible();
    pendientes.add('Paso 10', 'asociar "Sin horario" a la fila del recurso e indicador de recursos con planificación: estructura no confirmada (D-6)');
  });

  await test.step('Paso 11: agenda mensual sin acciones transaccionales', async () => {
    await consola.abrirAgenda(conHorario);
    await expectSinAcciones(page, ACCIONES_CELDA);
    await expectSinAccionesTransaccionales(page);
  });

  pendientes.add('Paso 12', 'selección de una celda con programación en la consola: selector de celda no confirmado');
  pendientes.cerrar();
});
