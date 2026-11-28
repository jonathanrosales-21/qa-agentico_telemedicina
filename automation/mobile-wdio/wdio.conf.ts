import * as dotenv from 'dotenv';
import * as path from 'path';
import * as fs from 'fs';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const artifactsDir = process.env.QA_ARTIFACTS_DIR ?? path.resolve(__dirname, 'results/artifacts');
fs.mkdirSync(artifactsDir, { recursive: true });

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
    'appium:platformVersion': process.env.ANDROID_PLATFORM_VERSION,
    ...(process.env.ANDROID_APP_PATH
      ? { 'appium:app': process.env.ANDROID_APP_PATH }
      : {
          'appium:appPackage': process.env.ANDROID_APP_PACKAGE,
          'appium:appActivity': process.env.ANDROID_APP_ACTIVITY,
        }),
    'appium:noReset': false,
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
