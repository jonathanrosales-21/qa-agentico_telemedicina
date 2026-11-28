"""Jira Cloud (REST v3) — única vía permitida para leer/escribir en Jira.

Uso:  python -m tools.jira_tool <comando> [opciones]
Lecturas: myself, get-issue, search, comments, transitions, statuses, link-types, find-duplicate
Escrituras (respetan QA_DRY_RUN): comment, label, transition, create-bug, link, attach
"""
from __future__ import annotations

import argparse
import os
import re
from typing import Any

from tools.common.cli import fail, load_json, run, write_op
from tools.common.config import cfg, env
from tools.common.http import build_session, call

SISTEMA = "jira"


# --------------------------------------------------------------------- cliente
class Jira:
    def __init__(self) -> None:
        self.base = env("JIRA_BASE_URL", required=True).rstrip("/")
        self.project = env("JIRA_PROJECT_KEY") or cfg("proyecto", "jira_project_key", default="TL")
        self.s = build_session(auth=(env("JIRA_EMAIL", required=True), env("JIRA_API_TOKEN", required=True)))

    def api(self, method: str, path: str, **kw: Any) -> Any:
        return call(self.s, method, f"{self.base}/rest/api/3{path}", **kw)

    def search(self, jql: str, fields: list[str], limit: int = 50) -> list[dict]:
        issues: list[dict] = []
        token: str | None = None
        while len(issues) < limit:
            params: dict[str, Any] = {"jql": jql, "fields": ",".join(fields), "maxResults": min(100, limit - len(issues))}
            if token:
                params["nextPageToken"] = token
            data = self.api("GET", "/search/jql", params=params)
            issues.extend(data.get("issues", []))
            token = data.get("nextPageToken")
            if not token or data.get("isLast", True):
                break
        return issues[:limit]


# --------------------------------------------------------------------- ADF
def adf_to_text(node: Any) -> str:
    if node is None:
        return ""
    if isinstance(node, str):
        return node
    if isinstance(node, list):
        return "".join(adf_to_text(n) for n in node)
    t = node.get("type")
    if t == "text":
        return node.get("text", "")
    if t == "mention":
        return node.get("attrs", {}).get("text", "@usuario")
    if t == "hardBreak":
        return "\n"
    inner = adf_to_text(node.get("content", []))
    if t in ("paragraph", "heading"):
        return inner + "\n"
    if t == "listItem":
        return "- " + inner
    if t in ("bulletList", "orderedList", "table", "tableRow"):
        return inner + "\n"
    if t in ("tableCell", "tableHeader"):
        return inner.strip() + " | "
    return inner


_MENTION = re.compile(r"@\[([^\]]+)\]")


def _inline(text: str) -> list[dict]:
    """Texto con menciones @[accountId] -> nodos ADF inline."""
    out: list[dict] = []
    pos = 0
    for m in _MENTION.finditer(text):
        if m.start() > pos:
            out.append({"type": "text", "text": text[pos:m.start()]})
        out.append({"type": "mention", "attrs": {"id": m.group(1)}})
        pos = m.end()
    if pos < len(text):
        out.append({"type": "text", "text": text[pos:]})
    return out or [{"type": "text", "text": " "}]


def text_to_adf(text: str) -> dict:
    """Markdown mínimo -> ADF: '#'/'##' títulos, '- ' viñetas, línea en blanco = párrafo,
    '@[accountId]' = mención."""
    content: list[dict] = []
    bullets: list[dict] = []

    def flush() -> None:
        if bullets:
            content.append({"type": "bulletList", "content": list(bullets)})
            bullets.clear()

    for raw in text.replace("\r\n", "\n").split("\n"):
        line = raw.rstrip()
        if not line.strip():
            flush()
            continue
        h = re.match(r"^(#{1,3})\s+(.*)", line)
        b = re.match(r"^\s*[-*]\s+(.*)", line)
        if h:
            flush()
            content.append({"type": "heading", "attrs": {"level": len(h.group(1)) + 1}, "content": _inline(h.group(2))})
        elif b:
            bullets.append({"type": "listItem", "content": [{"type": "paragraph", "content": _inline(b.group(1))}]})
        else:
            flush()
            content.append({"type": "paragraph", "content": _inline(line)})
    flush()
    return {"type": "doc", "version": 1, "content": content or [{"type": "paragraph", "content": _inline(" ")}]}


def _read_text(args: argparse.Namespace) -> str:
    if getattr(args, "body_file", None):
        with open(args.body_file, encoding="utf-8") as fh:
            return fh.read()
    if getattr(args, "body", None):
        return args.body
    fail("Indica --body o --body-file")
    return ""


