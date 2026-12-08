import * as fs from 'node:fs';
import * as path from 'node:path';

/**
 * Volcado de pantallas para descubrir testIDs (resource-id) de la App Revamp.
 * Solo actúa con QA_VOLCAR_PANTALLAS=true. Guarda `results/exploracion/NN-<nombre>.xml|.png` (carpeta
 * ignorada por git: puede contener datos del paciente de prueba) y escribe en consola SOLO los resource-id
 * (nunca textos, para no exponer datos personales en logs).
 */
let contador = 0;

export async function volcarPantalla(nombre: string): Promise<void> {
  if (process.env.QA_VOLCAR_PANTALLAS !== 'true') return;
  try {
    const dir = path.resolve(__dirname, '../../results/exploracion');
    fs.mkdirSync(dir, { recursive: true });
    const base = path.join(dir, `${String(++contador).padStart(2, '0')}-${nombre.replace(/[^\w-]+/g, '-')}`);
    await browser.saveScreenshot(`${base}.png`);
    const xml = await driver.getPageSource();
    fs.writeFileSync(`${base}.xml`, xml, 'utf-8');
    const ids = [...xml.matchAll(/resource-id="([^"]+)"/g)].map((m) => m[1]).filter((id) => !id.includes(':id/'));
    console.log(`[exploracion] ${nombre}: ${[...new Set(ids)].join(', ') || '(sin resource-id)'}`);
  } catch (e) {
    console.warn(`[exploracion] no se pudo volcar ${nombre}: ${(e as Error).message}`);
  }
}
