import { test, expect } from '../../../src/fixtures/wfm.fixtures';
import { GestionCuposPage } from '../../../src/pages/wfm/GestionCuposPage';
import { avisoSimulacion, expectSinAcciones } from '../../../src/components/wfm/AccionesTransaccionales';

/**
 * TL-T6556 - Consulta de Gestión de cupos con Rol de simulación (HU TL-8312).
 * Las acciones transaccionales se descubren en la sesión del administrador (paso 2) y se
 * verifica que no se muestren al usuario con Rol de simulación (paso 4).
 */
test('TL-T6556 Gestión de cupos en modo simulación oculta las acciones transaccionales @TL-T6556 @regression', async ({ abrirComo, pendientes }) => {
  let referencia: string[] = [];

  await test.step('Pasos 1-2: el administrador ve las acciones transaccionales de referencia', async () => {
    const admin = await abrirComo('ADMIN');
    const cupos = new GestionCuposPage(admin);
    await cupos.abrir();
    referencia = await cupos.accionesTransaccionalesVisibles();
    expect(referencia.length, 'El administrador debe tener al menos una acción transaccional').toBeGreaterThan(0);
    test.info().annotations.push({ type: 'referencia', description: referencia.join(', ') });
  });

  await test.step('Pasos 3-4: con Rol de simulación hay aviso y no se muestran esas acciones', async () => {
    const page = await abrirComo('SIMULACION');
    const cupos = new GestionCuposPage(page);
    await cupos.abrir();
    await expect(avisoSimulacion(page)).toBeVisible();
    await expectSinAcciones(page, referencia);
  });

  pendientes.add('Pasos 5-6', 'detalle de un registro de cupos y componentes de consulta (búsqueda, filtros, calendario): controles no documentados en HU/TC (D-9)');
  pendientes.cerrar();
});
