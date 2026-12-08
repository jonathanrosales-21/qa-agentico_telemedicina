import { BaseScreen, porDescripcion, porTexto } from '../BaseScreen';

/** Home de la App Revamp: aviso de Pendientes, sección "Atención médica" y navegación inferior. */
export class InicioScreen extends BaseScreen {
  // TODO selector: pedir accessibility id a Desarrollo (contenedor del Home)
  protected readonly ancla = porTexto('Pendientes');
  // TODO selector: pedir accessibility id a Desarrollo (tarjeta de la referencia en Pendientes; confirmar texto en Figma 7655-213771)
  private readonly avisoReferencia = porTexto('Agendar');
  // TODO selector: pedir accessibility id a Desarrollo (sección Atención médica)
  private readonly seccionAtencionMedica = 'Atención médica';
  // TODO selector: pedir accessibility id a Desarrollo (estado de la cita)
  private readonly estadoProgramada = porTexto('Programada');
  // TODO selector: pedir accessibility id a Desarrollo (tab Inicio de la barra inferior)
  private readonly tabInicio = porDescripcion('Inicio');
  // TODO selector: pedir accessibility id a Desarrollo (tab Agenda de la barra inferior)
  private readonly tabAgenda = porDescripcion('Agenda');

  async iniciarFlujoReferencia(): Promise<void> {
    await this.esperarCargada(60_000);
    await this.scrollHasta('Pendientes');
    await this.el(this.avisoReferencia).click();
  }

  async irAInicio(): Promise<void> {
    const tab = await this.el(this.tabInicio);
    if (await tab.isExisting()) await tab.click();
    else await this.tocarTexto('Inicio');
  }

  async irAAgenda(): Promise<void> {
    const tab = await this.el(this.tabAgenda);
    if (await tab.isExisting()) await tab.click();
    else await this.tocarTexto('Agenda');
  }

  async mostrarAtencionMedica(): Promise<void> {
    await this.scrollHasta(this.seccionAtencionMedica);
  }

  /** La cita aparece en "Atención médica" como Programada con especialidad, centro y hora. */
  async citaProgramadaVisible(especialidad: string, centro: string, hora?: string): Promise<boolean> {
    await this.mostrarAtencionMedica();
    const ok = (await this.verTexto(this.seccionAtencionMedica))
      && (await this.el(this.estadoProgramada).isDisplayed().catch(() => false))
      && (await this.verTexto(especialidad))
      && (await this.verTexto(centro));
    return ok && (!hora || (await this.verTexto(hora)));
  }
}
