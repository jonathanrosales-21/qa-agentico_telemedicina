"""Máquina de estados del Orquestador. Fuente de verdad: tabla de docs/arquitectura.md.

Persistencia: state/tickets/<KEY>.json (una HU o una corrida E2E "E2E-<release>")
Índice de bugs: state/bugs_index.json  {bug_key: hu_key}
"""
from __future__ import annotations

import json
import os
import re
import tempfile
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from tools.common.config import ROOT, SCHEMAS_DIR, STATE_DIR, env_int
from tools.validate_output import validate

TICKETS_DIR = STATE_DIR / "tickets"
RUNS_DIR = STATE_DIR / "runs"
BUGS_INDEX = STATE_DIR / "bugs_index.json"
KEY_RE = re.compile(r"^[A-Za-z][A-Za-z0-9]*-[A-Za-z0-9._-]+$")

TRANSITIONS: dict[tuple[str, str], str] = {
    ("NUEVA", "start"): "ANALISIS",
    ("ANALISIS", "analysis_blocked"): "BLOQUEADA_ACLARACION",
    ("BLOQUEADA_ACLARACION", "clarified"): "ANALISIS",
    ("ANALISIS", "analysis_ok"): "DISENO",
    ("DISENO", "design_ok"): "AUTOMATIZACION",
    ("AUTOMATIZACION", "automation_ok"): "EJECUCION",
    ("AUTOMATIZACION", "manual_only"): "EJECUCION_MANUAL",
    ("EJECUCION_MANUAL", "manual_done"): "EJECUCION",
    ("EJECUCION", "all_pass"): "REPORTE",
    ("EJECUCION", "has_fail"): "TRIAGE",
    ("TRIAGE", "flaky"): "EJECUCION",
    ("TRIAGE", "script_issue"): "MANTENIMIENTO_SCRIPT",
    ("MANTENIMIENTO_SCRIPT", "automation_ok"): "EJECUCION",
    ("TRIAGE", "bug_filed"): "ESPERANDO_FIX",
    ("ESPERANDO_FIX", "ready_for_qa"): "RETEST",
    ("RETEST", "retest_fail"): "ESPERANDO_FIX",
    ("RETEST", "retest_pass"): "EJECUCION",
    ("REPORTE", "report_ok"): "CERRADA",
    # Modo E2E final (clave E2E-<release>)
    ("NUEVA", "e2e_start"): "E2E_EJECUCION",
    ("E2E_EJECUCION", "all_pass"): "E2E_REPORTE",
    ("E2E_EJECUCION", "has_fail"): "E2E_TRIAGE",
    ("E2E_TRIAGE", "triage_done"): "E2E_REPORTE",
    ("E2E_TRIAGE", "bug_filed"): "E2E_REPORTE",
    ("E2E_REPORTE", "report_ok"): "CERRADA",
}

# Quién actúa en cada estado (agente de .claude/agents o humano)
ACTOR: dict[str, str] = {
    "NUEVA": "orquestador (evento start / e2e_start)",
    "ANALISIS": "qa-analista-requisitos",
    "BLOQUEADA_ACLARACION": "humano: PO / Tech Lead responde (luego evento clarified)",
    "DISENO": "qa-disenador-pruebas",
    "AUTOMATIZACION": "qa-sdet-automatizacion",
    "EJECUCION_MANUAL": "humano: QA ejecuta manualmente (luego manual_done)",
    "EJECUCION": "qa-ejecutor-retesting (modo ciclo)",
    "TRIAGE": "qa-gestor-defectos",
    "MANTENIMIENTO_SCRIPT": "qa-sdet-automatizacion (mantenimiento)",
    "ESPERANDO_FIX": "humano: Desarrollo corrige (luego ready_for_qa con /qa-retest)",
    "RETEST": "qa-ejecutor-retesting (modo retest)",
    "REPORTE": "qa-reporting-metricas",
    "E2E_EJECUCION": "qa-ejecutor-retesting (modo e2e)",
    "E2E_TRIAGE": "qa-gestor-defectos",
    "E2E_REPORTE": "qa-reporting-metricas (Go/No-Go)",
    "CERRADA": "ninguno",
}

