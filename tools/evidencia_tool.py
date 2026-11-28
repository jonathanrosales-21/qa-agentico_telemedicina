"""Evidencia paso a paso de una ejecución: HTML + PDF por TC con el resultado y las capturas de cada paso.

Uso:  python -m tools.evidencia_tool --run-id 20261128-TL-T8187-b [--tc TL-T8187] [--plataforma web]
Salida: artifacts/<run_id>/evidencia-<TC>.html y .pdf (el PDF es el que se adjunta en Zephyr y en el bug).

Las capturas las produce `paso()` (automation/web-playwright/src/utils/evidencia.ts) con el nombre
`paso-NN-<pantalla>.png`; los datos de apoyo, `paso-NN-datos.json`.
"""
from __future__ import annotations

import argparse
import base64
import html
import json
import re
import subprocess
from datetime import datetime
from pathlib import Path
from typing import Any

from tools.common.cli import emit, fail
from tools.common.config import ARTIFACTS_DIR, ROOT, STATE_DIR

PASO_ARCHIVO_RE = re.compile(r"paso-(\d+)-([\w-]+)\.(png|jpe?g|json)$", re.I)
PASO_TITULO_RE = re.compile(r"^\s*(\d+)\s*[.)-]")
COLOR = {"Pass": "#1a7f37", "Fail": "#cf222e", "Not Executed": "#6e7781", "Blocked": "#9a6700"}


def evidencias_por_paso(evidencias: list[str]) -> dict[int, list[str]]:
    out: dict[int, list[str]] = {}
    for e in evidencias or []:
        m = PASO_ARCHIVO_RE.search(Path(e).name)
        if m:
            out.setdefault(int(m.group(1)), []).append(e)
    return {k: sorted(v) for k, v in out.items()}


def asociar_pasos(resultado: dict) -> dict:
    """Agrega a cada paso del runner sus archivos de evidencia (in place) y devuelve el resultado."""
    por_paso = evidencias_por_paso(resultado.get("evidencias", []))
    for p in resultado.get("pasos", []) or []:
        m = PASO_TITULO_RE.match(p.get("titulo") or "")
        p["evidencias"] = por_paso.get(int(m.group(1)), []) if m else []
    return resultado


def _tc_local(tc: str) -> dict:
    path = STATE_DIR / "zephyr-tc" / f"{tc}.json"
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}


def _img(path: Path) -> str:
    b64 = base64.b64encode(path.read_bytes()).decode()
    return f'<img src="data:image/png;base64,{b64}" alt="{html.escape(path.name)}">'


