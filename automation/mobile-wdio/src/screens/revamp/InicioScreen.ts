import { BaseScreen, porId, porTexto } from '../BaseScreen';

/**
 * Home de la App Revamp: encabezado (campana de notificaciones), servicios, aviso de Pendientes,
 * sección "Atención médica" y navegación inferior. testIDs verificados en DSV 2.0.17.
 */
export class InicioScreen extends BaseScreen {
  protected readonly ancla = porId('home_notifications_button');
  // Encabezado
  readonly logo = porId('home_logo_image');
  readonly emergencia = porId('home_emergency_button');
  readonly avatarPaciente = porId('home_patient_avatar');
  /** Campana. content-desc: "Centro de notificaciones, N no leídas" (N exacto). */
  private readonly campana = porId('home_notifications_button');
  /** Contador sobre la campana (muestra hasta "9+"); no existe si no hay no leídas. */
  private readonly contadorCampana = porId('home_notifications_badge');
  // Servicios
  readonly agendarCita = porId('schedule_appointment_button');
  readonly programaCronicos = porId('home_chronic_program_service_button');
  readonly recetas = porId('home_prescriptions_service_button');
  readonly estudiosClinicos = porId('home_clinical_studies_service_button');
  // Barra inferior
  private readonly tabInicio = porId('main_tab_home');
  private readonly tabAgenda = porId('main_tab_agenda');
  readonly tabAgendar = porId('main_tab_schedule');
  readonly tabProgramas = porId('main_tab_programs');
  readonly tabPerfil = porId('main_tab_profile');
  // TODO selector: pedir accessibility id a Desarrollo (tarjeta de la referencia en Pendientes; confirmar texto en Figma 7655-213771)
  private readonly avisoReferencia = porTexto('Agendar');
  // TODO selector: pedir accessibility id a Desarrollo (sección Atención médica)
  private readonly seccionAtencionMedica = 'Atención médica';
  // TODO selector: pedir accessibility id a Desarrollo (estado de la cita)
  private readonly estadoProgramada = porTexto('Programada');

  async abrirNotificaciones(): Promise<void> {
    await this.esperarCargada(60_000);
    await this.tocar(this.campana);
  }

  /** Texto accesible de la campana (sin datos personales): "Centro de notificaciones, N no leídas". */
  async descripcionCampana(): Promise<string> {
    return ((await this.el(this.campana).getAttribute('content-desc').catch(() => '')) ?? '').trim();
  }

  /** Lo que muestra el badge ("9+", "3") o null si no hay badge. */
  async textoContador(): Promise<string | null> {
    const badge = await this.el(this.contadorCampana);
    if (!(await badge.isDisplayed().catch(() => false))) return null;
    const t = await badge.$('android=new UiSelector().className("android.widget.TextView")');
    return ((await t.getText().catch(() => '')) || '').trim() || '?';
  }

  /**
   * Número de no leídas según la campana: el N exacto de su content-desc; si no lo trae, el del badge
   * (o 1 si el badge no tiene número legible); 0 si no hay badge ni número.
   */
  async contadorNoLeidas(): Promise<number> {
    await this.esperarCargada();
    const n = (await this.descripcionCampana()).match(/(\d+)\s*no\s+le[ií]d/i);
    if (n) return Number(n[1]);
    const badge = await this.textoContador();
    if (badge === null) return 0;
    const m = badge.match(/\d+/);
    return m ? Number(m[0]) : 1;
  }

  async iniciarFlujoReferencia(): Promise<void> {
    await this.esperarCargada(60_000);
    await this.scrollHasta('Pendientes');
    await this.el(this.avisoReferencia).click();
  }

  async irAInicio(): Promise<void> {
    await this.tocar(this.tabInicio);
  }

  async irAAgenda(): Promise<void> {
    await this.tocar(this.tabAgenda);
  }

  async mostrarAtencionMedica(): Promise<void> {
    await this.scrollHasta(this.seccionAtencionMedica);
  }

  /** La cita aparece en "Atención médica" como Programada con especialidad, centro y hora. */
  async citaProgramadaVisible(especialidad: string, centro: string, hora?: string): Promise<boolean> {
    await this.mostrarAtencionMedica();
    const ok = (await this.verTexto(this.seccionAtencionMedica))
      && (await this.el(this.estadoProgramada).isDisplayed().catch(() => false))
      && (await this.verTexto(especialidad))
      && (await this.verTexto(centro));
    return ok && (!hora || (await this.verTexto(hora)));
  }
}
