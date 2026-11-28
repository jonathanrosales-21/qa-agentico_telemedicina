# Estructura del proyecto `multiagente telemedicina`

Leyenda: ✅ entregado en este módulo (base) · 🔜 módulo en el que se entrega completo.

```
multiagente telemedicina/
├── CLAUDE.md                          ✅ Reglas del Orquestador (sesión principal)
├── README.md                          ✅ Guía de configuración y disparadores
├── .env.example                       ✅ Variables de entorno (copiar a .env)
├── .gitignore                         ✅
├── .mcp.json                          ✅ MCP opcionales (Atlassian remoto, Playwright MCP)
├── requirements.txt                   ✅ Dependencias Python de tools/orquestador
│
├── .claude/
│   ├── settings.json                  ✅ Permisos, hooks y env de Claude Code
│   ├── agents/                        🔜 M5 System prompts de los 6 subagentes
│   │   ├── qa-analista-requisitos.md
│   │   ├── qa-disenador-pruebas.md
│   │   ├── qa-sdet-automatizacion.md
│   │   ├── qa-ejecutor-retesting.md
│   │   ├── qa-gestor-defectos.md
│   │   └── qa-reporting-metricas.md
│   └── commands/                      🔜 M5 Flujos que dispara el Orquestador
│       ├── qa-ciclo.md                    /qa-ciclo TL-1234      → flujo completo de una HU
│       ├── qa-retest.md                   /qa-retest TL-5678     → bucle de retesting de un bug
│       ├── qa-e2e.md                      /qa-e2e [release]      → suite E2E crítica + Go/No-Go
│       ├── qa-reporte.md                  /qa-reporte <alcance>  → reporte consolidado
│       └── qa-estado.md                   /qa-estado [TL-xxxx]   → estado de la máquina
│
├── config/
│   └── qa-config.yaml                 ✅ Mapeo de estados Jira, labels, Zephyr, productos→módulos
│
├── schemas/                           🔜 M5 JSON Schema de la salida de cada agente
│   ├── analisis_hu.schema.json
│   ├── diseno_pruebas.schema.json
│   ├── automatizacion.schema.json
│   ├── ejecucion.schema.json
│   ├── triage.schema.json
│   └── reporte.schema.json
│
├── orchestrator/                      🔜 M4
│   ├── __init__.py
│   ├── state_machine.py                   Transiciones válidas + persistencia + historial
│   ├── cli.py                             qa-orq start|event|status|next|list
│   └── webhook_server.py                  FastAPI: recibe webhooks de Jira → claude -p
│
├── tools/                             🔜 M1–M3, M7
│   ├── common/
│   │   ├── config.py                      Carga .env + qa-config.yaml
│   │   ├── http.py                        Sesión con reintentos, rate-limit, timeouts
│   │   ├── audit.py                       Log JSONL de cada escritura externa
│   │   └── fingerprint.py                 Huella anti-duplicados de bugs
│   ├── jira_tool.py                   M1  get-issue, comment, label, transition, create-bug, link, attach, search
│   ├── zephyr_tool.py                 M2  folders, test cases, steps, links, cycles, executions, junit
│   ├── runner_tool.py                 M3  Ejecuta Playwright/WDIO por TC, tag o suite; normaliza JUnit
│   ├── evidence_tool.py               M3  Empaqueta screenshots, traces, videos, logs de red
│   ├── validate_output.py             M5  Valida JSON de agente contra schema y lo guarda
│   └── report_tool.py                 M7  Métricas + Markdown/HTML + Confluence/comentario
│
├── hooks/                             🔜 M7
│   ├── guard_bash.py                      PreToolUse: bloquea curl a Jira/Zephyr, push a main, rm -rf
│   └── check_agent_output.py              SubagentStop: exige JSON validado del agente
│
├── automation/                        🔜 M6 (suites versionadas, organizadas producto/módulo)
│   ├── web-playwright/
│   │   ├── package.json  playwright.config.ts  tsconfig.json   ✅ base
│   │   ├── src/
│   │   │   ├── pages/<producto>/<Modulo>Page.ts      Page Objects
│   │   │   ├── components/                          Componentes compartidos (menú, tablas, modales)
│   │   │   ├── fixtures/                            Fixtures (login por rol, datos)
│   │   │   └── utils/                               zephyr-annotations, data factory
│   │   └── tests/<producto>/<modulo>/TL-T123.spec.ts  1 spec ↔ 1 TC Zephyr (tag @TL-T123)
│   └── mobile-wdio/
│       ├── package.json  wdio.conf.ts  tsconfig.json           ✅ base
│       ├── src/screens/<producto>/<Modulo>Screen.ts  Screen Objects
│       ├── features/<producto>/<modulo>/*.feature    Gherkin (tag @TL-T123)
│       └── step-definitions/<producto>/*.steps.ts
│
├── .github/workflows/                 🔜 M7
│   └── qa-regresion.yml                   Re-ejecución en CI y subida de resultados a Zephyr
│
├── docs/
│   ├── arquitectura.md                ✅ Diagramas Mermaid y tabla de transiciones
│   └── estructura.md                  ✅ Este archivo
│
├── state/            (gitignored)     tickets/<KEY>.json · runs/<run-id>/<agente>.json · audit.jsonl
├── artifacts/        (gitignored)     evidencias por run: <run-id>/<TC>/{screenshot,trace,video,network}
└── reports/                           reportes Markdown/HTML por ciclo, retest y E2E
```

## Convenciones clave

- **Trazabilidad TC ↔ código:** cada test lleva el key de Zephyr en el título y como tag (`@TL-T123`). El runner filtra por ese tag y el resultado se sube a la ejecución correcta.
- **Productos/módulos:** los nombres de carpeta salen de `config/qa-config.yaml` (`productos`), así el SDET no inventa rutas.
- **Ramas:** el SDET trabaja en `qa/<KEY-HU>-<slug>` y abre PR; nunca hace push a `main`.
- **Estado y evidencias** nunca se versionan.

## Plan de módulos

| Módulo | Contenido |
|---|---|
| M1 | `tools/common/*` + `jira_tool.py` completo |
| M2 | `zephyr_tool.py` completo (Zephyr Scale Cloud API v2) |
| M3 | `runner_tool.py` + `evidence_tool.py` (Playwright y WDIO) |
| M4 | `orchestrator/` (máquina de estados, CLI, webhook) |
| M5 | System prompts de los 6 agentes, schemas JSON, comandos `/qa-*`, `validate_output.py` |
| M6 | Scaffold POM de Playwright y WDIO con un ejemplo real por producto |
| M7 | Hooks, `report_tool.py`, GitHub Actions |
