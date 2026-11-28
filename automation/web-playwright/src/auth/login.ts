import type { Page } from '@playwright/test';

/**
 * Login genérico con usuario y contraseña. Cada producto puede definir sus selectores en LOGIN_SELECTORES
 * cuando el genérico no encuentre los campos (pásalos desde el Page Object del producto).
 *
 * Si tras enviar el formulario aparece un segundo factor (código, OTP, verificación) o un captcha,
 * lanza BloqueoEntornoError: el fixture lo convierte en "Bloqueo de entorno" (no es un bug del producto).
 */
export class BloqueoEntornoError extends Error {}

export interface SelectoresLogin {
  ruta?: string; // ruta de la pantalla de login (por defecto '/')
  usuario?: string;
  clave?: string;
  enviar?: string;
  exito?: string; // selector visible solo con la sesión iniciada
}

export const LOGIN_SELECTORES: Record<string, SelectoresLogin> = {
  // 'practica-medica': { ruta: '/login', usuario: '#username', clave: '#password', enviar: 'button[type=submit]' },
  // Central Services (verificado en STG 28-nov-2026)
  cms: { ruta: '/', usuario: '#login_input_username', clave: '#login_input_password', enviar: '#login_input_submit' },
};

const SEGUNDO_FACTOR = /(c[oó]digo de verificaci[oó]n|verification code|one[- ]time|\bOTP\b|doble factor|two[- ]factor|2FA|captcha|no soy un robot)/i;

export async function loginUsuario(page: Page, codigo: string, usuario: string, clave: string): Promise<void> {
  const sel = LOGIN_SELECTORES[codigo] ?? {};
  await page.goto(sel.ruta ?? '/');

  const campoUsuario = sel.usuario
    ? page.locator(sel.usuario)
    : page
        .locator('input[type=email], input[autocomplete=username], input[name*=user i], input[name*=correo i], input[id*=user i], input[type=text]')
        .first();
  const campoClave = sel.clave ? page.locator(sel.clave) : page.locator('input[type=password]').first();

  await campoUsuario.fill(usuario);
  await campoClave.fill(clave);
  const enviar = sel.enviar
    ? page.locator(sel.enviar)
    : page.getByRole('button', { name: /iniciar sesi[oó]n|ingresar|entrar|acceder|login|sign in/i }).first();
  await enviar.click();

  await page.waitForLoadState('networkidle', { timeout: 20_000 }).catch(() => undefined);
  const texto = (await page.locator('body').innerText().catch(() => '')) ?? '';
  if (SEGUNDO_FACTOR.test(texto) || (await page.locator('iframe[src*="recaptcha"], iframe[src*="hcaptcha"]').count()) > 0) {
    throw new BloqueoEntornoError(`el login de ${codigo} pide un segundo factor o captcha`);
  }
  if (sel.exito) {
    await page.locator(sel.exito).waitFor({ timeout: 15_000 });
  } else if (await campoClave.isVisible().catch(() => false)) {
    throw new Error(`El login de ${codigo} no avanzó (¿credenciales inválidas o selectores distintos?). Define LOGIN_SELECTORES['${codigo}'].`);
  }
}
