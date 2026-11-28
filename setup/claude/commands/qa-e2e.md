---
description: Suite E2E crítica + recomendación Go/No-Go (no transiciona nada a producción)
argument-hint: "[release]"
---

Corrida E2E final para **$ARGUMENTS** siguiendo `CLAUDE.md`.

1. Clave de la corrida: `E2E-<release>` (release = `$ARGUMENTS` sin espacios; si viene vacío usa la fecha `E2E-YYYYMMDD`).
   `python -m orchestrator.cli status E2E-<release>`. Si ya existe en otro estado, continúa desde ahí.
2. `NUEVA` → `event E2E-<release> e2e_start`.
3. `E2E_EJECUCION` → `new-run`; `qa-ejecutor-retesting` modo `e2e` (suite `e2e_critico`, entorno indicado por el usuario o `QA_DEFAULT_ENV`), `hu_key = E2E-<release>`. Valida y aplica `all_pass` / `has_fail`.
4. `E2E_TRIAGE` → `qa-gestor-defectos` contexto `e2e`. Valida y aplica `triage_done` / `bug_filed`.
5. `E2E_REPORTE` → `qa-reporting-metricas` alcance `e2e` (o `release` si se dio JQL/fixVersion) con recomendación GO/NO_GO. Valida y aplica `report_ok`.
6. Resume: tasa de aprobación, bugs críticos/altos abiertos, **recomendación** y que la decisión final es del QA Lead.

**Prohibido** transicionar HUs o bugs a `Ready For Staging` o producción por este flujo.
