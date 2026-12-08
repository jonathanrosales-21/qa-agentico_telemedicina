import { BaseScreen, porDescripcion, porTexto } from '../BaseScreen';

/** Detalle de la cita: estado, código QR, fecha de agendamiento, médico, Modificar cita, centro y preparación. */
export class DetalleCitaScreen extends BaseScreen {
  // TODO selector: pedir accessibility id a Desarrollo (contenedor del detalle; hoy por el estado)
  protected readonly ancla = porTexto('Programada');
  // TODO selector: pedir accessibility id a Desarrollo (imagen QR del código de cita)
  private readonly qr = porDescripcion('QR');
  // TODO selector: pedir accessibility id a Desarrollo (resto de bloques del detalle; textos del Figma)
  readonly textosRequeridos = ['Modificar cita', 'Centro médico', 'Llamar', 'Cómo llegar', 'Prepárate para tu cita'];
  // TODO selector: pedir accessibility id a Desarrollo (valor del médico)
  private readonly etiquetaMedico = /^m[eé]dico(\s+especialista)?\b\s*:?/i;
  private readonly prefijoDoctor = /^dr(a)?\.?\s/i;

  async qrVisible(): Promise<boolean> {
    if (await this.el(this.qr).isDisplayed().catch(() => false)) return true;
    return this.verTexto('Código', 3_000);
  }

  async medicoMostrado(): Promise<string | undefined> {
    const porEtiqueta = await this.valorDeEtiqueta(this.etiquetaMedico);
    if (porEtiqueta) return porEtiqueta;
    return (await this.textosVisibles()).find((t) => this.prefijoDoctor.test(t));
  }

  /** Textos del detalle que no se encontraron (haciendo scroll hasta cada uno). */
  async textosFaltantes(): Promise<string[]> {
    const faltan: string[] = [];
    for (const t of this.textosRequeridos) {
      await this.scrollHasta(t);
      if (!(await this.verTexto(t, 5_000))) faltan.push(t);
    }
    return faltan;
  }
}
