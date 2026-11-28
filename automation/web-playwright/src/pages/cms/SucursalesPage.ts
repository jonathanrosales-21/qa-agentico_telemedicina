import { expect, type Locator, type Page } from '@playwright/test';

/**
 * Central Services › Portal de Tercerías › Sucursales (catálogo origen del Directorio, HU TL-12133).
 * Verificado contra STG el 28-nov-2026 (cms-stg.telesalud.gob.sv):
 * - La ruta /dashboard/supplierPortalBranch NO se abre directo (redirige a /dashboard): se entra por el menú.
 * - Catálogo paginado de 15 filas (◀ ▶); filtro "Proveedor" = primer desplegable con placeholder "Todos" + botón "Buscar".
 * - Lápiz = <input type="image" alt="Edit">; papelera = alt="Delete".
 * - Formulario: campos por name (createModel.name/address/latitude/longitude/phone_number), interruptores
 *   "Estatus" y "Abierto 24 hrs.", "Tipo de estudios" = desplegable de selección múltiple con
 *   "Estudios de Imagenología", "Estudios de Laboratorio" y "Procedimientos"; botones "Guardar" y "Cancelar".
 * - Los asuetos se registran en el menú aparte Portal de Tercerías › Asuetos.
 */
export type EstudioCs = 'Estudios de Laboratorio' | 'Estudios de Imagenología' | 'Procedimientos';
export const ESTUDIOS_CS: readonly EstudioCs[] = ['Estudios de Laboratorio', 'Estudios de Imagenología', 'Procedimientos'];

const esc = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const exacto = (t: string) => new RegExp(`^\\s*${esc(t.trim())}\\s*$`, 'i');

/** Tope de cada espera de navegación en CS: un fallo de sesión o de entorno no debe consumir el timeout del test. */
const ESPERA_NAVEGACION = 60_000;
/** Margen para no confundir un parpadeo del formulario de login (mientras la app redirige) con sesión caída. */
const GRACIA_LOGIN = 5_000;

export class SucursalesPage {
  /**
   * @param reautenticar inicia sesión de nuevo en la página (credenciales de .env) cuando CS muestra el login;
   *   sin él, ver el login hace fallar de inmediato con "Sesión de CS no iniciada".
   */
  constructor(
    readonly page: Page,
    private readonly url: string,
    private readonly reautenticar?: (page: Page) => Promise<void>,
  ) {}

  /** Formulario de login de Central Services ("TCA Central Services", selectores de src/auth/login.ts). */
  get formularioLogin(): Locator {
    return this.page.locator('#login_input_username');
  }

  /** Espera a que CS llegue a /dashboard o muestre el login (lo primero que ocurra, con tope). */
  private async destino(): Promise<'dashboard' | 'login' | null> {
    const dash = this.page.waitForURL(/\/dashboard/, { timeout: ESPERA_NAVEGACION }).then(() => 'dashboard' as const, () => null);
    const login = this.formularioLogin.waitFor({ state: 'visible', timeout: ESPERA_NAVEGACION }).then(() => 'login' as const, () => null);
    const primero = await Promise.race([dash, login]);
    if (primero !== 'login') return primero ?? (await dash);
    // El login visible puede ser transitorio: se da un margen corto para que la app redirija al dashboard.
    return this.page.waitForURL(/\/dashboard/, { timeout: GRACIA_LOGIN }).then(() => 'dashboard' as const, () => 'login' as const);
  }

  /** Navega a CS y garantiza sesión iniciada (/dashboard); re-autentica una vez si aparece el login. */
  async asegurarSesion(): Promise<void> {
    await this.page.goto(this.url, { timeout: ESPERA_NAVEGACION });
    let estado = await this.destino();
    if (estado === 'login' && this.reautenticar) {
      await this.reautenticar(this.page).catch((e: Error) => {
        throw new Error(`Sesión de CS no iniciada: falló el re-login automático (${e.message.split('\n')[0]})`);
      });
      if (!/\/dashboard/.test(this.page.url())) await this.page.goto(this.url, { timeout: ESPERA_NAVEGACION });
      estado = await this.destino();
    }
    if (estado === 'login') {
      throw new Error(
        'Sesión de CS no iniciada: Central Services muestra el formulario de login' +
          (this.reautenticar ? ' incluso tras re-autenticar (¿credencial TEST_USER_CMS inválida o bloqueada?)' : '') +
          '. Revisa la sesión guardada en .auth/ y TEST_USER_CMS/TEST_PASS_CMS en .env.',
      );
    }
    if (estado !== 'dashboard') {
      throw new Error(`Central Services no llegó a /dashboard en ${ESPERA_NAVEGACION / 1000} s (URL actual: ${this.page.url()})`);
    }
  }

  /** Entra al catálogo por el menú lateral (expandiéndolo si está colapsado). */
  async abrir(): Promise<void> {
    // Si quedó un formulario abierto (p. ej. tras un fallo), se cancela sin guardar antes de navegar.
    if (await this.botonCancelar.isVisible().catch(() => false)) await this.cancelar();
    // Siempre se recarga CS: así se detecta un token vencido a mitad del test (dura 1 h) y se re-autentica.
    await this.asegurarSesion();
    const portal = this.page.getByText(/^\s*Portal de Tercer[ií]as\s*$/i).first();
    const sucursales = this.page.getByText(/^\s*Sucursales\s*$/).first();
    if (!(await sucursales.isVisible().catch(() => false))) {
      if (!(await portal.isVisible().catch(() => false))) {
        await this.page.mouse.click(15, 15); // botón hamburguesa (esquina superior izquierda)
      }
      await portal.click();
    }
    await sucursales.click();
    await this.page.waitForURL(/supplierPortalBranch/, { timeout: ESPERA_NAVEGACION });
    await expect(this.botonNueva).toBeVisible();
  }

