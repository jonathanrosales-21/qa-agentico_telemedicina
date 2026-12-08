import { BaseScreen, porId } from '../BaseScreen';

/** Tutorial inicial (carrusel) y pantalla de bienvenida previa al login. testIDs verificados en DSV 2.0.17. */
export class OnboardingScreen extends BaseScreen {
  protected readonly ancla = porId('onboarding_list');
  private readonly cerrarTutorial = porId('onboarding_skip_button'); // X "Cerrar tutorial"
  readonly continuarTutorial = porId('onboarding_continue_button');
  // Bienvenida
  private readonly bienvenidaLogin = porId('on_boarding_login_button'); // "Iniciar sesión"
  readonly bienvenidaRegistro = porId('on_boarding_sign_up_button');
  readonly bienvenidaEmergencia = porId('on_boarding_emergency_button');
  readonly bienvenidaSoporte = porId('on_boarding_support_assistance_button');

  tutorialVisible(timeout = 2_000): Promise<boolean> {
    return this.visible(this.cerrarTutorial, timeout);
  }

  bienvenidaVisible(timeout = 2_000): Promise<boolean> {
    return this.visible(this.bienvenidaLogin, timeout);
  }

  async cerrarElTutorial(): Promise<void> {
    await this.tocar(this.cerrarTutorial);
  }

  async irALogin(): Promise<void> {
    await this.tocar(this.bienvenidaLogin);
  }
}
