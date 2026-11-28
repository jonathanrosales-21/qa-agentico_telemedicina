"""Pruebas de M1: helpers de Jira (sin red) y hook guard_mcp."""
from __future__ import annotations

import json
import os
import subprocess
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from tools.common.fingerprint import fingerprint, normalize  # noqa: E402
from tools.jira_helpers import JiraHelpers, ToolError, huella  # noqa: E402


@pytest.fixture()
def helpers(monkeypatch):
    monkeypatch.setenv("JIRA_PO_ACCOUNT_ID", "712020:respaldo-po")
    monkeypatch.setenv("JIRA_TECH_LEAD_ACCOUNT_ID", "")
    return JiraHelpers()


# ------------------------------------------------------------ huella
def test_huella_estable_ante_datos_variables():
    a = fingerprint("TL-T1", "Timeout 30000ms esperando #guardar en https://x.gob.sv/a?id=99 2026-11-28T10:00:00Z")
    b = fingerprint("TL-T1", "Timeout 15000ms esperando #guardar en https://x.gob.sv/a?id=12 2026-11-29T11:30:00Z")
    assert a == b and a.startswith("qa-fp-") and len(a) == len("qa-fp-") + 12


def test_huella_helper_devuelve_hash_y_label():
    fp, label = huella("TL-T1", "Elemento no visible")
    assert label == "qa-fp-" + fp


def test_huella_distinta_por_tc_o_causa():
    base = fingerprint("TL-T1", "Elemento #guardar no visible")
    assert base != fingerprint("TL-T2", "Elemento #guardar no visible")
    assert base != fingerprint("TL-T1", "Elemento #cancelar no visible")


def test_normaliza_uuid_y_numeros():
    n = normalize("Paciente 3f2a9c1e-5b7d-4e8a-9c21-7d4e5f6a8b90 con 12 citas")
    assert "<uuid>" in n and "<n>" in n


# ---------------------------------------------------------- producto
def test_producto_por_valor_jira(helpers):
    r = helpers.producto("Central Services")
    assert r["producto"] == "CMS" and r["plataforma"] == "web" and r["prefijo_titulo"] == "CMS"


def test_producto_hris_usa_po_configurado(helpers):
    r = helpers.producto("HRIS")
    assert r["menciones_origen"] == "producto"
    assert r["menciones"] == ["712020:2093ef7f-c068-47a8-8a11-6372618950ac"]


def test_producto_sin_po_usa_reportero(helpers):
    r = helpers.producto("Revamp", reporter_id="712020:reportero")
    assert r["producto"] == "Revamp & Refactory" and r["menciones"] == ["712020:reportero"]
    assert r["menciones_origen"] == "reportero"


def test_producto_vacio_usa_respaldo_env(helpers):
    r = helpers.producto(None)
    assert r["menciones"] == ["712020:respaldo-po"] and r["menciones_origen"] == "respaldo_env"
    assert r["conocido"] is False


def test_producto_practica_medica_roles(helpers):
    assert helpers.producto("Practica Medica")["roles"] == ["administrador", "medico", "operador"]


# ------------------------------------------------------------- dudas
def test_dudas_arma_comentario_y_bloqueo(helpers):
    r = helpers.dudas({"hu_key": "TL-1", "producto_valor": "HRIS",
                       "preguntas": [{"criterio": "CA-3", "pregunta": "¿Qué pasa si...?", "impacto": "No se puede probar X"}]})
    assert r["transicion"] == "QA Blocked"
    assert "P1 (CA-3)" in r["comentario_markdown"] and "QA Blocked" in r["comentario_markdown"]
    assert r["menciones"]


def test_dudas_valida_preguntas(helpers):
    with pytest.raises(ToolError):
        helpers.dudas({"hu_key": "TL-1", "preguntas": ["texto suelto"]})


# --------------------------------------------------------------- bug
BUG = {
    "hu_key": "TL-16355", "producto_valor": "Revamp", "modulo": "Agenda", "plataforma_detalle": "Android",
    "titulo": "Se muestra 'No tenemos agenda disponible' aunque hay médico con cupo",
    "severidad": "Alta", "entorno": "dev",
    "pasos": ["Iniciar sesión", "Ir a Agenda", "Agendar Medicina Interna"],
    "actual": "Mensaje 'No tenemos agenda disponible'", "esperado": "Se listan horarios del médico",
    "tc_key": "TL-T900", "run_id": "run-1", "evidencias": ["artifacts/run-1/TL-T900/screenshot.png"],
}


