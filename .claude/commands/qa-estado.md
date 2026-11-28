---
description: Estado de la máquina QA (un ticket o todos)
argument-hint: "[TL-xxxx]"
---

Muestra el estado del sistema QA. Solo lectura: no delegues ni apliques eventos.

- Con clave (`$ARGUMENTS` no vacío): `python -m orchestrator.cli status $ARGUMENTS` y `python -m orchestrator.cli history $ARGUMENTS`.
  Resume: estado, siguiente actor, eventos válidos, contadores (flaky, pivotes, re-análisis), TCs, bugs y las últimas 3 transiciones.
- Sin clave: `python -m orchestrator.cli list` y presenta una tabla: clave, tipo, estado, siguiente actor, actualizado.
  Destaca los tickets en espera humana (`BLOQUEADA_ACLARACION`, `EJECUCION_MANUAL`, `ESPERANDO_FIX`).

Indica también si el sistema está en dry-run: revisa la última línea de `state/audit.jsonl` (campo `dry_run`) si existe; no leas `.env`.
