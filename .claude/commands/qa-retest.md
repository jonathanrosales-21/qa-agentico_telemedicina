---
description: Bucle de retesting de un bug en Ready for QA
argument-hint: TL-5678
---

Retest del bug **$ARGUMENTS** siguiendo `CLAUDE.md`.

1. Lee el bug con `mcp__claude_ai_Atlassian__getJiraIssue` → confirma que es **Defect** o **Error** y que su estado es el de `jira.estados.listo_para_qa` (`config/qa-config.yaml`). Si no, detente e informa. Un Defect tiene la HU en `parent`.
2. `python -m orchestrator.cli status $ARGUMENTS` → la CLI resuelve el bug a su HU (`resuelto_desde_bug`).
   - Si el bug no está registrado (no lo creó el sistema), localiza la HU vinculada en los `links` del bug y pregunta al usuario si continuar con esa HU; en modo headless detente.
   - El estado de la HU debe ser `ESPERANDO_FIX`; si no, informa y detente.
3. `python -m orchestrator.cli event $ARGUMENTS ready_for_qa` → `RETEST`.
4. `new-run` y delega en `qa-ejecutor-retesting` modo `retest` con `bug_key=$ARGUMENTS`, `hu_key` y `ruta_salida`. Valida el JSON.
5. Según `siguiente_evento` del Ejecutor:
   - `retest_pass` → `event $ARGUMENTS retest_pass --run <run_id> --output <json_ejecutor>` (HU vuelve a `EJECUCION`). Comenta el resultado en el bug con `python -m tools.jira_helpers retest` + `mcp__claude_ai_Atlassian__addCommentToJiraIssue`. La transición del bug en Jira la decide el QA Lead (no la hagas).
     Luego continúa con `/qa-ciclo <HU>` (regresión de la HU).
   - `retest_fail` → delega en `qa-gestor-defectos` contexto `retest` con `bug_key` y la ruta de la ejecución; valida y aplica `event $ARGUMENTS retest_fail --run <run_id> --output <json_gestor>` (HU vuelve a `ESPERANDO_FIX`, pivote +1).
6. Resume en 3–5 líneas: bug, resultado, pivotes, siguiente paso.
