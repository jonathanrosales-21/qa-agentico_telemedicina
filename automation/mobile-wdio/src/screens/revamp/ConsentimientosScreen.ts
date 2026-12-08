import { BaseScreen, porClase, porTexto } from '../BaseScreen';

/** "Agendar cita" de "Cita con especialistas": 3 consentimientos y botón Continuar. */
export class ConsentimientosScreen extends BaseScreen {
  // TODO selector: pedir accessibility id a Desarrollo (título Agendar cita)
  protected readonly ancla = porTexto('Agendar cita');
  // TODO selector: pedir accessibility id a Desarrollo (subtítulo Cita con especialistas)
  private readonly subtitulo = porTexto('Cita con especialistas');
  // TODO selector: pedir accessibility id a Desarrollo (cada checkbox; hoy por orden de aparición)
  readonly consentimientos = ['Política y Aviso de Privacidad', 'Términos y Condiciones', 'Consentimiento Informado'];
  private readonly checkbox = (i: number) => porClase('android.widget.CheckBox', i);
  // TODO selector: pedir accessibility id a Desarrollo (botón Continuar)
  private readonly botonContinuar = porTexto('Continuar');

  async subtituloVisible(): Promise<boolean> {
    return this.el(this.subtitulo).isDisplayed().catch(() => false);
  }

  async marcado(i: number): Promise<boolean> {
    const cb = await this.el(this.checkbox(i));
    if (!(await cb.isExisting())) return false;
    return (await cb.getAttribute('checked')) === 'true';
  }

  async marcar(i: number): Promise<void> {
    const cb = await this.el(this.checkbox(i));
    if (await cb.isExisting()) await cb.click();
    else await this.tocarTexto(this.consentimientos[i]); // sin CheckBox nativo: tocar la etiqueta
  }

  async continuarHabilitado(): Promise<boolean> {
    return this.el(this.botonContinuar).isEnabled();
  }

  async continuar(): Promise<void> {
    await this.el(this.botonContinuar).click();
  }
}