def test_bug_modo_qa_es_defect_subtarea(helpers):
    r = helpers.bug(dict(BUG, modo="qa"))
    c = r["crear"]
    assert c["issueTypeName"] == "Defect" and c["parent"] == "TL-16355"
    assert c["summary"].startswith("REVAMP - Agenda (Android): ") and c["summary"].endswith("(DEV)")
    assert r["label_huella"] in c["additional_fields"]["labels"]
    assert r["jql_duplicados"].endswith('labels = "' + r["label_huella"] + '" ORDER BY created DESC')
    assert r["vincular_despues"] is None


def test_bug_modo_e2e_es_error_vinculado(helpers):
    r = helpers.bug(dict(BUG, modo="e2e"))
    assert r["crear"]["issueTypeName"] == "Error" and "parent" not in r["crear"]
    assert r["vincular_despues"] == {"tipo": "Relates", "con": "TL-16355"}


def test_bug_misma_causa_misma_huella(helpers):
    a = helpers.bug(dict(BUG, modo="qa", run_id="run-1"))["huella"]
    b = helpers.bug(dict(BUG, modo="qa", run_id="run-2"))["huella"]
    assert a == b


def test_bug_qa_exige_hu(helpers):
    with pytest.raises(ToolError):
        helpers.bug({k: v for k, v in dict(BUG, modo="qa").items() if k != "hu_key"})


def test_retest_pass_y_fail(helpers):
    ok = helpers.retest({"bug_key": "TL-5", "resultado": "pass", "entorno": "dev", "tcs": ["TL-T1"]})
    ko = helpers.retest({"bug_key": "TL-5", "resultado": "fail", "entorno": "dev"})
    assert ok["transicion"] == "Ready For Staging" and "Retest OK" in ok["comentario_markdown"]
    assert ko["transicion"] == "Rechazado" and "Retest fallido" in ko["comentario_markdown"]


def test_bug_severidad_invalida(helpers):
    with pytest.raises(ToolError):
        helpers.bug(dict(BUG, severidad="Urgentísima"))


# --------------------------------------------------------------- jql
def test_jql_listos_qa_por_producto(helpers):
    q = helpers.jql("listos-qa", producto="CMS")
    assert "issuetype in (10001, 4)" in q and 'status = "Ready For QA"' in q and 'cf[12339] in ("Central Services")' in q


def test_jql_bugs_hu(helpers):
    q = helpers.jql("bugs-hu", hu="TL-1")
    assert 'parent = TL-1' in q and 'linkedIssues("TL-1")' in q


# -------------------------------------------------------- hook guard_mcp
AUDIT_PRUEBAS = ROOT / "tests" / ".audit-pruebas.jsonl"


def run_hook(tool, tool_input, dry="true"):
    env = dict(os.environ, QA_DRY_RUN=dry, JIRA_PROJECT_KEY="TL", QA_AUDIT_FILE=str(AUDIT_PRUEBAS))
    p = subprocess.run([sys.executable, str(ROOT / "hooks" / "guard_mcp.py")],
                       input=json.dumps({"tool_name": tool, "tool_input": tool_input}),
                       capture_output=True, text=True, env=env)
    return p.returncode, p.stderr


def test_hook_permite_lectura():
    assert run_hook("mcp__claude_ai_Atlassian__getJiraIssue", {"issueIdOrKey": "TL-1"})[0] == 0


def test_hook_simula_escritura_en_dry_run():
    code, err = run_hook("mcp__claude_ai_Atlassian__addCommentToJiraIssue", {"issueIdOrKey": "TL-1", "commentBody": "x"})
    assert code == 2 and "DRY-RUN" in err
    last = json.loads(AUDIT_PRUEBAS.read_text(encoding="utf-8").splitlines()[-1])
    assert last["decision"] == "simulated" and last["tool"].endswith("addCommentToJiraIssue")


def test_hook_permite_escritura_real():
    assert run_hook("mcp__claude_ai_Atlassian__transitionJiraIssue", {"issueIdOrKey": "TL-1"}, dry="false")[0] == 0


def test_hook_bloquea_otro_proyecto():
    code, err = run_hook("mcp__claude_ai_Atlassian__createJiraIssue", {"projectKey": "HR", "summary": "x"}, dry="false")
    assert code == 2 and "proyecto" in err.lower()
    code, _ = run_hook("mcp__claude_ai_Atlassian__editJiraIssue", {"issueIdOrKey": "ABC-5"}, dry="false")
    assert code == 2


def test_hook_bloquea_borrados_siempre():
    assert run_hook("mcp__claude_ai_Atlassian__deleteJiraIssue", {"issueIdOrKey": "TL-1"}, dry="false")[0] == 2
    assert run_hook("mcp__Atlassian_MCP__executeDestructive", {"name": "deleteIssue"}, dry="false")[0] == 2


def test_hook_ignora_otras_herramientas():
    assert run_hook("mcp__playwright__browser_click", {}, dry="true")[0] == 0
