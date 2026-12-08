import { BaseScreen, porId } from '../BaseScreen';

/** Login de la App Revamp (DoctorSV). testIDs verificados en DSV 2.0.17. Credenciales solo por variables de entorno. */
export class LoginScreen extends BaseScreen {
  protected readonly ancla = porId('login_header_title'); // "Bienvenido"
  private readonly tipoDocumento = porId('login_doc_type_dropdown'); // por defecto "DUI"
  private readonly tipoDocumentoValor = porId('login_doc_type_dropdown-input');
  private readonly campoDocumento = porId('login_doc_number_input');
  private readonly campoPassword = porId('login_password_input');
  readonly verPassword = porId('login_password_visibility_toggle');
  private readonly botonIngresar = porId('login_submit_button');
  readonly olvideMiPassword = porId('login_forgot_password_button');
  readonly cancelar = porId('login_cancel_header_button');

  /** Tipo de documento seleccionado (debe ser "DUI": REVAMP_APP_USER es el número de DUI). */
  async tipoDocumentoActual(): Promise<string> {
    return (await this.el(this.tipoDocumentoValor).getText().catch(() => '')).trim();
  }

  async iniciarSesion(documento: string, password: string): Promise<void> {
    await this.esperarCargada(60_000);
    const tipo = await this.tipoDocumentoActual();
    if (tipo && tipo.toUpperCase() !== 'DUI') {
      throw new Error(`El tipo de documento del login es "${tipo}" y se esperaba DUI (no se cambia automáticamente)`);
    }
    await this.el(this.campoDocumento).setValue(documento);
    await this.el(this.campoPassword).setValue(password);
    await driver.hideKeyboard().catch(() => undefined);
    const boton = await this.el(this.botonIngresar);
    await boton.waitForEnabled({ timeout: 10_000, timeoutMsg: 'El botón "Iniciar sesión" no se habilitó con los datos ingresados' });
    await boton.click();
  }

  /** Mensaje visible en la pantalla de login tras un intento fallido (para el reporte; sin credenciales). */
  async mensajeDeError(): Promise<string | undefined> {
    const textos = await this.textosVisibles();
    return textos.find((t) => /incorrect|inv[aá]lid|error|intent|bloque|no existe|no encontr/i.test(t));
  }

  /** true si tipo de documento, campos y botón están presentes (selectores por testID). */
  async camposPresentes(): Promise<boolean> {
    for (const s of [this.tipoDocumento, this.campoDocumento, this.campoPassword, this.botonIngresar]) {
      if (!(await this.el(s).isExisting())) return false;
    }
    return true;
  }
}
