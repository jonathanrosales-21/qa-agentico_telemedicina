import { test, expect } from '../../../src/fixtures/wfm.fixtures';
import { RolesPage } from '../../../src/pages/wfm/RolesPage';
import { GestionHorariosPage } from '../../../src/pages/wfm/GestionHorariosPage';
import { avisoSimulacion } from '../../../src/components/wfm/AccionesTransaccionales';

/**
 * TL-T6554 - Configuración y alcance del Rol de simulación (HU TL-8312).
 * Para no crear roles en cada ejecución, el alta del rol (pasos 4-6) queda pendiente hasta definir
 * datos de prueba y limpieza. Los pasos 7-8 usan el perfil PRUEBA, que ya debe tener asignado el rol
 * de simulación con las rutas Gestión de cupos, Gestión de Horarios y Grupos.
 */
test('TL-T6554 opción Rol de simulación en la gestión de roles y su alcance @TL-T6554 @regression', async ({ abrirComo, pendientes }) => {
  await test.step('Pasos 1-2: formulario Crear Rol muestra Rol de simulación y no Modo de solo lectura', async () => {
    const admin = await abrirComo('ADMIN');
    const roles = new RolesPage(admin);
    await roles.abrir();
    await roles.botonCrearRol.click();
    await expect(roles.campoNombre).toBeVisible();
    await expect(roles.campoDescripcion).toBeVisible();
    await expect(roles.permisosNavegacion).toBeVisible();
    await expect(roles.opcionRolSimulacion).toBeVisible();
    await expect(roles.opcionSoloLectura).toHaveCount(0);
    pendientes.add('Paso 3', 'texto exacto de la descripción de "Rol de simulación" no definido en la HU (solo "ajuste de su descripción")');
  });

  pendientes.add('Pasos 4-6', 'alta, edición y asignación del rol "Jefatura simulación QA": requiere estrategia de datos/limpieza y textos del mensaje de éxito y etiqueta del listado');

  const page = await abrirComo('PRUEBA');
  const horarios = new GestionHorariosPage(page);

  await test.step('Paso 7: menú con los módulos del rol', async () => {
    await horarios.menu.expectVisible('Gestión de Horarios');
    await horarios.menu.expectVisible('Gestión de cupos');
    pendientes.add('Paso 7', 'verificar que el menú muestra "únicamente" las rutas del rol: contenedor del menú no confirmado');
  });

  await test.step('Paso 8: Gestión de Horarios con aviso de simulación y sin Crear Plan', async () => {
    await horarios.abrir();
    await expect(avisoSimulacion(page)).toBeVisible();
    await expect(horarios.botonCrearPlan).toHaveCount(0);
  });

  pendientes.add('Paso 9', 'ruta adicional Grupos conserva crear/editar/eliminar: nombres de esas acciones no documentados');
  pendientes.cerrar();
});
