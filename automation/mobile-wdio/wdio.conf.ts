import * as dotenv from 'dotenv';
import * as path from 'path';
import * as fs from 'fs';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const artifactsDir = process.env.QA_ARTIFACTS_DIR ?? path.resolve(__dirname, 'results/artifacts');
fs.mkdirSync(artifactsDir, { recursive: true });

// Appium necesita ANDROID_HOME; si no está exportado se usa la ruta por defecto del SDK de Android Studio.
if (!process.env.ANDROID_HOME && !process.env.ANDROID_SDK_ROOT) {
  const sdk = process.env.LOCALAPPDATA
    ? path.join(process.env.LOCALAPPDATA, 'Android', 'Sdk')
    : path.join(process.env.HOME ?? '', 'Android', 'Sdk');
  if (fs.existsSync(sdk)) process.env.ANDROID_HOME = sdk;
}

const instalarApk = process.env.ANDROID_INSTALL_APP === 'true' && !!process.env.ANDROID_APP_PATH;
const noReset = (process.env.APPIUM_NO_RESET ?? 'true') !== 'false';

export const config: WebdriverIO.Config = {
  runner: 'local',
  hostname: process.env.APPIUM_HOST ?? '127.0.0.1',
  port: Number(process.env.APPIUM_PORT ?? 4723),
  specs: ['./features/**/*.feature'],
  maxInstances: 1,
  capabilities: [{
    platformName: 'Android',
    'appium:automationName': 'UiAutomator2',
    'appium:deviceName': process.env.ANDROID_DEVICE_NAME,
    // Opcional: si no coincide con el emulador, Appium no lo encuentra. Vacío = cualquier versión.
    ...(process.env.ANDROID_PLATFORM_VERSION?.trim() ? { 'appium:platformVersion': process.env.ANDROID_PLATFORM_VERSION.trim() } : {}),
    // Por defecto se abre la app YA instalada (paquete/actividad) para no reinstalar el APK (~240 MB) en cada
    // corrida. Solo con ANDROID_INSTALL_APP=true se instala desde ANDROID_APP_PATH.
    ...(instalarApk
      ? { 'appium:app': process.env.ANDROID_APP_PATH }
      : {
          'appium:appPackage': process.env.ANDROID_APP_PACKAGE ?? 'com.tcass.goes.doctorsv',
          'appium:appActivity': process.env.ANDROID_APP_ACTIVITY ?? 'com.tcass.goes.doctorsv.MainActivity',
        }),
    // noReset: conserva datos de la app (sesión iniciada, tutorial ya visto) entre escenarios y corridas, así
    // el login se hace una sola vez. Para empezar desde cero: APPIUM_NO_RESET=false (borra los datos de la app).
    'appium:noReset': noReset,
    // Con noReset la app podría reanudarse en la última pantalla (p. ej. Notificaciones): se cierra y se relanza.
    'appium:forceAppLaunch': true,
    'appium:shouldTerminateApp': true,
    'appium:autoGrantPermissions': true,
    'appium:newCommandTimeout': 240,
  }],
  logLevel: 'warn',
  waitforTimeout: 15000,
  connectionRetryTimeout: 120000,
  connectionRetryCount: 1,
  services: [['appium', { args: { address: '127.0.0.1' } }]],
  framework: 'cucumber',
  reporters: [
    'spec',
    ['junit', {
      outputDir: './results',
      outputFileFormat: () => 'junit.xml',
    }],
  ],
  cucumberOpts: {
    require: ['./step-definitions/**/*.steps.ts'],
    timeout: 120000,
    tags: '',
    failFast: false,
  },
  afterStep: async (_step, scenario, result) => {
    if (!result.passed) {
      const safe = scenario.name.replace(/[^\w@-]+/g, '_');
      await browser.saveScreenshot(path.join(artifactsDir, `${safe}-${Date.now()}.png`));
    }
  },
};
