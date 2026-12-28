# -*- coding: utf-8 -*-
"""Build de release do Hospicio Sao Judas.

Passos:
1. bump de versao patch no package.json (--patch) ou usa a atual
2. tsc --noEmit + vitest (testes)
3. vite build (dist/)
4. valida assets_map.json (hashes) e copia SOMENTE os assets do mapa
5. empacota com electron-builder (win portable + dir) em release/

Uso:
  python tools/build.py            # build com bump de patch
  python tools/build.py --no-bump  # build sem bump
  python tools/build.py --zip      # tambem gera ZIP do dir empacotado
"""
import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DIST = os.path.join(ROOT, "dist")
RELEASE = os.path.join(ROOT, "release")
PKG = os.path.join(ROOT, "package.json")
ASSET_MAP = os.path.join(ROOT, "assets_map.json")


def log(msg):
    print(f"[{time.strftime('%H:%M:%S')}] {msg}", flush=True)


def run(cmd, cwd=ROOT):
    log("$ " + " ".join(cmd))
    r = subprocess.run(cmd, cwd=cwd, shell=True)
    if r.returncode != 0:
        raise RuntimeError(f"falhou: {' '.join(cmd)}")


def bump_patch():
    with open(PKG, encoding="utf-8") as f:
        pkg = json.load(f)
    v = pkg.get("version", "1.0.0")
    m = re.match(r"^(\d+)\.(\d+)\.(\d+)$", v)
    if not m:
        raise RuntimeError(f"version invalida: {v}")
    major, minor, patch = int(m.group(1)), int(m.group(2)), int(m.group(3))
    pkg["version"] = f"{major}.{minor}.{patch + 1}"
    with open(PKG, "w", encoding="utf-8") as f:
        json.dump(pkg, f, indent=2, ensure_ascii=False)
        f.write("\n")
    log(f"versao: {v} -> {pkg['version']}")
    return pkg["version"]


def read_version():
    with open(PKG, encoding="utf-8") as f:
        return json.load(f).get("version", "0.0.0")


def validate_assets():
    """Valida hashes do mapa e retorna a lista de arquivos a incluir."""
    if not os.path.isfile(ASSET_MAP):
        raise RuntimeError("assets_map.json ausente. Rode: python tools/assets_map.py")
    with open(ASSET_MAP, encoding="utf-8") as f:
        m = json.load(f)
    import hashlib
    ok = True
    files = []
    for rel, info in m["assets"].items():
        full = os.path.join(ROOT, rel)
        if not os.path.isfile(full):
            log(f"  FALTANDO: {rel}")
            ok = False
            continue
        h = hashlib.sha256()
        with open(full, "rb") as fh:
            for chunk in iter(lambda: fh.read(1 << 20), b""):
                h.update(chunk)
        if h.hexdigest() != info["sha256"]:
            log(f"  HASH DIVERGE: {rel}")
            ok = False
            continue
        files.append(rel)
    if not ok:
        raise RuntimeError("assets_map.json invalido (faltando/hash). Rode: python tools/assets_map.py")
    log(f"assets validados: {len(files)}")
    return files


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--no-bump", action="store_true")
    ap.add_argument("--zip", action="store_true")
    args = ap.parse_args()

    t0 = time.time()
    version = read_version()
    if not args.no_bump:
        version = bump_patch()

    # 1) testes
    log("=== testes ===")
    run("npx tsc --noEmit")
    run("npx vitest run")

    # 2) build web
    log("=== vite build ===")
    run("npx vite build")

    # 3) assets oficiais (somente os do mapa) + stage limpo
    log("=== assets (mapa oficial) ===")
    asset_files = validate_assets()
    log(f"assets a incluir: {len(asset_files)}")
    # monta release/stage com SOMENTE dist/ + assets do mapa (nada de _bkp)
    stage = os.path.join(RELEASE, "stage")
    if os.path.isdir(stage):
        shutil.rmtree(stage)
    shutil.copytree(DIST, os.path.join(stage, "dist"))
    stage_assets = os.path.join(stage, "assets")
    for rel in asset_files:
        src = os.path.join(ROOT, rel)
        dst = os.path.join(stage_assets, os.path.relpath(rel, "assets"))
        os.makedirs(os.path.dirname(dst), exist_ok=True)
        shutil.copyfile(src, dst)
    log(f"stage pronto: dist/ + {len(asset_files)} assets (somente os do mapa)")

    # 4) electron-builder (portable + dir)
    log("=== electron-builder ===")
    os.makedirs(RELEASE, exist_ok=True)
    run("npx electron-builder --win portable --win dir")

    dt = time.time() - t0
    log(f"=== CONCLUIDO em {dt:.0f}s — versao {version} ===")
    log(f"saida: {RELEASE}")


if __name__ == "__main__":
    try:
        main()
    except Exception as e:
        log(f"ERRO: {e}")
        sys.exit(1)