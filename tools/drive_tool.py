"""Sube la evidencia paso a paso (PDF) a Google Drive directamente con la API de Drive (sin n8n).

Funciona en cualquier máquina con el repo + .env + credenciales OAuth, y en GitHub Actions.

Configuración (una vez):
  1. Google Cloud Console (cuenta de GOES): proyecto → habilitar "Google Drive API" → pantalla de consentimiento
     (tipo Interno) → Credenciales → "ID de cliente OAuth" de tipo **Aplicación de escritorio** → descargar JSON
     y guardarlo como .auth/google-oauth-client.json (no se versiona).
  2. python -m tools.drive_tool login   → abre el navegador para autorizar; guarda .auth/google-drive-token.json,
     crea la carpeta "Evidencias QA - Proyecto Telemedicina" si no hay GOOGLE_DRIVE_EVIDENCIAS_FOLDER y muestra su ID.
  3. Poner GOOGLE_DRIVE_EVIDENCIAS_FOLDER=<ID> en .env y compartir esa carpeta en Drive con quien deba ver la evidencia.

Variables (.env):
  GOOGLE_DRIVE_EVIDENCIAS_FOLDER   ID de la carpeta destino (creada por esta tool)
  GOOGLE_OAUTH_CLIENT_FILE         (opcional) ruta del JSON del cliente OAuth. Por defecto .auth/google-oauth-client.json
  GOOGLE_DRIVE_TOKEN_FILE          (opcional) ruta del token. Por defecto .auth/google-drive-token.json
  GOOGLE_DRIVE_TOKEN_JSON          (opcional, CI) contenido del token en una sola variable/secret

Alcance OAuth: drive.file (la tool solo ve los archivos y carpetas que ella misma crea).
Para cambiar de máquina: copiar .env y la carpeta .auth/ (o repetir el paso 2). Nada depende del equipo.
Respeta QA_DRY_RUN (en dry-run no sube nada).
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any

from tools.common.cli import emit, fail, write_op
from tools.common.config import ROOT, env
from tools.common.http import build_session, call

SISTEMA = "drive"
SCOPES = ["https://www.googleapis.com/auth/drive.file"]
API = "https://www.googleapis.com/drive/v3"
UPLOAD = "https://www.googleapis.com/upload/drive/v3/files"
NOMBRE_CARPETA = "Evidencias QA - Proyecto Telemedicina"


def _ruta(var: str, defecto: str) -> Path:
    p = Path(env(var) or defecto)
    return p if p.is_absolute() else ROOT / p


def _archivo_cliente() -> Path:
    return _ruta("GOOGLE_OAUTH_CLIENT_FILE", ".auth/google-oauth-client.json")


def _archivo_token() -> Path:
    return _ruta("GOOGLE_DRIVE_TOKEN_FILE", ".auth/google-drive-token.json")


def _hay_token() -> bool:
    return bool(env("GOOGLE_DRIVE_TOKEN_JSON")) or _archivo_token().exists()


def configurado() -> bool:
    return bool(env("GOOGLE_DRIVE_EVIDENCIAS_FOLDER")) and _hay_token()


def _credenciales():
    from google.auth.transport.requests import Request
    from google.oauth2.credentials import Credentials

    if env("GOOGLE_DRIVE_TOKEN_JSON"):
        creds = Credentials.from_authorized_user_info(json.loads(env("GOOGLE_DRIVE_TOKEN_JSON")), SCOPES)
        guardar = False
    else:
        creds = Credentials.from_authorized_user_file(str(_archivo_token()), SCOPES)
        guardar = True
    if not creds.valid:
        if creds.expired and creds.refresh_token:
            creds.refresh(Request())
            if guardar:
                _archivo_token().write_text(creds.to_json(), encoding="utf-8")
        else:
            raise RuntimeError("Token de Drive inválido: ejecuta `python -m tools.drive_tool login`")
    return creds


def _sesion():
    s = build_session(headers={"Authorization": f"Bearer {_credenciales().token}"})
    return s


def _crear_carpeta(s, nombre: str = NOMBRE_CARPETA) -> dict:
    meta = {"name": nombre, "mimeType": "application/vnd.google-apps.folder"}
    return call(s, "POST", f"{API}/files", params={"fields": "id,name,webViewLink", "supportsAllDrives": "true"},
                json=meta)


def subir(archivo: str | Path, run_id: str, tc: str, force_dry: bool = False) -> dict:
    """Sube el PDF y devuelve {"ok", "dry_run", "url", "id"}. Nunca lanza: los errores vuelven en "error"."""
    path = Path(archivo)
    if not path.is_absolute():
        path = ROOT / path
    if not configurado():
        return {"ok": False, "error": "Drive sin configurar: falta GOOGLE_DRIVE_EVIDENCIAS_FOLDER o el token "
                                      "(python -m tools.drive_tool login)"}
    if not path.exists():
        return {"ok": False, "error": f"No existe {path.name}"}
    nombre = f"{run_id} - {path.name}"
    meta = {"name": nombre, "parents": [env("GOOGLE_DRIVE_EVIDENCIAS_FOLDER")],
            "description": f"Evidencia paso a paso de {tc} (run {run_id}) - Proyecto Telemedicina"}

    def _post() -> Any:
        s = _sesion()
        files = {"metadata": ("metadata", json.dumps(meta), "application/json; charset=UTF-8"),
                 "file": (path.name, path.read_bytes(), "application/pdf")}
        return call(s, "POST", UPLOAD, params={"uploadType": "multipart", "supportsAllDrives": "true",
                                               "fields": "id,name,webViewLink"}, files=files, timeout=180)

    try:
        res = write_op(SISTEMA, "upload-evidencia", {"archivo": path.name, "run_id": run_id, "tc": tc}, _post,
                       force_dry=force_dry)
    except Exception as exc:  # noqa: BLE001 - la subida no debe romper el run
        return {"ok": False, "error": f"No se pudo subir a Drive: {exc}"}
    if res.get("dry_run"):
        return {"ok": True, "dry_run": True, "url": None, "id": None}
    r = res.get("resultado") or {}
    fid = r.get("id")
    url = r.get("webViewLink") or (f"https://drive.google.com/file/d/{fid}/view" if fid else None)
    return {"ok": bool(url), "dry_run": False, "url": url, "id": fid,
            **({} if url else {"error": f"Drive no devolvió el enlace: {r}"})}


def cmd_login(_: argparse.Namespace) -> dict:
    from google_auth_oauthlib.flow import InstalledAppFlow

    cliente = _archivo_cliente()
    if not cliente.exists():
        fail(f"Falta el cliente OAuth en {cliente.relative_to(ROOT) if cliente.is_relative_to(ROOT) else cliente} "
             "(Google Cloud → Credenciales → ID de cliente OAuth → Aplicación de escritorio → descargar JSON)")
    flow = InstalledAppFlow.from_client_secrets_file(str(cliente), SCOPES)
    creds = flow.run_local_server(port=0, prompt="consent", open_browser=True)
    token = _archivo_token()
    token.parent.mkdir(parents=True, exist_ok=True)
    token.write_text(creds.to_json(), encoding="utf-8")
    out: dict[str, Any] = {"ok": True, "token": str(token.relative_to(ROOT)) if token.is_relative_to(ROOT) else str(token)}
    if not env("GOOGLE_DRIVE_EVIDENCIAS_FOLDER"):
        carpeta = _crear_carpeta(_sesion())
        out["carpeta_creada"] = carpeta
        out["siguiente_paso"] = (f"Agrega GOOGLE_DRIVE_EVIDENCIAS_FOLDER={carpeta.get('id')} en .env y comparte la "
                                 "carpeta en Drive con el equipo")
    return out


def cmd_estado(_: argparse.Namespace) -> dict:
    out: dict[str, Any] = {"ok": True, "cliente_oauth": _archivo_cliente().exists(), "token": _hay_token(),
                           "carpeta": bool(env("GOOGLE_DRIVE_EVIDENCIAS_FOLDER")), "configurado": configurado()}
    if configurado():
        try:
            c = call(_sesion(), "GET", f"{API}/files/{env('GOOGLE_DRIVE_EVIDENCIAS_FOLDER')}",
                     params={"fields": "id,name,webViewLink", "supportsAllDrives": "true"})
            out["carpeta_drive"] = c
        except Exception as exc:  # noqa: BLE001
            out["ok"], out["error"] = False, f"No se pudo leer la carpeta: {exc}"
    return out


def cmd_subir(a: argparse.Namespace) -> dict:
    res = subir(a.archivo, a.run_id, a.tc, force_dry=a.dry_run)
    if not res.get("ok"):
        fail(res.get("error", "Error desconocido"))
    return res


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("login").set_defaults(fn=cmd_login)
    sub.add_parser("estado").set_defaults(fn=cmd_estado)
    sp = sub.add_parser("subir"); sp.set_defaults(fn=cmd_subir)
    sp.add_argument("--archivo", required=True); sp.add_argument("--run-id", required=True); sp.add_argument("--tc", required=True)
    sp.add_argument("--dry-run", action="store_true")
    a = ap.parse_args()
    emit(a.fn(a))


if __name__ == "__main__":
    main()
