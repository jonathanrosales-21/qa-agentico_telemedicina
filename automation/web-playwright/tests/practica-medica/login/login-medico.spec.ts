import { test, expect } from '@playwright/test';
import { credencial } from '../../../src/auth/credenciales';
import { dato } from '../../../src/utils/datos';
import { paso } from '../../../src/utils/evidencia';
import { LoginPracticaMedicaPage } from '../../../src/pages/practica-medica/LoginPracticaMedicaPage';
import { InicioPracticaMedicaPage } from '../../../src/pages/practica-medica/InicioPracticaMedicaPage';

/**
 * E2E "cita virtual", parte 1: login del médico en Práctica Médica (DoctorSV).
 * Aún sin TC en Zephyr. Credenciales en .env (TEST_USER_PRACTICA_MEDICA_MEDICO / TEST_PASS_PRACTICA_MEDICA_MEDICO);
 * Company y Department en data/practica-medica.<entorno>.json.
 */
test('Login del médico en Práctica Médica @e2e-cita-virtual @pm-login', async ({ page }) => {
  const { cred, faltantes } = credencial('practica-medica', 'medico');
  if (!cred) throw new Error(`MissingTestData: falta la credencial del médico de Práctica Médica; define ${faltantes.join(' o ')} en .env`);
  const company = dato('practica-medica', 'PM_LOGIN_COMPANY');
  const department = dato('practica-medica', 'PM_LOGIN_DEPARTMENT');
  const login = new LoginPracticaMedicaPage(page);
  const inicio = new InicioPracticaMedicaPage(page);

  await paso('1. Abrir la pantalla de login de Práctica Médica', { pantallas: { login: page } }, async () => {
    await login.abrir();
    await expect(page).toHaveTitle(/Account login/i);
    await expect(login.encabezado).toBeVisible();
  });

  await paso('2. Ingresar usuario y contraseña del médico', { pantallas: { login: page } }, async () => {
    await login.llenarCredenciales(cred.usuario, cred.clave);
    await expect(login.usuario).toHaveValue(cred.usuario);
  });

  await paso('3. Seleccionar Company y Department', { pantallas: { login: page } }, async () => {
    await login.seleccionarCompanyYDepartment(company, department);
  });

  await paso(
    '4. Iniciar sesión y llegar a la pantalla principal',
    {
      pantallas: { principal: page },
      datos: async () => ({
        url: page.url().replace(/\(S\([^)]*\)\)/, '(S(…))'),
        titulo: await page.title(),
        modulos: await inicio.textosModulos().catch(() => []),
        recientes: await page.getByText('Recently used options', { exact: true }).locator('xpath=..').innerText().catch(() => ''),
        // Sin la línea de sesión: muestra el usuario de prueba y no debe quedar en la evidencia.
        encabezados: (await page.locator('h1, h2, h3, .page-title, .rpText, .rmText').allInnerTexts())
          .map((t) => t.trim())
          .filter((t) => t && !/sesi[oó]n iniciada/i.test(t))
          .slice(0, 80),
      }),
    },
    async () => {
      await login.enviar();
      await expect(page).not.toHaveURL(/\/Login(\?|$)/i);
      await expect(login.usuario).toBeHidden();
      await expect(login.encabezado).toBeHidden();
      await expect(inicio.panelModulos).toBeVisible();
      await expect(inicio.modulo('Práctica médica')).toBeVisible();
    },
  );
});
