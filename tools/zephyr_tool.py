"""Zephyr Scale Cloud (API v2) — única vía permitida para leer/escribir en Zephyr.

Uso:  python -m tools.zephyr_tool [--out archivo.json] <comando> [opciones]
Lecturas: ping, catalogos, folders, tcs-by-issue, get-tc, cycles, cycle-name, executions
Escrituras (respetan QA_DRY_RUN): ensure-folder, create-tc, link-issue, set-labels, ensure-cycle,
                                  create-execution, executions-from-results, set-steps

Notas
- No usa Jira: para vincular un TC con su HU hace falta el id numérico de la HU
  (campo "id" que devuelve el conector de Atlassian en getJiraIssue) → `hu_id` en el spec o --issue-id.
- Carpetas: cada producto tiene su raíz en `productos.<p>.carpeta_zephyr` (config/qa-config.yaml).
- Ciclos: mensual por producto y entorno para el ciclo de una HU; uno por corrida para la automatización.
- --out escribe el JSON completo en UTF-8 (evita que PowerShell dañe los acentos) y en consola solo un resumen.
"""
from __future__ import annotations

import argparse
import json
import re
from datetime import datetime, timezone
from functools import lru_cache
from pathlib import Path
from typing import Any

from tools.common.cli import emit, fail, load_json, run, write_op
from tools.common.config import ROOT, cfg, env, env_int
from tools.common.http import build_session, call

SISTEMA = "zephyr"
MESES = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto",
         "Septiembre", "Octubre", "Noviembre", "Diciembre"]
PLATAFORMAS = {"web": "Web", "android": "Android", "ios": "iOS", "api": "API"}
TIPOS_AUTO = {"smoke": "Smoke", "regresion": "Regression", "e2e": "E2E"}