AGENT_OUTPUT = {  # nombre de archivo esperado en state/runs/<run_id>/
    "qa-analista-requisitos": "analisis_hu",
    "qa-disenador-pruebas": "diseno_pruebas",
    "qa-sdet-automatizacion": "automatizacion",
    "qa-ejecutor-retesting": "ejecucion",
    "qa-gestor-defectos": "triage",
    "qa-reporting-metricas": "reporte",
}

EVENT_SCHEMA: dict[str, str] = {
    "analysis_ok": "analisis_hu", "analysis_blocked": "analisis_hu",
    "design_ok": "diseno_pruebas",
    "automation_ok": "automatizacion", "manual_only": "automatizacion",
    "all_pass": "ejecucion", "has_fail": "ejecucion", "retest_pass": "ejecucion", "manual_done": "ejecucion",
    "flaky": "triage", "script_issue": "triage", "bug_filed": "triage", "triage_done": "triage",
    "retest_fail": "triage",
    "report_ok": "reporte",
}
NO_OUTPUT_EVENTS = {"start", "e2e_start", "clarified", "ready_for_qa"}
OPTIONAL_OUTPUT_EVENTS = {"manual_done"}


class TransitionError(RuntimeError):
    pass


def _now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def _rel(p: Path) -> str:
    try:
        return str(p.resolve().relative_to(ROOT)).replace("\\", "/")
    except ValueError:
        return str(p)


def _atomic_write(path: Path, data: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=path.parent, suffix=".tmp")
    with os.fdopen(fd, "w", encoding="utf-8") as fh:
        json.dump(data, fh, ensure_ascii=False, indent=2)
    os.replace(tmp, path)


def _read(path: Path, default: Any) -> Any:
    if not path.exists():
        return default
    return json.loads(path.read_text(encoding="utf-8"))


def ticket_path(key: str) -> Path:
    return TICKETS_DIR / f"{key}.json"


def bugs_index() -> dict[str, str]:
    return _read(BUGS_INDEX, {})


def resolve_key(key: str) -> tuple[str, str | None]:
    """Si KEY es un bug registrado, devuelve (hu_key, bug_key)."""
    key = key.strip()
    if ticket_path(key).exists():
        return key, None
    hu = bugs_index().get(key)
    return (hu, key) if hu else (key, None)


def load(key: str) -> dict:
    return _read(ticket_path(key), {
        "key": key, "tipo": "E2E" if key.upper().startswith("E2E-") else "HU", "estado": "NUEVA",
        "creado": None, "actualizado": None,
        "contadores": {"flaky_reruns": 0, "pivotes_retest": 0, "reanalisis": 0},
        "tcs": [], "bugs": [], "ultimo_run": None, "historial": [],
    })


def valid_events(state: str) -> list[str]:
    return sorted(ev for (st, ev) in TRANSITIONS if st == state)


def new_run(key: str) -> dict:
    run_id = f"{datetime.now():%Y%m%d-%H%M%S}-{key}"
    d = RUNS_DIR / run_id
    d.mkdir(parents=True, exist_ok=True)
    return {"run_id": run_id, "dir": _rel(d)}


def status(key: str) -> dict:
    hu, bug = resolve_key(key)
    t = load(hu)
    actor = ACTOR.get(t["estado"], "?")
    out = {
        "key": t["key"], "tipo": t["tipo"], "estado": t["estado"], "persistido": ticket_path(hu).exists(),
        "siguiente_actor": actor,
        "salida_esperada": (f"state/runs/<run_id>/{actor.split()[0]}.json" if actor.split()[0] in AGENT_OUTPUT else None),
        "eventos_validos": valid_events(t["estado"]),
        "contadores": t["contadores"], "tcs": t["tcs"], "bugs": t["bugs"], "ultimo_run": t["ultimo_run"],
        "historial_reciente": t["historial"][-5:],
    }
    if bug:
        out["resuelto_desde_bug"] = bug
    return out


