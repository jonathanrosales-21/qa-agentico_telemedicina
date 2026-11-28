---
description: Flujo QA completo de una HU (análisis → diseño → automatización → ejecución → triage → reporte)
argument-hint: TL-1234
---

Ejecuta el ciclo QA de la HU **$ARGUMENTS** siguiendo `CLAUDE.md`. Eres el Orquestador: delegas, validas y transicionas.

## Bucle
Repite hasta llegar a un estado de espera humana (`BLOQUEADA_ACLARACION`, `EJECUCION_MANUAL`, `ESPERANDO_FIX`) o a `CERRADA`:

1. `python -m orchestrator.cli status $ARGUMENTS` → estado, `siguiente_actor`, `eventos_validos`.
2. Según el estado:

| Estado | Acción |
|---|---|
| `NUEVA` | `event $ARGUMENTS start` (sin run ni output) y vuelve a 1 |
| `BLOQUEADA_ACLARACION` | Lee la HU con `mcp__claude_ai_Atlassian__getJiraIssue` (`view: "evidence"`): si el PO/TL comentó después del último comentario de QA o la HU ya no está en **QA Blocked**, hay respuesta. Si sí → `event $ARGUMENTS clarified` y continúa; si no → detente |
| `ANALISIS` | `qa-analista-requisitos` (si viene de `clarified`, pásale `reanalisis: true`) |
| `DISENO` | `qa-disenador-pruebas` con la ruta del análisis |
| `AUTOMATIZACION` | `qa-sdet-automatizacion` modo `nuevo` con la ruta del diseño |
| `MANTENIMIENTO_SCRIPT` | `qa-sdet-automatizacion` modo `mantenimiento` con la ruta del triage |
| `EJECUCION` | `qa-ejecutor-retesting` modo `ciclo` |
| `TRIAGE` | `qa-gestor-defectos` contexto `ciclo` con la ruta de la ejecución y `flaky_reruns` |
| `REPORTE` | `qa-reporting-metricas` alcance `hu` |
| espera humana / `CERRADA` | detente |

3. Antes de delegar: `python -m orchestrator.cli new-run $ARGUMENTS` → `run_id`. Prompt al subagente con: `hu_key`, `run_id`, modo/contexto, rutas de entrada y `ruta_salida = state/runs/<run_id>/<agente>.json`.
4. Al volver: `python -m tools.validate_output --schema schemas/<schema>.schema.json --file <ruta_salida>`.
   - No valida → pide al mismo subagente corregir **solo el JSON** una vez; si vuelve a fallar, detente y reporta.
5. `python -m orchestrator.cli event $ARGUMENTS <siguiente_evento> --run <run_id> --output <ruta_salida>`.
   Si la CLI rechaza, **no fuerces**: informa el motivo y detente.

Después de cada fase, resume en 3–5 líneas: fase, resultado, enlaces (HU, TCs, bugs) y siguiente paso.
Al terminar indica el estado final y qué se espera (de quién) para continuar.

Recuerda: dry-run por defecto (`QA_DRY_RUN`), nada inventado y no transiciones la HU en Jira a `Ready For Staging`: eso lo decide el QA Lead.
