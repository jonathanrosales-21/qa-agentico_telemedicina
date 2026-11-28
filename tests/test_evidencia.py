"""Evidencia paso a paso: asociación de capturas a pasos, HTML y resultados por paso para Zephyr."""
import json

from tools import evidencia_tool as ev
from tools import zephyr_tool as zt


def _resultado(tmp_path):
    img = tmp_path / "paso-03-directorio.png"
    img.write_bytes(b"\x89PNG\r\n\x1a\n")
    return {"tc_key": "TL-T9999", "estado": "Fail", "duracion_s": 60,
            "evidencias": [str(img), "otra/test-failed-1.png"],
            "pasos": [{"titulo": "1. Abrir", "estado": "Pass", "error": None},
                      {"titulo": "3. Validar", "estado": "Fail", "error": "no aparece"}]}


def test_asocia_capturas_por_numero(tmp_path):
    r = ev.asociar_pasos(_resultado(tmp_path))
    assert r["pasos"][0]["evidencias"] == []
    assert r["pasos"][1]["evidencias"][0].endswith("paso-03-directorio.png")


def test_pasos_runner_a_zephyr_con_evidencia(tmp_path):
    r = ev.asociar_pasos(_resultado(tmp_path))
    pasos = zt._pasos_desde_runner(r["pasos"], 4)
    assert [p["statusName"] for p in pasos] == ["Pass", "Not Executed", "Fail", "Not Executed"]
    assert "paso-03-directorio.png" in pasos[2]["actualResult"]


def test_pasos_desde_archivo(tmp_path):
    f = tmp_path / "p.json"
    f.write_text(json.dumps([{"estado": "Pass", "resultado": "ok"}]), encoding="utf-8")
    assert zt._pasos_desde_archivo(str(f)) == [{"statusName": "Pass", "actualResult": "ok"}]


def test_paso_con_enlace_drive(tmp_path):
    r = ev.asociar_pasos(_resultado(tmp_path))
    pasos = zt._pasos_desde_runner(r["pasos"], 3, "https://drive.google.com/file/d/X/view")
    assert "drive.google.com/file/d/X" in pasos[2]["actualResult"]


def test_drive_sin_configurar(monkeypatch, tmp_path):
    from tools import drive_tool
    monkeypatch.delenv("GOOGLE_DRIVE_EVIDENCIAS_FOLDER", raising=False)
    res = drive_tool.subir(tmp_path / "x.pdf", "run", "TL-T1")
    assert res["ok"] is False and "drive_tool login" in res["error"]


def test_drive_sube_y_devuelve_enlace(monkeypatch, tmp_path):
    import responses
    from tools import drive_tool
    pdf = tmp_path / "evidencia-TL-T1.pdf"
    pdf.write_bytes(b"%PDF-1.4")
    monkeypatch.setenv("GOOGLE_DRIVE_EVIDENCIAS_FOLDER", "carpeta123")
    monkeypatch.setenv("GOOGLE_DRIVE_TOKEN_JSON", "{}")
    monkeypatch.setenv("QA_DRY_RUN", "false")
    monkeypatch.setenv("QA_AUDIT_FILE", str(tmp_path / "audit.jsonl"))

    class Creds:
        token = "t"
    monkeypatch.setattr(drive_tool, "_credenciales", lambda: Creds())
    with responses.RequestsMock() as rs:
        rs.add(responses.POST, drive_tool.UPLOAD, json={"id": "abc", "webViewLink": "https://drive.google.com/file/d/abc/view"})
        res = drive_tool.subir(pdf, "run1", "TL-T1")
        body = rs.calls[0].request.body
        assert b"carpeta123" in body and b"run1 - evidencia-TL-T1.pdf" in body
        assert rs.calls[0].request.headers["Authorization"] == "Bearer t"
    assert res["url"] == "https://drive.google.com/file/d/abc/view"
