"""Log de auditoría JSONL de cada escritura externa (real o simulada)."""
from __future__ import annotations

import json
from datetime import datetime, timezone
from typing import Any

from .config import STATE_DIR

AUDIT_FILE = STATE_DIR / "audit.jsonl"
_SENSITIVE = ("token", "password", "secret", "authorization", "apikey", "api_key")


def _redact(value: Any) -> Any:
    if isinstance(value, dict):
        return {
            k: ("***" if any(s in k.lower() for s in _SENSITIVE) else _redact(v))
            for k, v in value.items()
        }
    if isinstance(value, list):
        return [_redact(v) for v in value]
    return value


def record(sistema: str, operacion: str, payload: Any, dry_run: bool, resultado: Any = None) -> None:
    AUDIT_FILE.parent.mkdir(parents=True, exist_ok=True)
    entry = {
        "ts": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "sistema": sistema,
        "operacion": operacion,
        "dry_run": dry_run,
        "payload": _redact(payload),
        "resultado": _redact(resultado),
    }
    with AUDIT_FILE.open("a", encoding="utf-8") as fh:
        fh.write(json.dumps(entry, ensure_ascii=False, default=str) + "\n")
