import { test, expect, datoPrueba, listaPrueba } from '../../../src/fixtures/wfm.fixtures';
import { ConsolaHorariosPage } from '../../../src/pages/wfm/ConsolaHorariosPage';

/**
 * TL-T6552 - Filtros dinámicos y limpieza de filtros de la Consola de horarios (HU TL-8312).
 * Datos: WFM_SUP_INTEGRANTES ('|'), WFM_SUP_INTEGRANTE_PARCIAL_NOMBRE, WFM_SUP_INTEGRANTE_CODIGO,
 * WFM_SUP_INTEGRANTE_CODIGO_NOMBRE (nombre del integrante de ese código),
 * WFM_OTRO_GRUPO_MEDICO_NOMBRE, WFM_OTRO_GRUPO_MEDICO_CODIGO.
 * Los filtros de selección (Rol o perfil, Modalidad, Cambio o bloqueo) dependen de D-8:
 * tipo de control y valores no confirmados, quedan pendientes.
 */
test('TL-T6552 filtros dinámicos y Limpiar filtro en la Consola de horarios @TL-T6552 @regression', async ({ abrirComo, pendientes }) => {
  const integrantes = listaPrueba('WFM_SUP_INTEGRANTES');
  const parcial = datoPrueba('WFM_SUP_INTEGRANTE_PARCIAL_NOMBRE');
  const codigo = datoPrueba('WFM_SUP_INTEGRANTE_CODIGO');
  const nombreCodigo = datoPrueba('WFM_SUP_INTEGRANTE_CODIGO_NOMBRE');
  const otroNombre = datoPrueba('WFM_OTRO_GRUPO_MEDICO_NOMBRE');
  const otroCodigo = datoPrueba('WFM_OTRO_GRUPO_MEDICO_CODIGO');

  const page = await abrirComo('SUPERVISOR');
  const consola = new ConsolaHorariosPage(page);

  await test.step('Paso 1: filtros visibles sin valores y todos los integrantes listados', async () => {
    for (const f of ['Nombre del recurso', 'Rol o perfil', 'Modalidad', 'Cambio o bloqueo'] as const) {
      await expect(consola.filtro(f)).toBeVisible();
    }
    await expect(consola.filtro('Nombre del recurso')).toHaveValue('');
    await expect(consola.botonLimpiarFiltro).toBeVisible();
    await consola.expectRecursosVisibles(integrantes);
  });

  await test.step('Paso 2: búsqueda parcial por nombre actualiza dinámicamente', async () => {
    await consola.buscarRecurso(parcial);
    const coinciden = integrantes.filter((n) => n.toLowerCase().includes(parcial.toLowerCase()));
    const noCoinciden = integrantes.filter((n) => !coinciden.includes(n));
    await consola.expectRecursosVisibles(coinciden);
    for (const n of noCoinciden) await consola.expectRecursoAusente(n);
  });

  await test.step('Paso 3: búsqueda por código muestra solo ese integrante', async () => {
    await consola.buscarRecurso(codigo);
    await consola.expectRecursosVisibles([nombreCodigo]);
    for (const n of integrantes.filter((x) => x !== nombreCodigo)) await consola.expectRecursoAusente(n);
  });

  await test.step('Paso 4: nombre y código de otro grupo no devuelven resultados', async () => {
    for (const valor of [otroNombre, otroCodigo]) {
      await consola.buscarRecurso(valor);
      await consola.expectRecursoAusente(otroNombre);
      for (const n of integrantes) await consola.expectRecursoAusente(n);
    }
  });

  pendientes.add('Pasos 5-9', 'filtros Rol o perfil, Modalidad (Planilla/Servicios Profesionales/Híbrido) y Cambio o bloqueo: tipo de control, valores y combinabilidad pendientes de D-8; mapa integrante->rol/modalidad no disponible como dato de prueba');

  await test.step('Paso 10: Limpiar filtro restablece la consulta', async () => {
    await consola.buscarRecurso(parcial);
    await consola.botonLimpiarFiltro.click();
    await expect(consola.filtro('Nombre del recurso')).toHaveValue('');
    await consola.expectRecursosVisibles(integrantes);
  });

  pendientes.cerrar();
});
