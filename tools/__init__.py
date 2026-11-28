"""Tools CLI del sistema multi-agente QA (Proyecto Telemedicina).

Al importarse verifica las dependencias; si se lanzó con un Python sin ellas
(p. ej. el global) y existe .venv, se re-ejecuta con el intérprete del venv.
"""
from __future__ import annotations

import os
import subprocess
import sys
from pathlib import Path


def _ensure_deps() -> None:
    try:
        import dotenv  # noqa: F401
        import jsonschema  # noqa: F401
        import requests  # noqa: F401
        import yaml  # noqa: F401
        return
    except ImportError:
        pass
    root = Path(__file__).resolve().parents[1]
    venv_py = root / ".venv" / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
    if venv_py.exists() and not os.environ.get("QA_BOOTSTRAPPED"):
        env = dict(os.environ, QA_BOOTSTRAPPED="1")
        sys.exit(subprocess.call([str(venv_py), *sys.orig_argv[1:]], env=env))
    sys.stderr.write("Faltan dependencias. Ejecuta: pip install -r requirements.txt\n")
    sys.exit(1)


_ensure_deps()
