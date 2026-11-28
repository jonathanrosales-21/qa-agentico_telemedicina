# Acceso a Jira por el conector de Atlassian (MCP)

El sistema lee y escribe en Jira **solo** con el conector de Atlassian de Claude (`claude_ai_Atlassian`).
No se usa token de API: el administrador de Jira bloquea los tokens personales.
`tools/jira_tool.py` queda como respaldo y **no se usa** mientras eso no cambie.

## Datos fijos

| Dato | Valor |
|---|---|
| `cloudId` | `applaudostudios.atlassian.net` |
| Proyecto | `TL` |
| Prefijo de las herramientas | `mcp__claude_ai_Atlassian__` |

Los ids de campos, estados, tipos y transiciones salen de:
`python -m tools.jira_helpers campos`

| Dato de la HU | Campo |
|---|---|
| Criterios de aceptación | **DoR Checklist** (`customfield_12948`) — no están en la descripción |
| Producto | **Producto** (`customfield_12339`) |
| QA asignado | `customfield_11305` |
| Épica | `customfield_10007` |

Para leer una HU: `getJiraIssue` con `view: "evidence"` (trae los campos personalizados, links y comentarios).

## Herramientas

| Uso | Herramienta (`mcp__claude_ai_Atlassian__…`) | Tipo |
|---|---|---|
| Leer HU / bug | `getJiraIssue` | lectura |
| Buscar con JQL | `searchJiraIssuesUsingJql` | lectura |
| Transiciones posibles | `getTransitionsForJiraIssue` | lectura |
| accountId por nombre | `lookupJiraAccountId` | lectura |
| Comentar | `addCommentToJiraIssue` | escritura |
| Cambiar estado | `transitionJiraIssue` | escritura |
| Crear Defect / Error | `createJiraIssue` | escritura |
| Vincular tickets | `createIssueLink` | escritura |
| Editar campos (labels) | `editJiraIssue` | escritura |

## Reglas

1. **Lo determinista lo arma `tools.jira_helpers`, no el agente.** Antes de escribir, genera el contenido con:
   - dudas para el PO: `python -m tools.jira_helpers dudas --spec <json>`
   - bug: `python -m tools.jira_helpers bug --spec <json>`
   - retest: `python -m tools.jira_helpers retest --spec <json>`
   - JQL estándar: `python -m tools.jira_helpers jql <listos-qa|huella|bugs-hu|bloqueadas> ...`
   y envía al conector **exactamente** lo que devuelve (summary, tipo, parent, labels, prioridad, texto).
2. **Dry-run.** `hooks/guard_mcp.py` intercepta cada escritura. Con `QA_DRY_RUN=true` la bloquea y la deja en
   `state/audit.jsonl`; el agente recibe el mensaje `DRY-RUN: …`. Eso **no es un error**: continúa el flujo,
   usa claves `DRYRUN-…` y marca `dry_run: true` en su JSON.
3. **Solo proyecto TL.** El hook bloquea escrituras en otros proyectos y cualquier borrado.
4. **JQL con ids de tipo**, no con nombres (Jira rechaza el nombre traducido "Mejora"). `jira_helpers jql` ya lo hace.
5. **Menciones.** Usa los accountId que devuelve `jira_helpers` (`menciones`). Si el conector no convierte la mención,
   escribe el nombre de la persona y anótalo en `bloqueos` como "mención no aplicada".
6. **Adjuntos.** El conector no sube archivos. Las evidencias quedan en `artifacts/<run_id>/`; en el bug se listan
   por nombre (ya lo hace `jira_helpers bug`) y se suben a Zephyr o al PR cuando el módulo correspondiente lo permita.
7. **Nada inventado.** Claves, ids y URLs solo si vinieron de una respuesta del conector o de una tool.
