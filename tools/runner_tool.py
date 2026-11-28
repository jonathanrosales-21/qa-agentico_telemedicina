"""Ejecuta suites Playwright (web) o WebdriverIO (móvil) por TC, tag o suite y normaliza el JUnit.

Uso:
  python -m tools.runner_tool run --run-id <id> --producto WFM --tc TL-T123 [--tc TL-T124] [--env DEV]
  (--producto fija plataforma, proyecto de Playwright y valida la URL; sin él se usa --platform)
  python -m tools.runner_tool run --run-id <id> --suite smoke|regresion|e2e_critico
  python -m tools.runner_tool run --run-id <id> --tag @smoke
  python -m tools.runner_tool parse --run-id <id> --junit <ruta>     (solo normalizar un JUnit existente)

Salida: JSON con totales y resultados por TC; copia en artifacts/<run_id>/runner-<plataforma>.json
"""
from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import subprocess
import time
from pathlib import Path
from typing import Any

from tools.common.cli import fail, run
from tools.common.config import ARTIFACTS_DIR, ROOT, cfg, env, env_int

TC_RE = re.compile(r"TL-T\d+", re.I)
EVIDENCE_EXT = {".png", ".jpg", ".jpeg", ".webm", ".mp4", ".zip", ".har", ".log", ".txt", ".json"}


# Prefijos que usan los fixtures al saltar un test (ver automation/web-playwright/src/auth/)
SKIP_MISSING = ("missingtestdata", "falta ", "no existe el storagestate", "sesión vencida", "sesion vencida")
SKIP_BLOQUEO = ("bloqueo de entorno",)


ANSI_RE = re.compile(r"\x1b\[[0-9;]*m")


def _producto(nombre: str) -> tuple[str, dict]:
    productos: dict[str, dict] = cfg("productos", default={}) or {}
    n = (nombre or "").strip().lower()
    for k, c in productos.items():
        if n in (k.lower(), str(c.get("codigo", "")).lower(), *[v.lower() for v in c.get("jira_valores", [])]):
            return k, c
    fail(f"Producto desconocido '{nombre}'. Usa una clave de productos en config/qa-config.yaml")
    raise SystemExit  # para el analizador de tipos


def _url_var(codigo: str, entorno: str) -> str:
    return f"BASE_URL_{codigo.upper().replace('-', '_')}_{entorno}"


def _clasificar_omision(motivo: str | None, anotaciones: list[dict] | None = None) -> str:
    """Convierte un test omitido en el estado Zephyr que explica por qué no se ejecutó."""
    tipos = {(a.get("type") or "").lower() for a in anotaciones or []}
    texto = (motivo or "").lower()
    if "fixme" in tipos or "pendiente" in tipos or texto.startswith("pasos pendientes"):
        return "NotImplemented"
    if any(texto.startswith(p) or p in texto for p in SKIP_BLOQUEO):
        return "Blocked"
    if any(p in texto for p in SKIP_MISSING):
        return "MissingTestData"
    return "Not Executed"


def _detalle_playwright(workdir: Path, results_json: Path | None = None) -> dict[str, dict]:
    """Lee el results.json del reporter json de Playwright: TC -> {status, motivo, anotaciones, pasos}."""
    path = results_json or (workdir / "results" / "results.json")
    if not path.exists():
        return {}
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except ValueError:
        return {}
    out: dict[str, dict] = {}

    def walk(suite: dict) -> None:
        for spec in suite.get("specs", []):
            keys = {k.upper() for k in TC_RE.findall(spec.get("title", ""))}
            for test in spec.get("tests", []):
                anots = test.get("annotations", [])
                motivo = next((a.get("description") for a in anots if a.get("type") in ("skip", "fixme")), None)
                for res in test.get("results", []):
                    for a in res.get("annotations", []) or []:
                        anots.append(a)
                        motivo = motivo or (a.get("description") if a.get("type") in ("skip", "fixme") else None)
                ultimo = (test.get("results") or [{}])[-1]
                status = ultimo.get("status") or test.get("status")
                pasos = [{"titulo": st.get("title"), "estado": "Fail" if st.get("error") else "Pass",
                          "error": ANSI_RE.sub("", (st.get("error") or {}).get("message", ""))[:1500] or None}
                         for st in ultimo.get("steps", []) or [] if re.match(r"^\s*\d+\s*[.)-]", st.get("title") or "")]
                for k in keys:
                    out[k] = {"status": status, "motivo": motivo, "anotaciones": anots, "pasos": pasos}
        for child in suite.get("suites", []):
            walk(child)

    for s in data.get("suites", []):
        walk(s)
    return out


