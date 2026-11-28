"""Pruebas de M2: zephyr_tool con la API de Zephyr simulada (sin red)."""
from __future__ import annotations

import json
import os
import subprocess
import sys
from datetime import datetime
from pathlib import Path

import pytest
import responses

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
os.environ.setdefault("ZEPHYR_API_TOKEN", "token-de-prueba")

from tools import zephyr_tool as zt  # noqa: E402

BASE = "https://api.zephyrscale.smartbear.com/v2"

FOLDERS = [
    {"id": 1, "name": "WFM", "parentId": None},
    {"id": 2, "name": "Consola de horarios", "parentId": 1},
    {"id": 3, "name": "Practica Medica", "parentId": None},
    {"id": 4, "name": "Planes Actuales ", "parentId": 1},  # nombre real con espacio al final
]
CYCLES = [
    {"key": "TL-R1240", "name": "Noviembre 2026 - STG - Directorio de Tercerías - Test Cycle", "status": {"id": 6673386}},
    {"key": "TL-R1235", "name": "NOVIEMBRE 2026 - DEV - ERP", "status": {"id": 6673388}},
]


def page(values):
    return {"values": values, "isLast": True, "startAt": 0, "maxResults": 100}


@pytest.fixture(autouse=True)
def dry(monkeypatch, tmp_path):
    from tools.common import audit
    monkeypatch.setenv("QA_DRY_RUN", "true")
    monkeypatch.setenv("ZEPHYR_API_TOKEN", "token-de-prueba")
    monkeypatch.setattr(audit, "AUDIT_FILE", tmp_path / "audit.jsonl")  # no tocar la bitácora real
    zt.producto_conf.cache_clear()


def ns(**kw):
    defaults = {"dry_run": False, "out": None}
    defaults.update(kw)
    import argparse
    return argparse.Namespace(**defaults)


# ------------------------------------------------------------------ nombres de ciclo
def test_nombre_ciclo_hu_mensual():
    n = zt.nombre_ciclo("hu", "WFM", "dev", ahora=datetime(2026, 11, 28, 16, 40))
    assert n == "Noviembre 2026 - DEV - WFM - Test Cycle"


def test_nombre_ciclo_hu_usa_nombre_ciclo_y_valor_jira():
    n = zt.nombre_ciclo("hu", "Desarrollos Internos", "STG", ahora=datetime(2026, 11, 28))
    assert n == "Noviembre 2026 - STG - Directorio de Tercerías - Test Cycle"  # coincide con TL-R1240
    assert zt.nombre_ciclo("hu", "Central Services", "DEV", ahora=datetime(2026, 11, 1)).endswith("- CMS - Test Cycle")


def test_nombre_ciclo_automation():
    n = zt.nombre_ciclo("smoke", "Revamp", "stg", plataforma="android", ahora=datetime(2026, 11, 28, 16, 40))
    assert n == "28/11/2026, 16:40 - STG - Automation Smoke Test - Revamp - Android"
    n = zt.nombre_ciclo("e2e", "WFM", "STG", ahora=datetime(2026, 11, 28, 9, 5))
    assert n == "28/11/2026, 09:05 - STG - Automation E2E Test - WFM - Web"


def test_producto_desconocido():
    with pytest.raises(ValueError):
        zt.producto_conf("Inexistente")


# ------------------------------------------------------------------ carpetas
def test_carpeta_de_producto_y_subcarpeta():
    assert zt.carpeta_de("WFM", "Consola de horarios") == "/WFM/Consola de horarios"
    assert zt.carpeta_de("WFM", "/WFM/Consola de horarios") == "/WFM/Consola de horarios"
    assert zt.carpeta_de("Revamp", None) == "/DoctorSV - Revamp"


@responses.activate
def test_folder_id_tolera_espacios_y_mayusculas():
    responses.get(f"{BASE}/folders", json=page(FOLDERS))
    z = zt.Zephyr()
    assert z.folder_id("/WFM/Consola de horarios") == 2
    assert z.folder_id("/wfm/planes actuales") == 4
    assert z.folder_id("/WFM/No existe") is None
    assert len(responses.calls) == 1  # cache de carpetas


