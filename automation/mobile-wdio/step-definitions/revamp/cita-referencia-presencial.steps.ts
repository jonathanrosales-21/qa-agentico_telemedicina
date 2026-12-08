import { Given, Then, When } from '@wdio/cucumber-framework';
import { expect } from '@wdio/globals';
import { paso } from '../../src/utils/evidencia';
import { contexto } from '../../src/utils/contexto';
import { credencial, dato, datoOpcional } from '../../src/utils/datos';
import { LoginScreen } from '../../src/screens/revamp/LoginScreen';
import { InicioScreen } from '../../src/screens/revamp/InicioScreen';
import { ImportanteScreen } from '../../src/screens/revamp/ImportanteScreen';
import { ConsentimientosScreen } from '../../src/screens/revamp/ConsentimientosScreen';
import { EspecialidadScreen } from '../../src/screens/revamp/EspecialidadScreen';
import { CentroMedicoScreen } from '../../src/screens/revamp/CentroMedicoScreen';
import { FechaHoraScreen } from '../../src/screens/revamp/FechaHoraScreen';
import { ConfirmacionCitaScreen } from '../../src/screens/revamp/ConfirmacionCitaScreen';
import { AgendaScreen } from '../../src/screens/revamp/AgendaScreen';
import { DetalleCitaScreen } from '../../src/screens/revamp/DetalleCitaScreen';

/**
 * TL-T8206 — REVAMP - Prestaciones - App Cita de referencia interna presencial - Agendamiento completo
 * de la cita presencial con una referencia (HU TL-16352; regresión del defecto TL-17043).
 * Cada step de Gherkin es un paso del TC en Zephyr y usa paso() con el mismo número y título.
 */
const P = 'revamp';
const login = new LoginScreen();
const inicio = new InicioScreen();
const importante = new ImportanteScreen();
const consentimientos = new ConsentimientosScreen();
const especialidadScreen = new EspecialidadScreen();
const centroMedico = new CentroMedicoScreen();
const fechaHora = new FechaHoraScreen();
const confirmacion = new ConfirmacionCitaScreen();
const agenda = new AgendaScreen();
const detalle = new DetalleCitaScreen();

const normalizar = (t?: string): string =>
  (t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/^dr(a)?\.?\s+/i, '').replace(/\s+/g, ' ').trim().toLowerCase();
const mismoMedico = (a?: string, b?: string): boolean => {
  const x = normalizar(a); const y = normalizar(b);
  return !!x && !!y && (x.includes(y) || y.includes(x));
};
/** "08:30 a. m." -> "8:30" para comparar horas entre pantallas con formatos distintos. */
const horaCorta = (t?: string): string | undefined => t?.match(/(\d{1,2}):(\d{2})/)?.slice(1, 3).map((v, i) => (i ? v : String(Number(v)))).join(':');

Given('que el paciente de prueba inició sesión en la App Revamp', async () => {
  // Precondición del TC (no es un paso de Zephyr). Credenciales solo por variables de entorno.
  if (await inicio.estaVisible(5_000)) return;
  await login.iniciarSesion(credencial('REVAMP_APP_USER'), credencial('REVAMP_APP_PASSWORD'));
  await inicio.esperarCargada(60_000);
});

When('paso 1: desde el aviso de Pendientes inicia el flujo de la referencia', async () => {
  await paso('1. Desde el aviso de Pendientes, iniciar el flujo.', { pantallas: ['importante'] }, async () => {
    await inicio.iniciarFlujoReferencia();
    await importante.esperarCargada();
    expect(await importante.seSolicitaPaciente()).toBe(false); // la referencia ya está ligada a P1
  });
});

When('paso 2: indica que no tiene síntomas de emergencia', async () => {
  await paso('2. Presionar "No tengo síntomas de emergencia".', { pantallas: ['consentimientos'] }, async () => {
    await importante.noTengoSintomas();
    await consentimientos.esperarCargada();
    expect(await consentimientos.subtituloVisible()).toBe(true);
    for (let i = 0; i < 3; i++) expect(await consentimientos.marcado(i)).toBe(false);
    expect(await consentimientos.continuarHabilitado()).toBe(false);
  });
});

When('paso 3: marca los 3 consentimientos y continúa', async () => {
  await paso(
    '3. Marcar los 3 consentimientos (Política y Aviso de Privacidad, Términos y Condiciones, Consentimiento Informado) y presionar "Continuar".',
    { pantallas: ['centro-medico'] },
    async (ctx) => {
      for (let i = 0; i < 3; i++) {
        await consentimientos.marcar(i);
        // Continuar solo se habilita con los 3 marcados
        if (i < 2) expect(await consentimientos.continuarHabilitado()).toBe(false);
      }
      expect(await consentimientos.continuarHabilitado()).toBe(true);
      await ctx.capturar('consentimientos-marcados');
      await consentimientos.continuar();
      // Una sola referencia: no se muestra la selección de especialidad
      expect(await especialidadScreen.estaVisible(3_000)).toBe(false);
      await centroMedico.esperarCargada();
    },
  );
});