def _html(run: dict, r: dict) -> str:
    tc = r["tc_key"]
    tc_def = _tc_local(tc)
    defs = tc_def.get("pasos", [])
    pasos_run = {}
    for p in r.get("pasos", []) or []:
        m = PASO_TITULO_RE.match(p.get("titulo") or "")
        if m:
            pasos_run[int(m.group(1))] = p
    total = max([len(defs), *pasos_run.keys()] or [0])
    filas = []
    for i in range(1, total + 1):
        d = defs[i - 1] if i <= len(defs) else {}
        p = pasos_run.get(i)
        estado = (p or {}).get("estado") or "Not Executed"
        titulo = (p or {}).get("titulo") or f"{i}. {d.get('descripcion', '')[:120]}"
        bloques = [f'<h2><span class="badge" style="background:{COLOR.get(estado, "#6e7781")}">{estado}</span> '
                   f'{html.escape(titulo)}</h2>']
        if d.get("descripcion"):
            bloques.append(f'<p><b>Acción:</b> {d["descripcion"]}</p>')
        if d.get("resultado_esperado"):
            bloques.append(f'<p><b>Resultado esperado:</b> {d["resultado_esperado"]}</p>')
        if p and p.get("error"):
            bloques.append(f'<pre>{html.escape(p["error"][:1500])}</pre>')
        if not p:
            bloques.append('<p class="nota">No ejecutado por la automatización.</p>')
        for e in (p or {}).get("evidencias", []):
            path = ROOT / e
            if not path.exists():
                continue
            if path.suffix.lower() == ".json":
                bloques.append(f'<p><b>Datos ({html.escape(path.name)}):</b></p>'
                               f'<pre>{html.escape(path.read_text(encoding="utf-8")[:3000])}</pre>')
            else:
                bloques.append(f'<figure>{_img(path)}<figcaption>{html.escape(path.name)}</figcaption></figure>')
        filas.append('<section>' + "\n".join(bloques) + '</section>')
    cab = {
        "Caso": f'{tc} — {tc_def.get("nombre") or r.get("titulo") or ""}',
        "Resultado": r.get("estado"),
        "Producto": run.get("producto"), "Entorno": run.get("entorno"), "Plataforma": run.get("plataforma"),
        "Run": run.get("run_id"), "Duración": f'{round((r.get("duracion_s") or 0) / 60, 1)} min',
        "Generado": datetime.now().strftime("%Y-%m-%d %H:%M"),
    }
    cab_html = "".join(f"<tr><th>{k}</th><td>{html.escape(str(v or ''))}</td></tr>" for k, v in cab.items())
    return f"""<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>Evidencia {tc}</title><style>
body{{font-family:Segoe UI,Arial,sans-serif;color:#1f2328;margin:0;padding:0 8px;font-size:12px}}
h1{{font-size:18px;margin:8px 0}} h2{{font-size:14px;margin:0 0 6px}}
table{{border-collapse:collapse;margin-bottom:12px}} th{{text-align:left;padding:2px 10px 2px 0;color:#57606a}}
section{{border-top:1px solid #d0d7de;padding:10px 0;page-break-inside:avoid}}
.badge{{color:#fff;border-radius:4px;padding:1px 6px;font-size:11px}}
pre{{background:#f6f8fa;padding:6px;white-space:pre-wrap;word-break:break-word;font-size:10px}}
img{{max-width:100%;border:1px solid #d0d7de}} figure{{margin:6px 0}} figcaption{{color:#57606a;font-size:10px}}
.nota{{color:#6e7781}}</style></head><body>
<h1>Evidencia de ejecución — Proyecto Telemedicina</h1><table>{cab_html}</table>
{''.join(filas)}</body></html>"""


def generar(run: dict, r: dict) -> dict:
    """Genera artifacts/<run>/evidencia-<TC>.html y .pdf. Devuelve rutas relativas (pdf puede ser None)."""
    asociar_pasos(r)
    out_dir = ARTIFACTS_DIR / run["run_id"]
    out_dir.mkdir(parents=True, exist_ok=True)
    html_path = out_dir / f"evidencia-{r['tc_key']}.html"
    html_path.write_text(_html(run, r), encoding="utf-8")
    pdf_path = out_dir / f"evidencia-{r['tc_key']}.pdf"
    web = ROOT / "automation" / "web-playwright"
    pdf_ok = False
    try:
        proc = subprocess.run(["node", "scripts/html-a-pdf.mjs", str(html_path), str(pdf_path)], cwd=web,
                              capture_output=True, text=True, timeout=180)
        pdf_ok = proc.returncode == 0 and pdf_path.exists()
    except (OSError, subprocess.TimeoutExpired):
        pdf_ok = False
    rel = lambda p: str(p.relative_to(ROOT)).replace("\\", "/")  # noqa: E731
    return {"html": rel(html_path), "pdf": rel(pdf_path) if pdf_ok else None}


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--run-id", required=True)
    ap.add_argument("--tc", action="append")
    ap.add_argument("--plataforma", default="web")
    a = ap.parse_args()
    path = ARTIFACTS_DIR / a.run_id / f"runner-{a.plataforma}.json"
    if not path.exists():
        fail(f"No existe {path.relative_to(ROOT)}")
        return
    run: dict[str, Any] = json.loads(path.read_text(encoding="utf-8"))
    pedidos = {t.upper() for t in a.tc or []}
    out = []
    for r in run.get("resultados", []):
        if r.get("tc_key") and (not pedidos or r["tc_key"] in pedidos):
            out.append({"tc_key": r["tc_key"], **generar(run, r)})
    emit({"ok": True, "run_id": a.run_id, "evidencias": out})


if __name__ == "__main__":
    main()
