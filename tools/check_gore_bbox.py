# -*- coding: utf-8 -*-
""" bounding box dos gore GLBs (min/max dos vertices) para ver orientacao."""
import json
import os
import struct

def glb_bbox(path):
    with open(path, "rb") as f:
        magic, ver, length = struct.unpack("<III", f.read(12))
        clen, ctype = struct.unpack("<II", f.read(8))
        js = json.loads(f.read(clen).decode("utf-8"))
    accs = js.get("accessors", [])
    mins = [1e9] * 3
    maxs = [-1e9] * 3
    for m in js.get("meshes", []):
        for p in m.get("primitives", []):
            pos = p.get("attributes", {}).get("POSITION")
            if pos is None:
                continue
            a = accs[pos]
            mn, mx = a.get("min"), a.get("max")
            if not mn:
                continue
            for i in range(3):
                mins[i] = min(mins[i], mn[i])
                maxs[i] = max(maxs[i], mx[i])
    size = [maxs[i] - mins[i] for i in range(3)]
    ctr = [(maxs[i] + mins[i]) / 2 for i in range(3)]
    return mins, maxs, size, ctr

for f in sorted(os.listdir("assets/models")):
    if not f.startswith("gore"):
        continue
    p = os.path.join("assets/models", f)
    mins, maxs, size, ctr = glb_bbox(p)
    print(f"{f}: size={size[0]:.2f} x {size[1]:.2f} x {size[2]:.2f}, "
          f"centro=({ctr[0]:.2f},{ctr[1]:.2f},{ctr[2]:.2f}), ymin={mins[1]:.2f}")