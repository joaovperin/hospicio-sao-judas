# -*- coding: utf-8 -*-
"""Espera o job do corpo (decimado) e substitui assets/models/covered_body.glb."""
import os
import shutil
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import comfy_client as c  # noqa: E402

PID = "1894a6d2-4ff1-40a9-8141-da8741703d35"
DEST = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "assets", "models", "covered_body.glb")

hist = c.wait_prompt(PID, timeout_s=2400, quiet_log_s=120)
if hist is None:
    print("TIMEOUT — nao substituido")
    sys.exit(1)
paths = c.download_output(hist)
glbs = [p for p in paths if p.lower().endswith(".glb") and "preview" not in os.path.basename(p).lower()]
if not glbs:
    print("sem glb no history")
    sys.exit(1)
src = max(glbs, key=os.path.getmtime)
shutil.copyfile(src, DEST)
print(f"OK: {DEST} ({os.path.getsize(DEST)} bytes)")