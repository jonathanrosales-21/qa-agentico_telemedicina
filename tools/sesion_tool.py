"""Sesiones guardadas para los productos con login de Google (WFM, HRIS) y revisión de su vigencia.

Uso:
  python -m tools.sesion_tool google --producto WFM --perfil admin [--entorno DEV]
      Abre el navegador en la URL del producto (BASE_URL_<PRODUCTO>_<ENTORNO>). Inicia sesión con Google con
      el usuario de prueba de ese perfil y CIERRA la ventana: la sesión queda en
      automation/web-playwright/.auth/<codigo>-<perfil>-<entorno>.json (gitignored).
  python -m tools.sesion_tool estado
      Lista las sesiones guardadas con su antigüedad y si alguna ya venció.

No se automatiza el login de Google ni se guardan contraseñas de Google.
"""
from __future__ import annotations

import argparse
import json
import subprocess
import time
from pathlib import Path
from typing import Any

from tools.common.cli import fail, run
from tools.common.config import ROOT, cfg, env

WEB_DIR = ROOT / "automation" / "web-playwright"
AUTH_DIR = WEB_DIR / ".auth"


def _producto(nombre: str) -> tuple[str, dict]:
    n = (nombre or "").strip().lower()
    for k, c in (cfg("productos", default={}) or {}).items():
        if n in (k.lower(), str(c.get("codigo", "")).lower(), *[v.lower() for v in c.get("jira_valores", [])]):
            return k, c
    fail(f"Producto desconocido '{nombre}'")
    raise SystemExit


def ruta_sesion(codigo: str, perfil: str | None, entorno: str) -> Path:
    nombre = f"{codigo.lower()}{'-' + perfil.lower() if perfil else ''}-{entorno.lower()}.json"
    return AUTH_DIR / nombre


def estado(ruta: Path) -> dict[str, Any]:
    horas = round((time.time() - ruta.stat().st_mtime) / 3600, 1)
    vencida, vence = False, None
    try:
        data = json.loads(ruta.read_text(encoding="utf-8"))
        exp = [c["expires"] for c in data.get("cookies", []) if (c.get("expires") or -1) > 0]
        if exp:
            vence = time.strftime("%Y-%m-%d %H:%M", time.localtime(max(exp)))
            vencida = max(exp) < time.time()
    except (ValueError, OSError):
        vencida = True
    return {"archivo": str(ruta.relative_to(ROOT)).replace("\\", "/"), "horas": horas,
            "vence": vence, "vencida": vencida}


def cmd_google(a: argparse.Namespace) -> Any:
    clave, conf = _producto(a.producto)
    codigo = conf.get("codigo")
    if conf.get("login") != "google":
        fail(f"{clave} no usa login de Google (login: {conf.get('login')}). Sus sesiones se generan solas con TEST_USER_*.")
    entorno = (a.entorno or env("QA_DEFAULT_ENV") or "DEV").upper()
    roles = [r.lower() for r in conf.get("roles", [])]
    if roles and (a.perfil or "").lower() not in roles:
        fail(f"Indica --perfil. Perfiles de {clave}: {', '.join(roles)}")
    var = f"BASE_URL_{codigo.upper().replace('-', '_')}_{entorno}"
    url = env(var)
    if not url:
        fail(f"Falta {var} en .env")
    destino = ruta_sesion(codigo, a.perfil, entorno)
    destino.parent.mkdir(parents=True, exist_ok=True)
    if not (WEB_DIR / "node_modules").exists():
        fail(f"Falta npm install en {WEB_DIR}")
    print(f"Se abrirá el navegador en {url}.\n"
          f"1) Inicia sesión con Google con el usuario de prueba de {clave}{' / ' + a.perfil if a.perfil else ''}.\n"
          f"2) Cuando veas la pantalla principal, CIERRA la ventana del navegador.\n", flush=True)
    proc = subprocess.run(f'npx playwright codegen --save-storage="{destino}" "{url}"', cwd=WEB_DIR, shell=True)
    if proc.returncode != 0 or not destino.exists():
        fail("No se guardó la sesión (¿se cerró el navegador antes de iniciar sesión?)")
    return {"ok": True, "producto": clave, "perfil": a.perfil, "entorno": entorno, **estado(destino)}


def cmd_estado(a: argparse.Namespace) -> Any:
    if not AUTH_DIR.exists():
        return {"ok": True, "sesiones": [], "nota": "Aún no hay sesiones guardadas"}
    sesiones = [estado(p) for p in sorted(AUTH_DIR.glob("*.json"))]
    return {"ok": True, "sesiones": sesiones, "vencidas": [s["archivo"] for s in sesiones if s["vencida"]]}


def main() -> None:
    p = argparse.ArgumentParser(prog="tools.sesion_tool", description=__doc__,
                                formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest="cmd", required=True)
    sp = sub.add_parser("google"); sp.set_defaults(fn=cmd_google)
    sp.add_argument("--producto", required=True); sp.add_argument("--perfil"); sp.add_argument("--entorno")
    sp = sub.add_parser("estado"); sp.set_defaults(fn=cmd_estado)
    a = p.parse_args()
    run(lambda: a.fn(a))


if __name__ == "__main__":
    main()