# ------------------------------------------------------------------ catálogos
@responses.activate
def test_tc_muestra_nombres_de_prioridad_y_estado():
    responses.get(f"{BASE}/testcases/TL-T1", json={"key": "TL-T1", "name": "x", "priority": {"id": 6673395},
                                                   "status": {"id": 6673394}, "folder": {"id": 2}})
    responses.get(f"{BASE}/priorities", json=page([{"id": 6673395, "name": "Normal"}]))
    responses.get(f"{BASE}/statuses", json=page([{"id": 6673394, "name": "Approved"}]))
    responses.get(f"{BASE}/testcases/TL-T1/teststeps", json=page([]))
    tc = zt.cmd_get_tc(ns(key="TL-T1"))
    assert tc["prioridad"] == "Normal" and tc["estado"] == "Approved"


# ------------------------------------------------------------------ ciclos
@responses.activate
def test_ensure_cycle_reutiliza_existente():
    responses.get(f"{BASE}/testcycles", json=page(CYCLES))
    r = zt.cmd_ensure_cycle(ns(tipo="hu", producto="Desarrollos Internos", entorno="STG", plataforma=None,
                               name=None, descripcion=None))
    assert r["existe"] is True and r["key"] == "TL-R1240"


@responses.activate
def test_ensure_cycle_crea_en_dry_run(tmp_path, monkeypatch):
    responses.get(f"{BASE}/testcycles", json=page(CYCLES))
    r = zt.cmd_ensure_cycle(ns(tipo="hu", producto="WFM", entorno="DEV", plataforma=None, name=None, descripcion=None))
    assert r["existe"] is False and r["dry_run"] is True and r["key"] is None
    assert r["nombre"].endswith(" - DEV - WFM - Test Cycle")
    assert not [c for c in responses.calls if c.request.method == "POST"]  # nada escrito


# ------------------------------------------------------------------ create-tc
SPEC = {"nombre": "WFM - Consola: acceso", "producto": "WFM", "carpeta": "Consola de horarios",
        "hu_key": "TL-8312", "pasos": [{"descripcion": "a", "resultado_esperado": "b"}]}


PRIORIDADES = page([{"id": 6673395, "name": "Critico"}, {"id": 6673396, "name": "Medio"}, {"id": 6673397, "name": "Low"}])


@responses.activate
def test_prioridad_por_defecto_y_validacion(tmp_path):
    responses.get(f"{BASE}/priorities", json=PRIORIDADES)
    z = zt.Zephyr()
    assert zt._prioridad(z, None) == "Medio" and zt._prioridad(z, "crítico") == "Critico"
    with pytest.raises(SystemExit):
        zt._prioridad(z, "High")


@responses.activate
def test_entorno_mapeado_a_nombre_de_zephyr():
    responses.get(f"{BASE}/environments", json=page([{"id": 1, "name": "STAGING"}, {"id": 2, "name": "DEVELOPMENT"}]))
    body, nota = zt._execution_body(zt.Zephyr(), "TL-T1", "TL-R1", "Pass", None, "STG", None)
    assert body["environmentName"] == "STAGING" and nota is None


@responses.activate
def test_create_tc_sin_hu_id_advierte_y_no_llama_jira(tmp_path):
    responses.get(f"{BASE}/priorities", json=PRIORIDADES)
    responses.get(f"{BASE}/folders", json=page(FOLDERS))
    f = tmp_path / "tc.json"; f.write_text(json.dumps(SPEC), encoding="utf-8")
    r = zt.cmd_create_tc(ns(from_file=str(f)))
    res = r["resultados"][0]
    assert res["dry_run"] is True and "Sin hu_id" in res["advertencia"]
    assert res["payload"]["folderId"] == 2 and res["payload"]["carpeta"] == "/WFM/Consola de horarios"


