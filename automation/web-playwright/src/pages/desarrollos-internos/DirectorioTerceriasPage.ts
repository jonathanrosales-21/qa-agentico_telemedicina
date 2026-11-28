import { expect, type Locator, type Page } from '@playwright/test';

/**
 * Portal del Directorio de Tercerías (HU TL-12133; datos servidos desde /data.json vía proxy nginx).
 * Textos tomados literalmente de los TCs TL-T8185..TL-T8189: secciones, "Mostrando X de Y",
 * "Buscar por Zona, Localidad", "Llamar ahora", "Ir ahora" y estados de la tarjeta.
 * Verificado en STG (28-nov-2026): inicio con botones de sección + "Buscar"; resultados en /search?type=N con
 * desplegable de sección, contador "Mostrando X de Y" y tarjetas con "Ir ahora" / "Llamar ahora".
 * Pendiente de confirmar: estructura interna de la tarjeta (ver `tarjeta`).
 */
export type Seccion = 'Farmacias' | 'Laboratorios clínicos' | 'Centros de imágenes' | 'Procedimientos';
export const SECCIONES: readonly Seccion[] = ['Farmacias', 'Laboratorios clínicos', 'Centros de imágenes', 'Procedimientos'];
export const SECCIONES_LAB: readonly Seccion[] = ['Laboratorios clínicos', 'Centros de imágenes', 'Procedimientos'];

const escapar = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export class DirectorioTerceriasPage {
  constructor(readonly page: Page, private readonly url: string) {}

  /** Inicio del portal: se elige la sección y se pulsa "Buscar" (verificado en STG el 28-nov-2026). */
  async abrir(): Promise<void> {
    await this.page.goto(this.url);
    await expect(this.page.getByRole('button', { name: /^\s*Buscar\s*$/i })).toBeVisible();
  }

  /** Los TCs escriben las secciones con y sin mayúsculas ("Laboratorios Clínicos"): se compara sin distinguir. */
  seccion(nombre: Seccion): Locator {
    const opts = { name: new RegExp(`^\\s*${escapar(nombre)}\\s*$`, 'i') };
    return this.page
      .getByRole('tab', opts)
      .or(this.page.getByRole('button', opts))
      .or(this.page.getByRole('link', opts))
      .first();
  }

  /**
   * Inicio: botón de la sección + "Buscar" → /search?type=N.
   * Resultados: la sección se cambia con el desplegable (combobox) que lista las 4 secciones.
   */
  async irASeccion(nombre: Seccion): Promise<void> {
    if (await this.contador.isVisible().catch(() => false)) {
      await this.page.getByRole('combobox').first().click();
      await this.seccion(nombre).click();
    } else {
      await this.seccion(nombre).click();
      await this.page.getByRole('button', { name: /^\s*Buscar\s*$/i }).click();
    }
    await expect(this.contador).toBeVisible();
  }

  /** Total por sección según /data.json del portal (fuente que sincroniza Central Services). */
  async totalesDataJson(): Promise<Record<Seccion, number>> {
    const res = await this.page.request.get(new URL('/data.json', this.page.url()).toString(), {
      headers: { 'Cache-Control': 'no-cache' },
    });
    expect(res.ok(), `/data.json respondió ${res.status()}`).toBeTruthy();
    const d = (await res.json()) as Record<string, unknown[]>;
    return {
      Farmacias: (d.FARMACIAS ?? []).length,
      'Laboratorios clínicos': (d.LABORATORIOS ?? []).length,
      'Centros de imágenes': (d.IMAGENES ?? []).length,
      Procedimientos: (d.PROCEDIMIENTOS ?? []).length,
    };
  }

  get contador(): Locator {
    return this.page.getByText(/Mostrando\s+\d+\s+de\s+\d+/i).first();
  }

  /** Total Y de "Mostrando X de Y". */
  async total(): Promise<number> {
    const texto = (await this.contador.textContent()) ?? '';
    const m = texto.match(/Mostrando\s+(\d+)\s+de\s+(\d+)/i);
    expect(m, `Contador con formato inesperado: "${texto}"`).not.toBeNull();
    return Number(m![2]);
  }

  get buscador(): Locator {
    return this.page.getByPlaceholder(/Buscar por Zona, Localidad/i);
  }

  async buscar(zonaOLocalidad: string): Promise<void> {
    await this.buscador.fill(zonaOLocalidad);
  }

  /** Recarga el portal (nueva lectura de /data.json), entra a la sección y filtra por zona/localidad. */
  async recargarEn(seccion: Seccion, zonaOLocalidad?: string): Promise<void> {
    await this.page.reload();
    await expect(this.contador).toBeVisible();
    await this.irASeccion(seccion);
    if (zonaOLocalidad) await this.buscar(zonaOLocalidad);
  }

  /** Apariciones del nombre exacto de la sucursal en la sección actual. */
  apariciones(nombre: string): Locator {
    return this.page.getByText(nombre, { exact: true });
  }

  async cuantas(nombre: string): Promise<number> {
    return this.apariciones(nombre).count();
  }

  /**
   * Tarjeta de la sucursal: el ancestro más cercano del nombre que contiene la acción "Llamar ahora".
   * Se evita depender de clases CSS o de un test-id que la app no expone (pendiente confirmar con DEV).
   */
  tarjeta(nombre: string): Locator {
    return this.apariciones(nombre)
      .first()
      .locator('xpath=ancestor::*[.//*[contains(normalize-space(.), "Llamar ahora")]][1]');
  }

  botonLlamar(tarjeta: Locator): Locator {
    return tarjeta
      .getByRole('link', { name: /Llamar ahora/i })
      .or(tarjeta.getByRole('button', { name: /Llamar ahora/i }))
      .first();
  }

  botonIr(tarjeta: Locator): Locator {
    return tarjeta
      .getByRole('link', { name: /Ir ahora/i })
      .or(tarjeta.getByRole('button', { name: /Ir ahora/i }))
      .first();
  }

  /** "Llamar ahora" habilitado = enlace tel: o botón habilitado. */
  async llamarHabilitado(tarjeta: Locator): Promise<boolean> {
    const boton = this.botonLlamar(tarjeta);
    if ((await boton.count()) === 0) return false;
    const href = await boton.getAttribute('href');
    if (href !== null) return href.toLowerCase().startsWith('tel:') && href.replace(/\D/g, '').length > 0;
    return boton.isEnabled();
  }

  async hrefLlamar(tarjeta: Locator): Promise<string | null> {
    return this.botonLlamar(tarjeta).getAttribute('href');
  }

  /** URL de destino de "Ir ahora": href del enlace o, si es botón, la ventana que abre. No se navega Google Maps. */
  async destinoIrAhora(tarjeta: Locator): Promise<string> {
    const boton = this.botonIr(tarjeta);
    const href = await boton.getAttribute('href');
    if (href) return href;
    const [popup] = await Promise.all([this.page.context().waitForEvent('page'), boton.click()]);
    const destino = popup.url();
    await popup.close();
    return destino;
  }
}
