---
description: Reporte QA consolidado (HU, sprint o release)
argument-hint: "<TL-1234 | sprint actual | release X>"
---

Reporte QA para el alcance **$ARGUMENTS** siguiendo `CLAUDE.md`.

1. Interpreta el alcance:
   - Clave `TL-xxxx` → `hu` (consulta `python -m orchestrator.cli status <KEY>`).
   - "sprint actual" / nombre de sprint → `sprint`, JQL `project = TL AND sprint in openSprints()` (o el sprint nombrado).
   - "release X" / fixVersion → `release`, JQL `project = TL AND fixVersion = "X"`.
   Si es ambiguo, pregunta (en headless, detente e informa).
2. `run_id`: `python -m orchestrator.cli new-run <KEY o REPORTE-<slug>>`.
3. Delega en `qa-reporting-metricas` con alcance, claves/JQL, `run_id` y `ruta_salida = state/runs/<run_id>/qa-reporting-metricas.json`.
4. Valida con `schemas/reporte.schema.json`.
5. Solo si el ticket está en `REPORTE` o `E2E_REPORTE` y el JSON trae `report_ok`: `python -m orchestrator.cli event <KEY> report_ok --run <run_id> --output <json>`.
6. Resume en 3–5 líneas: métricas clave, recomendación (si aplica), archivo en `reports/` y dónde se publicó.
