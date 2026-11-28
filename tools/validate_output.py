"""Valida el JSON de salida de un subagente contra su JSON Schema.

Uso:  python -m tools.validate_output --schema schemas/analisis_hu.schema.json --file state/runs/<run>/<agente>.json
      [--expect-event analysis_ok]
Exit 0 si es válido; 1 si no (con la lista de errores en JSON).
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any

from jsonschema import Draft202012Validator

from tools.common.cli import emit, run
from tools.common.config import ROOT


def _resolve(path: str) -> Path:
    p = Path(path)
    return p if p.is_absolute() or p.exists() else ROOT / p


def validate(schema_path: str, file_path: str, expect_event: str | None = None) -> dict[str, Any]:
    schema = json.loads(_resolve(schema_path).read_text(encoding="utf-8"))
    try:
        data = json.loads(_resolve(file_path).read_text(encoding="utf-8"))
    except FileNotFoundError:
        return {"valido": False, "errores": [f"No existe {file_path}"], "siguiente_evento": None}
    except json.JSONDecodeError as exc:
        return {"valido": False, "errores": [f"JSON mal formado: {exc}"], "siguiente_evento": None}
    validator = Draft202012Validator(schema)
    errores = [f"{'/'.join(str(x) for x in e.absolute_path) or '(raíz)'}: {e.message}"
               for e in sorted(validator.iter_errors(data), key=lambda e: list(e.absolute_path))]
    evento = data.get("siguiente_evento") if isinstance(data, dict) else None
    if expect_event and evento != expect_event:
        errores.append(f"siguiente_evento='{evento}' pero se esperaba '{expect_event}'")
    return {"valido": not errores, "errores": errores[:50], "siguiente_evento": evento,
            "schema": schema_path, "archivo": file_path}


def main() -> None:
    p = argparse.ArgumentParser(prog="tools.validate_output", description=__doc__,
                                formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--schema", required=True)
    p.add_argument("--file", required=True)
    p.add_argument("--expect-event")
    a = p.parse_args()

    def go() -> None:
        res = validate(a.schema, a.file, a.expect_event)
        emit(res)
        if not res["valido"]:
            raise SystemExit(1)

    run(go)


if __name__ == "__main__":
    main()
