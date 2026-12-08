import { porId } from './BaseScreen';

/**
 * Diálogo de permisos del sistema Android (permissioncontroller), p. ej. Android 13+:
 * "Allow DoctorSV to send you notifications?". Como la app no se instala vía Appium,
 * `appium:autoGrantPermissions` no lo evita: se acepta al aparecer.
 */
export class PermisosSistema {
  private readonly permitirBoton = porId('com.android.permissioncontroller:id/permission_allow_button');

  async dialogoVisible(timeout = 1_000): Promise<boolean> {
    return $(this.permitirBoton).waitForDisplayed({ timeout }).then(() => true, () => false);
  }

  async permitir(): Promise<void> {
    const b = await $(this.permitirBoton);
    await b.click();
    await b.waitForDisplayed({ reverse: true, timeout: 5_000 }).catch(() => undefined);
  }
}