# --------------------------------------------------------------------- simplificación
def simplify_issue(i: dict, comments: int = 10) -> dict:
    f = i.get("fields", {})
    links = []
    for link in f.get("issuelinks", []) or []:
        other = link.get("outwardIssue") or link.get("inwardIssue") or {}
        links.append({
            "tipo": link.get("type", {}).get("name"),
            "direccion": "outward" if "outwardIssue" in link else "inward",
            "key": other.get("key"),
            "estado": other.get("fields", {}).get("status", {}).get("name"),
            "issuetype": other.get("fields", {}).get("issuetype", {}).get("name"),
        })
    com = (f.get("comment") or {}).get("comments", [])[-comments:]
    return {
        "key": i.get("key"),
        "id": i.get("id"),
        "summary": f.get("summary"),
        "issuetype": (f.get("issuetype") or {}).get("name"),
        "status": (f.get("status") or {}).get("name"),
        "priority": (f.get("priority") or {}).get("name"),
        "labels": f.get("labels", []),
        "components": [c.get("name") for c in f.get("components", []) or []],
        "fixVersions": [v.get("name") for v in f.get("fixVersions", []) or []],
        "assignee": (f.get("assignee") or {}).get("displayName"),
        "reporter": (f.get("reporter") or {}).get("displayName"),
        "parent": (f.get("parent") or {}).get("key"),
        "created": f.get("created"),
        "updated": f.get("updated"),
        "description": adf_to_text(f.get("description")).strip(),
        "links": links,
        "attachments": [a.get("filename") for a in f.get("attachment", []) or []],
        "comments": [
            {
                "id": c.get("id"),
                "author": (c.get("author") or {}).get("displayName"),
                "author_account_id": (c.get("author") or {}).get("accountId"),
                "created": c.get("created"),
                "body": adf_to_text(c.get("body")).strip(),
            }
            for c in com
        ],
    }


ISSUE_FIELDS = ["summary", "issuetype", "status", "priority", "labels", "components", "fixVersions",
                "assignee", "reporter", "parent", "created", "updated", "description", "issuelinks",
                "attachment", "comment"]


# --------------------------------------------------------------------- comandos
def cmd_myself(a: argparse.Namespace) -> Any:
    me = Jira().api("GET", "/myself")
    return {"ok": True, "accountId": me.get("accountId"), "displayName": me.get("displayName")}


def cmd_get_issue(a: argparse.Namespace) -> Any:
    data = Jira().api("GET", f"/issue/{a.key}", params={"fields": ",".join(ISSUE_FIELDS)})
    return simplify_issue(data, comments=a.comments)


def cmd_search(a: argparse.Namespace) -> Any:
    fields = a.fields.split(",") if a.fields else ["summary", "status", "issuetype", "priority", "labels", "assignee"]
    issues = Jira().search(a.jql, fields, a.limit)
    return {"total": len(issues), "issues": [simplify_issue(i, comments=0) for i in issues]}


def cmd_comments(a: argparse.Namespace) -> Any:
    data = Jira().api("GET", f"/issue/{a.key}/comment", params={"maxResults": a.limit, "orderBy": "-created"})
    return [{"id": c["id"], "author": c.get("author", {}).get("displayName"),
             "author_account_id": c.get("author", {}).get("accountId"),
             "created": c.get("created"), "body": adf_to_text(c.get("body")).strip()}
            for c in data.get("comments", [])]


def cmd_comment(a: argparse.Namespace) -> Any:
    text = _read_text(a)
    payload = {"key": a.key, "texto": text}
    return write_op(SISTEMA, "comment", payload,
                    lambda: Jira().api("POST", f"/issue/{a.key}/comment", json={"body": text_to_adf(text)}),
                    force_dry=a.dry_run)


def cmd_label(a: argparse.Namespace) -> Any:
    ops = [{"add": x} for x in a.add or []] + [{"remove": x} for x in a.remove or []]
    if not ops:
        fail("Indica --add y/o --remove")
    payload = {"key": a.key, "add": a.add or [], "remove": a.remove or []}
    return write_op(SISTEMA, "label", payload,
                    lambda: Jira().api("PUT", f"/issue/{a.key}", json={"update": {"labels": ops}}),
                    force_dry=a.dry_run)


def cmd_transitions(a: argparse.Namespace) -> Any:
    data = Jira().api("GET", f"/issue/{a.key}/transitions")
    return [{"id": t["id"], "nombre": t["name"], "hacia": t.get("to", {}).get("name")} for t in data.get("transitions", [])]


