import { BaseScreen, porDescripcion, porIdRegex, porTexto, type Selector } from '../BaseScreen';

/**
 * Lista de notificaciones del paciente (se abre desde la campana de Inicio).
 *
 * PROVISIONAL: la pantalla no se pudo explorar en DSV 2.0.17 (faltan las credenciales del paciente de prueba),
 * así que sus selectores están marcados con `// TODO selector`. Basta con ajustar los selectores de esta
 * clase tras volcar la pantalla (QA_VOLCAR_PANTALLAS=true); los steps no cambian.
 */
export class NotificacionesScreen extends BaseScreen {
  // TODO selector: testID del encabezado/lista de notificaciones
  protected readonly ancla = porTexto('Notificaciones');
  // TODO selector: testID de la lista desplazable (por ahora: el primer contenedor scrollable)
  private readonly lista: Selector = 'android=new UiSelector().scrollable(true)';
  /**
   * TODO selector: indicador de "no leída". Candidatos: testID tipo `notification_item_unread_*` /
   * `*_unread_indicator`, o content-desc con "no leída". Se busca cualquiera de ellos.
   */
  private readonly indicadoresNoLeida: Selector[] = [
    porIdRegex('(?i).*(notification|notificacion).*(unread|no_leida|new|dot|badge).*'),
    porIdRegex('(?i).*unread.*'),
    porDescripcion('no leída'),
    porDescripcion('No leída'),
  ];
  // TODO selector: botón "Marcar todas como leídas" (solo respaldo si no se pueden abrir una a una)
  private readonly marcarTodas = porTexto('Marcar todas');

  /** Primer elemento visible marcado como no leído (o undefined). */
  private async primeraNoLeidaVisible() {
    for (const s of this.indicadoresNoLeida) {
      for (const el of await $$(s)) {
        if (await el.isDisplayed().catch(() => false)) return el;
      }
    }
    return undefined;
  }

  /** Claves de las no leídas visibles (para contarlas sin duplicar al hacer scroll). */
  private async clavesNoLeidasVisibles(): Promise<string[]> {
    const claves = new Set<string>();
    for (const s of this.indicadoresNoLeida) {
      for (const el of await $$(s)) {
        if (!(await el.isDisplayed().catch(() => false))) continue;
        const id = (await el.getAttribute('resource-id').catch(() => '')) ?? '';
        const desc = (await el.getAttribute('content-desc').catch(() => '')) ?? '';
        const txt = (await el.getText().catch(() => '')) ?? '';
        claves.add(desc || txt ? `${id}|${desc}|${txt}` : `${id}|${JSON.stringify(await el.getLocation())}`);
      }
    }
    return [...claves];
  }

  /** Desplaza la lista; devuelve false si ya no hay más contenido en esa dirección. */
  async desplazar(direccion: 'down' | 'up'): Promise<boolean> {
    const lista = await this.el(this.lista);
    if (!(await lista.isExisting())) return false;
    const puedeSeguir = await driver.execute('mobile: scrollGesture', {
      elementId: lista.elementId, direction: direccion, percent: 0.75,
    });
    return Boolean(puedeSeguir);
  }

  async irAlInicioDeLaLista(maxScrolls = 50): Promise<void> {
    for (let i = 0; i < maxScrolls; i++) {
      if (!(await this.desplazar('up'))) return;
    }
  }

  /** Cuenta las no leídas recorriendo toda la lista (de arriba a abajo) y vuelve arriba. */
  async contarNoLeidas(maxScrolls = 50): Promise<number> {
    await this.irAlInicioDeLaLista();
    const vistas = new Set<string>();
    for (let i = 0; i <= maxScrolls; i++) {
      for (const k of await this.clavesNoLeidasVisibles()) vistas.add(k);
      if (!(await this.desplazar('down'))) break;
    }
    await this.irAlInicioDeLaLista();
    return vistas.size;
  }

  /**
   * Abre una a una las notificaciones no leídas, de arriba hacia abajo, con scroll hasta el final.
   * Si al abrir una la app navega a un detalle, vuelve con "atrás" a la lista. Devuelve cuántas abrió.
   */
  async leerTodasUnaAUna(max = 200): Promise<number> {
    await this.irAlInicioDeLaLista();
    let abiertas = 0;
    let finales = 0;
    while (abiertas < max) {
      const el = await this.primeraNoLeidaVisible();
      if (el) {
        await el.click();
        abiertas++;
        if (!(await this.estaVisible(2_000))) {
          await driver.back();
          await this.esperarCargada();
        }
        finales = 0;
        continue;
      }
      // Final de la lista: una pasada extra por si el scroll dejó alguna a medias.
      if (!(await this.desplazar('down')) && ++finales > 1) break;
    }
    return abiertas;
  }

  async marcarTodasDisponible(): Promise<boolean> {
    return this.visible(this.marcarTodas, 2_000);
  }

  /** Respaldo: SOLO si no se pueden abrir una a una (el step lo deja registrado en los datos del paso). */
  async marcarTodasComoLeidas(): Promise<void> {
    await this.tocar(this.marcarTodas);
  }

  async volverAInicio(): Promise<void> {
    await driver.back();
  }
}
