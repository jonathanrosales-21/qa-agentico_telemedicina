/**
 * Base de las screens (Page Object móvil). La App Revamp es React Native y expone cada `testID` como
 * resource-id SIN prefijo de paquete (p. ej. `login_submit_button`): ese es el selector preferido
 * (`porId`). Donde la app aún no tiene testID se usa texto visible o content-desc (marcado con
 * `// TODO selector`). NADA de XPath absolutos.
 */
export type Selector = string;

const escapar = (t: string): string => t.replace(/\\/g, '\\\\').replace(/"/g, '\\"');

/** Elemento por testID de React Native (resource-id sin prefijo de paquete). */
export const porId = (id: string, instancia = 0): Selector =>
  `android=new UiSelector().resourceId("${escapar(id)}").instance(${instancia})`;

/** Elementos cuyo testID coincide con la regex Java `regex` (útil para listas: `notification_item_.*`). */
export const porIdRegex = (regex: string): Selector =>
  `android=new UiSelector().resourceIdMatches("${escapar(regex)}")`;

/** Elemento cuyo texto contiene `texto`. */
export const porTexto = (texto: string): Selector => `android=new UiSelector().textContains("${escapar(texto)}")`;

/** Elemento cuyo texto coincide con la regex Java `regex` (UiSelector.textMatches). */
export const porTextoRegex = (regex: string, instancia = 0): Selector =>
  `android=new UiSelector().textMatches("${escapar(regex)}").instance(${instancia})`;

/** Elemento cuyo content-desc contiene `texto` (Flutter/RN suelen exponer el texto ahí). */
export const porDescripcion = (texto: string): Selector =>
  `android=new UiSelector().descriptionContains("${escapar(texto)}")`;

/** Instancia N de una clase Android (p. ej. android.widget.CheckBox). */
export const porClase = (clase: string, instancia = 0): Selector =>
  `android=new UiSelector().className("${escapar(clase)}").instance(${instancia})`;

/** Hace scroll en el primer contenedor desplazable hasta que aparezca un texto. */
export const scrollHastaTexto = (texto: string): Selector =>
  `android=new UiScrollable(new UiSelector().scrollable(true)).scrollIntoView(new UiSelector().textContains("${escapar(texto)}"))`;

export abstract class BaseScreen {
  /** Texto que identifica la pantalla (para esperar a que cargue). */
  protected abstract readonly ancla: Selector;

  protected el(selector: Selector) {
    return $(selector);
  }

  /** Busca por texto y, si no aparece, por content-desc. */
  protected async porTextoODescripcion(texto: string) {
    const t = await $(porTexto(texto));
    if (await t.isExisting()) return t;
    return $(porDescripcion(texto));
  }

  async esperarCargada(timeout = 20_000): Promise<void> {
    await $(this.ancla).waitForDisplayed({ timeout, timeoutMsg: `No cargó la pantalla ${this.constructor.name}` });
  }

  async estaVisible(timeout = 3_000): Promise<boolean> {
    return $(this.ancla).waitForDisplayed({ timeout }).then(() => true, () => false);
  }

  /** true si el selector aparece visible antes de `timeout` (no falla). */
  protected async visible(selector: Selector, timeout = 3_000): Promise<boolean> {
    return $(selector).waitForDisplayed({ timeout }).then(() => true, () => false);
  }

  /** Espera y toca el elemento. */
  protected async tocar(selector: Selector, timeout = 15_000): Promise<void> {
    const el = await $(selector);
    await el.waitForDisplayed({ timeout });
    await el.click();
  }

  async tocarTexto(texto: string): Promise<void> {
    const el = await this.porTextoODescripcion(texto);
    await el.waitForDisplayed();
    await el.click();
  }

  async verTexto(texto: string, timeout = 15_000): Promise<boolean> {
    const el = await this.porTextoODescripcion(texto);
    return el.waitForDisplayed({ timeout }).then(() => true, () => false);
  }

  async scrollHasta(texto: string): Promise<void> {
    // isExisting() fuerza la búsqueda: UiScrollable desplaza hasta el texto (si no aparece, no falla).
    await $(scrollHastaTexto(texto)).isExisting().catch(() => false);
  }

  /** Textos visibles de la pantalla (TextView y content-desc), en orden de la jerarquía. */
  // TODO selector: pedir accessibility id a Desarrollo (se lee toda la pantalla porque no hay ids por campo)
  async textosVisibles(): Promise<string[]> {
    const vistas = await $$('android=new UiSelector().className("android.widget.TextView")');
    const textos: string[] = [];
    for (const v of vistas) {
      const t = (await v.getText().catch(() => '')).trim();
      if (t) textos.push(t);
    }
    if (textos.length) return textos;
    // Flutter: el texto suele venir en content-desc de android.view.View
    const views = await $$('android=new UiSelector().descriptionMatches(".+")');
    for (const v of views) {
      const d = (await v.getAttribute('content-desc').catch(() => '')) ?? '';
      if (d.trim()) textos.push(d.trim());
    }
    return textos;
  }

  /**
   * Valor mostrado a continuación de una etiqueta (p. ej. "Médico" → "Dr. Juan Pérez").
   * Sirve mientras no haya accessibility ids; si la etiqueta y el valor vienen en el mismo texto
   * ("Médico: Dr. X") también lo resuelve.
   */
  async valorDeEtiqueta(etiqueta: RegExp): Promise<string | undefined> {
    const textos = await this.textosVisibles();
    for (let i = 0; i < textos.length; i++) {
      const t = textos[i];
      if (!etiqueta.test(t)) continue;
      const resto = t.replace(etiqueta, '').replace(/^[\s:\-–]+/, '').trim();
      if (resto) return resto;
      if (textos[i + 1]) return textos[i + 1];
    }
    return undefined;
  }
}
