import { type Locator, type Page } from '@playwright/test';

/**
 * Práctica Médica (DoctorSV) › pantalla de inicio tras el login. Verificado contra DEV el 08-dic-2026:
 * - URL "/(S(<id>))/Default#t2"; título de la pestaña = nombre de la compañía ("DoctorSV Dev").
 * - Cabecera con la compañía y "<sucursal> - <departamento> - <fecha>" (p. ej. "CEX - TELEMEDICINA - …").
 * - Panel de módulos (Kendo ListView #ctl00_nc001_CoreWelcome_lvwWelcomeModules) con tarjetas "Mis Opciones" y
 *   "Práctica médica"; a la derecha "Recently used options" (p. ej. "Agenda médica").
 * - El menú lateral izquierdo (iconos) repite los módulos; sus textos existen ocultos en el DOM, por eso los
 *   localizadores se acotan al panel de módulos.
 */
export class InicioPracticaMedicaPage {
  readonly panelModulos: Locator;
  readonly opcionesRecientes: Locator;

  constructor(readonly page: Page) {
    this.panelModulos = page.locator('#ctl00_nc001_CoreWelcome_lvwWelcomeModules');
    this.opcionesRecientes = page.getByText('Recently used options', { exact: true });
  }

  modulo(nombre: string): Locator {
    return this.panelModulos.getByText(nombre, { exact: true });
  }

  /** Textos visibles del panel de módulos (nombre de cada tarjeta y su pie, p. ej. "Assist"). */
  async textosModulos(): Promise<string[]> {
    return (await this.panelModulos.innerText()).split(/\r?\n/).map((t) => t.trim()).filter(Boolean);
  }
}