@responses.activate
def test_create_tc_real_vincula_con_hu_id(tmp_path, monkeypatch):
    monkeypatch.setenv("QA_DRY_RUN", "false")
    responses.get(f"{BASE}/priorities", json=PRIORIDADES)
    responses.get(f"{BASE}/folders", json=page(FOLDERS))
    responses.post(f"{BASE}/testcases", json={"key": "TL-T9000", "id": 99})
    responses.post(f"{BASE}/testcases/TL-T9000/teststeps", json={})
    link = responses.post(f"{BASE}/testcases/TL-T9000/links/issues", json={})
    f = tmp_path / "tc.json"; f.write_text(json.dumps(dict(SPEC, hu_id="4110001")), encoding="utf-8")
    r = zt.cmd_create_tc(ns(from_file=str(f)))
    assert r["resultados"][0]["resultado"] == {"key": "TL-T9000", "id": 99, "vinculado": True}
    assert json.loads(link.calls[0].request.body) == {"issueId": 4110001}


@responses.activate
def test_create_tc_real_falla_si_no_existe_carpeta(tmp_path, monkeypatch):
    monkeypatch.setenv("QA_DRY_RUN", "false")
    responses.get(f"{BASE}/priorities", json=PRIORIDADES)
    responses.get(f"{BASE}/folders", json=page(FOLDERS))
    f = tmp_path / "tc.json"; f.write_text(json.dumps(dict(SPEC, carpeta="Nueva")), encoding="utf-8")
    with pytest.raises(SystemExit):
        zt.cmd_create_tc(ns(from_file=str(f)))
    assert not [c for c in responses.calls if c.request.method == "POST"]


# ------------------------------------------------------------------ ejecuciones
@responses.activate
def test_ejecucion_con_entorno_inexistente_lo_pasa_al_comentario():
    responses.get(f"{BASE}/environments", json=page([{"id": 1, "name": "Staging"}]))
    z = zt.Zephyr()
    body, nota = zt._execution_body(z, "TL-T1", "TL-R1", "Pass", "ok", "DEV", 1500)
    assert "environmentName" not in body and body["comment"].startswith("[Entorno: DEV]") and nota


@responses.activate
def test_ejecucion_con_entorno_valido():
    responses.get(f"{BASE}/environments", json=page([{"id": 1, "name": "DEVELOPMENT"}]))
    body, nota = zt._execution_body(zt.Zephyr(), "TL-T1", "TL-R1", "Fail", None, "dev", None)
    assert body["environmentName"] == "DEVELOPMENT" and nota is None


# ------------------------------------------------------------------ CLI: red y --out
def _cli(*args, env_extra=None):
    env = dict(os.environ, QA_DRY_RUN="true", ZEPHYR_API_TOKEN="x",
               ZEPHYR_BASE_URL="http://127.0.0.1:9", QA_BOOTSTRAPPED="1", **(env_extra or {}))
    return subprocess.run([sys.executable, "-m", "tools.zephyr_tool", *args], cwd=ROOT,
                          capture_output=True, text=True, encoding="utf-8", env=env, timeout=60)


def test_error_de_red_es_json_legible():
    p = _cli("ping")
    data = json.loads(p.stdout)
    assert p.returncode == 1 and data["ok"] is False and "Sin conexión" in data["error"]
    assert "Traceback" not in p.stderr


def test_cycle_name_y_out_utf8(tmp_path):
    out = tmp_path / "nombre.json"
    p = _cli("--out", str(out), "cycle-name", "--producto", "Practica Medica", "--entorno", "STG")
    assert p.returncode == 0, p.stdout + p.stderr
    data = json.loads(out.read_text(encoding="utf-8"))
    assert "Práctica Médica" in data["nombre"]


def test_ruta_convertida_por_git_bash_se_corrige():
    assert zt.carpeta_de("WFM", "C:/Program Files/Git/WFM/Consola de horarios") == "/WFM/Consola de horarios"
    assert zt._norm_path("C:\\Program Files\\Git\\WFM") == "/wfm"
    with pytest.raises(SystemExit):
        zt.carpeta_de(None, "C:")
