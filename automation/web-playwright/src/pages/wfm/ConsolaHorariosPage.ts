import { expect, type Locator, type Page } from '@playwright/test';
import { WfmMenu } from '../../components/wfm/WfmMenu';

/**
 * Consola de horarios del Médico Supervisor (TL-8312).
 * Textos tomados de la HU y de los TCs: filtros "Nombre del recurso", "Rol o perfil", "Modalidad",
 * "Cambio o bloqueo"; botones "Limpiar filtro" y "Actualizar"; indicador "Sin horario".
 * La ruta URL de la consola no está documentada: llega por WFM_CONSOLA_HORARIOS_PATH.
 */
export class ConsolaHorariosPage {
  readonly menu: WfmMenu;

  constructor(private readonly page: Page) {
    this.menu = new WfmMenu(page);
  }

  async irPorUrl(ruta: string): Promise<void> {
    await this.page.goto(ruta);
  }

  // --- Filtros (RN-19) ---
  filtro(etiqueta: 'Nombre del recurso' | 'Rol o perfil' | 'Modalidad' | 'Cambio o bloqueo'): Locator {
    return this.page.getByLabel(etiqueta, { exact: true });
  }

  get botonLimpiarFiltro(): Locator {
    return this.page.getByRole('button', { name: 'Limpiar filtro' });
  }

  get botonActualizar(): Locator {
    return this.page.getByRole('button', { name: 'Actualizar' });
  }

  async buscarRecurso(texto: string): Promise<void> {
    await this.filtro('Nombre del recurso').fill(texto);
  }

  // --- Recursos ---
  recurso(nombre: string): Locator {
    return this.page.getByText(nombre, { exact: true });
  }

  async expectRecursosVisibles(nombres: string[]): Promise<void> {
    for (const n of nombres) await expect(this.recurso(n).first(), `Recurso "${n}"`).toBeVisible();
  }

  async expectRecursoAusente(nombre: string): Promise<void> {
    await expect(this.recurso(nombre)).toHaveCount(0);
  }

  get indicadorSinHorario(): Locator {
    return this.page.getByText('Sin horario', { exact: true });
  }

  async abrirAgenda(nombre: string): Promise<void> {
    await this.recurso(nombre).first().click();
  }

  /** La consola está visible si aparecen sus filtros propios. */
  async expectConsolaVisible(): Promise<void> {
    await expect(this.filtro('Nombre del recurso')).toBeVisible();
    await expect(this.botonActualizar).toBeVisible();
  }

  async expectConsolaNoVisible(): Promise<void> {
    await expect(this.filtro('Nombre del recurso')).toHaveCount(0);
    await expect(this.botonActualizar).toHaveCount(0);
  }
}
