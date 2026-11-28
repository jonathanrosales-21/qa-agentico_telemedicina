# Arquitectura — Sistema Multi-Agente de QA E2E (Proyecto Telemedicina)

**Entorno:** Claude Code (sesión principal = Orquestador) + 6 subagentes en `.claude/agents/`.
**Integraciones:** Jira Cloud (`applaudostudios.atlassian.net`, proyecto `TL`), Zephyr Scale Cloud (API v2 con token), Playwright TS (web) y WebdriverIO + Appium (móvil), GitHub (`MINEC-GOES/automatizaciones-qa`).
**Facturación:** corre con la suscripción de Claude (`claude` interactivo o `claude -p` headless). No usa `ANTHROPIC_API_KEY`.

## Principios de diseño

1. **El LLM decide, el código ejecuta.** Ningún agente llama a Jira/Zephyr con `curl` libre. Toda escritura externa pasa por las tools CLI de `tools/` (deterministas, con `--dry-run`, idempotentes y con log de auditoría).
2. **Estado fuera del LLM.** La máquina de estados (`orchestrator/state_machine.py`) persiste cada ticket en `state/tickets/<KEY>.json` y rechaza transiciones inválidas. El Orquestador consulta y avanza el estado con `python -m orchestrator.cli`.
3. **Salidas estructuradas y validadas.** Cada subagente termina escribiendo un JSON que se valida contra `schemas/<agente>.schema.json` (`tools/validate_output.py`). Si no valida, no hay transición.
4. **Anti-duplicados.** Los bugs llevan una huella (`qa-fp-<hash>`) calculada sobre caso de prueba + firma normalizada del error; antes de crear se busca por JQL.
5. **Humano en el bucle donde importa.** `Blocked-Clarification` espera al PO; el Go/No-Go es una *recomendación*, no una transición automática a producción.

> Restricción de Claude Code: un subagente no puede invocar a otro subagente. Por eso el Orquestador es la sesión principal (guiada por `CLAUDE.md` y los comandos `/qa-*`), y los subagentes devuelven su resultado al Orquestador.

## 1. Arquitectura de componentes

```mermaid
flowchart LR
    subgraph Triggers["Disparadores"]
        WH["Webhook Jira<br/>(issue_updated / label)"]
        CLI["CLI<br/>claude -p '/qa-ciclo TL-1234'"]
        CHAT["Chat Claude Code<br/>/qa-ciclo, /qa-retest, /qa-e2e"]
    end

    subgraph Orq["Orquestador (sesión principal Claude Code)"]
        CMD["Comandos /qa-*<br/>+ CLAUDE.md"]
        SM[("state_machine.py<br/>state/tickets/*.json")]
        VAL["validate_output.py<br/>JSON Schema"]
    end

    subgraph Agents["Subagentes (.claude/agents)"]
        A1["1 Analista de Requisitos"]
        A2["2 Diseñador de Pruebas"]
        A3["3 SDET Automatización"]
        A4["4 Ejecutor y Retesting"]
        A5["5 Gestor de Defectos"]
        A6["6 Reporting y Métricas"]
    end

    subgraph Tools["Tools CLI (tools/)"]
        JT["jira_tool.py"]
        ZT["zephyr_tool.py"]
        RT["runner_tool.py"]
        ET["evidence_tool.py"]
        RP["report_tool.py"]
    end

    subgraph Ext["Sistemas externos"]
        JIRA[("Jira Cloud TL")]
        ZEP[("Zephyr Scale Cloud")]
        GH[("GitHub<br/>automatizaciones-qa")]
        PW["Playwright TS (web)"]
        WDIO["WebdriverIO + Appium (móvil)"]
        CONF[("Confluence (opcional)")]
    end

    WH -->|webhook_server.py| CLI
    CLI --> CMD
    CHAT --> CMD
    CMD <--> SM
    CMD -->|Task| A1 & A2 & A3 & A4 & A5 & A6
    A1 & A2 & A3 & A4 & A5 & A6 -->|JSON de salida| VAL --> SM

    A1 --> JT
    A2 --> ZT & JT
    A3 --> ZT
    A3 -->|git branch + PR| GH
    A4 --> RT --> PW & WDIO
    A4 --> ZT & ET
    A5 --> JT & ZT & ET
    A6 --> RP --> JIRA & ZEP & CONF

    JT --> JIRA
    ZT --> ZEP
```

## 2. Máquina de estados del Orquestador (incluye bucle de retesting)

