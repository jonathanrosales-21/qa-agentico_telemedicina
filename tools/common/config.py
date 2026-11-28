"""Carga de configuración: .env (secretos) + config/qa-config.yaml (funcional)."""
from __future__ import annotations

import os
from functools import lru_cache
from pathlib import Path
from typing import Any

import yaml
from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parents[2]
STATE_DIR = ROOT / "state"
ARTIFACTS_DIR = ROOT / "artifacts"
SCHEMAS_DIR = ROOT / "schemas"

load_dotenv(ROOT / ".env", override=False)


class ConfigError(RuntimeError):
    pass


def env(name: str, default: str | None = None, required: bool = False) -> str | None:
    value = os.getenv(name, default)
    if isinstance(value, str):
        value = value.strip()
    if required and not value:
        raise ConfigError(f"Falta la variable {name} en .env")
    return value


def env_bool(name: str, default: bool) -> bool:
    raw = os.getenv(name)
    if raw is None or raw.strip() == "":
        return default
    return raw.strip().lower() in ("1", "true", "yes", "si", "sí")


def env_int(name: str, default: int) -> int:
    raw = os.getenv(name)
    try:
        return int(raw) if raw not in (None, "") else default
    except ValueError:
        return default


def dry_run() -> bool:
    """Dry-run por defecto: solo se escribe de verdad con QA_DRY_RUN=false."""
    return env_bool("QA_DRY_RUN", True)


@lru_cache(maxsize=1)
def qa_config() -> dict[str, Any]:
    path = ROOT / "config" / "qa-config.yaml"
    if not path.exists():
        raise ConfigError(f"No existe {path}")
    return yaml.safe_load(path.read_text(encoding="utf-8")) or {}


def cfg(*keys: str, default: Any = None) -> Any:
    node: Any = qa_config()
    for k in keys:
        if not isinstance(node, dict) or k not in node:
            return default
        node = node[k]
    return node
