# Sistema Multi-Agente de QA E2E — Proyecto Telemedicina

Orquestador + 6 subagentes en **Claude Code**, integrados con Jira Cloud, Zephyr Scale Cloud, Playwright (web), WebdriverIO/Appium (móvil) y GitHub.
Corre con la suscripción de Claude (no requiere créditos de API).

- Arquitectura y diagramas: [`docs/arquitectura.md`](docs/arquitectura.md)
- Estructura y plan de módulos: [`docs/estructura.md`](docs/estructura.md)

## 1. Requisitos

| Herramienta | Versión | Para qué |
|---|---|---|
| Claude Code | última | Orquestador y subagentes (`claude`, `claude -p`) |
| Python | ≥ 3.10 | Tools, máquina de estados, webhook |
| Node.js | ≥ 20 | Playwright y WebdriverIO |
| Git + GitHub CLI (`gh`) | — | Ramas y PRs de las suites |
| Android SDK + emulador | — | Solo para suites móviles |

## 2. Instalación (PowerShell en Windows)

```powershell
cd "C:\Users\USUARIO\Documents\multiagente telemedicina"
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt

cd automation\web-playwright; npm install; npx playwright install chromium; cd ..\..
cd automation\mobile-wdio;   npm install; cd ..\..   # opcional, solo móvil

Copy-Item .env.example .env   # y completar
gh auth login                  # si el SDET abrirá PRs
```

## 3. Variables de entorno (`.env`)

| Grupo | Variables | Notas |
|---|---|---|
| Jira | `JIRA_BASE_URL`, `JIRA_EMAIL`, `JIRA_API_TOKEN`, `JIRA_PROJECT_KEY` | Token en id.atlassian.com → Security → API tokens |
| Etiquetado de dudas | `JIRA_PO_ACCOUNT_ID`, `JIRA_TECH_LEAD_ACCOUNT_ID` | accountId, no correo (las menciones ADF lo exigen) |
| Zephyr | `ZEPHYR_BASE_URL`, `ZEPHYR_API_TOKEN`, `ZEPHYR_PROJECT_KEY` | Token en Jira → Zephyr → Zephyr API Access Tokens. Región EU usa `eu.api…` |
| Repositorio | `GITHUB_REPO`, `GITHUB_BASE_BRANCH`, `AUTOMATION_REPO_PATH` | Vacío = usa `./automation` |
| Entornos | `QA_DEFAULT_ENV`, `BASE_URL_DEV/STG/PROD`, `TEST_USER_*` | Solo usuarios de prueba |
| Móvil | `APPIUM_*`, `ANDROID_*` | Opcional |
| Confluence | `CONFLUENCE_*` | Opcional para publicar reportes |
| Webhook | `WEBHOOK_HOST/PORT/SECRET`, `CLAUDE_BIN` | Disparo automático desde Jira |
| Guardrails | `QA_DRY_RUN`, `QA_MAX_FLAKY_RERUNS`, `QA_MAX_TCS_PER_HU`, `QA_RUN_TIMEOUT_MIN` | Empieza con `QA_DRY_RUN=true` |

La parte funcional (estados de Jira, labels, carpetas de Zephyr, productos → módulos, umbrales Go/No-Go) está en `config/qa-config.yaml`. **Verifica los nombres de estados y transiciones contra el workflow real de TL** antes de quitar el dry-run.

## 4. Formas de disparar cada flujo

### a) Chat (interactivo)
```powershell
claude
> /qa-ciclo TL-1234
> /qa-retest TL-5678
> /qa-e2e Entregable-2
> /qa-reporte sprint actual
> /qa-estado TL-1234
```

### b) CLI headless (scripts, n8n, Programador de tareas de Windows)
```powershell
claude -p "/qa-ciclo TL-1234" --output-format json
claude -p "/qa-retest TL-5678" --output-format json
claude -p "/qa-e2e Release-Candidate" --output-format json
```
En headless, si una fase necesita decisión humana el ticket queda en estado de espera (p. ej. `BLOQUEADA_ACLARACION`).

### c) Webhook de Jira
1. Levantar el receptor: `python -m orchestrator.webhook_server` (escucha en `WEBHOOK_PORT`).
2. Exponerlo (red interna, túnel o servidor de la organización) — Jira Cloud debe alcanzar la URL.
3. Jira → Configuración del sistema → WebHooks → Crear:
   - URL: `https://<host>/jira/webhook?token=<WEBHOOK_SECRET>`
   - Eventos: *Issue updated*; JQL: `project = TL`
4. Reglas de ruteo (en `webhook_server.py`, módulo M4):

| Evento en Jira | Flujo disparado |
|---|---|
| HU pasa a `Ready for QA` | `/qa-ciclo <KEY>` |
| Se quita la label `Blocked-Clarification` o comenta el PO | `/qa-ciclo <KEY>` (re-análisis) |
| Bug pasa a `Ready for QA` | `/qa-retest <KEY>` |
| Se agrega la label `Release-Candidate` | `/qa-e2e <KEY>` |

## 5. Puesta en marcha recomendada

1. `QA_DRY_RUN=true` y probar `/qa-ciclo` con una HU real: revisar `state/audit.jsonl` (lo que *habría* escrito).
2. Validar estados/transiciones/link types en `qa-config.yaml`.
3. `QA_DRY_RUN=false` en una HU piloto.
4. Activar el webhook al final.

## 6. Seguridad

- `.env` no se versiona y Claude Code tiene denegada su lectura (`.claude/settings.json`).
- `hooks/guard_bash.py` bloquea HTTP directo a Jira/Zephyr, push a ramas protegidas, push forzado y borrados recursivos.
- Los agentes no pueden editar `config/`, `schemas/`, `tools/`, `orchestrator/` ni `.claude/`.
