"""Pruebas de M3: runner_tool (producto, URL, clasificación de omisiones, evidencias, modo visible)."""
from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
os.environ.setdefault("QA_BOOTSTRAPPED", "1")

from tools import runner_tool as rt  # noqa: E402


# ------------------------------------------------------------ clasificación de omisiones
@pytest.mark.parametrize("motivo,anots,esperado", [
    ("MissingTestData: falta TEST_USER_CMS en .env", [], "MissingTestData"),
    ("Falta la variable de entorno WFM_SUP_GRUPO (dato de prueba WFM)", [], "MissingTestData"),
    ("No existe el storageState indicado en TEST_USER_WFM_ADMIN_STATE", [], "MissingTestData"),
    ("Sesión vencida de WFM ADMIN: genérala de nuevo", [], "MissingTestData"),
    ("Bloqueo de entorno: el login pide un segundo factor", [], "Blocked"),
    ("Pasos pendientes: Paso 4: selectores no confirmados", [{"type": "fixme"}], "NotImplemented"),
    (None, [{"type": "pendiente", "description": "x"}], "NotImplemented"),
    ("otro motivo", [], "Not Executed"),
])
def test_clasificar_omision(motivo, anots, esperado):
    assert rt._clasificar_omision(motivo, anots) == esperado


# ------------------------------------------------------------ comando
def test_comando_web_con_proyecto_y_tags():
    cmd = rt._command("web", ["TL-T1", "tl-t2"], None, project="wfm")
    assert "--project=wfm" in cmd and '--grep "@TL-T1|@TL-T2"' in cmd


def test_producto_por_valor_jira_y_codigo():
    assert rt._producto("Central Services")[0] == "CMS"
    assert rt._producto("portal-operadores")[0] == "Portal de Operadores"
    with pytest.raises(SystemExit):
        rt._producto("Inexistente")


def test_variable_de_url():
    assert rt._url_var("portal-dispensacion", "STG") == "BASE_URL_PORTAL_DISPENSACION_STG"


# ------------------------------------------------------------ results.json de Playwright
RESULTS = {"suites": [{"title": "wfm", "suites": [{"title": "consola", "specs": [
    {"title": "TL-T6550 acceso supervisor @TL-T6550", "tests": [{"status": "skipped",
        "annotations": [{"type": "skip", "description": "Falta la variable de entorno WFM_PLAN_MES_ACTUAL"}],
        "results": [{"status": "skipped", "annotations": []}]}]},
    {"title": "TL-T6553 consola refleja cambios @TL-T6553", "tests": [{"status": "skipped",
        "annotations": [{"type": "fixme", "description": "Pasos pendientes: Paso 2"}],
        "results": [{"status": "skipped"}]}]},
]}]}]}


def test_detalle_playwright(tmp_path):
    (tmp_path / "results").mkdir()
    (tmp_path / "results" / "results.json").write_text(json.dumps(RESULTS), encoding="utf-8")
    d = rt._detalle_playwright(tmp_path)
    assert rt._clasificar_omision(d["TL-T6550"]["motivo"], d["TL-T6550"]["anotaciones"]) == "MissingTestData"
    assert rt._clasificar_omision(d["TL-T6553"]["motivo"], d["TL-T6553"]["anotaciones"]) == "NotImplemented"


# ------------------------------------------------------------ sin URL no se ejecuta nada
def _args(**kw):
    base = dict(run_id="run-prueba", platform="web", producto="CMS", tc=["TL-T1"], tag=None, suite=None,
                env="DEV", visible=False, lento=500)
    base.update(kw)
    return argparse.Namespace(**base)


