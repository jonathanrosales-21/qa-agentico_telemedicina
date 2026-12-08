import { expect, type Locator, type Page } from '@playwright/test';
import { BloqueoEntornoError } from '../../auth/login';

/**
 * Práctica Médica (DoctorSV) › Login. Verificado contra DEV el 08-dic-2026 (mp-development.telesalud.gob.sv):
 * - ASP.NET WebForms con sesión cookieless: al abrir "/" redirige a "/(S(<id>))/Login". El "(S(...))" no se fija:
 *   se navega siempre a la raíz y se deja que el sitio lo genere.
 * - Título "Account login", encabezado "Bienvenido a DoctorSV".
 * - Company y Department son Telerik RadDropDownList (div.RadDropDownList, no <select>): se abren con clic y las
 *   opciones son <li class="rddlItem"> dentro de "<id>_DropDown". Llegan vacíos al cargar: Company se llena por AJAX
 *   al salir del campo contraseña (y el sitio lo abre solo); Department, al elegir Company. Por eso se espera a que
 *   exista la opción y solo se hace clic en el desplegable si no está ya abierto (un clic de más lo cierra).
 * - Hay un botón de Google en la página: no se usa (el login es de usuario y contraseña).
 */
const esc = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const exacto = (t: string) => new RegExp(`^\\s*${esc(t.trim())}\\s*$`, 'i');

const SEGUNDO_FACTOR = /(c[oó]digo de verificaci[oó]n|verification code|one[- ]time|\bOTP\b|doble factor|two[- ]factor|2FA|captcha|no soy un robot)/i;

export class LoginPracticaMedicaPage {
  readonly usuario: Locator;
  readonly clave: Locator;
  readonly company: Locator;
  readonly department: Locator;
  readonly botonLogin: Locator;
  readonly encabezado: Locator;

  constructor(readonly page: Page) {
    this.usuario = page.locator('#ctl00_usercontrol2_txt9001');
    this.clave = page.locator('#ctl00_usercontrol2_txt9004');
    this.company = page.locator('#ctl00_usercontrol2_ddlCompany');
    this.department = page.locator('#ctl00_usercontrol2_ddlDepartamento');
    this.botonLogin = page.locator('#ctl00_usercontrol2_T9500_Login_input');
    this.encabezado = page.getByText('Bienvenido a DoctorSV', { exact: true });
  }

  /** Abre la raíz del sitio y espera la pantalla de login (/(S(<id>))/Login). */
  async abrir(): Promise<void> {
    await this.page.goto('/');
    await this.page.waitForURL(/\/Login(\?|$)/i);
    await expect(this.usuario).toBeVisible();
  }

  async llenarCredenciales(usuario: string, clave: string): Promise<void> {
    await this.usuario.fill(usuario);
    await this.usuario.press('Tab');
    await this.clave.fill(clave);
    // El blur de la contraseña valida al usuario en el servidor (SecuredBRRequest), carga las opciones de Company
    // y el sitio abre solo ese desplegable.
    await this.clave.press('Tab');
  }

  /** Texto visible seleccionado en un RadDropDownList. */
  textoSeleccionado(dropdown: Locator): Locator {
    return dropdown.locator('.rddlFakeInput');
  }

  /** Elige una opción de un RadDropDownList por su texto, esperando a que el servidor la haya cargado. */
  async elegir(dropdown: Locator, texto: string): Promise<void> {
    const id = await dropdown.getAttribute('id');
    const opcion = this.page.locator(`#${id}_DropDown li.rddlItem`).filter({ hasText: exacto(texto) });
    // 1) La opción llega por AJAX (oculta, dentro del popup cerrado): se espera a que exista en el DOM.
    await expect(opcion).toHaveCount(1, { timeout: 30_000 });
    //    Aunque el sitio ya la muestre preseleccionada (Department con una sola opción), hay que elegirla: sin
    //    ese evento el botón Login sigue deshabilitado.
    // 2) Abrir y elegir. El popup se anima al abrir y un postback parcial puede cerrarlo: se reintenta el ciclo.
    await expect(async () => {
      if (!(await opcion.isVisible())) await dropdown.click();
      await opcion.click({ timeout: 3_000 });
      await expect(this.textoSeleccionado(dropdown)).toHaveText(exacto(texto), { timeout: 3_000 });
    }).toPass({ timeout: 30_000 });
  }

  async seleccionarCompanyYDepartment(company: string, department: string): Promise<void> {
    await this.elegir(this.company, company);
    await this.elegir(this.department, department);
  }

  /**
   * Envía el formulario y espera salir de /Login. Lanza BloqueoEntornoError si aparece un segundo factor o captcha
   * y Error con el mensaje que muestre el sitio si el login no avanza.
   */
  async enviar(): Promise<void> {
    await this.botonLogin.click();
    const salio = await this.page
      .waitForURL((u) => !/\/Login(\?|$)/i.test(u.pathname), { timeout: 45_000 })
      .then(() => true, () => false);
    const texto = (await this.page.locator('body').innerText().catch(() => '')) ?? '';
    if (SEGUNDO_FACTOR.test(texto) || (await this.page.locator('iframe[src*="recaptcha"], iframe[src*="hcaptcha"]').count()) > 0) {
      throw new BloqueoEntornoError('el login de practica-medica pide un segundo factor o captcha');
    }
    if (!salio) {
      const aviso = await this.page
        .locator('.rwDialogText, .rwDialogPopup, [id*=MessageBox] .rwContent, .k-notification, .error, .validation-summary-errors')
        .filter({ hasText: /\S/ })
        .first()
        .innerText({ timeout: 2_000 })
        .catch(() => '');
      throw new Error(`El login de Práctica Médica no avanzó (sigue en /Login). ${aviso ? `Mensaje del sitio: ${aviso.trim()}` : 'Sin mensaje visible.'}`);
    }
  }

  /** Flujo completo, para reutilizar en otros specs (parte 2 del E2E de cita virtual). */
  async login(usuario: string, clave: string, company: string, department: string): Promise<void> {
    await this.abrir();
    await this.llenarCredenciales(usuario, clave);
    await this.seleccionarCompanyYDepartment(company, department);
    await this.enviar();
  }
}
