#!/usr/bin/env python3
"""
PreToolUse hook (Bash) — guardrail del sistema multi-agente QA.

Bloquea (exit 2 → Claude Code rechaza el comando y muestra el motivo al agente):
  - Llamadas HTTP directas a Jira / Zephyr / Confluence (deben pasar por tools/*).
  - Push a ramas protegidas o forzados.
  - Borrados recursivos.
  - Lectura del archivo .env.
  - Escrituras reales en Jira/Zephyr cuando QA_DRY_RUN=true y el comando trae --no-dry-run.

Entrada: JSON por stdin con {"tool_name": "Bash", "tool_input": {"command": "..."}}
"""
from __future__ import annotations

import json
import os
import re
import sys

PROTECTED_BRANCHES = ("main", "master", "develop", "release")

RULES: list[tuple[re.Pattern[str], str]] = [
    (re.compile(r"\b(curl|wget|Invoke-WebRequest|Invoke-RestMethod|iwr|irm)\b", re.I),
     "HTTP directo prohibido. Usa python -m tools.jira_tool / tools.zephyr_tool."),
    (re.compile(r"(atlassian\.net|zephyrscale\.smartbear\.com)", re.I),
     "Acceso directo a Jira/Zephyr fuera de las tools. Usa tools/*."),
    (re.compile(r"\bpython[0-9.]*\s+-c\b.*\b(requests|httpx|urllib)\b", re.I | re.S),
     "Scripts HTTP ad-hoc prohibidos. Usa las tools del proyecto."),
    (re.compile(r"\bgit\s+push\b.*(--force|-f\b|--force-with-lease)", re.I),
     "Push forzado prohibido."),
    (re.compile(r"\bgit\s+push\b[^|;&]*\b(" + "|".join(PROTECTED_BRANCHES) + r")\b", re.I),
     "Push a rama protegida prohibido. Trabaja en qa/<KEY>-<slug> y abre PR."),
    (re.compile(r"\brm\s+(-[a-z]*r[a-z]*f|-[a-z]*f[a-z]*r)\b", re.I),
     "Borrado recursivo prohibido."),
    (re.compile(r"(^|\s|/)\.env(\s|$|\.)", re.I),
     "El archivo .env no se lee ni se muestra; las tools lo cargan por su cuenta."),
]


def deny(reason: str) -> None:
    print(f"[guard_bash] BLOQUEADO: {reason}", file=sys.stderr)
    sys.exit(2)


def main() -> None:
    try:
        payload = json.load(sys.stdin)
    except json.JSONDecodeError:
        sys.exit(0)  # entrada inesperada: no bloquear

    if payload.get("tool_name") != "Bash":
        sys.exit(0)

    command: str = (payload.get("tool_input") or {}).get("command", "") or ""

    # Permitir .env.example explícitamente
    scrubbed = command.replace(".env.example", "ENV_EXAMPLE")

    for pattern, reason in RULES:
        if pattern.search(scrubbed):
            deny(reason)

    dry_run = os.getenv("QA_DRY_RUN", "true").strip().lower() in ("1", "true", "yes")
    if dry_run and "--no-dry-run" in command:
        deny("QA_DRY_RUN=true: no se permiten escrituras reales. Cambia QA_DRY_RUN en .env.")

    sys.exit(0)


if __name__ == "__main__":
    main()
