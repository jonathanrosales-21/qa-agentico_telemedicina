import { type Locator, type Page } from '@playwright/test';
import { WfmMenu } from '../../components/wfm/WfmMenu';

/**
 * Gestión de Equipos > Roles. Textos tomados del TC TL-T6554 y de la HU:
 * "Crear Rol", campos Nombre / Descripción / Permisos de Navegación, opción "Rol de simulación"
 * (antes "Modo de solo lectura") y botón "Añadir rol".
 */
export class RolesPage {
  readonly menu: WfmMenu;

  constructor(private readonly page: Page) {
    this.menu = new WfmMenu(page);
  }

  async abrir(): Promise<void> {
    await this.menu.abrir('Gestión de Equipos', 'Roles');
  }

  get botonCrearRol(): Locator {
    return this.page.getByRole('button', { name: 'Crear Rol' });
  }

  get campoNombre(): Locator {
    return this.page.getByLabel('Nombre', { exact: true });
  }

  get campoDescripcion(): Locator {
    return this.page.getByLabel('Descripción', { exact: true });
  }

  get permisosNavegacion(): Locator {
    return this.page.getByText('Permisos de Navegación', { exact: true });
  }

  get opcionRolSimulacion(): Locator {
    return this.page.getByText('Rol de simulación', { exact: true });
  }

  get opcionSoloLectura(): Locator {
    return this.page.getByText('Modo de solo lectura');
  }

  get botonAnadirRol(): Locator {
    return this.page.getByRole('button', { name: 'Añadir rol' });
  }
}
