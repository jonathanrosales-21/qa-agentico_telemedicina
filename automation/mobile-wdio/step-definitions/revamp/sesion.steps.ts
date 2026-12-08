import { Given } from '@wdio/cucumber-framework';
import { credencial } from '../../src/utils/datos';
import { volcarPantalla } from '../../src/utils/exploracion';
import { OnboardingScreen } from '../../src/screens/revamp/OnboardingScreen';
import { LoginScreen } from '../../src/screens/revamp/LoginScreen';
import { InicioScreen } from '../../src/screens/revamp/InicioScreen';

const onboarding = new OnboardingScreen();
const login = new LoginScreen();
const inicio = new InicioScreen();

/**
 * Precondición común de Revamp (no es un paso de Zephyr): deja la app en Inicio con el paciente de prueba.
 * Con `appium:noReset: true` la sesión de la app se conserva entre corridas y no se vuelve a iniciar sesión.
 * Un solo intento de login por escenario: si falla (credenciales, OTP, actualización, permisos…) el step
 * falla con captura y NO reintenta.
 */
Given('que el paciente de prueba inició sesión en la App Revamp', async () => {
  if (await inicio.estaVisible(8_000)) return;
  await volcarPantalla('arranque');
  if (await onboarding.tutorialVisible()) await onboarding.cerrarElTutorial();
  if (await onboarding.bienvenidaVisible(5_000)) await onboarding.irALogin();
  await login.iniciarSesion(credencial('REVAMP_APP_USER'), credencial('REVAMP_APP_PASSWORD'));
  // Espera a salir del login (o a que aparezca un mensaje de error en él).
  await browser.waitUntil(async () => !(await login.estaVisible(1_000)) || !!(await login.mensajeDeError()), {
    timeout: 45_000, interval: 1_500, timeoutMsg: 'Tras "Iniciar sesión" la app sigue en el login sin mensaje',
  }).catch(() => undefined);
  await volcarPantalla('post-login');
  if (await login.estaVisible(1_000)) {
    const msg = await login.mensajeDeError();
    throw new Error(`Login rechazado o sin respuesta${msg ? `: "${msg}"` : ''} (no se reintenta)`);
  }
  if (!(await inicio.estaVisible(45_000))) {
    await volcarPantalla('pantalla-inesperada');
    throw new Error('Tras el login no se llegó a Inicio: pantalla inesperada (¿OTP, actualización, permisos?). Ver captura.');
  }
});