def test_sin_url_marca_missing_test_data(tmp_path, monkeypatch):
    monkeypatch.setattr(rt, "ARTIFACTS_DIR", tmp_path)
    monkeypatch.setattr(rt, "ROOT", tmp_path.parent)
    monkeypatch.delenv("BASE_URL_CMS_DEV", raising=False)
    fake_ws = tmp_path / "ws"
    (fake_ws / "node_modules").mkdir(parents=True)
    monkeypatch.setattr(rt, "cfg", lambda *k, default=None: (
        {"ruta": str(fake_ws)} if k == ("automatizacion", "web") else rt.__dict__["_cfg_real"](*k, default=default)))
    called = []
    monkeypatch.setattr(rt.subprocess, "run", lambda *a, **k: called.append(a))
    data = rt.cmd_run(_args())
    assert not called, "no debe lanzar Playwright sin URL"
    assert data["resultados"][0]["estado"] == "MissingTestData"
    assert "BASE_URL_CMS_DEV" in data["bloqueos"][0]
    assert data["totales"]["missing_test_data"] == 1
    idx = json.loads((tmp_path / "run-prueba" / "evidencias.json").read_text(encoding="utf-8"))
    assert idx["TL-T1"]["estado"] == "MissingTestData"


def test_producto_api_no_tiene_suite_ui(tmp_path, monkeypatch):
    with pytest.raises(SystemExit):
        rt.cmd_run(_args(producto="Desarrollos Internos"))


# ------------------------------------------------------------ modo visible
def test_modo_visible_agrega_headed_y_slowmo(tmp_path, monkeypatch):
    monkeypatch.setattr(rt, "ARTIFACTS_DIR", tmp_path)
    monkeypatch.setattr(rt, "ROOT", tmp_path.parent)
    monkeypatch.setenv("BASE_URL_WFM_DEV", "https://wfm.example")
    fake_ws = tmp_path / "ws"
    (fake_ws / "node_modules").mkdir(parents=True)
    monkeypatch.setattr(rt, "cfg", lambda *k, default=None: (
        {"ruta": str(fake_ws), "comando": "npx playwright test", "reporte_junit": "results/junit.xml"}
        if k == ("automatizacion", "web") else rt.__dict__["_cfg_real"](*k, default=default)))
    capturado = {}

    class P:
        returncode, stdout, stderr = 0, "", ""

    def fake_run(command, cwd, env, **kw):
        capturado.update(command=command, env=env)
        return P()

    monkeypatch.setattr(rt.subprocess, "run", fake_run)
    rt.cmd_run(_args(producto="WFM", visible=True, lento=800))
    assert "--headed --workers=1" in capturado["command"] and "--project=wfm" in capturado["command"]
    assert capturado["env"]["QA_SLOWMO"] == "800" and capturado["env"]["QA_VIDEO"] == "on"


@pytest.fixture(autouse=True)
def _cfg_real():
    rt.__dict__["_cfg_real"] = rt.cfg
    yield


# ------------------------------------------------------------ sesion_tool
from tools import sesion_tool as st  # noqa: E402


def test_ruta_sesion_convencion():
    assert st.ruta_sesion("wfm", "admin", "DEV").name == "wfm-admin-dev.json"
    assert st.ruta_sesion("hris", None, "STG").name == "hris-stg.json"


def test_estado_detecta_sesion_vencida(tmp_path, monkeypatch):
    monkeypatch.setattr(st, "ROOT", tmp_path)
    viejo = tmp_path / "wfm-admin-dev.json"
    viejo.write_text(json.dumps({"cookies": [{"name": "sid", "expires": 1000}]}), encoding="utf-8")
    nuevo = tmp_path / "hris-dev.json"
    nuevo.write_text(json.dumps({"cookies": [{"name": "sid", "expires": 9_999_999_999}]}), encoding="utf-8")
    assert st.estado(viejo)["vencida"] is True and st.estado(nuevo)["vencida"] is False


def test_google_rechaza_producto_sin_google():
    a = argparse.Namespace(producto="CMS", perfil=None, entorno="DEV")
    with pytest.raises(SystemExit):
        st.cmd_google(a)


def test_google_exige_perfil_en_wfm():
    a = argparse.Namespace(producto="WFM", perfil=None, entorno="DEV")
    with pytest.raises(SystemExit):
        st.cmd_google(a)
