# -*- coding: utf-8 -*-
"""Wrapper: roda generate_assets em thread daemon para o processo NUNCA
bloquear/pendurar (se o ComfyUI travar, matamos o wrapper e o job morre junto).
Uso: python tools/run_lote.py [--only categoria]
"""
import os
import subprocess
import sys
import threading

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))  # hospicio-horror/
LOGS = os.path.join(ROOT, "logs")
os.makedirs(LOGS, exist_ok=True)


def main():
    args = sys.argv[1:]
    log_path = os.path.join(LOGS, "lote.log")
    logf = open(log_path, "a", encoding="utf-8")

    def target():
        cmd = [sys.executable, os.path.join(ROOT, "etc", "skills", "tools", "generate_assets.py")] + args
        p = subprocess.run(cmd, cwd=ROOT, stdout=logf, stderr=subprocess.STDOUT)
        logf.write(f"=== generate_assets terminou code={p.returncode} ===\n")
        logf.flush()

    t = threading.Thread(target=target, daemon=True)
    t.start()
    t.join()  # daemon: se o processo pai for morto, a thread morre tambem


if __name__ == "__main__":
    main()