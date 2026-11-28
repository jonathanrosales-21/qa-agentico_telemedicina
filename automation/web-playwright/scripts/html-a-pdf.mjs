// Convierte un HTML local en PDF con el Chromium de Playwright.
// Uso: node scripts/html-a-pdf.mjs <entrada.html> <salida.pdf>
import { chromium } from '@playwright/test';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const [entrada, salida] = process.argv.slice(2);
if (!entrada || !salida) {
  console.error('Uso: node scripts/html-a-pdf.mjs <entrada.html> <salida.pdf>');
  process.exit(2);
}
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await page.goto(pathToFileURL(resolve(entrada)).href, { waitUntil: 'load' });
  await page.pdf({ path: resolve(salida), format: 'A4', printBackground: true,
    margin: { top: '12mm', bottom: '12mm', left: '10mm', right: '10mm' } });
} finally {
  await browser.close();
}
