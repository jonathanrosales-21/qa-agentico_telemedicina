"""CLI de la máquina de estados (única forma de cambiar el estado de un ticket).

  python -m orchestrator.cli status  <KEY>              estado, siguiente actor y eventos válidos
  python -m orchestrator.cli new-run <KEY>              crea state/runs/<run_id>/ y devuelve el run_id
  python -m orchestrator.cli event   <KEY> <evento> --run <run_id> [--output <json>] [--nota "..."]
  python -m orchestrator.cli list    [--estado ESTADO]
  python -m orchestrator.cli history <KEY>
  python -m orchestrator.cli transitions                tabla de transiciones

<KEY> puede ser un bug registrado: se resuelve a su HU (útil en /qa-retest).
"""
from __future__ import annotations

import argparse
import sys

from orchestrator import state_machine as sm
from tools.common.cli import emit


def main() -> None:
    p = argparse.ArgumentParser(prog="orchestrator.cli", description=__doc__,
                                formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest="cmd", required=True)
    sp = sub.add_parser("status"); sp.add_argument("key")
    sp = sub.add_parser("next"); sp.add_argument("key")
    sp = sub.add_parser("new-run"); sp.add_argument("key")
    sp = sub.add_parser("event"); sp.add_argument("key"); sp.add_argument("evento")
    sp.add_argument("--run"); sp.add_argument("--output"); sp.add_argument("--nota")
    sp = sub.add_parser("list"); sp.add_argument("--estado")
    sp = sub.add_parser("history"); sp.add_argument("key")
    sub.add_parser("transitions")
    a = p.parse_args()

    try:
        if a.cmd in ("status", "next"):
            emit(sm.status(a.key))
        elif a.cmd == "new-run":
            emit(sm.new_run(a.key))
        elif a.cmd == "event":
            emit(sm.apply_event(a.key, a.evento, a.run, a.output, a.nota))
        elif a.cmd == "list":
            emit(sm.list_tickets(a.estado))
        elif a.cmd == "history":
            hu, _ = sm.resolve_key(a.key)
            emit(sm.load(hu)["historial"])
        elif a.cmd == "transitions":
            emit([{"desde": s, "evento": e, "hacia": h, "actor_destino": sm.ACTOR.get(h)}
                  for (s, e), h in sm.TRANSITIONS.items()])
    except sm.TransitionError as exc:
        emit({"ok": False, "rechazado": True, "motivo": str(exc)})
        sys.exit(1)


if __name__ == "__main__":
    main()
