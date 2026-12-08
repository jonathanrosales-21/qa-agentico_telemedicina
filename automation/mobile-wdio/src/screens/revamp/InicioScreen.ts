import { BaseScreen, porDescripcion, porIdRegex, porTexto } from '../BaseScreen';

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
  // TODO selector: confirmar testID de la campana de notificaciones de Inicio (no explorada: faltan credenciales)
  private readonly campanaPorId = porIdRegex('(?i).*(notification|notificacion|bell|campana).*');
  private readonly campanaPorDescripcion = porDescripcion('otificaci');
  // TODO selector: confirmar testID del contador (badge) de no leídas sobre la campana
  private readonly contadorCampana = porIdRegex('(?i).*(notification|notificacion|bell|campana).*(badge|count|counter|contador).*');

  private async campana() {
    const porId = await this.el(this.campanaPorId);
    if (await porId.isExisting()) return porId;
    return this.el(this.campanaPorDescripcion);
  }

  async abrirNotificaciones(): Promise<void> {
    await this.esperarCargada(60_000);
    const campana = await this.campana();
    await campana.waitForDisplayed({ timeoutMsg: 'No se encontró la campana de notificaciones en Inicio' });
    await campana.click();
  }

  /**
   * Número mostrado en el contador de la campana; 0 si no hay contador visible.
   * Si el contador existe pero no muestra número (solo un punto), devuelve 1.
   */
  async contadorNoLeidas(): Promise<number> {
    const badge = await this.el(this.contadorCampana);
    if (!(await badge.isDisplayed().catch(() => false))) return 0;
    const txt = `${await badge.getText().catch(() => '')} ${(await badge.getAttribute('content-desc').catch(() => '')) ?? ''}`;
    const n = txt.match(/\d+/);
    return n ? Number(n[0]) : 1;
  }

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