def _indice_evidencias(run_id: str, resultados: list[dict]) -> str:
    """artifacts/<run_id>/evidencias.json: TC -> archivos, para que el Gestor de Defectos los cite."""
    indice = {r["tc_key"]: {"estado": r["estado"], "archivos": r.get("evidencias", [])}
              for r in resultados if r.get("tc_key")}
    out = ARTIFACTS_DIR / run_id / "evidencias.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(indice, ensure_ascii=False, indent=2), encoding="utf-8")
    return str(out.relative_to(ROOT)).replace("\\", "/")


def _filter_expr(platform: str, tcs: list[str], tag: str | None) -> str:
    if tcs:
        tags = [f"@{t.upper()}" for t in tcs]
        return "|".join(tags) if platform == "web" else " or ".join(tags)
    return tag or ""


def _command(platform: str, tcs: list[str], tag: str | None, project: str | None = None) -> str:
    conf = cfg("automatizacion", platform, default={})
    base = conf.get("comando")
    if not base:
        fail(f"Sin 'automatizacion.{platform}.comando' en qa-config.yaml")
    if platform == "web" and project:
        base = f"{base} --project={project}"
    expr = _filter_expr(platform, tcs, tag)
    if not expr:
        return base
    if platform == "web":
        return f'{base} --grep "{expr}"'
    return f'{base} --cucumberOpts.tags="{expr}"'


def _evidence(run_dir: Path, tc_key: str) -> list[str]:
    if not run_dir.exists():
        return []
    files = []
    key = tc_key.lower()
    for path in run_dir.rglob("*"):
        if path.is_file() and path.suffix.lower() in EVIDENCE_EXT and key in str(path).lower():
            files.append(str(path.relative_to(ROOT)).replace("\\", "/"))
    return sorted(files)


def parse_junit(junit_path: Path, run_dir: Path) -> list[dict]:
    from junitparser import Error, Failure, JUnitXml, Skipped, TestSuite

    xml = JUnitXml.fromfile(str(junit_path))
    suites = [xml] if isinstance(xml, TestSuite) else list(xml)
    by_tc: dict[str, dict] = {}
    sin_tc: list[dict] = []
    for suite in suites:
        for case in suite:
            title = f"{case.classname or ''} {case.name or ''}".strip()
            keys = sorted({k.upper() for k in TC_RE.findall(title)})
            estado, error = "Pass", None
            for res in case.result or []:
                if isinstance(res, (Failure, Error)):
                    estado = "Fail"
                    error = ((res.message or "") + "\n" + (res.text or "")).strip()[:2000]
                elif isinstance(res, Skipped) and estado == "Pass":
                    estado = "Not Executed"
            item = {"titulo": case.name, "estado": estado, "duracion_s": round(float(case.time or 0), 2), "error": error}
            if not keys:
                sin_tc.append(item)
            for k in keys:
                prev = by_tc.get(k)
                if prev is None:
                    by_tc[k] = {"tc_key": k, **item}
                else:  # varios tests con el mismo TC: Fail domina
                    prev["duracion_s"] = round(prev["duracion_s"] + item["duracion_s"], 2)
                    if item["estado"] == "Fail":
                        prev["estado"], prev["error"] = "Fail", item["error"]
    resultados = list(by_tc.values())
    for r in resultados:
        r["evidencias"] = _evidence(run_dir, r["tc_key"]) if r["estado"] != "Pass" else []
    for s in sin_tc:
        resultados.append({"tc_key": None, **s, "evidencias": [], "nota": "Test sin tag @TL-T: no se sube a Zephyr"})
    return resultados


def _totales(resultados: list[dict]) -> dict:
    t = {"total": len(resultados), "pass": 0, "fail": 0, "blocked": 0, "not_executed": 0,
         "missing_test_data": 0, "not_implemented": 0}
    for r in resultados:
        key = {"Pass": "pass", "Fail": "fail", "Blocked": "blocked", "MissingTestData": "missing_test_data",
               "NotImplemented": "not_implemented"}.get(r["estado"], "not_executed")
        t[key] += 1
    return t


def _save(run_id: str, platform: str, data: dict) -> str:
    out = ARTIFACTS_DIR / run_id / f"runner-{platform}.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    return str(out.relative_to(ROOT)).replace("\\", "/")


