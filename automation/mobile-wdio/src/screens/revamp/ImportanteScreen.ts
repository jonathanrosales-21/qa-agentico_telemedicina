import { BaseScreen, porTexto } from '../BaseScreen';

/** Pantalla "Importante" con los síntomas de emergencia. */
export class ImportanteScreen extends BaseScreen {
  // TODO selector: pedir accessibility id a Desarrollo (título Importante)
  protected readonly ancla = porTexto('Importante');
  // TODO selector: pedir accessibility id a Desarrollo (botón No tengo síntomas de emergencia)
  private readonly botonSinSintomas = porTexto('No tengo síntomas de emergencia');
  // TODO selector: pedir accessibility id a Desarrollo (selector de paciente, NO debe mostrarse)
  private readonly seleccionPaciente = porTexto('Selecciona el paciente');

  async seSolicitaPaciente(): Promise<boolean> {
    return this.el(this.seleccionPaciente).isDisplayed().catch(() => false);
  }

  async noTengoSintomas(): Promise<void> {
    await this.scrollHasta('No tengo síntomas de emergencia');
    await this.el(this.botonSinSintomas).click();
  }
}
