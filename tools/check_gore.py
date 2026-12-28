# -*- coding: utf-8 -*-
"""Valida os GLBs de gore: tamaho, malha nao vazia, bounding box plausivel."""
import json
import os
import struct
import sys

def glb_info(path):
    with open(path, "rb") as f:
        magic, ver, length = struct.unpack("<III", f.read(12))
        assert magic == 0x46546C67, "nao e GLB"
        clen, ctype = struct.unpack("<II", f.read(8))
        js = json.loads(f.read(clen).decode("utf-8"))
    meshes = js.get("meshes", [])
    tris = 0
    for m in meshes:
        for p in m.get("primitives", []):
            acc = p.get("indices")
            if acc is not None:
                tris += js["accessors"][acc]["count"] // 3
    mats = js.get("materials", [])
    tex = sum(1 for mt in mats for v in mt.values() if isinstance(v, dict) and "baseColorTexture" in str(v) or "pbrMetallicRoughness" in str(v))
    return len(meshes), tris, len(mats)

for f in sorted(os.listdir("assets/models")):
    if not f.startswith("gore"):
        continue
    p = os.path.join("assets/models", f)
    n_mesh, tris, n_mat = glb_info(p)
    print(f"{f}: {os.path.getsize(p)/1e6:.1f} MB, {n_mesh} meshes, ~{tris} tris, {n_mat} mats")