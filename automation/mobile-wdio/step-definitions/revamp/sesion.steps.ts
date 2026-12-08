import { Given } from '@wdio/cucumber-framework';
import { credencial } from '../../src/utils/datos';
import { volcarPantalla } from '../../src/utils/exploracion';
import { PermisosSistema } from '../../src/screens/PermisosSistema';
import { OnboardingScreen } from '../../src/screens/revamp/OnboardingScreen';
import { LoginScreen } from '../../src/screens/revamp/LoginScreen';
import { InicioScreen } from '../../src/screens/revamp/InicioScreen';
import { NotificacionesScreen } from '../../src/screens/revamp/NotificacionesScreen';

const permisos = new PermisosSistema();
const onboarding = new OnboardingScreen();
const login = new LoginScreen();
const inicio = new InicioScreen();
const notificaciones = new NotificacionesScreen();

type Estado = 'inicio' | 'permiso' | 'tutorial' | 'bienvenida' | 'login' | 'notificaciones';

/** Espera a que la app muestre alguna pantalla conocida y dice cuál. */
async function estadoActual(timeout: number): Promise<Estado | null> {
  let estado: Estado | null = null;
  await browser.waitUntil(async () => {
    if (await inicio.estaVisible(300)) estado = 'inicio';
    else if (await permisos.dialogoVisible(300)) estado = 'permiso';
    else if (await onboarding.tutorialVisible(300)) estado = 'tutorial';
    else if (await onboarding.bienvenidaVisible(300)) estado = 'bienvenida';
    else if (await login.estaVisible(300)) estado = 'login';
    else if (await notificaciones.estaVisible(300)) estado = 'notificaciones';
    return estado !== null;
  }, { timeout, interval: 500 }).catch(() => undefined);
  return estado;
}

/**
 * Precondición común de Revamp (no es un paso de Zephyr): deja la app en Inicio con el paciente de prueba.
 * - Con `appium:noReset: true` la app puede arrancar YA logueada (en Inicio o en Notificaciones): entonces no se hace login.
 * - Si aparece el diálogo del sistema de permisos (Android 13+, notificaciones) se acepta y se sigue.
 * - Un solo intento de login: si falla (credenciales, OTP, actualización…) el step falla con captura, sin reintentar.
 */
Given('que el paciente de prueba inició sesión en la App Revamp', async () => {
  let loginHecho = false;
  for (let vuelta = 0; vuelta < 8; vuelta++) {
    const estado = await estadoActual(loginHecho ? 45_000 : 30_000);
    if (vuelta === 0) await volcarPantalla('arranque');
    switch (estado) {
      case 'inicio':
        // El diálogo de permiso puede aparecer encima de Inicio unos instantes después.
        if (await permisos.dialogoVisible(2_000)) { await permisos.permitir(); continue; }
        return;
      case 'notificaciones':
        // Sesión ya iniciada pero la app quedó en Notificaciones (noReset): volver a Inicio.
        await notificaciones.volverAInicio();
        continue;
      case 'permiso':
        await permisos.permitir();
        continue;
      case 'tutorial':
        await onboarding.cerrarElTutorial();
        continue;
      case 'bienvenida':
        await onboarding.irALogin();
        continue;
      case 'login': {
        if (loginHecho) {
          const msg = await login.mensajeDeError();
          await volcarPantalla('login-rechazado');
          throw new Error(`Login rechazado o sin respuesta${msg ? `: "${msg}"` : ''} (no se reintenta)`);
        }
        await login.iniciarSesion(credencial('REVAMP_APP_USER'), credencial('REVAMP_APP_PASSWORD'));
        loginHecho = true;
        continue;
      }
      default:
        await volcarPantalla('pantalla-inesperada');
        throw new Error('La app no llegó a Inicio: pantalla inesperada (¿OTP, actualización?). Ver captura.');
    }
  }
  throw new Error('La app no llegó a Inicio tras varias pantallas intermedias. Ver captura.');
});
