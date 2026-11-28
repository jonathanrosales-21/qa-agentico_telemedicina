import { expect, type Locator, type Page } from '@playwright/test';
import { WfmMenu } from '../../components/wfm/WfmMenu';

/**
 * Gestión de Horarios de WFM. Textos tomados de los TCs TL-T6550/TL-T6553/TL-T6555:
 * pestañas "Planes Actuales" / "Histórico de Planes", pasos del asistente "Asignación de grupos" /
 * "Asignación de horarios", pestaña "Médicos Generales", botones "Continuar", "Ver más", "Crear Plan".
 */
export class GestionHorariosPage {
  readonly menu: WfmMenu;

  constructor(private readonly page: Page) {
    this.menu = new WfmMenu(page);
  }

  async abrir(): Promise<void> {
    await this.menu.abrir('Gestión de Horarios');
  }

  pestana(nombre: 'Planes Actuales' | 'Histórico de Planes' | 'Médicos Generales'): Locator {
    return this.page.getByRole('tab', { name: nombre });
  }

  get botonCrearPlan(): Locator {
    return this.page.getByRole('button', { name: 'Crear Plan' });
  }

  get botonContinuar(): Locator {
    return this.page.getByRole('button', { name: 'Continuar' });
  }

  get botonesVerMas(): Locator {
    return this.page.getByRole('button', { name: 'Ver más' });
  }

  paso(nombre: 'Asignación de grupos' | 'Asignación de horarios'): Locator {
    return this.page.getByText(nombre, { exact: true }).first();
  }

  /** Abre el plan identificado por el texto visible en el listado (dato WFM_PLAN_MES_ACTUAL). */
  async abrirPlan(textoPlan: string): Promise<void> {
    await this.pestana('Planes Actuales').click();
    await this.page.getByText(textoPlan, { exact: true }).first().click();
    await expect(this.paso('Asignación de grupos')).toBeVisible();
  }

  /** Plan publicado: avanza sin seleccionar grupos (pasos 2-3 de TL-T6550/TL-T6553). */
  async avanzarAAsignacionHorarios(): Promise<void> {
    await this.botonContinuar.click();
    await expect(this.paso('Asignación de horarios')).toBeVisible();
    await this.pestana('Médicos Generales').click();
  }
}
