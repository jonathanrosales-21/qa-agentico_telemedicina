"""Utilidades comunes de las CLIs: salida JSON, dry-run y manejo de errores."""
from __future__ import annotations

import json
import sys
from typing import Any, Callable

from . import audit
from .config import ConfigError, dry_run
from .http import ApiError


def emit(obj: Any) -> None:
    try:
        sys.stdout.reconfigure(encoding="utf-8")  # type: ignore[attr-defined]
    except Exception:
        pass
    print(json.dumps(obj, ensure_ascii=False, indent=2, default=str))


def fail(msg: str, code: int = 1, **extra: Any) -> None:
    emit({"ok": False, "error": msg, **extra})
    sys.exit(code)


def run(main: Callable[[], Any]) -> None:
    try:
        result = main()
        if result is not None:
            emit(result)
    except ConfigError as exc:
        fail(str(exc), code=2)
    except ApiError as exc:
        fail(str(exc), status=exc.status)
    except FileNotFoundError as exc:
        fail(f"Archivo no encontrado: {exc.filename}")
    except json.JSONDecodeError as exc:
        fail(f"JSON inválido: {exc}")


def write_op(sistema: str, operacion: str, payload: Any, fn: Callable[[], Any], force_dry: bool = False) -> dict:
    """Ejecuta una escritura externa, o la simula si QA_DRY_RUN=true o --dry-run."""
    if force_dry or dry_run():
        audit.record(sistema, operacion, payload, dry_run=True)
        return {"ok": True, "dry_run": True, "operacion": operacion, "payload": payload}
    result = fn()
    audit.record(sistema, operacion, payload, dry_run=False, resultado=result)
    return {"ok": True, "dry_run": False, "operacion": operacion, "resultado": result}


def load_json(path: str) -> Any:
    with open(path, encoding="utf-8") as fh:
        return json.load(fh)