class Zephyr:
    def __init__(self) -> None:
        self.base = (env("ZEPHYR_BASE_URL") or "https://api.zephyrscale.smartbear.com/v2").rstrip("/")
        self.project = env("ZEPHYR_PROJECT_KEY") or cfg("proyecto", "zephyr_project_key", default="TL")
        token = env("ZEPHYR_API_TOKEN", required=True)
        self.s = build_session(headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"})
        self._folders: dict[str, list[dict]] = {}
        self._catalog: dict[str, dict[int, str]] = {}

    def api(self, method: str, path: str, **kw: Any) -> Any:
        return call(self.s, method, f"{self.base}{path}", **kw)

    def paginate(self, path: str, params: dict[str, Any], limit: int = 5000) -> list[dict]:
        out: list[dict] = []
        start = 0
        while len(out) < limit:
            data = self.api("GET", path, params={**params, "startAt": start, "maxResults": 100})
            values = data.get("values", []) if isinstance(data, dict) else []
            out.extend(values)
            if (isinstance(data, dict) and data.get("isLast", True)) or not values:
                break
            start += len(values)
        return out[:limit]

    # ---- catálogos (id -> nombre)
    def catalog(self, kind: str) -> dict[int, str]:
        """kind: priorities | statuses:TEST_CASE | statuses:TEST_EXECUTION | statuses:TEST_CYCLE | environments"""
        if kind not in self._catalog:
            if kind.startswith("statuses:"):
                items = self.paginate("/statuses", {"projectKey": self.project, "statusType": kind.split(":", 1)[1]})
            else:
                items = self.paginate(f"/{kind}", {"projectKey": self.project})
            self._catalog[kind] = {int(i["id"]): i.get("name") for i in items if "id" in i}
        return self._catalog[kind]

    def name_of(self, kind: str, ref: dict | None) -> str | None:
        if not ref:
            return None
        if ref.get("name"):
            return ref["name"]
        try:
            return self.catalog(kind).get(int(ref.get("id")), str(ref.get("id")))
        except Exception:  # catálogo no disponible: devolver el id
            return str(ref.get("id"))

    # ---- carpetas
    def folders(self, folder_type: str) -> list[dict]:
        if folder_type not in self._folders:
            raw = self.paginate("/folders", {"projectKey": self.project, "folderType": folder_type})
            by_id = {f["id"]: f for f in raw}

            def path_of(f: dict) -> str:
                parts = [f["name"]]
                parent = f.get("parentId")
                while parent and parent in by_id:
                    parts.append(by_id[parent]["name"])
                    parent = by_id[parent].get("parentId")
                return "/" + "/".join(reversed(parts))

            self._folders[folder_type] = [{"id": f["id"], "nombre": f["name"], "parentId": f.get("parentId"),
                                           "ruta": path_of(f)} for f in raw]
        return self._folders[folder_type]

    def folder_id(self, path: str, folder_type: str = "TEST_CASE") -> int | None:
        norm = _norm_path(path)
        return next((f["id"] for f in self.folders(folder_type) if _norm_path(f["ruta"]) == norm), None)


# --------------------------------------------------------------------- utilidades
_MSYS = re.compile(r"^[A-Za-z]:[\\/](?:.*?[\\/])?(?:Git|msys64|usr)[\\/](.*)$", re.I)


def _desmangle(path: str) -> str:
    """Git Bash (MSYS) convierte '/WFM/x' en 'C:/Program Files/Git/WFM/x'. Revierte esa conversión."""
    p = (path or "").strip()
    m = _MSYS.match(p)
    if m:
        return "/" + m.group(1).replace("\\", "/")
    if re.match(r"^[A-Za-z]:[\\/]?$", p):  # quedó solo la unidad ("C:")
        fail("Ruta de carpeta inválida (la consola la convirtió en una unidad). Pasa la subcarpeta sin '/' inicial.")
    return p


def _norm_path(path: str) -> str:
    """Normaliza rutas: barras, espacios sobrantes y mayúsculas (Zephyr tiene nombres con espacios al final)."""
    parts = [p.strip().lower() for p in _desmangle(path).strip("/").split("/") if p.strip()]
    return "/" + "/".join(parts)


@lru_cache(maxsize=None)
def producto_conf(producto: str) -> tuple[str, dict]:
    """Resuelve un producto por su clave en qa-config o por su valor en el campo Producto de Jira."""
    productos: dict[str, dict] = cfg("productos", default={}) or {}
    p = (producto or "").strip().lower()
    for k, c in productos.items():
        if p == k.lower() or p in [v.lower() for v in c.get("jira_valores", [])] or p == str(c.get("codigo", "")).lower():
            return k, c
    raise ValueError(f"Producto desconocido '{producto}'. Usa una clave de productos en config/qa-config.yaml: "
                     + ", ".join(productos))


def carpeta_de(producto: str | None, subcarpeta: str | None) -> str:
    """Ruta completa de una carpeta de TC: raíz del producto + subcarpeta (si la subcarpeta ya es absoluta, se respeta)."""
    subcarpeta = _desmangle(subcarpeta) if subcarpeta else subcarpeta
    if subcarpeta and producto:
        _, conf = producto_conf(producto)
        raiz = conf.get("carpeta_zephyr") or ""
        if _norm_path(subcarpeta).startswith(_norm_path(raiz)):
            return "/" + subcarpeta.strip().strip("/")
        return raiz.rstrip("/") + "/" + subcarpeta.strip().strip("/")
    if subcarpeta:
        return "/" + subcarpeta.strip().strip("/")
    if producto:
        return producto_conf(producto)[1].get("carpeta_zephyr") or "/"
    fail("Indica 'producto' o 'carpeta' para ubicar el TC")
    return "/"


def nombre_ciclo(tipo: str, producto: str, entorno: str, plataforma: str | None = None,
                 ahora: datetime | None = None) -> str:
    """tipo 'hu' → mensual por producto/entorno; 'smoke'|'regresion'|'e2e' → uno por corrida."""
    ahora = ahora or datetime.now()
    clave, conf = producto_conf(producto)
    nombre = conf.get("nombre_ciclo") or clave
    entorno = entorno.upper()
    if tipo == "hu":
        fmt = cfg("zephyr", "formato_ciclo_hu", default="{mes} {anio} - {entorno} - {producto} - Test Cycle")
        return fmt.format(mes=MESES[ahora.month - 1], anio=ahora.year, entorno=entorno, producto=nombre)
    if tipo not in TIPOS_AUTO:
        fail(f"tipo de ciclo inválido '{tipo}'. Usa: hu, {', '.join(TIPOS_AUTO)}")
    plat = PLATAFORMAS.get((plataforma or conf.get("plataforma") or "web").lower(), plataforma or "Web")
    fmt = cfg("zephyr", "formato_ciclo_auto",
              default="{fecha}, {hora} - {entorno} - Automation {tipo} Test - {producto} - {plataforma}")
    return fmt.format(fecha=ahora.strftime("%d/%m/%Y"), hora=ahora.strftime("%H:%M"), entorno=entorno,
                      tipo=TIPOS_AUTO[tipo], producto=nombre, plataforma=plat)


def _simplify_tc(z: Zephyr, tc: dict) -> dict:
    return {
        "key": tc.get("key"),
        "id": tc.get("id"),
        "nombre": tc.get("name"),
        "objetivo": tc.get("objective"),
        "precondicion": tc.get("precondition"),
        "prioridad": z.name_of("priorities", tc.get("priority")),
        "estado": z.name_of("statuses:TEST_CASE", tc.get("status")),
        "carpeta_id": (tc.get("folder") or {}).get("id"),
        "labels": tc.get("labels", []),
    }


def _prioridad(z: Zephyr, nombre: str | None) -> str:
    """Valida la prioridad contra el catálogo de Zephyr (sin mayúsculas/acentos); por defecto zephyr.prioridad_default."""
    nombre = nombre or cfg("zephyr", "prioridad_default", default="Medio")
    try:
        validas = [n for n in z.catalog("priorities").values() if n]
    except Exception:
        validas = cfg("zephyr", "prioridades", default=[]) or []
    if not validas:
        return nombre
    plano = lambda s: s.lower().replace("í", "i").replace("é", "e").strip()  # noqa: E731
    for v in validas:
        if plano(v) == plano(nombre):
            return v
    fail(f"Prioridad '{nombre}' no existe en Zephyr. Usa: {', '.join(validas)}")
    return nombre


def _environment_ok(z: Zephyr, name: str | None) -> str | None:
    """Devuelve el nombre de entorno si existe en Zephyr (comparación sin mayúsculas); si no, None."""
    if not name:
        return None
    mapa = cfg("zephyr", "entornos", default={}) or {}
    name = mapa.get(name.upper(), name)
    try:
        for n in z.catalog("environments").values():
            if (n or "").lower() == name.lower():
                return n
    except Exception:
        return None
    return None


# --------------------------------------------------------------------- comandos
def cmd_ping(a: argparse.Namespace) -> Any:
    z = Zephyr()
    data = z.api("GET", "/projects", params={"maxResults": 50})
    keys = [p.get("key") for p in data.get("values", [])]
    return {"ok": z.project in keys, "proyecto": z.project, "proyectos_visibles": keys}


def cmd_catalogos(a: argparse.Namespace) -> Any:
    z = Zephyr()
    out = {}
    for kind in ("priorities", "statuses:TEST_CASE", "statuses:TEST_EXECUTION", "statuses:TEST_CYCLE", "environments"):
        try:
            out[kind] = {str(k): v for k, v in z.catalog(kind).items()}
        except Exception as exc:  # un catálogo sin permiso no debe tumbar los demás
            out[kind] = {"error": str(exc)[:200]}
    return out


def cmd_folders(a: argparse.Namespace) -> Any:
    items = Zephyr().folders(a.type)
    if a.producto:
        raiz = _norm_path(producto_conf(a.producto)[1].get("carpeta_zephyr") or "/")
        items = [f for f in items if _norm_path(f["ruta"]).startswith(raiz)]
    if a.contains:
        items = [f for f in items if a.contains.lower() in f["ruta"].lower()]
    return sorted(items, key=lambda f: f["ruta"])


def cmd_ensure_folder(a: argparse.Namespace) -> Any:
    z = Zephyr()
    ruta = carpeta_de(a.producto, a.path)
    existing = {_norm_path(f["ruta"]): f["id"] for f in z.folders(a.type)}
    parts = [p for p in ruta.strip("/").split("/") if p.strip()]
    current, parent_id, created = "", None, []
    for part in parts:
        current += "/" + part.strip()
        if _norm_path(current) in existing:
            parent_id = existing[_norm_path(current)]
            continue
        body = {"name": part.strip(), "projectKey": z.project, "folderType": a.type, "parentId": parent_id}
        res = write_op(SISTEMA, "create-folder", {"ruta": current, **body},
                       lambda b=body: z.api("POST", "/folders", json=b), force_dry=a.dry_run)
        created.append(current)
        parent_id = (res.get("resultado") or {}).get("id")  # None en dry-run
        if parent_id is None:
            break  # en dry-run no se pueden crear subcarpetas sin el id del padre
    return {"ok": True, "ruta": ruta, "id": existing.get(_norm_path(ruta)) or parent_id, "creadas": created}


def cmd_tcs_by_issue(a: argparse.Namespace) -> Any:
    z = Zephyr()
    links = z.api("GET", f"/issuelinks/{a.key}/testcases")
    out = []
    for link in links if isinstance(links, list) else links.get("values", []):
        out.append(_simplify_tc(z, z.api("GET", f"/testcases/{link['key']}")))
    return {"issue": a.key, "total": len(out), "test_cases": out}


def cmd_get_tc(a: argparse.Namespace) -> Any:
    z = Zephyr()
    tc = _simplify_tc(z, z.api("GET", f"/testcases/{a.key}"))
    steps = z.api("GET", f"/testcases/{a.key}/teststeps", params={"maxResults": 100})
    tc["pasos"] = [
        {"descripcion": (s.get("inline") or {}).get("description"),
         "datos": (s.get("inline") or {}).get("testData"),
         "resultado_esperado": (s.get("inline") or {}).get("expectedResult")}
        for s in steps.get("values", [])
    ]
    return tc


def cmd_create_tc(a: argparse.Namespace) -> Any:
    """JSON: objeto o lista de {nombre, objetivo, precondicion, prioridad, etiquetas[], producto, carpeta,
    hu_key, hu_id, pasos:[{descripcion, datos, resultado_esperado}]}
    - carpeta: subcarpeta dentro de la raíz del producto (p. ej. "Consola de horarios") o ruta absoluta.
    - hu_id: id numérico de la HU en Jira (getJiraIssue → id). Sin él, el TC se crea pero queda sin vincular."""
    specs = load_json(a.from_file)
    specs = specs if isinstance(specs, list) else [specs]
    max_tcs = env_int("QA_MAX_TCS_PER_HU", 15)
    if len(specs) > max_tcs:
        fail(f"{len(specs)} TCs supera QA_MAX_TCS_PER_HU={max_tcs}. Consolida casos.")
    z = Zephyr()
    dry = a.dry_run or _dry()
    results = []
    for spec in specs:
        for req in ("nombre", "pasos"):
            if not spec.get(req):
                fail(f"Falta '{req}' en un TC de {a.from_file}")
        try:
            carpeta = carpeta_de(spec.get("producto"), spec.get("carpeta"))
        except ValueError as exc:
            fail(str(exc))
        folder = z.folder_id(carpeta)
        if folder is None and not dry:
            fail(f"No existe la carpeta '{carpeta}' en Zephyr. Créala antes con "
                 f"`python -m tools.zephyr_tool ensure-folder --producto \"{spec.get('producto', '')}\" --path \"{spec.get('carpeta', '')}\"`.")
        body: dict[str, Any] = {
            "projectKey": z.project,
            "name": spec["nombre"][:255],
            "objective": spec.get("objetivo"),
            "precondition": spec.get("precondicion"),
            "priorityName": _prioridad(z, spec.get("prioridad")),
            "statusName": spec.get("estado", cfg("zephyr", "estado_tc_nuevo", default="Draft")),
            "labels": spec.get("etiquetas", []),
        }
        if folder:
            body["folderId"] = folder
        steps = {"mode": "OVERWRITE", "items": [
            {"inline": {"description": p.get("descripcion"), "testData": p.get("datos"),
                        "expectedResult": p.get("resultado_esperado")}} for p in spec["pasos"]]}
        hu, hu_id = spec.get("hu_key"), spec.get("hu_id")

        def do(body: dict = body, steps: dict = steps, hu_id: Any = hu_id) -> Any:
            created = z.api("POST", "/testcases", json=body)
            key = created["key"]
            z.api("POST", f"/testcases/{key}/teststeps", json=steps)
            if hu_id:
                z.api("POST", f"/testcases/{key}/links/issues", json={"issueId": int(hu_id)})
            return {"key": key, "id": created.get("id"), "vinculado": bool(hu_id)}

        res = write_op(SISTEMA, "create-tc", {**body, "pasos": len(spec["pasos"]), "hu_key": hu, "hu_id": hu_id,
                                              "carpeta": carpeta, "carpeta_encontrada": folder is not None},
                       do, force_dry=a.dry_run)
        if hu and not hu_id:
            res["advertencia"] = (f"Sin hu_id: el TC no quedó vinculado a {hu}. Obtén el id con getJiraIssue y usa "
                                  f"`python -m tools.zephyr_tool link-issue <TC> --issue-id <id>`.")
        results.append(res)
    return {"ok": True, "total": len(results), "resultados": results}


def cmd_link_issue(a: argparse.Namespace) -> Any:
    z = Zephyr()
    body = {"issueId": int(a.issue_id)}
    return write_op(SISTEMA, "link-issue", {"tc": a.key, **body},
                    lambda: z.api("POST", f"/testcases/{a.key}/links/issues", json=body), force_dry=a.dry_run)


def cmd_set_labels(a: argparse.Namespace) -> Any:
    z = Zephyr()
    tc = z.api("GET", f"/testcases/{a.key}")
    labels = [l for l in tc.get("labels", []) if l not in (a.remove or [])]
    labels += [l for l in (a.add or []) if l not in labels]
    tc["labels"] = labels
    return write_op(SISTEMA, "set-labels", {"key": a.key, "labels": labels},
                    lambda: z.api("PUT", f"/testcases/{a.key}", json=tc), force_dry=a.dry_run)


def cmd_cycles(a: argparse.Namespace) -> Any:
    z = Zephyr()
    items = z.paginate("/testcycles", {"projectKey": z.project})
    out = [{"key": c.get("key"), "nombre": c.get("name"),
            "estado": z.name_of("statuses:TEST_CYCLE", c.get("status"))} for c in items]
    if a.contains:
        out = [c for c in out if a.contains.lower() in (c["nombre"] or "").lower()]
    return out


def cmd_cycle_name(a: argparse.Namespace) -> Any:
    return {"nombre": nombre_ciclo(a.tipo, a.producto, a.entorno, a.plataforma)}


def cmd_ensure_cycle(a: argparse.Namespace) -> Any:
    """Busca el ciclo por nombre exacto y lo reutiliza; si no existe, lo crea (dry-run respetado)."""
    z = Zephyr()
    try:
        name = a.name or nombre_ciclo(a.tipo, a.producto, a.entorno, a.plataforma)
    except ValueError as exc:
        fail(str(exc))
    for c in z.paginate("/testcycles", {"projectKey": z.project}):
        if (c.get("name") or "").strip().lower() == name.strip().lower():
            return {"ok": True, "existe": True, "key": c["key"], "nombre": c["name"]}
    body: dict[str, Any] = {"projectKey": z.project, "name": name}
    if a.descripcion:
        body["description"] = a.descripcion
    res = write_op(SISTEMA, "create-cycle", body, lambda: z.api("POST", "/testcycles", json=body), force_dry=a.dry_run)
    res.update({"existe": False, "nombre": name, "key": (res.get("resultado") or {}).get("key")})
    return res


def _execution_body(z: Zephyr, tc: str, cycle: str, status: str, comment: str | None,
                    env_name: str | None, duration_ms: int | None) -> tuple[dict, str | None]:
    body: dict[str, Any] = {
        "projectKey": z.project, "testCaseKey": tc, "testCycleKey": cycle, "statusName": status,
        "actualEndDate": datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z"),
    }
    nota = None
    valid_env = _environment_ok(z, env_name)
    if valid_env:
        body["environmentName"] = valid_env
    elif env_name:
        nota = f"Entorno '{env_name}' no existe en Zephyr: se registró en el comentario."
        comment = f"[Entorno: {env_name}] " + (comment or "")
    if comment:
        body["comment"] = comment[:4000]
    if duration_ms is not None:
        body["executionTime"] = int(duration_ms)
    return body, nota


PASO_RE = re.compile(r"^\s*(\d+)\s*[.)-]")


def _pasos_desde_runner(pasos: list[dict] | None, total: int | None, url: str | None = None) -> list[dict]:
    """Convierte los test.step numerados del runner ("3. ...") en resultados por paso de Zephyr.
    Los pasos que el script no alcanzó quedan como Not Executed."""
    if not pasos:
        return []
    por_num: dict[int, dict] = {}
    for s in pasos:
        m = PASO_RE.match(s.get("titulo") or "")
        if m:
            por_num[int(m.group(1))] = s
    if not por_num:
        return []
    n = max(total or 0, max(por_num))
    out = []
    for i in range(1, n + 1):
        s = por_num.get(i)
        if not s:
            out.append({"statusName": "Not Executed", "actualResult": "No ejecutado por la automatización."})
            continue
        estado = "Pass" if s.get("estado") == "Pass" else "Fail"
        texto = "OK" if estado == "Pass" else (s.get("error") or "Falló")
        capturas = [Path(e).name for e in s.get("evidencias", []) or []]
        if capturas:
            texto += "\nEvidencia: " + ", ".join(capturas)
            if url:
                texto += f' (<a href="{url}">PDF paso a paso</a>)'
        out.append({"statusName": estado, "actualResult": texto[:2000]})
    return out


def _pasos_desde_archivo(path: str) -> list[dict]:
    """Archivo JSON: lista [{"estado": "Pass|Fail|Blocked|Not Executed", "resultado": "texto"}] en orden de pasos."""
    data = load_json(path)
    data = data.get("pasos", data) if isinstance(data, dict) else data
    out = []
    for s in data:
        out.append({"statusName": s.get("estado") or s.get("statusName") or "Not Executed",
                    "actualResult": str(s.get("resultado") or s.get("actualResult") or "")[:2000]})
    return out


def _validar_estados(z: Zephyr, pasos: list[dict]) -> None:
    validos = set(z.catalog("statuses:TEST_EXECUTION").values()) if hasattr(z, "catalog") else set()
    malos = sorted({s["statusName"] for s in pasos} - validos) if validos else []
    if malos:
        raise ValueError(f"Estados de paso no válidos en Zephyr: {malos}. Válidos: {sorted(validos)}")


def _total_pasos(z: Zephyr, tc: str) -> int | None:
    try:
        data = z.api("GET", f"/testcases/{tc}/teststeps", params={"maxResults": 100})
        return len(data.get("values", [])) if isinstance(data, dict) else None
    except Exception:  # noqa: BLE001 - si no se puede leer, se usan solo los pasos del runner
        return None


def cmd_set_steps(a: argparse.Namespace) -> Any:
    """Actualiza el resultado de cada paso de una ejecución existente (PUT /testexecutions/{id}/teststeps)."""
    z = Zephyr()
    pasos = _pasos_desde_archivo(a.from_file)
    _validar_estados(z, pasos)
    body = {"steps": pasos}
    return write_op(SISTEMA, "set-steps", {"ejecucion": a.execution, **body},
                    lambda: z.api("PUT", f"/testexecutions/{a.execution}/teststeps", json=body) or {"actualizados": len(pasos)},
                    force_dry=a.dry_run)


def cmd_create_execution(a: argparse.Namespace) -> Any:
    z = Zephyr()
    comment = a.comment
    if a.comment_file:
        comment = Path(a.comment_file).read_text(encoding="utf-8").strip()
    body, nota = _execution_body(z, a.tc, a.cycle, a.status, comment, a.environment, a.duration_ms)
    if a.steps_file:
        pasos = _pasos_desde_archivo(a.steps_file)
        _validar_estados(z, pasos)
        body["testScriptResults"] = pasos
    res = write_op(SISTEMA, "create-execution", body, lambda: z.api("POST", "/testexecutions", json=body),
                   force_dry=a.dry_run)
    if nota:
        res["nota"] = nota
    return res


def cmd_executions_from_results(a: argparse.Namespace) -> Any:
    """Registra en Zephyr las ejecuciones de un JSON de runner_tool (campo 'resultados')."""
    data = load_json(a.results)
    z = Zephyr()
    mapping = cfg("zephyr", "estados_ejecucion", default={})
    to_status = {"Pass": mapping.get("pass", "Pass"), "Fail": mapping.get("fail", "Fail"),
                 "Blocked": mapping.get("blocked", "Blocked"), "Not Executed": mapping.get("no_ejecutado", "Not Executed"),
                 "MissingTestData": mapping.get("sin_datos", "MissingTestData"),
                 "NotImplemented": mapping.get("no_implementado", "NotImplemented")}
    out, notas = [], set()
    for r in data.get("resultados", []):
        if not r.get("tc_key"):
            continue
        comment = f"run_id={data.get('run_id')} entorno={data.get('entorno')}"
        if r.get("error"):
            comment += f"\n{r['error'][:1500]}"
        ev = r.get("evidencia_pasos") or {}
        url = (ev.get("drive") or {}).get("url")
        pdf = ev.get("pdf")
        if url:
            comment += f'\nEvidencia paso a paso (PDF): <a href="{url}">{Path(pdf).name if pdf else url}</a>'
        elif pdf:
            comment += f"\nEvidencia paso a paso: {Path(pdf).name} (adjunto de la ejecución)"
        elif r.get("evidencias"):
            comment += "\nEvidencias: " + ", ".join(Path(e).name for e in r["evidencias"][:10])
        body, nota = _execution_body(z, r["tc_key"], a.cycle, to_status.get(r.get("estado"), r.get("estado")),
                                     comment, a.environment, int((r.get("duracion_s") or 0) * 1000))
        pasos = _pasos_desde_runner(r.get("pasos"), _total_pasos(z, r["tc_key"]) if r.get("pasos") else None, url)
        if pasos:
            body["testScriptResults"] = pasos
        if nota:
            notas.add(nota)
        res = write_op(SISTEMA, "create-execution", body,
                       lambda b=body: z.api("POST", "/testexecutions", json=b), force_dry=a.dry_run)
        out.append({"tc_key": r["tc_key"], "estado": body["statusName"], "dry_run": res["dry_run"],
                    "ejecucion": (res.get("resultado") or {}).get("key")})
    return {"ok": True, "ciclo": a.cycle, "registradas": out, "notas": sorted(notas)}


def cmd_executions(a: argparse.Namespace) -> Any:
    z = Zephyr()
    params: dict[str, Any] = {"projectKey": z.project}
    if a.cycle:
        params["testCycle"] = a.cycle
    if a.tc:
        params["testCase"] = a.tc
    items = z.paginate("/testexecutions", params, limit=a.limit)

    def tc_of(e: dict) -> str | None:
        m = re.search(r"/testcases/([^/]+)", (e.get("testCase") or {}).get("self", ""))
        return m.group(1) if m else None

    return [{"key": e.get("key"), "tc": tc_of(e),
             "estado": z.name_of("statuses:TEST_EXECUTION", e.get("testExecutionStatus")),
             "fin": e.get("actualEndDate"), "comentario": e.get("comment")} for e in items]


def _dry() -> bool:
    from tools.common.config import dry_run
    return dry_run()


# --------------------------------------------------------------------- parser
def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(prog="tools.zephyr_tool", description=__doc__,
                                formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--out", help="Escribe el JSON completo en este archivo (UTF-8) y muestra solo un resumen")
    sub = p.add_subparsers(dest="cmd", required=True)

    def add(name: str, fn: Any, write: bool = False) -> argparse.ArgumentParser:
        sp = sub.add_parser(name)
        sp.set_defaults(fn=fn)
        if write:
            sp.add_argument("--dry-run", action="store_true", help="Forzar simulación")
        return sp

    types = ["TEST_CASE", "TEST_CYCLE", "TEST_PLAN"]
    add("ping", cmd_ping)
    add("catalogos", cmd_catalogos)
    sp = add("folders", cmd_folders); sp.add_argument("--type", default="TEST_CASE", choices=types)
    sp.add_argument("--contains"); sp.add_argument("--producto")
    sp = add("ensure-folder", cmd_ensure_folder, True); sp.add_argument("--path", required=True)
    sp.add_argument("--producto"); sp.add_argument("--type", default="TEST_CASE", choices=types)
    sp = add("tcs-by-issue", cmd_tcs_by_issue); sp.add_argument("key")
    sp = add("get-tc", cmd_get_tc); sp.add_argument("key")
    sp = add("create-tc", cmd_create_tc, True); sp.add_argument("--from-file", required=True)
    sp = add("link-issue", cmd_link_issue, True); sp.add_argument("key"); sp.add_argument("--issue-id", required=True)
    sp = add("set-labels", cmd_set_labels, True); sp.add_argument("key"); sp.add_argument("--add", action="append")
    sp.add_argument("--remove", action="append")
    sp = add("cycles", cmd_cycles); sp.add_argument("--contains")
    sp = add("cycle-name", cmd_cycle_name); sp.add_argument("--tipo", default="hu", choices=["hu", *TIPOS_AUTO])
    sp.add_argument("--producto", required=True); sp.add_argument("--entorno", required=True); sp.add_argument("--plataforma")
    sp = add("ensure-cycle", cmd_ensure_cycle, True); sp.add_argument("--tipo", default="hu", choices=["hu", *TIPOS_AUTO])
    sp.add_argument("--producto"); sp.add_argument("--entorno", default=env("QA_DEFAULT_ENV") or "DEV")
    sp.add_argument("--plataforma"); sp.add_argument("--name"); sp.add_argument("--descripcion")
    sp = add("create-execution", cmd_create_execution, True)
    sp.add_argument("--tc", required=True); sp.add_argument("--cycle", required=True); sp.add_argument("--status", required=True)
    sp.add_argument("--comment"); sp.add_argument("--comment-file", help="Texto del comentario en un archivo UTF-8")
    sp.add_argument("--steps-file", help='JSON [{"estado": "Pass", "resultado": "..."}] en orden de pasos')
    sp.add_argument("--environment"); sp.add_argument("--duration-ms", type=int)
    sp = add("set-steps", cmd_set_steps, True); sp.add_argument("execution", help="id o key de la ejecución (TL-E…)")
    sp.add_argument("--from-file", required=True)
    sp = add("executions-from-results", cmd_executions_from_results, True); sp.add_argument("--results", required=True)
    sp.add_argument("--cycle", required=True); sp.add_argument("--environment")
    sp = add("executions", cmd_executions); sp.add_argument("--cycle"); sp.add_argument("--tc")
    sp.add_argument("--limit", type=int, default=200)
    return p


def _with_out(args: argparse.Namespace) -> Any:
    try:
        result = args.fn(args)
    except ValueError as exc:  # producto desconocido, etc.
        fail(str(exc))
        return None
    if not args.out:
        return result
    path = Path(args.out)
    if not path.is_absolute():
        path = ROOT / path
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(result, ensure_ascii=False, indent=2, default=str), encoding="utf-8")
    total = len(result) if isinstance(result, list) else None
    emit({"ok": True, "archivo": str(path), "registros": total})
    return None


def main() -> None:
    args = build_parser().parse_args()
    if args.cmd == "ensure-cycle" and not (args.producto or args.name):
        fail("Indica --producto (con --entorno y --tipo) o --name")
    run(lambda: _with_out(args))


if __name__ == "__main__":
    main()