def cmd_transition(a: argparse.Namespace) -> Any:
    j = Jira()
    data = j.api("GET", f"/issue/{a.key}/transitions")
    wanted = a.name.strip().lower()
    match = next((t for t in data.get("transitions", [])
                  if t["name"].lower() == wanted or t.get("to", {}).get("name", "").lower() == wanted), None)
    if not match:
        disponibles = [t["name"] for t in data.get("transitions", [])]
        fail(f"Transición '{a.name}' no disponible para {a.key}", disponibles=disponibles)
    body: dict[str, Any] = {"transition": {"id": match["id"]}}
    if a.comment:
        body["update"] = {"comment": [{"add": {"body": text_to_adf(a.comment)}}]}
    payload = {"key": a.key, "transicion": match["name"], "hacia": match.get("to", {}).get("name"), "comentario": a.comment}
    return write_op(SISTEMA, "transition", payload, lambda: j.api("POST", f"/issue/{a.key}/transitions", json=body),
                    force_dry=a.dry_run)


def cmd_statuses(a: argparse.Namespace) -> Any:
    j = Jira()
    data = j.api("GET", f"/project/{a.project or j.project}/statuses")
    return [{"issuetype": it.get("name"), "estados": [s.get("name") for s in it.get("statuses", [])]} for it in data]


def cmd_link_types(a: argparse.Namespace) -> Any:
    data = Jira().api("GET", "/issueLinkType")
    return [{"nombre": t["name"], "inward": t.get("inward"), "outward": t.get("outward")} for t in data.get("issueLinkTypes", [])]


def _duplicates(j: Jira, huella: str | None, texto: str | None) -> list[dict]:
    bug_type = cfg("jira", "issue_types", "bug", default="Bug")
    found: dict[str, dict] = {}
    if huella:
        jql = f'project = {j.project} AND issuetype = "{bug_type}" AND labels = "{huella}" ORDER BY created DESC'
        for i in j.search(jql, ["summary", "status", "labels"], 20):
            found[i["key"]] = {**simplify_issue(i, 0), "motivo": "huella"}
    if texto:
        safe = texto.replace('"', " ").replace("\\", " ")[:120]
        jql = (f'project = {j.project} AND issuetype = "{bug_type}" AND statusCategory != Done '
               f'AND text ~ "{safe}" ORDER BY created DESC')
        for i in j.search(jql, ["summary", "status", "labels"], 10):
            found.setdefault(i["key"], {**simplify_issue(i, 0), "motivo": "texto"})
    return [{k: v[k] for k in ("key", "summary", "status", "labels", "motivo")} for v in found.values()]


def cmd_fingerprint(a: argparse.Namespace) -> Any:
    from tools.common.fingerprint import fingerprint, normalize
    return {"huella": fingerprint(a.tc, a.error, a.componente or ""), "firma_normalizada": normalize(a.error)}


def cmd_find_duplicate(a: argparse.Namespace) -> Any:
    if not a.huella and not a.text:
        fail("Indica --huella y/o --text")
    dups = _duplicates(Jira(), a.huella, a.text)
    return {"duplicados": dups, "hay_duplicado": bool(dups)}


def cmd_create_bug(a: argparse.Namespace) -> Any:
    """JSON de entrada: {summary, descripcion, severidad, huella, hu_key, labels?, componentes?,
    pasos?, resultado_esperado?, resultado_actual?, entorno?, tc_key?}"""
    spec = load_json(a.from_file)
    for req in ("summary", "descripcion", "severidad", "huella"):
        if not spec.get(req):
            fail(f"Falta '{req}' en {a.from_file}")
    j = Jira()
    if not a.force:
        dups = [d for d in _duplicates(j, spec["huella"], None)]
        if dups:
            return {"ok": True, "creado": False, "duplicado": dups[0]["key"], "duplicados": dups,
                    "mensaje": "Ya existe un bug con la misma huella; enlázalo en lugar de crear otro."}
    prioridad = cfg("jira", "severidad", spec["severidad"], default="Medium")
    labels = list(dict.fromkeys([cfg("jira", "labels", "generado_por_agente", default="qa-agent"),
                                 spec["huella"], *spec.get("labels", [])]))
    partes = [spec["descripcion"]]
    if spec.get("entorno"):
        partes.append(f"## Entorno\n{spec['entorno']}")
    if spec.get("tc_key"):
        partes.append(f"## Caso de prueba\n{spec['tc_key']}")
    if spec.get("pasos"):
        partes.append("## Pasos para reproducir\n" + "\n".join(f"- {p}" for p in spec["pasos"]))
    if spec.get("resultado_esperado"):
        partes.append(f"## Resultado esperado\n{spec['resultado_esperado']}")
    if spec.get("resultado_actual"):
        partes.append(f"## Resultado actual\n{spec['resultado_actual']}")
    fields: dict[str, Any] = {
        "project": {"key": j.project},
        "issuetype": {"name": cfg("jira", "issue_types", "bug", default="Bug")},
        "summary": spec["summary"][:250],
        "description": text_to_adf("\n\n".join(partes)),
        "priority": {"name": prioridad},
        "labels": labels,
    }
    if spec.get("componentes"):
        fields["components"] = [{"name": c} for c in spec["componentes"]]
    payload = {"summary": fields["summary"], "prioridad": prioridad, "labels": labels, "hu_key": spec.get("hu_key")}

    def do() -> Any:
        created = j.api("POST", "/issue", json={"fields": fields})
        if spec.get("hu_key"):
            j.api("POST", "/issueLink", json={
                "type": {"name": cfg("jira", "link_types", "bug_a_hu", default="Relates")},
                "inwardIssue": {"key": created["key"]}, "outwardIssue": {"key": spec["hu_key"]}})
        return {"key": created["key"], "id": created["id"]}

    res = write_op(SISTEMA, "create-bug", payload, do, force_dry=a.dry_run)
    res["creado"] = True
    return res


