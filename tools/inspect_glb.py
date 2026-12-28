"""Inspeção rápida de GLB: tamanho, triângulos, nós, texturas."""
import json
import struct
import sys

p = sys.argv[1]
with open(p, "rb") as f:
    magic = f.read(4)
    _ver, ln = struct.unpack("<II", f.read(8))
    jl, _jt = struct.unpack("<II", f.read(8))
    j = json.loads(f.read(jl))
tris = 0
for m in j.get("meshes", []):
    for pr in m.get("primitives", []):
        acc = j["accessors"][pr["indices"]]
        tris += acc["count"] // 3
print("file:", p)
print("magic:", magic, "declared_len:", ln)
print("meshes:", len(j.get("meshes", [])), "materials:", len(j.get("materials", [])),
      "images:", len(j.get("images", [])), "nodes:", len(j.get("nodes", [])))
print("triangles ~", tris)
for n in j.get("nodes", [])[:10]:
    print("node:", n.get("name"), "t:", n.get("translation"), "s:", n.get("scale"), "r:", n.get("rotation"))
if j.get("meshes"):
    print("mesh0 name:", j["meshes"][0].get("name"), "prims:", len(j["meshes"][0].get("primitives", [])))
    for pr in j["meshes"][0].get("primitives", [])[:3]:
        pos = j["accessors"][pr["attributes"]["POSITION"]]
        print("  prim POSITION min:", pos.get("min"), "max:", pos.get("max"))