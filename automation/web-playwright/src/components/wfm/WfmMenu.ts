import { expect, type Locator, type Page } from '@playwright/test';

/**
 * Menú lateral de WFM. Los nombres de los módulos salen de los TCs de Zephyr
 * (Gestión de Horarios, Gestión de cupos, Gestión de Equipos, Consola de horarios, Roles, Usuarios, Grupos).
 * El rol ARIA exacto de cada opción no está confirmado contra la app: se acepta link, button, menuitem o tab.
 */
export class WfmMenu {
  constructor(private readonly page: Page) {}

  opcion(nombre: string | RegExp): Locator {
    const opts = { name: nombre, exact: typeof nombre === 'string' } as const;
    return this.page
      .getByRole('link', opts)
      .or(this.page.getByRole('button', opts))
      .or(this.page.getByRole('menuitem', opts))
      .first();
  }

  async abrir(...ruta: string[]): Promise<void> {
    for (const nombre of ruta) {
      await this.opcion(nombre).click();
    }
  }

  async expectVisible(nombre: string): Promise<void> {
    await expect(this.opcion(nombre)).toBeVisible();
  }

  async expectAusente(nombre: string): Promise<void> {
    await expect(this.opcion(nombre)).toHaveCount(0);
  }
}
