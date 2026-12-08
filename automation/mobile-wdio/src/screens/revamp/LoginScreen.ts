import { BaseScreen, porClase, porTexto } from '../BaseScreen';

/** Login de la App Revamp (DoctorSV). Credenciales solo por variables de entorno (ver steps). */
export class LoginScreen extends BaseScreen {
  // TODO selector: pedir accessibility id a Desarrollo (pantalla de login y sus campos)
  protected readonly ancla = porTexto('Iniciar sesión');
  // TODO selector: pedir accessibility id a Desarrollo (campo usuario / DUI / correo)
  private readonly campoUsuario = porClase('android.widget.EditText', 0);
  // TODO selector: pedir accessibility id a Desarrollo (campo contraseña)
  private readonly campoPassword = porClase('android.widget.EditText', 1);
  // TODO selector: pedir accessibility id a Desarrollo (botón ingresar; confirmar el texto real)
  private readonly botonIngresar = porTexto('Iniciar sesión');

  async iniciarSesion(usuario: string, password: string): Promise<void> {
    await this.esperarCargada(60_000);
    await this.el(this.campoUsuario).setValue(usuario);
    await this.el(this.campoPassword).setValue(password);
    await driver.hideKeyboard().catch(() => undefined);
    // El texto del título y del botón puede coincidir: se toca la última instancia (el botón).
    const botones = await $$(this.botonIngresar);
    const n = await botones.length;
    await botones[n - 1].click();
  }
}