  get botonNueva(): Locator {
    return this.page.getByRole('button', { name: /Nueva Sucursal/i });
  }
  get botonGuardar(): Locator {
    return this.page.getByRole('button', { name: /^\s*Guardar\s*$/i });
  }
  get botonCancelar(): Locator {
    return this.page.getByRole('button', { name: /^\s*Cancelar\s*$/i });
  }

  /** Filtra el catálogo por proveedor (primer desplegable "Todos") y pulsa "Buscar". */
  async filtrarProveedor(proveedor: string): Promise<void> {
    const filtro = this.page.locator('input.inner-input[placeholder="Todos"]').first();
    await filtro.click();
    await filtro.fill(proveedor);
    await this.page.getByText(exacto(proveedor)).last().click();
    await this.page.getByRole('button', { name: /^\s*Buscar\s*$/i }).click();
    await this.page.waitForLoadState('networkidle').catch(() => undefined);
  }

  /** Fila (sin tablas anidadas) cuya celda de nombre coincide exactamente. */
  fila(nombre: string): Locator {
    return this.page
      .locator('tr:not(:has(tr))')
      .filter({ has: this.page.locator('td', { hasText: exacto(nombre) }) })
      .first();
  }

  /** Busca la fila recorriendo las páginas del catálogo (◀ ▶). */
  async buscarFila(nombre: string, maxPaginas = 40): Promise<Locator> {
    for (let i = 0; i < maxPaginas; i++) {
      const f = this.fila(nombre);
      if (await f.isVisible().catch(() => false)) return f;
      const siguiente = this.page.locator('ul.pagination').getByText('▶', { exact: true });
      const activa = await this.page.locator('ul.pagination li.active').innerText().catch(() => '');
      if ((await siguiente.count()) === 0) break;
      await siguiente.click();
      await expect(this.page.locator('ul.pagination li.active')).not.toHaveText(activa, { timeout: 10_000 }).catch(() => undefined);
    }
    throw new Error(`No se encontró la sucursal "${nombre}" en el catálogo de Central Services`);
  }

  async editar(nombre: string): Promise<void> {
    const f = await this.buscarFila(nombre);
    await f.locator('input[type=image][alt="Edit"]').click();
    await expect(this.botonGuardar).toBeVisible();
  }

  private get desplegableEstudios(): Locator {
    return this.page
      .getByText(/^\s*Tipo de estudios\s*$/i)
      .first()
      .locator('xpath=following::input[contains(@class,"inner-input")][1]');
  }

  private opcionEstudio(e: EstudioCs): Locator {
    return this.page.locator('div.select-item').filter({ hasText: exacto(e) }).first();
  }

  /** Abre el desplegable "Tipo de estudios" y verifica que las opciones quedaron visibles. */
  private async abrirEstudios(): Promise<void> {
    const opcion = this.opcionEstudio('Procedimientos');
    if (await opcion.isVisible().catch(() => false)) return;
    await this.desplegableEstudios.click();
    if (!(await opcion.isVisible().catch(() => false))) {
      await this.desplegableEstudios.click(); // el primer clic pudo cerrarlo
    }
    await expect(opcion, 'No se abrió el desplegable "Tipo de estudios"').toBeVisible();
  }

  /** Cierra el desplegable "Tipo de estudios" y verifica que se cerró. */
  private async cerrarEstudios(): Promise<void> {
    const opcion = this.opcionEstudio('Procedimientos');
    if (!(await opcion.isVisible().catch(() => false))) return;
    await this.page.getByText(/^\s*Informaci[óo]n general\s*$/i).first().click();
    if (await opcion.isVisible().catch(() => false)) await this.desplegableEstudios.click();
    await expect(opcion, 'No se cerró el desplegable "Tipo de estudios"').toBeHidden();
  }

  /** Lee los tipos de estudio marcados en el formulario abierto. */
  async leerEstudios(): Promise<Record<EstudioCs, boolean>> {
    await this.abrirEstudios();
    const estado = {} as Record<EstudioCs, boolean>;
    for (const e of ESTUDIOS_CS) estado[e] = await this.opcionEstudio(e).locator('input').isChecked();
    await this.cerrarEstudios();
    return estado;
  }

  /** Marca/desmarca tipos de estudio en el formulario abierto (solo los indicados). Devuelve si cambió algo. */
  async fijarEstudios(objetivo: Partial<Record<EstudioCs, boolean>>): Promise<boolean> {
    await this.abrirEstudios();
    let cambio = false;
    for (const [e, quiero] of Object.entries(objetivo) as [EstudioCs, boolean][]) {
      const casilla = this.opcionEstudio(e).locator('input');
      if ((await casilla.isChecked()) !== quiero) {
        await this.opcionEstudio(e).click();
        cambio = true;
      }
      await expect(casilla).toBeChecked({ checked: quiero });
    }
    await this.cerrarEstudios();
    return cambio;
  }

  /** Guarda. Devuelve el instante H (ms) si CS cerró el formulario, o null si no permitió guardar. */
  async guardar(): Promise<number | null> {
    await this.botonGuardar.click();
    try {
      await expect(this.botonGuardar).toBeHidden({ timeout: 20_000 });
      return Date.now();
    } catch {
      return null;
    }
  }

  async cancelar(): Promise<void> {
    await this.botonCancelar.click();
    await expect(this.botonGuardar).toBeHidden();
  }
}
