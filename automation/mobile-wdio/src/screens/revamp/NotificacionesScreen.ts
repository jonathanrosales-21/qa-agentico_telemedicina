import { BaseScreen, porId, porIdRegex, porTexto, type Selector } from '../BaseScreen';
import { volcarPantalla } from '../../utils/exploracion';

/**
 * Centro de notificaciones (se abre con la campana de Inicio). testIDs verificados en DSV 2.0.17:
 * - Encabezado: notif_back_button, notif_header_title ("Notificaciones"), notif_unread_count ("N sin leer").
 * - Filtro: notif_tabs con las pestañas "Sin leer" (seleccionada por defecto) y "Leídas" (sin testID propio).
 * - Lista: notifications_list (ScrollView). Ítem: notif_card_item_<id>. Indicador: notif_unread_indicator_<id>
 *   (content-desc "No leída"). El id es el de la notificación.
 * - Detalle (al tocar una tarjeta): notif_detail_icon, notif_detail_title, notif_detail_message, notif_detail_action;
 *   se vuelve con notif_back_button / "atrás". Abrir el detalle marca la notificación como leída.
 * - La lista carga por bloques (paginada): contarNoLeidasEnLista() solo ve las ya cargadas; el total real es el
 *   del encabezado (notif_unread_count) y de la campana de Inicio.
 *
 * El content-desc de cada tarjeta incluye el nombre del paciente: aquí solo se usan los ids, nunca ese texto.
 */
const ID_INDICADOR_RE = /resource-id="notif_unread_indicator_([^"]+)"/g;

export class NotificacionesScreen extends BaseScreen {
  protected readonly ancla = porId('notif_header_title');
  private readonly volver = porId('notif_back_button');
  private readonly contadorSinLeer = porId('notif_unread_count');
  // TODO selector: pedir testID para las pestañas (hoy solo content-desc dentro de notif_tabs)
  private readonly tabSinLeer: Selector = 'android=new UiSelector().description("Sin leer").clickable(true)';
  private readonly tabLeidas: Selector = 'android=new UiSelector().description("Leídas").clickable(true)';
  private readonly lista = porId('notifications_list');
  private readonly indicadorNoLeida = porIdRegex('notif_unread_indicator_.+');
  // No apareció en DSV 2.0.17; se deja por si se agrega (solo respaldo).
  // TODO selector: testID de "Marcar todas como leídas" si llega a existir
  private readonly marcarTodas = porTexto('Marcar todas');
  private detalleVolcado = false;

  private tarjeta(idNotificacion: string): Selector {
    return porId(`notif_card_item_${idNotificacion}`);
  }

  private indicador(idNotificacion: string): Selector {
    return porId(`notif_unread_indicator_${idNotificacion}`);
  }

  /** N del encabezado "N sin leer"; 0 si no aparece o no trae número. */
  async contadorEncabezado(): Promise<number> {
    const el = await this.el(this.contadorSinLeer);
    if (!(await el.isDisplayed().catch(() => false))) return 0;
    const m = (await el.getText().catch(() => '')).match(/\d+/);
    return m ? Number(m[0]) : 0;
  }

  async verSinLeer(): Promise<void> {
    await this.tocar(this.tabSinLeer);
  }

  async verLeidas(): Promise<void> {
    await this.tocar(this.tabLeidas);
  }

  /** ids de las notificaciones no leídas presentes en la jerarquía actual (lectura rápida del page source). */
  private async idsNoLeidasEnPantalla(): Promise<string[]> {
    const xml = await driver.getPageSource();
    return [...xml.matchAll(ID_INDICADOR_RE)].map((m) => m[1]);
  }

  /** Desplaza la lista; devuelve false si ya no hay más contenido en esa dirección (o no hay lista). */
  async desplazar(direccion: 'down' | 'up'): Promise<boolean> {
    const lista = await this.el(this.lista);
    if (!(await lista.isExisting())) return false;
    const puedeSeguir = await driver.execute('mobile: scrollGesture', {
      elementId: lista.elementId, direction: direccion, percent: 0.85,
    });
    return Boolean(puedeSeguir);
  }

  async irAlInicioDeLaLista(maxScrolls = 80): Promise<void> {
    for (let i = 0; i < maxScrolls; i++) {
      if (!(await this.desplazar('up'))) return;
    }
  }

