import { BaseScreen, porClase, porTexto, scrollHastaTexto } from '../BaseScreen';

/** "Elige un centro médico": mapa + listado de establecimientos de la red. */
export class CentroMedicoScreen extends BaseScreen {
  // TODO selector: pedir accessibility id a Desarrollo (título Elige un centro médico)
  protected readonly ancla = porTexto('Elige un centro médico');
  // TODO selector: pedir accessibility id a Desarrollo (mapa; hoy por clase de vista de Google Maps)
  private readonly mapa = 'android=new UiSelector().descriptionContains("Google Map")';
  private readonly mapaAlterno = porClase('android.view.TextureView');
  // TODO selector: pedir accessibility id a Desarrollo (botón Elegir centro médico de la tarjeta del establecimiento)
  private readonly botonElegir = porTexto('Elegir centro médico');

  async mapaVisible(): Promise<boolean> {
    if (await this.el(this.mapa).isDisplayed().catch(() => false)) return true;
    return this.el(this.mapaAlterno).isDisplayed().catch(() => false);
  }

  async encabezadoMuestra(especialidad: string): Promise<boolean> {
    return this.verTexto(especialidad);
  }

  /** Elige el establecimiento `centro`: botón "Elegir centro médico" siguiente a su nombre en el listado. */
  async elegirCentro(centro: string): Promise<void> {
    await $(scrollHastaTexto(centro)).isExisting().catch(() => false);
    // TODO selector: con ids, usar el botón propio de la tarjeta; hoy se toma el primer botón visible tras el nombre
    const centroEl = await this.el(porTexto(centro));
    const yCentro = (await centroEl.getLocation()).y;
    const botones = await $$(this.botonElegir);
    for (const b of botones) {
      if ((await b.getLocation()).y >= yCentro) { await b.click(); return; }
    }
    throw new Error(`No se encontró "Elegir centro médico" para ${centro}`);
  }
}
