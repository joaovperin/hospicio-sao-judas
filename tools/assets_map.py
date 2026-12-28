# -*- coding: utf-8 -*-
"""assets_map.json: mapa OFICIAL de assets que entram no build/release.

Gerado/validado por tools/build.py. Regras:
- So entra no pacote o que esta aqui.
- Cada entrada tem sha256 para validacao de consistencia.
- Use: python tools/assets_map.py (gera/atualiza o mapa a partir do
  assets/manifest.json) e python tools/assets_map.py --check (valida).
"""
import hashlib
import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MAP_PATH = os.path.join(ROOT, "assets_map.json")
MANIFEST = os.path.join(ROOT, "assets", "manifest.json")

# tudo que NUNCA entra (independente do manifest)
EXCLUDE_DIRS = ("_bkp", "_v2", "backup_v1", "node_modules", "dist", "logs")


def sha256(path: str) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def excluded(rel: str) -> bool:
    parts = rel.replace("\\", "/").split("/")
    return any(p in EXCLUDE_DIRS for p in parts)


def generate() -> dict:
    with open(MANIFEST, encoding="utf-8") as f:
        manifest = json.load(f)
    assets = {}
    for a in manifest.get("assets", []):
        if a.get("status") != "ok":
            continue
        rel = a["arquivo"].replace("\\", "/")
        if excluded(rel):
            continue
        full = os.path.join(ROOT, rel)
        if not os.path.isfile(full):
            print(f"AVISO: asset do manifest nao existe em disco: {rel}")
            continue
        assets[rel] = {
            "id": a["id"],
            "tipo": a["tipo"],
            "bytes": os.path.getsize(full),
            "sha256": sha256(full),
        }
    # o proprio manifest.json e necessario em runtime (o jogo le os caminhos
    # dos assets a partir dele). Inclui automaticamente se existir.
    if os.path.isfile(MANIFEST):
        rel = "assets/manifest.json"
        assets[rel] = {
            "id": "_manifest",
            "tipo": "meta",
            "bytes": os.path.getsize(MANIFEST),
            "sha256": sha256(MANIFEST),
        }
    return {
        "_gerado_por": "tools/assets_map.py",
        "_regra": "so arquivos listados aqui entram no build; hash valida consistencia",
        "assets": assets,
    }


def check(m: dict) -> bool:
    ok = True
    for rel, info in m["assets"].items():
        full = os.path.join(ROOT, rel)
        if not os.path.isfile(full):
            print(f"FALTANDO: {rel}")
            ok = False
            continue
        h = sha256(full)
        if h != info["sha256"]:
            print(f"HASH DIVERGE: {rel} (esperado {info['sha256'][:12]}..., atual {h[:12]}...)")
            ok = False
    if ok:
        print(f"OK: {len(m['assets'])} assets validos (hashes conferem)")
    return ok


def main():
    if "--check" in sys.argv:
        if not os.path.isfile(MAP_PATH):
            print("assets_map.json nao existe. Rode sem --check para gerar.")
            sys.exit(1)
        with open(MAP_PATH, encoding="utf-8") as f:
            m = json.load(f)
        sys.exit(0 if check(m) else 1)
    m = generate()
    with open(MAP_PATH, "w", encoding="utf-8") as f:
        json.dump(m, f, indent=2, ensure_ascii=False)
    print(f"assets_map.json gerado: {len(m['assets'])} assets")
    # auto-check
    check(m)


if __name__ == "__main__":
    main()