When('paso 4: elige el centro médico de la referencia', async () => {
  const especialidad = dato(P, 'REVAMP_ESPECIALIDAD');
  const centro = dato(P, 'REVAMP_CENTRO');
  await paso(
    '4. Revisar la pantalla de centro médico y presionar "Elegir centro médico" en un establecimiento disponible.',
    { pantallas: ['fecha-hora'], datos: () => ({ especialidad, centro }) },
    async (ctx) => {
      expect(await centroMedico.mapaVisible()).toBe(true);
      expect(await centroMedico.encabezadoMuestra(especialidad)).toBe(true);
      await ctx.capturar('centro-medico');
      await centroMedico.elegirCentro(centro);
      await fechaHora.esperarCargada();
    },
  );
});

When('paso 5: elige una fecha y una hora disponibles y continúa', async () => {
  const especialidad = dato(P, 'REVAMP_ESPECIALIDAD');
  const centro = dato(P, 'REVAMP_CENTRO');
  await paso(
    '5. Seleccionar una fecha y una hora disponibles y presionar "Continuar".',
    { pantallas: ['confirmacion'], datos: () => ({ fecha: contexto.fecha, hora: contexto.hora }) },
    async (ctx) => {
      expect(await fechaHora.verTexto(especialidad)).toBe(true);
      expect(await fechaHora.verTexto(centro)).toBe(true);
      expect(await fechaHora.diasOfrecidos()).toBeLessThanOrEqual(5);
      contexto.fecha = await fechaHora.elegirPrimeraFecha();
      expect(await fechaHora.seccionHoraVisible()).toBe(true);
      contexto.hora = await fechaHora.elegirPrimeraHora();
      expect(await fechaHora.verMasHorasVisible()).toBe(true);
      expect(await fechaHora.continuarHabilitado()).toBe(true);
      await ctx.capturar('fecha-hora-elegidas');
      await fechaHora.continuar();
      await confirmacion.esperarCargada(30_000);
    },
  );
});

Then('paso 6: la confirmación muestra la cita con el médico que atiende', async () => {
  const especialidad = dato(P, 'REVAMP_ESPECIALIDAD');
  const centro = dato(P, 'REVAMP_CENTRO');
  const medicoRefiere = dato(P, 'REVAMP_MEDICO_REFIERE');
  const medicoEsperado = datoOpcional(P, 'REVAMP_MEDICO_ESPERADO');
  await paso(
    '6. Revisar la pantalla de confirmación.',
    {
      pantallas: ['confirmacion'],
      datos: () => ({ medico_mostrado: contexto.medicoConfirmacion, medico_refiere: medicoRefiere, medico_esperado: medicoEsperado ?? null }),
    },
    async () => {
      await confirmacion.esperarCargada();
      expect(await confirmacion.verTexto(especialidad)).toBe(true);
      expect(await confirmacion.verTexto(centro)).toBe(true);
      const hora = horaCorta(contexto.hora);
      if (hora) expect(await confirmacion.verTexto(hora)).toBe(true);
      contexto.medicoConfirmacion = await confirmacion.medicoMostrado();
      expect(contexto.medicoConfirmacion ?? '').not.toBe('');
      // Verificación del defecto TL-17043: la confirmación NO debe mostrar al médico que refiere
      expect(mismoMedico(contexto.medicoConfirmacion, medicoRefiere)).toBe(false);
      if (medicoEsperado) expect(mismoMedico(contexto.medicoConfirmacion, medicoEsperado)).toBe(true);
      expect(await confirmacion.irAInicioVisible()).toBe(true);
    },
  );
});

Then('paso 7: la cita aparece Programada en Inicio y en Agenda', async () => {
  const especialidad = dato(P, 'REVAMP_ESPECIALIDAD');
  const centro = dato(P, 'REVAMP_CENTRO');
  await paso('7. Presionar "Ir a Inicio" y luego ir a Agenda.', { pantallas: ['agenda'] }, async (ctx) => {
    await confirmacion.irAInicio();
    await inicio.esperarCargada();
    expect(await inicio.citaProgramadaVisible(especialidad, centro, horaCorta(contexto.hora))).toBe(true);
    await ctx.capturar('inicio');
    await inicio.irAAgenda();
    await agenda.esperarCargada();
    expect(await agenda.citaProgramadaVisible(especialidad)).toBe(true);
  });
});

Then('paso 8: el detalle de la cita muestra el mismo médico de la confirmación', async () => {
  const especialidad = dato(P, 'REVAMP_ESPECIALIDAD');
  const medicoRefiere = dato(P, 'REVAMP_MEDICO_REFIERE');
  await paso(
    '8. Presionar "Ver detalle" en la cita.',
    {
      pantallas: ['detalle-cita'],
      preparar: () => detalle.scrollHasta('Médico'),
      datos: () => ({ medico_confirmacion: contexto.medicoConfirmacion, medico_detalle: contexto.medicoDetalle, medico_refiere: medicoRefiere }),
    },
    async (ctx) => {
      await agenda.verDetalle(especialidad);
      await detalle.esperarCargada();
      expect(await detalle.qrVisible()).toBe(true);
      await ctx.capturar('detalle-encabezado');
      contexto.medicoDetalle = await detalle.medicoMostrado();
      // Clave del defecto TL-17043: confirmación (paso 6) == detalle (paso 8) != médico que refiere
      expect(mismoMedico(contexto.medicoDetalle, contexto.medicoConfirmacion)).toBe(true);
      expect(mismoMedico(contexto.medicoDetalle, medicoRefiere)).toBe(false);
      expect(await detalle.textosFaltantes()).toEqual([]);
    },
  );
});