def cmd_run(a: argparse.Namespace) -> Any:
    if not (a.tc or a.tag or a.suite):
        fail("Indica --tc, --tag o --suite")
    tag = a.tag or (cfg("automatizacion", "suites", a.suite) if a.suite else None)
    if a.suite and not tag:
        fail(f"Suite '{a.suite}' no definida en automatizacion.suites")
    producto, codigo, pconf = None, None, {}
    if a.producto:
        producto, pconf = _producto(a.producto)
        codigo = pconf.get("codigo")
        plat = pconf.get("plataforma", "web")
        if plat not in ("web", "mobile"):
            fail(f"El producto {producto} es de plataforma '{plat}': no tiene suite de UI que ejecutar")
        a.platform = plat
    conf = cfg("automatizacion", a.platform, default={})
    workdir = ROOT / conf.get("ruta", f"automation/{'web-playwright' if a.platform == 'web' else 'mobile-wdio'}")
    if not (workdir / "node_modules").exists():
        fail(f"Falta npm install en {workdir}")
    # Entorno: el indicado; si no, el funcional del producto (p. ej. Directorio = STG); si no, QA_DEFAULT_ENV
    entorno = (a.env or (pconf.get("entorno_funcional") if producto else None) or env("QA_DEFAULT_ENV") or "DEV").upper()
    if producto and pconf.get("entornos") and entorno not in [e.upper() for e in pconf["entornos"]]:
        fail(f"{producto} no tiene entorno {entorno}. Entornos disponibles: {', '.join(pconf['entornos'])}")
    if producto and a.suite == "smoke" and pconf.get("smoke") is False:
        fail(f"{producto} no aplica smoke test (smoke: false en qa-config.yaml)")
    run_dir = ARTIFACTS_DIR / a.run_id / a.platform
    run_dir.mkdir(parents=True, exist_ok=True)

    # Sin URL del producto no se lanza nada: cada TC pedido queda como MissingTestData con el motivo
    if a.platform == "web" and codigo and not env(_url_var(codigo, entorno)):
        motivo = f"MissingTestData: falta {_url_var(codigo, entorno)} en .env"
        resultados = [{"tc_key": tc.upper(), "titulo": None, "estado": "MissingTestData", "duracion_s": 0,
                       "error": None, "motivo": motivo, "evidencias": []} for tc in a.tc or []]
        data = {"ok": True, "run_id": a.run_id, "producto": producto, "plataforma": a.platform, "entorno": entorno,
                "comando": None, "exit_code": None, "duracion_s": 0, "totales": _totales(resultados),
                "resultados": resultados, "bloqueos": [motivo]}
        data["evidencias_indice"] = _indice_evidencias(a.run_id, resultados)
        data["archivo"] = _save(a.run_id, a.platform, data)
        return data
    # Reportes por corrida (no compartidos): permite varias corridas a la vez sin pisarse los resultados
    results_dir = ARTIFACTS_DIR / a.run_id / f"results-{a.platform}"
    results_dir.mkdir(parents=True, exist_ok=True)
    if a.platform == "web":
        junit = results_dir / "junit.xml"
    else:
        junit = workdir / conf.get("reporte_junit", "results/junit.xml")
    if junit.exists():
        junit.unlink()

    command = _command(a.platform, a.tc or [], tag, project=codigo if a.platform == "web" else None)
    child_env = dict(os.environ, QA_ENV=entorno, QA_ARTIFACTS_DIR=str(run_dir), QA_RUN_ID=a.run_id,
                     QA_RESULTS_DIR=str(results_dir))
    if a.visible and a.platform == "web":
        # Navegador en pantalla, un test a la vez y acciones ralentizadas para poder seguirlas
        command += " --headed --workers=1"
        child_env["QA_SLOWMO"] = str(a.lento)
        child_env["QA_VIDEO"] = "on"
    timeout = env_int("QA_RUN_TIMEOUT_MIN", 30) * 60
    start = time.time()
    try:
        proc = subprocess.run(command, cwd=workdir, env=child_env, shell=True, capture_output=True,
                              text=True, encoding="utf-8", errors="replace", timeout=timeout)
        exit_code, salida = proc.returncode, (proc.stdout or "")[-4000:] + (proc.stderr or "")[-2000:]
    except subprocess.TimeoutExpired:
        exit_code, salida = -1, f"Timeout tras {timeout}s (QA_RUN_TIMEOUT_MIN)"
    duracion = round(time.time() - start, 1)
    (run_dir / "runner-output.log").write_text(salida, encoding="utf-8")

    if not junit.exists():
        data = {"ok": False, "run_id": a.run_id, "plataforma": a.platform, "entorno": entorno, "comando": command,
                "exit_code": exit_code, "duracion_s": duracion, "totales": _totales([]), "resultados": [],
                "error": "No se generó el JUnit (fallo de entorno, compilación o ningún test coincide)",
                "salida": salida[-2500:]}
        data["archivo"] = _save(a.run_id, a.platform, data)
        return data
    shutil.copy2(junit, run_dir.parent / f"junit-{a.platform}.xml")
    resultados = parse_junit(junit, run_dir)
    if a.platform == "web":
        detalle = _detalle_playwright(workdir, results_dir / "results.json")
        for r in resultados:
            d = detalle.get(r.get("tc_key") or "")
            if d and d.get("pasos"):
                r["pasos"] = d["pasos"]
            if r["estado"] == "Not Executed" and d:
                r["estado"] = _clasificar_omision(d.get("motivo"), d.get("anotaciones"))
                r["motivo"] = d.get("motivo")
    # Evidencia paso a paso: capturas por paso + PDF por TC (artifacts/<run>/evidencia-<TC>.pdf).
    from tools import drive_tool, evidencia_tool
    meta = {"run_id": a.run_id, "producto": getattr(a, "producto", None), "entorno": entorno, "plataforma": a.platform}
    for r in resultados:
        if not r.get("tc_key"):
            continue
        try:
            r["evidencia_pasos"] = evidencia_tool.generar(meta, r)
            pdf = r["evidencia_pasos"].get("pdf")
            if pdf and drive_tool.configurado():
                r["evidencia_pasos"]["drive"] = drive_tool.subir(pdf, a.run_id, r["tc_key"])
        except Exception as exc:  # noqa: BLE001 - la evidencia no debe cambiar el resultado del run
            r["evidencia_pasos"] = {"error": f"No se generó la evidencia por pasos: {exc}"}
    pedidos = {t.upper() for t in a.tc or []}
    for falta in sorted(pedidos - {r["tc_key"] for r in resultados if r["tc_key"]}):
        resultados.append({"tc_key": falta, "titulo": None, "estado": "NotImplemented", "duracion_s": 0,
                           "error": None, "motivo": f"No existe un test con el tag @{falta}"
                           + (f" en el proyecto {codigo}" if codigo else ""), "evidencias": []})
    bloqueos = sorted({r["motivo"] for r in resultados if r.get("motivo") and r["estado"] in ("MissingTestData", "Blocked")})
    data = {"ok": True, "run_id": a.run_id, "producto": producto, "plataforma": a.platform, "entorno": entorno,
            "comando": command, "exit_code": exit_code, "duracion_s": duracion, "totales": _totales(resultados),
            "resultados": resultados, "bloqueos": bloqueos}
    data["evidencias_indice"] = _indice_evidencias(a.run_id, resultados)
    data["archivo"] = _save(a.run_id, a.platform, data)
    return data