```mermaid
stateDiagram-v2
    [*] --> NUEVA: HU recibida (webhook / CLI / chat)

    NUEVA --> ANALISIS: Orquestador delega a Analista
    ANALISIS --> BLOQUEADA_ACLARACION: dudas bloqueantes<br/>(comentario + label Blocked-Clarification)
    BLOQUEADA_ACLARACION --> ANALISIS: PO/TL responde<br/>o se quita la label
    ANALISIS --> DISENO: HU lista (sin bloqueantes)

    DISENO --> AUTOMATIZACION: TCs creados en Zephyr<br/>y vinculados a la HU
    AUTOMATIZACION --> EJECUCION: specs POM generados<br/>(rama + PR)
    AUTOMATIZACION --> EJECUCION_MANUAL: TC no automatizable
    EJECUCION_MANUAL --> EJECUCION: resultado manual registrado

    EJECUCION --> REPORTE: todo Pass
    EJECUCION --> TRIAGE: algún Fail

    TRIAGE --> EJECUCION: flaky / falso positivo<br/>(re-run, máx. N intentos)
    TRIAGE --> MANTENIMIENTO_SCRIPT: fallo del script<br/>(selector, datos)
    MANTENIMIENTO_SCRIPT --> EJECUCION
    TRIAGE --> ESPERANDO_FIX: bug real creado<br/>o duplicado enlazado

    ESPERANDO_FIX --> RETEST: Bug pasa a Ready for QA
    RETEST --> ESPERANDO_FIX: sigue fallando<br/>(bug reabierto, pivote +1)
    RETEST --> EJECUCION: fix OK → smoke del componente
    REPORTE --> CERRADA: reporte publicado<br/>(comentario HU / Confluence)
    CERRADA --> [*]

    state "Modo E2E Final" as E2E {
        [*] --> E2E_EJECUCION: /qa-e2e o label Release-Candidate
        E2E_EJECUCION --> E2E_TRIAGE: hay Fail
        E2E_TRIAGE --> E2E_REPORTE
        E2E_EJECUCION --> E2E_REPORTE: todo Pass
        E2E_REPORTE --> [*]: Go / No-Go (recomendación)
    }
```

## 3. Secuencia del bucle de retesting

```mermaid
sequenceDiagram
    autonumber
    participant J as Jira
    participant W as webhook_server
    participant O as Orquestador
    participant E as Ejecutor
    participant Z as Zephyr Scale
    participant G as Gestor de Defectos

    J->>W: Bug TL-5678 → Ready for QA
    W->>O: claude -p "/qa-retest TL-5678"
    O->>O: state: ESPERANDO_FIX → RETEST
    O->>E: Task(modo=retest, bug=TL-5678)
    E->>Z: TCs vinculados al bug + smoke del componente
    E->>E: runner_tool (Playwright / WDIO)
    E->>Z: ejecuciones Pass/Fail + evidencias
    alt Fix OK
        E-->>O: JSON {resultado: PASS}
        O->>J: comentario + transición del bug (config)
        O->>O: RETEST → EJECUCION (regresión de la HU)
    else Sigue fallando
        E-->>O: JSON {resultado: FAIL}
        O->>G: Task(triage, reapertura)
        G->>J: comentario con evidencia + Rejected + pivote+1
        O->>O: RETEST → ESPERANDO_FIX
    end
```

## Tabla de transiciones (fuente de verdad para `state_machine.py`)

| Desde | Evento | Hacia | Agente / acción |
|---|---|---|---|
| NUEVA | `start` | ANALISIS | Analista |
| ANALISIS | `analysis_blocked` | BLOQUEADA_ACLARACION | Analista comenta y etiqueta |
| BLOQUEADA_ACLARACION | `clarified` | ANALISIS | Re-análisis con respuesta del PO |
| ANALISIS | `analysis_ok` | DISENO | Diseñador |
| DISENO | `design_ok` | AUTOMATIZACION | SDET |
| AUTOMATIZACION | `automation_ok` | EJECUCION | Ejecutor |
| AUTOMATIZACION | `manual_only` | EJECUCION_MANUAL | Humano (QA del equipo) |
| EJECUCION_MANUAL | `manual_done` | EJECUCION | Ejecutor consolida |
| EJECUCION | `all_pass` | REPORTE | Reporting |
| EJECUCION | `has_fail` | TRIAGE | Gestor de Defectos |
| TRIAGE | `flaky` | EJECUCION | Re-run (máx. `QA_MAX_FLAKY_RERUNS`) |
| TRIAGE | `script_issue` | MANTENIMIENTO_SCRIPT | SDET |
| MANTENIMIENTO_SCRIPT | `automation_ok` | EJECUCION | Ejecutor |
| TRIAGE | `bug_filed` | ESPERANDO_FIX | Espera a Desarrollo |
| ESPERANDO_FIX | `ready_for_qa` | RETEST | Ejecutor (modo retest) |
| RETEST | `retest_fail` | ESPERANDO_FIX | Gestor reabre bug |
| RETEST | `retest_pass` | EJECUCION | Regresión de la HU |
| REPORTE | `report_ok` | CERRADA | — |
