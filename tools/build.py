# -*- coding: utf-8 -*-
"""Build de release do Hospicio Sao Judas.

Passos:
1. bump de versao patch nos manifestos ou usa a atual (--no-bump)
2. tsc --noEmit + vitest (testes)
3. vite build (dist/)
4. valida assets_map.json (hashes) e copia SOMENTE os assets do mapa
5. gera o ZIP HTML5 opcional e empacota o Windows em release/

Uso:
  python tools/build.py            # build com bump de patch
  python tools/build.py --no-bump  # build sem bump
  python tools/build.py --zip      # tambem gera ZIP do dir empacotado
  python tools/build.py --zip --itch  # inclui HTML5 com GLBs otimizados
"""
import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import time
import zipfile
from pathlib import Path

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
from etc.tools.build_itch import load_and_validate_asset_map, package_itch, sha256

DIST = os.path.join(ROOT, "dist")
RELEASE = os.path.join(ROOT, "release")
PKG = os.path.join(ROOT, "package.json")


def log(msg):
    print(f"[{time.strftime('%H:%M:%S')}] {msg}", flush=True)


def run(cmd, env=None):
    log("$ " + cmd)
    start = time.perf_counter()
    r = subprocess.run(cmd, cwd=ROOT, shell=True, env=env)
    log(f"tempo de {cmd}: {time.perf_counter() - start:.1f}s")
    if r.returncode != 0:
        raise RuntimeError(f"falhou: {cmd}")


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
    lock_path = Path(ROOT, "package-lock.json")
    if lock_path.exists():
        lock = json.loads(lock_path.read_text(encoding="utf-8"))
        lock["version"] = lock["packages"][""]["version"] = pkg["version"]
        lock_path.write_text(json.dumps(lock, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    log(f"versao: {v} -> {pkg['version']}")
    return pkg["version"]


def read_version():
    with open(PKG, encoding="utf-8") as f:
        return json.load(f).get("version", "0.0.0")


def cached_electron():
    """Evita o rename com EPERM na extração do builder no Windows."""
    if sys.platform != "win32" or not os.environ.get("LOCALAPPDATA"):
        return ""
    electron = Path(ROOT, "node_modules", "electron")
    checksums = electron / "checksums.json"
    if not checksums.is_file():
        return ""
    version = json.loads((electron / "package.json").read_text(encoding="utf-8"))["version"]
    arch = subprocess.check_output(["node", "-p", "process.arch"], text=True).strip()
    name = f"electron-v{version}-win32-{arch}.zip"
    expected = json.loads(checksums.read_text(encoding="utf-8")).get(name)
    cache = Path(os.environ["LOCALAPPDATA"], "electron", "Cache")
    for archive in cache.glob(f"*/{name}"):
        if sha256(archive) != expected:
            continue
        # Nunca copiar o dist usado em desenvolvimento, que pode conter logs.
        dest = Path(RELEASE, "stage", "electron")
        with zipfile.ZipFile(archive) as package:
            for entry in package.namelist():
                if entry not in ("version", "resources/default_app.asar"):
                    package.extract(entry, dest)
        return " --config.electronDist=release/stage/electron"
    return ""  # Sem cache compatível, o builder baixa a versão correta.


def zip_windows(version):
    folder = Path(RELEASE, "win-unpacked")
    output = Path(RELEASE, f"Hospicio-Sao-Judas-{version}-windows.zip")
    with zipfile.ZipFile(output, "w", zipfile.ZIP_DEFLATED, compresslevel=1) as archive:
        for path in sorted(folder.rglob("*")):
            if path.is_file():
                archive.write(path, path.relative_to(folder).as_posix())
    log(f"ZIP Windows: {output.name} ({output.stat().st_size / 2**20:.1f} MiB)")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--no-bump", action="store_true")
    ap.add_argument("--zip", action="store_true")
    ap.add_argument("--itch", action="store_true", help="Gera também o ZIP HTML5 com GLBs otimizados")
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
    asset_files = load_and_validate_asset_map()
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

    # Reutilizar o mesmo dist validado. Uma falha nos GLBs deve aparecer
    # antes de gastar tempo compactando o executável.
    if args.itch:
        package_itch(version, asset_files, require_optimized=True)

    # 4) electron-builder (portable + dir)
    log("=== electron-builder ===")
    os.makedirs(RELEASE, exist_ok=True)
    env = os.environ.copy()
    # Nível 9 do 7-Zip custa caro para GLBs com PNG e áudio já comprimido.
    env.setdefault("ELECTRON_BUILDER_COMPRESSION_LEVEL", "3")
    run("npx electron-builder --win portable dir" + cached_electron(), env=env)
    if args.zip:
        zip_windows(version)

    dt = time.time() - t0
    log(f"=== CONCLUIDO em {dt:.0f}s — versao {version} ===")
    log(f"saida: {RELEASE}")


if __name__ == "__main__":
    try:
        main()
    except Exception as e:
        log(f"ERRO: {e}")
        sys.exit(1)