def cmd_parse(a: argparse.Namespace) -> Any:
    run_dir = ARTIFACTS_DIR / a.run_id / a.platform
    resultados = parse_junit(Path(a.junit), run_dir)
    data = {"ok": True, "run_id": a.run_id, "plataforma": a.platform, "totales": _totales(resultados),
            "resultados": resultados}
    data["archivo"] = _save(a.run_id, a.platform, data)
    return data


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(prog="tools.runner_tool", description=__doc__,
                                formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest="cmd", required=True)
    sp = sub.add_parser("run"); sp.set_defaults(fn=cmd_run)
    sp.add_argument("--run-id", required=True)
    sp.add_argument("--platform", choices=["web", "mobile"], default="web")
    sp.add_argument("--producto", help="Clave, código o valor Jira del producto (fija plataforma y proyecto)")
    sp.add_argument("--tc", action="append", help="Clave Zephyr (repetible)")
    sp.add_argument("--tag"); sp.add_argument("--suite", choices=["smoke", "regresion", "e2e_critico"])
    sp.add_argument("--env", help="DEV | STG | PROD (por defecto QA_DEFAULT_ENV)")
    sp.add_argument("--visible", action="store_true",
                    help="Muestra el navegador mientras corre (web): --headed, 1 worker, acciones ralentizadas y video")
    sp.add_argument("--lento", type=int, default=500, help="Milisegundos de pausa entre acciones con --visible")
    sp = sub.add_parser("parse"); sp.set_defaults(fn=cmd_parse)
    sp.add_argument("--run-id", required=True); sp.add_argument("--junit", required=True)
    sp.add_argument("--platform", choices=["web", "mobile"], default="web")
    return p


def main() -> None:
    args = build_parser().parse_args()
    run(lambda: args.fn(args))


if __name__ == "__main__":
    main()
