#!/usr/bin/env python3
"""
PreToolUse hook — guardrail de las herramientas MCP de Atlassian (Jira/Confluence).

  - Lecturas (get*, search*, list*, lookup*, fetch*, executeRead...): se permiten.
  - Borrados (delete*, executeDestructive): se bloquean SIEMPRE.
  - Escrituras (crear, editar, comentar, transicionar, vincular...):
        QA_DRY_RUN=true  -> se BLOQUEAN y quedan registradas en state/audit.jsonl como "simuladas".
        QA_DRY_RUN=false -> se permiten y quedan registradas en state/audit.jsonl.
  - Solo se permite escribir en el proyecto Jira configurado (JIRA_PROJECT_KEY, por defecto TL).

Solo usa la librería estándar (corre con cualquier Python del sistema).
Salida: exit 0 = permitir · exit 2 = bloquear (el motivo va por stderr y lo lee el agente).
"""
from __future__ import annotations

import json
import os
import re
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
AUDIT = Path(os.environ["QA_AUDIT_FILE"]) if os.environ.get("QA_AUDIT_FILE") else ROOT / "state" / "audit.jsonl"

READ_PREFIXES = ("get", "search", "list", "lookup", "fetch", "discover", "atlassianuserinfo",
                 "atlassianhome", "executeread", "showconfluenceeditor")
DESTRUCTIVE = re.compile(r"(delete|executedestructive|remove|trash)", re.I)
ISSUE_KEY = re.compile(r"\b([A-Z][A-Z0-9_]+)-\d+\b")
SECRET_KEYS = re.compile(r"(token|password|secret|authorization)", re.I)


def load_env() -> dict[str, str]:
    """Lee .env sin dependencias (las variables del proceso tienen prioridad)."""
    values: dict[str, str] = {}
    env_file = ROOT / ".env"
    if env_file.exists():
        for line in env_file.read_text(encoding="utf-8", errors="ignore").splitlines():
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            values[k.strip()] = v.strip().strip('"').strip("'")
    values.update({k: v for k, v in os.environ.items() if k.startswith(("QA_", "JIRA_"))})
    return values


def redact(value):
    if isinstance(value, dict):
        return {k: ("***" if SECRET_KEYS.search(str(k)) else redact(v)) for k, v in value.items()}
    if isinstance(value, list):
        return [redact(v) for v in value]
    if isinstance(value, str) and len(value) > 4000:
        return value[:4000] + "…"
    return value


def audit(tool: str, tool_input: dict, *, decision: str, reason: str, dry_run: bool) -> None:
    AUDIT.parent.mkdir(parents=True, exist_ok=True)
    entry = {
        "ts": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "system": "jira-mcp",
        "tool": tool,
        "decision": decision,          # allowed | simulated | blocked
        "reason": reason,
        "dry_run": dry_run,
        "run_id": os.environ.get("QA_RUN_ID", ""),
        "input": redact(tool_input),
    }
    with AUDIT.open("a", encoding="utf-8") as fh:
        fh.write(json.dumps(entry, ensure_ascii=False, default=str) + "\n")


def block(msg: str) -> None:
    print(f"[guard_mcp] {msg}", file=sys.stderr)
    sys.exit(2)


def operation_name(tool_name: str, tool_input: dict) -> str:
    """mcp__<server>__<op>; para execute* el nombre real va en tool_input['name']."""
    op = tool_name.split("__")[-1]
    if op.lower().startswith("execute") and isinstance(tool_input.get("name"), str):
        return f"{op}:{tool_input['name']}"
    return op


def main() -> None:
    try:
        payload = json.load(sys.stdin)
    except json.JSONDecodeError:
        sys.exit(0)

    tool = payload.get("tool_name", "")
    if not tool.startswith("mcp__") or "atlassian" not in tool.lower():
        sys.exit(0)
    tool_input = payload.get("tool_input") or {}
    op = operation_name(tool, tool_input)
    op_l = op.lower()

    # 1) Lecturas
    if op_l.startswith(READ_PREFIXES) and not DESTRUCTIVE.search(op_l):
        sys.exit(0)

    env = load_env()
    dry_run = env.get("QA_DRY_RUN", "true").lower() in ("1", "true", "yes", "si", "sí", "on")
    project = env.get("JIRA_PROJECT_KEY", "TL").upper()

    # 2) Borrados: nunca
    if DESTRUCTIVE.search(op_l):
        audit(tool, tool_input, decision="blocked", reason="operación destructiva", dry_run=dry_run)
        block(f"Operación destructiva '{op}' bloqueada. El sistema QA no borra nada en Jira/Confluence.")

    # 3) Solo el proyecto configurado
    pk = str(tool_input.get("projectKey") or tool_input.get("project") or "").upper()
    if pk and pk != project:
        audit(tool, tool_input, decision="blocked", reason=f"proyecto {pk}", dry_run=dry_run)
        block(f"Solo se permite escribir en el proyecto {project}; se intentó en {pk}.")
    target = str(tool_input.get("issueIdOrKey") or tool_input.get("issueKey") or "")
    m = ISSUE_KEY.search(target)
    if m and m.group(1) != project:
        audit(tool, tool_input, decision="blocked", reason=f"ticket {target}", dry_run=dry_run)
        block(f"Solo se permite escribir en tickets {project}-*; se intentó en {target}.")
    if "confluence" in op_l and "confluence" not in env.get("QA_ALLOW_WRITE", "jira,confluence").lower():
        audit(tool, tool_input, decision="blocked", reason="confluence deshabilitado", dry_run=dry_run)
        block("Escritura en Confluence deshabilitada (QA_ALLOW_WRITE).")

    # 4) Dry-run
    if dry_run:
        audit(tool, tool_input, decision="simulated", reason="QA_DRY_RUN=true", dry_run=True)
        block(f"DRY-RUN: la escritura '{op}' NO se ejecutó; quedó registrada en state/audit.jsonl. "
              "Continúa el flujo como si se hubiera hecho y repórtala como simulada en tu JSON de salida.")

    audit(tool, tool_input, decision="allowed", reason="escritura real", dry_run=False)
    sys.exit(0)


if __name__ == "__main__":
    main()
