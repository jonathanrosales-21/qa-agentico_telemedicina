// Evidencia local (sin subir nada): arma evidencia.html (y evidencia.pdf si hay Edge/Chrome) a partir de la carpeta
// de un escenario: pasos.json + paso-NN-<pantalla>.png + paso-NN-datos.json (los produce src/utils/evidencia.ts).
// Uso: node scripts/evidencia-local.mjs results/artifacts/<TL-Txxxx | sin-tc-...> [titulo]
// Para la evidencia oficial (Zephyr/Drive) se usa runner_tool desde la raíz del repo.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const [dirArg, ...tituloPartes] = process.argv.slice(2);
if (!dirArg) {
  console.error('Uso: node scripts/evidencia-local.mjs <carpeta-del-escenario> [titulo]');
  process.exit(2);
}
const dir = path.resolve(dirArg);
const titulo = tituloPartes.join(' ') || path.basename(dir);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

const resumen = fs.existsSync(path.join(dir, 'pasos.json'))
  ? JSON.parse(fs.readFileSync(path.join(dir, 'pasos.json'), 'utf-8'))
  : { pasos: [] };
const archivos = fs.readdirSync(dir).filter((f) => /^paso-\d+-[\w-]+\.(png|json)$/i.test(f)).sort();
const porPaso = new Map();
for (const f of archivos) {
  const n = Number(f.match(/^paso-(\d+)-/)[1]);
  if (!porPaso.has(n)) porPaso.set(n, []);
  porPaso.get(n).push(f);
}
const pasos = resumen.pasos?.length
  ? resumen.pasos
  : [...porPaso.keys()].map((n) => ({ numero: n, titulo: `Paso ${n}`, estado: '?', error: null }));

const color = { Pass: '#1a7f37', Fail: '#cf222e' };
const secciones = pasos.map((p) => {
  const fs_ = porPaso.get(p.numero) ?? [];
  const imgs = fs_.filter((f) => f.endsWith('.png')).map((f) => {
    const b64 = fs.readFileSync(path.join(dir, f)).toString('base64');
    return `<figure><img src="data:image/png;base64,${b64}" alt="${esc(f)}"><figcaption>${esc(f)}</figcaption></figure>`;
  }).join('');
  const datos = fs_.filter((f) => f.endsWith('.json'))
    .map((f) => `<pre>${esc(fs.readFileSync(path.join(dir, f), 'utf-8'))}</pre>`).join('');
  const error = p.error ? `<pre class="err">${esc(p.error)}</pre>` : '';
  return `<section><h2>${esc(p.titulo)} <span class="badge" style="background:${color[p.estado] ?? '#6e7781'}">${esc(p.estado)}</span></h2>${error}${datos}<div class="imgs">${imgs}</div></section>`;
}).join('\n');

const estadoGlobal = pasos.length && pasos.every((p) => p.estado === 'Pass') ? 'Pass' : 'Fail';
const html = `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>Evidencia ${esc(titulo)}</title><style>
body{font-family:Segoe UI,Arial,sans-serif;color:#1f2328;margin:0;padding:0 12px;font-size:12px}
h1{font-size:18px;margin:10px 0}h2{font-size:14px;margin:0 0 6px}
section{border-top:1px solid #d0d7de;padding:10px 0;page-break-inside:avoid}
.badge{color:#fff;border-radius:4px;padding:1px 6px;font-size:11px}
pre{background:#f6f8fa;padding:6px;white-space:pre-wrap;word-break:break-word;font-size:10px}.err{background:#ffebe9}
.imgs{display:flex;flex-wrap:wrap;gap:8px}figure{margin:0;width:31%}img{width:100%;border:1px solid #d0d7de}
figcaption{color:#57606a;font-size:10px}</style></head><body>
<h1>Evidencia de ejecución (local) — Proyecto Telemedicina</h1>
<p><b>Escenario:</b> ${esc(titulo)}<br><b>Resultado:</b> <span class="badge" style="background:${color[estadoGlobal]}">${estadoGlobal}</span><br>
<b>Generado:</b> ${esc(new Date().toLocaleString('es-SV'))}</p>
${secciones}</body></html>`;

const htmlPath = path.join(dir, 'evidencia.html');
fs.writeFileSync(htmlPath, html, 'utf-8');
console.log(`HTML: ${htmlPath}`);

// PDF con un navegador Chromium del sistema (Edge en Windows) en modo headless, si está disponible.
const candidatos = [
  process.env.EVIDENCIA_BROWSER,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/usr/bin/google-chrome', '/usr/bin/chromium',
].filter(Boolean);
const navegador = candidatos.find((c) => fs.existsSync(c));
if (navegador) {
  const pdfPath = path.join(dir, 'evidencia.pdf');
  const r = spawnSync(navegador, ['--headless=new', '--disable-gpu', '--no-pdf-header-footer',
    `--print-to-pdf=${pdfPath}`, pathToFileURL(htmlPath).href], { timeout: 120_000 });
  console.log(fs.existsSync(pdfPath) && r.status === 0 ? `PDF: ${pdfPath}` : 'PDF: no se pudo generar (queda el HTML)');
} else {
  console.log('PDF: no hay Edge/Chrome; queda el HTML');
}