def apply_event(key: str, event: str, run_id: str | None, output: str | None, nota: str | None = None) -> dict:
    hu, bug = resolve_key(key)
    if not KEY_RE.match(hu):
        raise TransitionError(f"Clave inválida: {hu}")
    t = load(hu)
    current = t["estado"]
    target = TRANSITIONS.get((current, event))
    if not target:
        raise TransitionError(f"Transición inválida: {current} --{event}--> ? "
                              f"Eventos válidos desde {current}: {valid_events(current) or 'ninguno'}")

    data: dict | None = None
    if event not in NO_OUTPUT_EVENTS:
        if not output and event not in OPTIONAL_OUTPUT_EVENTS:
            raise TransitionError(f"El evento '{event}' requiere --output con el JSON del agente")
        if output:
            schema = SCHEMAS_DIR / f"{EVENT_SCHEMA[event]}.schema.json"
            res = validate(str(schema), output, expect_event=event)
            if not res["valido"]:
                raise TransitionError("Salida no válida contra el schema: " + "; ".join(res["errores"][:10]))
            out_path = Path(output) if Path(output).is_absolute() else ROOT / output
            data = json.loads(out_path.read_text(encoding="utf-8"))
            if data.get("hu_key") and data["hu_key"] != hu:
                raise TransitionError(f"El JSON es de {data['hu_key']}, no de {hu}")
    if not run_id and event not in NO_OUTPUT_EVENTS:
        raise TransitionError("Falta --run <run_id>")

    # Guardas
    c = t["contadores"]
    if event == "flaky":
        limite = env_int("QA_MAX_FLAKY_RERUNS", 2)
        if c["flaky_reruns"] >= limite:
            raise TransitionError(f"Límite de re-ejecuciones por flaky alcanzado ({limite}). "
                                  "Reclasifica el fallo como bug_filed o script_issue.")
        c["flaky_reruns"] += 1
    elif event == "retest_fail":
        c["pivotes_retest"] += 1
    elif event == "clarified":
        c["reanalisis"] += 1
    elif event in ("automation_ok", "retest_pass"):
        c["flaky_reruns"] = 0

    # Datos derivados de la salida del agente
    if data:
        if event == "design_ok":
            t["tcs"] = sorted({tc["key"] for tc in data.get("test_cases", []) if tc.get("key")})
        if EVENT_SCHEMA.get(event) == "triage":
            idx = bugs_index()
            nuevos = [b for b in data.get("bugs_creados", []) + data.get("bugs_enlazados", []) if b]
            for b in nuevos:
                idx[b] = hu
                if b not in t["bugs"]:
                    t["bugs"].append(b)
            if nuevos:
                _atomic_write(BUGS_INDEX, idx)

    now = _now()
    t["historial"].append({"ts": now, "desde": current, "evento": event, "hacia": target, "run_id": run_id,
                           "output": output, "bug": bug, "nota": nota})
    t["estado"] = target
    t["creado"] = t["creado"] or now
    t["actualizado"] = now
    if run_id:
        t["ultimo_run"] = run_id
    _atomic_write(ticket_path(hu), t)
    return {"ok": True, "key": hu, "desde": current, "evento": event, "hacia": target,
            "siguiente_actor": ACTOR.get(target), "eventos_validos": valid_events(target),
            **({"bug": bug} if bug else {})}


def list_tickets(estado: str | None = None) -> list[dict]:
    out = []
    if TICKETS_DIR.exists():
        for p in sorted(TICKETS_DIR.glob("*.json")):
            t = json.loads(p.read_text(encoding="utf-8"))
            if estado and t["estado"] != estado:
                continue
            out.append({"key": t["key"], "tipo": t["tipo"], "estado": t["estado"], "actualizado": t["actualizado"],
                        "siguiente_actor": ACTOR.get(t["estado"]), "bugs": t["bugs"]})
    return out
