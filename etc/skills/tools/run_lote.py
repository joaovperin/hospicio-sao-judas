# -*- coding: utf-8 -*-
"""Start the resumable ComfyUI asset batch in a detached process.

Usage from the repository root:
  python etc/skills/tools/run_lote.py
  python etc/skills/tools/run_lote.py --only models

Progress and errors are appended by generate_assets.py to logs/lote.log and
logs/erros.txt. This launcher returns after the child starts.
"""
from __future__ import annotations

import os
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
LOGS = ROOT / "logs"


def main() -> int:
    LOGS.mkdir(parents=True, exist_ok=True)
    log_path = LOGS / "lote.log"
    script = Path(__file__).with_name("generate_assets.py")
    command = [sys.executable, str(script), *sys.argv[1:]]
    with log_path.open("a", encoding="utf-8", buffering=1) as log_file:
        log_file.write("\n=== launcher iniciado ===\n")
        if os.name == "nt":
            flags = subprocess.DETACHED_PROCESS | subprocess.CREATE_NEW_PROCESS_GROUP
            process = subprocess.Popen(
                command,
                cwd=ROOT,
                stdin=subprocess.DEVNULL,
                stdout=log_file,
                stderr=subprocess.STDOUT,
                creationflags=flags,
                close_fds=True,
            )
        else:
            process = subprocess.Popen(
                command,
                cwd=ROOT,
                stdin=subprocess.DEVNULL,
                stdout=log_file,
                stderr=subprocess.STDOUT,
                start_new_session=True,
            )
        log_file.write(f"generate_assets iniciado: pid={process.pid}\n")
    print(f"Lote iniciado em segundo plano (PID {process.pid}). Log: {log_path}")
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except (OSError, ValueError) as exc:
        print(f"ERRO ao iniciar lote: {exc}", file=sys.stderr)
        raise SystemExit(1)