  /** Cuenta las no leídas de la lista recorriéndola entera (ids únicos) y vuelve arriba. */
  async contarNoLeidasEnLista(maxScrolls = 120): Promise<number> {
    await this.irAlInicioDeLaLista();
    const ids = new Set<string>();
    for (let i = 0; i <= maxScrolls; i++) {
      for (const id of await this.idsNoLeidasEnPantalla()) ids.add(id);
      if (!(await this.desplazar('down'))) break;
    }
    // Una lectura más tras el último scroll (la lista puede cargar el siguiente bloque al llegar al final).
    for (const id of await this.idsNoLeidasEnPantalla()) ids.add(id);
    await this.irAlInicioDeLaLista();
    return ids.size;
  }

  /** Vuelve al centro de notificaciones desde un detalle (o desde Inicio si "atrás" llegó hasta allí). */
  private async regresarALista(reabrir: () => Promise<void>): Promise<void> {
    for (let i = 0; i < 3; i++) {
      if (await this.estaVisible(1_500)) return;
      await driver.back();
    }
    if (await this.estaVisible(3_000)) return;
    await reabrir();
    await this.esperarCargada();
  }

  /**
   * Abre una a una las no leídas (de arriba hacia abajo, con scroll hasta el final) y vuelve a la lista.
   * Falla si una notificación sigue "No leída" tras abrirla dos veces (sería un defecto de la app).
   * `alAbrirPrimera` permite capturar la primera notificación abierta como evidencia.
   */
  async leerTodasUnaAUna(opciones: {
    reabrir: () => Promise<void>;
    alAbrirPrimera?: () => Promise<void>;
    max?: number;
  }): Promise<number> {
    const max = opciones.max ?? 500;
    const intentos = new Map<string, number>();
    const refrescos = new Set<string>();
    let abiertas = 0;
    let pasadasFinales = 0;
    await this.irAlInicioDeLaLista();
    while (abiertas < max) {
      const pendiente = (await this.idsNoLeidasEnPantalla()).find((id) => (intentos.get(id) ?? 0) < 2);
      if (pendiente) {
        const n = (intentos.get(pendiente) ?? 0) + 1;
        intentos.set(pendiente, n);
        const tarjeta = await this.el(this.tarjeta(pendiente));
        if (!(await tarjeta.isDisplayed().catch(() => false))) {
          // El indicador está en la jerarquía pero la tarjeta quedó fuera de pantalla: un scroll corto.
          await this.desplazar('down');
          intentos.set(pendiente, n - 1);
          continue;
        }
        await tarjeta.click();
        abiertas++;
        if (!(await this.estaVisible(2_500))) {
          // Se abrió un detalle u otra pantalla.
          if (!this.detalleVolcado) {
            this.detalleVolcado = true;
            await volcarPantalla('detalle-notificacion');
            if (opciones.alAbrirPrimera) await opciones.alAbrirPrimera();
          }
          await this.regresarALista(opciones.reabrir);
        } else if (abiertas === 1 && opciones.alAbrirPrimera) {
          await opciones.alAbrirPrimera();
        }
        // En "Sin leer" la tarjeta leída desaparece (o pierde el indicador).
        await $(this.indicador(pendiente)).waitForExist({ reverse: true, timeout: 5_000 }).catch(() => undefined);
        pasadasFinales = 0;
        continue;
      }
      const enPantalla = await this.idsNoLeidasEnPantalla();
      const atascada = [...intentos.entries()].find(([id, k]) => k >= 2 && enPantalla.includes(id));
      if (atascada) {
        if (refrescos.has(atascada[0])) {
          throw new Error(`Una notificación sigue "No leída" tras abrirla 2 veces y recargar la lista (id ${atascada[0]})`);
        }
        // La lista puede no refrescarse sola: se sale a Inicio y se vuelve a entrar antes de declararla atascada.
        refrescos.add(atascada[0]);
        intentos.set(atascada[0], 1);
        await this.volverAInicio();
        await opciones.reabrir();
        await this.esperarCargada();
        continue;
      }
      if (await this.desplazar('down')) continue;
      // Final de la lista: si el encabezado aún reporta no leídas, otra pasada desde arriba (máx. 3).
      if ((await this.contadorEncabezado()) === 0 || ++pasadasFinales >= 3) break;
      await this.irAlInicioDeLaLista();
    }
    return abiertas;
  }

  async marcarTodasDisponible(): Promise<boolean> {
    return this.visible(this.marcarTodas, 1_500);
  }

  /** Respaldo: SOLO si no se pueden abrir una a una (el step lo deja registrado en los datos del paso). */
  async marcarTodasComoLeidas(): Promise<void> {
    await this.tocar(this.marcarTodas);
  }

  async volverAInicio(): Promise<void> {
    await this.tocar(this.volver);
  }
}
