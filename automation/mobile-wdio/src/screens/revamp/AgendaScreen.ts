import { BaseScreen, porTexto } from '../BaseScreen';

/** Agenda del paciente. */
export class AgendaScreen extends BaseScreen {
  // TODO selector: pedir accessibility id a Desarrollo (título Agenda)
  protected readonly ancla = porTexto('Agenda');
  // TODO selector: pedir accessibility id a Desarrollo (estado de la cita)
  private readonly estadoProgramada = porTexto('Programada');
  // TODO selector: pedir accessibility id a Desarrollo (botón Ver detalle de la tarjeta de la cita)
  private readonly botonVerDetalle = porTexto('Ver detalle');

  async citaProgramadaVisible(especialidad: string): Promise<boolean> {
    await this.scrollHasta(especialidad);
    return (await this.verTexto(especialidad)) && (await this.el(this.estadoProgramada).isDisplayed().catch(() => false));
  }

  /** "Ver detalle" de la tarjeta de la especialidad (el primero visible bajo su nombre). */
  async verDetalle(especialidad: string): Promise<void> {
    await this.scrollHasta(especialidad);
    // TODO selector: con ids, usar el botón propio de la tarjeta de la cita
    const y = (await (await this.el(porTexto(especialidad))).getLocation()).y;
    for (const b of await $$(this.botonVerDetalle)) {
      if ((await b.getLocation()).y >= y) { await b.click(); return; }
    }
    throw new Error(`No se encontró "Ver detalle" para la cita de ${especialidad}`);
  }
}
