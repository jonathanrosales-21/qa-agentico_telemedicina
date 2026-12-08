import { BaseScreen, porTexto, porTextoRegex } from '../BaseScreen';

/** "Selecciona fecha" (próximos 5 días) y "Selecciona hora" (hora El Salvador, "Ver más horas"). */
export class FechaHoraScreen extends BaseScreen {
  // TODO selector: pedir accessibility id a Desarrollo (sección Selecciona fecha)
  protected readonly ancla = porTexto('Selecciona fecha');
  // TODO selector: pedir accessibility id a Desarrollo (sección Selecciona hora)
  private readonly seccionHora = porTexto('Selecciona hora');
  // TODO selector: pedir accessibility id a Desarrollo (Ver más horas)
  private readonly verMasHoras = porTexto('Ver más horas');
  // TODO selector: pedir accessibility id a Desarrollo (chip de día; hoy: número de día 1-31)
  private readonly dia = (i: number) => porTextoRegex('^\\s*\\d{1,2}\\s*$', i);
  // TODO selector: pedir accessibility id a Desarrollo (chip de hora; hoy: hh:mm con a. m./p. m. opcional)
  private readonly hora = (i: number) => porTextoRegex('(?i)^\\s*\\d{1,2}:\\d{2}\\s*([ap]\\.?\\s?m\\.?)?\\s*$', i);
  // TODO selector: pedir accessibility id a Desarrollo (botón Continuar)
  private readonly botonContinuar = porTexto('Continuar');

  async seccionHoraVisible(): Promise<boolean> {
    return this.el(this.seccionHora).isDisplayed().catch(() => false);
  }

  async verMasHorasVisible(): Promise<boolean> {
    await this.scrollHasta('Ver más horas');
    return this.el(this.verMasHoras).isDisplayed().catch(() => false);
  }

  /** Cuenta los días ofrecidos (el TC espera disponibilidad para los próximos 5 días). */
  async diasOfrecidos(): Promise<number> {
    let n = 0;
    while (n < 10 && (await this.el(this.dia(n)).isExisting())) n++;
    return n;
  }

  /** Toca el primer día habilitado; devuelve su texto. */
  async elegirPrimeraFecha(): Promise<string> {
    for (let i = 0; i < 10; i++) {
      const d = await this.el(this.dia(i));
      if (!(await d.isExisting())) break;
      if (await d.isEnabled()) { const t = await d.getText(); await d.click(); return t.trim(); }
    }
    throw new Error('No hay fechas disponibles');
  }

  /** Toca la primera hora habilitada; devuelve su texto. */
  async elegirPrimeraHora(): Promise<string> {
    await this.scrollHasta('Selecciona hora');
    for (let i = 0; i < 30; i++) {
      const h = await this.el(this.hora(i));
      if (!(await h.isExisting())) break;
      if (await h.isEnabled()) { const t = await h.getText(); await h.click(); return t.trim(); }
    }
    throw new Error('No hay horas disponibles para la fecha elegida');
  }

  async continuarHabilitado(): Promise<boolean> {
    await this.scrollHasta('Continuar');
    return this.el(this.botonContinuar).isEnabled();
  }

  async continuar(): Promise<void> {
    await this.el(this.botonContinuar).click();
  }
}
