"""Sesión HTTP con reintentos (solo métodos idempotentes), rate-limit y timeouts."""
from __future__ import annotations

from typing import Any

import requests
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry

DEFAULT_TIMEOUT = 30


class ApiError(RuntimeError):
    def __init__(self, status: int, method: str, url: str, body: str):
        super().__init__(f"{method} {url} -> HTTP {status}: {body[:600]}")
        self.status = status
        self.body = body


def build_session(auth: tuple[str, str] | None = None, headers: dict[str, str] | None = None) -> requests.Session:
    s = requests.Session()
    retry = Retry(
        total=4,
        backoff_factor=1.0,
        status_forcelist=(429, 500, 502, 503, 504),
        respect_retry_after_header=True,
        raise_on_status=False,
    )  # por defecto urllib3 no reintenta POST: evita duplicados
    adapter = HTTPAdapter(max_retries=retry)
    s.mount("https://", adapter)
    s.mount("http://", adapter)
    if auth:
        s.auth = auth
    s.headers.update({"Accept": "application/json"})
    if headers:
        s.headers.update(headers)
    return s


def call(session: requests.Session, method: str, url: str, timeout: int = DEFAULT_TIMEOUT, **kw: Any) -> Any:
    try:
        resp = session.request(method, url, timeout=timeout, **kw)
    except requests.exceptions.ProxyError as exc:
        raise ApiError(0, method, url, f"Proxy o red bloqueó la conexión (¿host fuera de la lista permitida?): {exc}") from exc
    except requests.exceptions.SSLError as exc:
        raise ApiError(0, method, url, f"Error de certificado SSL: {exc}") from exc
    except requests.exceptions.Timeout as exc:
        raise ApiError(0, method, url, f"Tiempo de espera agotado ({timeout}s)") from exc
    except requests.exceptions.ConnectionError as exc:
        raise ApiError(0, method, url, f"Sin conexión con el servidor: {exc}") from exc
    if resp.status_code >= 400:
        raise ApiError(resp.status_code, method, url, resp.text)
    if not resp.content:
        return {}
    try:
        return resp.json()
    except ValueError:
        return {"raw": resp.text}