def cmd_link(a: argparse.Namespace) -> Any:
    tipo = a.type or cfg("jira", "link_types", "bug_a_hu", default="Relates")
    body = {"type": {"name": tipo}, "inwardIssue": {"key": a.inward}, "outwardIssue": {"key": a.outward}}
    return write_op(SISTEMA, "link", {"tipo": tipo, "inward": a.inward, "outward": a.outward},
                    lambda: Jira().api("POST", "/issueLink", json=body), force_dry=a.dry_run)


def cmd_attach(a: argparse.Namespace) -> Any:
    if not os.path.isfile(a.file):
        fail(f"No existe el archivo {a.file}")

    def do() -> Any:
        j = Jira()
        with open(a.file, "rb") as fh:
            data = j.api("POST", f"/issue/{a.key}/attachments", headers={"X-Atlassian-Token": "no-check"},
                         files={"file": (os.path.basename(a.file), fh)}, timeout=120)
        return [{"id": x.get("id"), "filename": x.get("filename")} for x in data]

    return write_op(SISTEMA, "attach", {"key": a.key, "archivo": os.path.basename(a.file)}, do, force_dry=a.dry_run)


# --------------------------------------------------------------------- parser
def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(prog="tools.jira_tool", description=__doc__,
                                formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest="cmd", required=True)

    def add(name: str, fn: Any, write: bool = False) -> argparse.ArgumentParser:
        sp = sub.add_parser(name)
        sp.set_defaults(fn=fn)
        if write:
            sp.add_argument("--dry-run", action="store_true", help="Forzar simulación")
        return sp

    add("myself", cmd_myself)
    sp = add("get-issue", cmd_get_issue); sp.add_argument("key"); sp.add_argument("--comments", type=int, default=10)
    sp = add("search", cmd_search); sp.add_argument("--jql", required=True); sp.add_argument("--fields"); sp.add_argument("--limit", type=int, default=50)
    sp = add("comments", cmd_comments); sp.add_argument("key"); sp.add_argument("--limit", type=int, default=20)
    sp = add("comment", cmd_comment, True); sp.add_argument("key"); sp.add_argument("--body"); sp.add_argument("--body-file")
    sp = add("label", cmd_label, True); sp.add_argument("key"); sp.add_argument("--add", action="append"); sp.add_argument("--remove", action="append")
    sp = add("transitions", cmd_transitions); sp.add_argument("key")
    sp = add("transition", cmd_transition, True); sp.add_argument("key"); sp.add_argument("--name", required=True); sp.add_argument("--comment")
    sp = add("statuses", cmd_statuses); sp.add_argument("--project")
    add("link-types", cmd_link_types)
    sp = add("fingerprint", cmd_fingerprint); sp.add_argument("--tc", required=True); sp.add_argument("--error", required=True); sp.add_argument("--componente")
    sp = add("find-duplicate", cmd_find_duplicate); sp.add_argument("--huella"); sp.add_argument("--text")
    sp = add("create-bug", cmd_create_bug, True); sp.add_argument("--from-file", required=True); sp.add_argument("--force", action="store_true", help="Crear aunque exista huella")
    sp = add("link", cmd_link, True); sp.add_argument("--inward", required=True, help="p. ej. el bug"); sp.add_argument("--outward", required=True, help="p. ej. la HU"); sp.add_argument("--type")
    sp = add("attach", cmd_attach, True); sp.add_argument("key"); sp.add_argument("--file", required=True)
    return p


def main() -> None:
    args = build_parser().parse_args()
    run(lambda: args.fn(args))


if __name__ == "__main__":
    main()
