"""
jira_helpers — lógica de Jira SIN red para el sistema multi-agente QA.

El acceso a Jira lo hacen los agentes con el conector de Atlassian (MCP claude_ai_Atlassian).
Esta tool prepara, de forma determinista, lo que el agente debe enviar o buscar, para que
no lo improvise: a quién mencionar, cómo se arma un Defect/Error, la huella anti-duplicados
y los JQL estándar.

  python -m tools.jira_helpers campos
  python -m tools.jira_helpers producto --valor "Central Services" [--reporter-id 712020:...]
  python -m tools.jira_helpers dudas --spec dudas.json
  python -m tools.jira_helpers bug --spec bug.json
  python -m tools.jira_helpers retest --spec retest.json
  python -m tools.jira_helpers huella --scope TL-T123 --error "Timeout esperando #guardar" [--componente Agenda]
  python -m tools.jira_helpers jql listos-qa [--producto CMS]
  python -m tools.jira_helpers jql huella --fingerprint a1b2c3d4e5f6
  python -m tools.jira_helpers jql bugs-hu --hu TL-1234
  python -m tools.jira_helpers jql bloqueadas
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any

from tools.common.cli import emit, fail
from tools.common.config import cfg as _cfg, env
from tools.common.fingerprint import fingerprint as _fingerprint, normalize


class ToolError(RuntimeError):
    def __init__(self, message: str, detail: Any = None):
        super().__init__(message)
        self.detail = detail


def _prefijo_huella() -> str:
    return _cfg("jira", "labels", "prefijo_huella", default="qa-fp-")


def huella(scope: str, error: str, componente: str = "") -> tuple[str, str]:
    """Devuelve (hash, label) usando la huella común del proyecto (tools.common.fingerprint)."""
    label = _fingerprint(scope, error, componente)
    return label[len(_prefijo_huella()):], label

MODOS_BUG = ("qa", "regresion", "e2e")


def _read_json(path: str) -> dict[str, Any]:
    raw = sys.stdin.read() if path == "-" else Path(path).read_text(encoding="utf-8")
    data = json.loads(raw)
    if not isinstance(data, dict):
        raise ToolError("El spec debe ser un objeto JSON")
    return data


def _require(spec: dict[str, Any], *keys: str) -> None:
    missing = [k for k in keys if spec.get(k) in (None, "", [])]
    if missing:
        raise ToolError(f"Faltan campos en el spec: {', '.join(missing)}")


class JiraHelpers:
    def __init__(self) -> None:
        self.project = env("JIRA_PROJECT_KEY") or _cfg("proyecto", "jira_project_key", default="TL")
        self.base_url = (env("JIRA_BASE_URL") or "https://applaudostudios.atlassian.net").rstrip("/")
        self.po_respaldo = env("JIRA_PO_ACCOUNT_ID") or ""
        self.tl_respaldo = env("JIRA_TECH_LEAD_ACCOUNT_ID") or ""
        self.productos: dict[str, dict[str, Any]] = _cfg("productos", default={}) or {}

    def cfg(self, *path: str, default: Any = None) -> Any:
        return _cfg("jira", *path, default=default)

    # ------------------------------------------------------------ campos
    def campos(self) -> dict[str, Any]:
        """Ids de campos personalizados y nombres que el agente debe usar al leer/escribir."""
        return {
            "cloud": self.base_url,
            "proyecto": self.project,
            "campos": self.cfg("campos", default={}),
            "issue_types": self.cfg("issue_types", default={}),
            "tipos_a_probar": self.cfg("tipos_a_probar", default=[]),
            "estados": self.cfg("estados", default={}),
            "transiciones": self.cfg("transiciones", default={}),
            "link_types": self.cfg("link_types", default={}),
        }

    # ---------------------------------------------------------- producto
    def producto(self, valor: str | None, reporter_id: str | None = None) -> dict[str, Any]:
        """Resuelve el producto a partir del campo Producto de la HU y decide a quién mencionar."""
        productos = self.productos
        nombre, conf = None, None
        if valor:
            v = valor.strip().lower()
            for k, c in productos.items():
                valores = [x.lower() for x in c.get("jira_valores", [])] + [k.lower()]
                if v in valores:
                    nombre, conf = k, c
                    break

        po = list((conf or {}).get("po") or [])
        tl = list((conf or {}).get("tech_lead") or [])
        origen = "producto"
        if not po and not tl:
            if reporter_id:
                po, origen = [reporter_id], "reportero"
            else:
                po = [x for x in [self.po_respaldo] if x]
                tl = [x for x in [self.tl_respaldo] if x]
                origen = "respaldo_env"
        menciones = list(dict.fromkeys(po + tl))  # sin duplicados, en orden
        return {
            "valor_jira": valor,
            "producto": nombre,
            "conocido": conf is not None,
            "en_alcance": conf is not None,
            "codigo": (conf or {}).get("codigo"),
            "plataforma": (conf or {}).get("plataforma"),
            "roles": (conf or {}).get("roles", []),
            "prefijo_titulo": (conf or {}).get("prefijo_titulo") or (nombre or "QA").upper(),
            "carpeta_zephyr": (conf or {}).get("carpeta_zephyr"),
            "menciones": menciones,
            "menciones_origen": origen,
            "advertencia": None if menciones else
            "Sin PO/TL configurado ni reportero: completa po/tech_lead en qa-config.yaml o JIRA_PO_ACCOUNT_ID en .env",
        }

    # ------------------------------------------------------------- dudas
    def dudas(self, spec: dict[str, Any]) -> dict[str, Any]:
        """Arma el comentario de dudas bloqueantes y la acción de bloqueo de la HU.

        spec = {
          "hu_key": "TL-1234", "producto_valor": "Central Services", "reporter_id": "712020:...",
          "resumen": "texto corto opcional",
          "preguntas": [{"criterio": "CA-3", "pregunta": "...", "impacto": "qué no se puede probar"}],
          "observaciones": ["no bloqueantes, opcional"]
        }
        """
        _require(spec, "hu_key", "preguntas")
        preguntas = spec["preguntas"]
        if not isinstance(preguntas, list) or not all(isinstance(p, dict) and p.get("pregunta") for p in preguntas):
            raise ToolError("'preguntas' debe ser una lista de objetos con al menos 'pregunta'")

        prod = self.producto(spec.get("producto_valor"), spec.get("reporter_id"))
        lineas = [
            "**DUDAS QA — QA GOES**",
            "",
            spec.get("resumen") or "Antes de diseñar los casos de prueba necesitamos aclarar lo siguiente:",
            "",
        ]
        for i, p in enumerate(preguntas, 1):
            ref = f" ({p['criterio']})" if p.get("criterio") else ""
            lineas.append(f"{i}. **P{i}{ref}:** {p['pregunta']}")
            if p.get("impacto"):
                lineas.append(f"    - Impacto: {p['impacto']}")
        if spec.get("observaciones"):
            lineas += ["", "**Observaciones (no bloqueantes):**", *[f"- {o}" for o in spec["observaciones"]]]
        lineas += ["", "La HU queda en **QA Blocked** hasta recibir respuesta. Gracias."]

        return {
            "hu_key": spec["hu_key"],
            "menciones": prod["menciones"],
            "menciones_origen": prod["menciones_origen"],
            "advertencia": prod["advertencia"],
            "comentario_markdown": "\n".join(lineas),
            "transicion": self.cfg("transiciones", "bloquear_hu", default="QA Blocked"),
            "pasos_mcp": [
                "1. Agregar el comentario en la HU mencionando a cada accountId de 'menciones'.",
                f"2. Transicionar la HU a '{self.cfg('transiciones', 'bloquear_hu', default='QA Blocked')}'.",
            ],
        }

    # --------------------------------------------------------------- bug
    def bug(self, spec: dict[str, Any]) -> dict[str, Any]:
        """Prepara el Defect (modo qa) o el Error (modo regresion/e2e) y su búsqueda anti-duplicados.

        spec = {
          "modo": "qa" | "regresion" | "e2e",
          "hu_key": "TL-1234",                 # obligatorio en modo qa; recomendado en los demás
          "producto_valor": "Revamp",
          "modulo": "Agenda",
          "titulo": "Al agendar ... se muestra ...",
          "severidad": "Alta",                 # Critica | Alta | Media | Baja
          "entorno": "DEV",
          "plataforma_detalle": "Android",     # opcional: Android / iOS / Chrome
          "precondiciones": "...",             # opcional
          "pasos": ["...", "..."],
          "actual": "...", "esperado": "...",
          "error_tecnico": "...", "stack": "...", "paso_fallido": 4,   # opcionales
          "tc_key": "TL-T123", "ejecucion_key": "TL-E45", "run_id": "...",
          "evidencias": ["artifacts/<run>/<tc>/screenshot.png"],
          "evidencia_url": "https://drive.google.com/file/d/<id>/view (opcional)"
        }
        """
        modo = (spec.get("modo") or "qa").lower()
        if modo not in MODOS_BUG:
            raise ToolError(f"modo inválido '{modo}'. Usa: {', '.join(MODOS_BUG)}")
        _require(spec, "titulo", "severidad", "pasos", "actual", "esperado", "entorno")
        if modo == "qa":
            _require(spec, "hu_key")
        if not isinstance(spec["pasos"], list):
            raise ToolError("'pasos' debe ser una lista")

        sev_map: dict[str, str] = self.cfg("severidad", default={}) or {}
        if spec["severidad"] not in sev_map:
            raise ToolError(f"Severidad inválida '{spec['severidad']}'. Usa: {', '.join(sev_map)}")

        prod = self.producto(spec.get("producto_valor"))
        prefijo = prod["prefijo_titulo"]
        detalle = f" ({spec['plataforma_detalle']})" if spec.get("plataforma_detalle") else ""
        modulo = f" - {spec['modulo']}{detalle}" if spec.get("modulo") else detalle
        entorno = spec["entorno"].upper()
        summary = f"{prefijo}{modulo}: {spec['titulo']} ({entorno})"[:250]

        fp, fp_label = huella(
            spec.get("tc_key") or f"{prefijo}:{spec.get('modulo', '')}",
            spec.get("error_tecnico") or spec["actual"],
            componente=spec.get("modulo", ""),
        )
        labels = sorted({fp_label, self.cfg("labels", "generado_por_agente", default="qa-agent")})

        types = self.cfg("issue_types", default={})
        if modo == "qa":
            issue_type, parent, link = types.get("defecto_subtarea", "Defect"), spec["hu_key"], None
        else:
            issue_type, parent = types.get("error", "Error"), None
            link = {"tipo": self.cfg("link_types", "bug_a_hu", default="Relates"), "con": spec["hu_key"]} \
                if spec.get("hu_key") else None

        pasos = "\n".join(f"{i}. {p}" for i, p in enumerate(spec["pasos"], 1))
        partes = [
            "## Contexto",
            f"- **HU:** {spec.get('hu_key') or 'N/D'}",
            f"- **Producto:** {prod['producto'] or spec.get('producto_valor') or 'N/D'}",
            f"- **Entorno:** {entorno}{detalle}",
            f"- **Severidad:** {spec['severidad']}",
            f"- **Caso de prueba:** {spec.get('tc_key') or 'N/D'}",
            f"- **Ejecución Zephyr:** {spec.get('ejecucion_key') or 'N/D'}",
        ]
        if spec.get("precondiciones"):
            partes += ["", "## Precondiciones", spec["precondiciones"]]
        partes += ["", "## Pasos para reproducir", pasos,
                   "", "## Resultado actual", spec["actual"],
                   "", "## Resultado esperado", spec["esperado"]]
        if spec.get("error_tecnico"):
            partes += ["", "## Error técnico", "```", str(spec["error_tecnico"])[:3000], "```"]
        if spec.get("evidencia_url") or spec.get("evidencias"):
            partes += ["", "## Evidencias"]
            if spec.get("evidencia_url"):
                partes.append(f"- [Evidencia paso a paso (PDF)]({spec['evidencia_url']})")
            partes += [f"- {Path(e).name}" for e in spec.get("evidencias", [])]
        partes += ["", "---", f"Reportado por el sistema multi-agente QA · run {spec.get('run_id', 'N/D')} · huella `{fp}`"]

        crear: dict[str, Any] = {
            "projectKey": self.project,
            "issueTypeName": issue_type,
            "summary": summary,
            "description_markdown": "\n".join(partes),
            "additional_fields": {"labels": labels, "priority": {"name": sev_map[spec["severidad"]]}},
        }
        if parent:
            crear["parent"] = parent

        nota_duplicado = (
            "**Fallo reproducido nuevamente por QA automatizado.**\n\n"
            f"- Run: {spec.get('run_id', 'N/D')}\n- Ejecución: {spec.get('ejecucion_key') or 'N/D'}\n"
            f"- Entorno: {entorno}{detalle}"
        )
        return {
            "modo": modo,
            "huella": fp,
            "label_huella": fp_label,
            "jql_duplicados": self.jql("huella", fingerprint=fp),
            "regla_duplicados": (
                "Si el JQL devuelve un ticket NO finalizado: no crear; comentar 'comentario_si_duplicado' "
                "en ese ticket y adjuntar evidencias. Si solo hay tickets finalizados: crear el nuevo, "
                "agregar la label 'qa-regresion' y vincularlo con 'Relates' al anterior."
            ),
            "crear": crear,
            "vincular_despues": link,
            "evidencias": spec.get("evidencias", []),
            "comentario_si_duplicado": nota_duplicado,
        }

    # ------------------------------------------------------------ retest
    def retest(self, spec: dict[str, Any]) -> dict[str, Any]:
        """Arma el comentario y la transición del bug tras un retest.

        spec = {"bug_key": "TL-5678", "resultado": "pass" | "fail", "run_id": "...", "entorno": "DEV",
                "tcs": ["TL-T1"], "detalle": "qué se observó", "evidencias": ["..."]}
        """
        _require(spec, "bug_key", "resultado", "entorno")
        res = spec["resultado"].lower()
        if res not in ("pass", "fail"):
            raise ToolError("resultado debe ser 'pass' o 'fail'")
        tcs = ", ".join(spec.get("tcs") or []) or "N/D"
        if res == "pass":
            titulo, trans = "**Retest OK — QA GOES**", self.cfg("transiciones", "cerrar_bug", default="Ready For Staging")
            cuerpo = "El defecto ya no se reproduce."
        else:
            titulo, trans = "**Retest fallido — QA GOES**", self.cfg("transiciones", "reabrir_bug", default="Rechazado")
            cuerpo = "El defecto se sigue reproduciendo."
        lineas = [titulo, "", cuerpo, "", f"- Entorno: {spec['entorno'].upper()}", f"- Casos re-ejecutados: {tcs}",
                  f"- Run: {spec.get('run_id', 'N/D')}"]
        if spec.get("detalle"):
            lineas += ["", spec["detalle"]]
        if spec.get("evidencia_url"):
            lineas += ["", f"Evidencia paso a paso (PDF): {spec['evidencia_url']}"]
        if spec.get("evidencias"):
            lineas += ["", "Evidencias adjuntas:", *[f"- {Path(e).name}" for e in spec["evidencias"]]]
        return {"bug_key": spec["bug_key"], "resultado": res, "transicion": trans,
                "comentario_markdown": "\n".join(lineas), "evidencias": spec.get("evidencias", [])}

    # --------------------------------------------------------------- jql
    def jql(self, tipo: str, *, producto: str | None = None, hu: str | None = None,
            fingerprint: str | None = None) -> str:
        p = self.project
        estados = self.cfg("estados", default={})
        tipos = self.cfg("tipos_a_probar", default=["Historia", "Mejora"])
        campo_prod = self.cfg("campos", "producto", default="customfield_12339").replace("customfield_", "cf[") + "]"
        ids = self.cfg("issue_type_ids", default={}) or {}
        tipos_jql = ", ".join(str(ids.get(t, f'"{t}"')) for t in tipos)

        if tipo == "listos-qa":
            q = f'project = {p} AND issuetype in ({tipos_jql}) AND status = "{estados.get("listo_para_qa", "Ready For QA")}"'
            if producto:
                conf = self.productos.get(producto)
                valores = conf.get("jira_valores") if conf else [producto]
                q += f' AND {campo_prod} in (' + ", ".join(f'"{v}"' for v in valores) + ")"
            return q + " ORDER BY priority DESC, updated ASC"
        if tipo == "huella":
            if not fingerprint:
                raise ToolError("Falta --fingerprint")
            label = fingerprint if fingerprint.startswith(_prefijo_huella()) else _prefijo_huella() + fingerprint
            return f'project = {p} AND labels = "{label}" ORDER BY created DESC'
        if tipo == "bugs-hu":
            if not hu:
                raise ToolError("Falta --hu")
            t = self.cfg("issue_types", default={})
            d_name, e_name = t.get("defecto_subtarea", "Defect"), t.get("error", "Error")
            d_id, e_id = ids.get(d_name, f'"{d_name}"'), ids.get(e_name, f'"{e_name}"')
            return (f'project = {p} AND ((parent = {hu} AND issuetype = {d_id}) '
                    f'OR (issuetype = {e_id} AND issue in linkedIssues("{hu}"))) ORDER BY created DESC')
        if tipo == "bloqueadas":
            return (f'project = {p} AND issuetype in ({tipos_jql}) AND status = '
                    f'"{estados.get("bloqueado_qa", "QA Blocked")}" ORDER BY updated ASC')
        raise ToolError(f"Tipo de JQL desconocido '{tipo}'. Usa: listos-qa, huella, bugs-hu, bloqueadas")


# ====================================================================== CLI
def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(prog="jira_helpers", description="Lógica de Jira sin red para el sistema QA")
    sub = p.add_subparsers(dest="cmd", required=True)
    sub.add_parser("campos")
    s = sub.add_parser("producto"); s.add_argument("--valor"); s.add_argument("--reporter-id")
    s = sub.add_parser("dudas"); s.add_argument("--spec", required=True)
    s = sub.add_parser("bug"); s.add_argument("--spec", required=True)
    s = sub.add_parser("retest"); s.add_argument("--spec", required=True)
    s = sub.add_parser("huella"); s.add_argument("--scope", required=True); s.add_argument("--error", required=True)
    s.add_argument("--componente", default="")
    s = sub.add_parser("jql"); s.add_argument("tipo"); s.add_argument("--producto"); s.add_argument("--hu")
    s.add_argument("--fingerprint")
    return p


def main(argv: list[str] | None = None) -> None:
    args = build_parser().parse_args(argv)
    h = JiraHelpers()
    try:
        if args.cmd == "campos":
            data = h.campos()
        elif args.cmd == "producto":
            data = h.producto(args.valor, args.reporter_id)
        elif args.cmd == "dudas":
            data = h.dudas(_read_json(args.spec))
        elif args.cmd == "bug":
            data = h.bug(_read_json(args.spec))
        elif args.cmd == "retest":
            data = h.retest(_read_json(args.spec))
        elif args.cmd == "huella":
            fp, label = huella(args.scope, args.error, args.componente)
            data = {"huella": fp, "label": label, "firma_normalizada": normalize(args.error),
                    "jql_duplicados": h.jql("huella", fingerprint=label)}
        else:
            data = {"jql": h.jql(args.tipo, producto=args.producto, hu=args.hu, fingerprint=args.fingerprint)}
    except ToolError as exc:
        fail(str(exc), detalle=exc.detail)
    except FileNotFoundError as exc:
        fail(f"Archivo no encontrado: {exc.filename}", code=2)
    except json.JSONDecodeError as exc:
        fail(f"JSON inválido: {exc}", code=2)
    emit({"ok": True, "data": data})


if __name__ == "__main__":
    main()
