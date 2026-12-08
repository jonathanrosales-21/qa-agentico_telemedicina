import { BaseScreen, porTexto } from '../BaseScreen';

/** "Citas con especialistas confirmadas". Pantalla del defecto TL-17043 (médico mostrado). */
export class ConfirmacionCitaScreen extends BaseScreen {
  // TODO selector: pedir accessibility id a Desarrollo (título de la confirmación)
  protected readonly ancla = porTexto('Citas con especialistas confirmadas');
  // TODO selector: pedir accessibility id a Desarrollo (botón Ir a Inicio)
  private readonly botonIrAInicio = porTexto('Ir a Inicio');
  // TODO selector: pedir accessibility id a Desarrollo (valor del médico; hoy: texto tras la etiqueta "Médico" o que empieza con Dr./Dra.)
  private readonly etiquetaMedico = /^m[eé]dico(\s+especialista)?\b\s*:?/i;
  private readonly prefijoDoctor = /^dr(a)?\.?\s/i;

  /** Médico que muestra la confirmación (debe ser el especialista que atiende, no el que refiere). */
  async medicoMostrado(): Promise<string | undefined> {
    const porEtiqueta = await this.valorDeEtiqueta(this.etiquetaMedico);
    if (porEtiqueta) return porEtiqueta;
    return (await this.textosVisibles()).find((t) => this.prefijoDoctor.test(t));
  }

  async irAInicioVisible(): Promise<boolean> {
    await this.scrollHasta('Ir a Inicio');
    return this.el(this.botonIrAInicio).isDisplayed().catch(() => false);
  }

  async irAInicio(): Promise<void> {
    await this.scrollHasta('Ir a Inicio');
    await this.el(this.botonIrAInicio).click();
  }
}
