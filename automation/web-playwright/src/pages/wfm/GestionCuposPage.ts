import { type Page } from '@playwright/test';
import { WfmMenu } from '../../components/wfm/WfmMenu';
import { nombresTransaccionales } from '../../components/wfm/AccionesTransaccionales';

/**
 * Gestión de cupos de WFM. La HU y el TC TL-T6556 no detallan sus controles:
 * las acciones transaccionales se descubren en la sesión del administrador y se usan como referencia.
 */
export class GestionCuposPage {
  readonly menu: WfmMenu;

  constructor(private readonly page: Page) {
    this.menu = new WfmMenu(page);
  }

  async abrir(): Promise<void> {
    await this.menu.abrir('Gestión de cupos');
    await this.page.waitForLoadState('networkidle');
  }

  async accionesTransaccionalesVisibles(): Promise<string[]> {
    return nombresTransaccionales(this.page);
  }
}
