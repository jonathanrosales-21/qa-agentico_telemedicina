"""Huella anti-duplicados de bugs: qa-fp-<hash> sobre TC + firma normalizada del error."""
from __future__ import annotations

import hashlib
import re

from .config import cfg

_PATTERNS = [
    (re.compile(r"https?://\S+"), "<url>"),
    (re.compile(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}", re.I), "<uuid>"),
    (re.compile(r"\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2})?(\.\d+)?Z?", re.I), "<fecha>"),
    (re.compile(r"\b\d{1,2}:\d{2}(:\d{2})?\b"), "<hora>"),
    (re.compile(r"\b\d+(\.\d+)?\s*ms\b"), "<ms>"),
    (re.compile(r"\b\d+\b"), "<n>"),
    (re.compile(r"\s+"), " "),
]


def normalize(error: str) -> str:
    lines = (error or "").strip().splitlines()
    text = lines[0] if lines else ""
    for pattern, repl in _PATTERNS:
        text = pattern.sub(repl, text)
    return text.strip().lower()[:300]


def fingerprint(tc_key: str, error: str, componente: str = "") -> str:
    prefix = cfg("jira", "labels", "prefijo_huella", default="qa-fp-")
    base = f"{tc_key.upper()}|{componente.lower()}|{normalize(error)}"
    return prefix + hashlib.sha1(base.encode("utf-8")).hexdigest()[:12]
