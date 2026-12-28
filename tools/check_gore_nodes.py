# -*- coding: utf-8 -*-
"""Imprime os nodes (nomes/types) de um GLB gore para validar orientacao."""
import json
import struct
import sys

def glb_nodes(path):
    with open(path, "rb") as f:
        magic, ver, length = struct.unpack("<III", f.read(12))
        clen, ctype = struct.unpack("<II", f.read(8))
        js = json.loads(f.read(clen).decode("utf-8"))
    for i, n in enumerate(js.get("nodes", [])):
        print(f"node {i}: name={n.get('name')!r} mesh={n.get('mesh')} "
              f"rotation={n.get('rotation')} scale={n.get('scale')} "
              f"translation={n.get('translation')}")
    for i, m in enumerate(js.get("meshes", [])):
        print(f"mesh {i}: name={m.get('name')!r}")

for p in sys.argv[1:]:
    print("==", p)
    glb_nodes(p)