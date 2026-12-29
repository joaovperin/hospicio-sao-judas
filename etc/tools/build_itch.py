# -*- coding: utf-8 -*-
"""Build a self-contained HTML5 ZIP for itch.io from Vite + official assets.

Usage:
  python etc/tools/build_itch.py
  python etc/tools/build_itch.py --require-optimized
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import shutil
import subprocess
import sys
import zipfile
from pathlib import Path
from pathlib import PurePosixPath

ROOT = Path(__file__).resolve().parents[2]
DIST = ROOT / "dist"
ASSET_MAP = ROOT / "assets_map.json"
MANIFEST = ROOT / "assets" / "manifest.json"
OPTIMIZED_ROOT = ROOT / "build" / "optimized-glb"
OUTPUT_ROOT = ROOT / "release" / "itch"


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def run_build() -> None:
    command = "npm.cmd run build" if os.name == "nt" else "npm run build"
    result = subprocess.run(command, cwd=ROOT, shell=True, check=False)
    if result.returncode:
        raise RuntimeError(f"npm run build terminou com codigo {result.returncode}")
    if not (DIST / "index.html").is_file():
        raise RuntimeError("Vite nao produziu dist/index.html")


def load_and_validate_asset_map() -> list[str]:
    if not ASSET_MAP.is_file():
        raise RuntimeError("assets_map.json ausente; rode python tools/assets_map.py")
    data = json.loads(ASSET_MAP.read_text(encoding="utf-8"))
    entries = data.get("assets", {})
    if not entries:
        raise RuntimeError("assets_map.json nao contem assets")
    files = []
    for relative, metadata in entries.items():
        relative = relative.replace("\\", "/")
        logical = PurePosixPath(relative)
        if (logical.is_absolute() or ".." in logical.parts or not logical.parts
                or logical.parts[0] != "assets" or ":" in logical.parts[0]):
            raise RuntimeError(f"caminho de asset fora de assets/: {relative}")
        source = ROOT / Path(relative)
        try:
            source.resolve().relative_to(ROOT.resolve())
        except ValueError as exc:
            raise RuntimeError(f"asset sai da raiz do projeto: {relative}") from exc
        if not source.is_file():
            raise RuntimeError(f"asset oficial ausente: {relative}")
        if sha256(source) != metadata.get("sha256"):
            raise RuntimeError(f"hash do asset diverge em {relative}; atualize assets_map.json")
        files.append(relative.replace("\\", "/"))
    return files


def copy_static_assets(files: list[str], require_optimized: bool) -> tuple[list[str], list[str]]:
    original_manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))
    selected_optimized: list[str] = []
    missing_optimized: list[str] = []
    report_path = OPTIMIZED_ROOT / "optimization-report.json"
    report = json.loads(report_path.read_text(encoding="utf-8")) if report_path.is_file() else {"models": []}
    report_by_source = {item.get("source"): item for item in report.get("models", [])}

    for relative in files:
        source = ROOT / relative
        destination = OUTPUT_ROOT / relative
        destination.parent.mkdir(parents=True, exist_ok=True)
        optimized = OPTIMIZED_ROOT / relative
        if relative.startswith("assets/models/"):
            entry = report_by_source.get(relative)
            usable = (
                optimized.is_file()
                and entry
                and entry.get("source_sha256") == sha256(source)
                and entry.get("optimized_sha256") == sha256(optimized)
            )
            if usable:
                shutil.copyfile(optimized, destination)
                selected_optimized.append(relative)
            else:
                missing_optimized.append(relative)
                if require_optimized:
                    continue
                shutil.copyfile(source, destination)
        else:
            shutil.copyfile(source, destination)

    if require_optimized and missing_optimized:
        names = ", ".join(Path(path).name for path in missing_optimized)
        raise RuntimeError("faltam GLBs otimizados atuais para: " + names + ". Rode npm run assets:optimize.")

    # Reflect the chosen file sizes in the staged manifest. The source manifest
    # and assets_map remain untouched; only the itch.io package is rewritten.
    for entry in original_manifest.get("assets", []):
        relative = entry.get("arquivo", "").replace("\\", "/")
        staged = OUTPUT_ROOT / relative
        if staged.is_file():
            entry["tamanho"] = staged.stat().st_size
    staged_manifest = OUTPUT_ROOT / "assets" / "manifest.json"
    staged_manifest.parent.mkdir(parents=True, exist_ok=True)
    staged_manifest.write_text(json.dumps(original_manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return selected_optimized, missing_optimized


def write_zip(version: str) -> Path:
    output = ROOT / "release" / f"Hospicio-Sao-Judas-{version}-itch.zip"
    output.parent.mkdir(parents=True, exist_ok=True)
    if output.exists():
        output.unlink()
    with zipfile.ZipFile(output, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=6) as archive:
        for path in sorted(OUTPUT_ROOT.rglob("*")):
            if path.is_file():
                archive.write(path, path.relative_to(OUTPUT_ROOT).as_posix())
    return output


def package_itch(version: str, files: list[str], require_optimized: bool) -> Path:
    if OUTPUT_ROOT.exists():
        shutil.rmtree(OUTPUT_ROOT)
    OUTPUT_ROOT.mkdir(parents=True)
    shutil.copytree(DIST, OUTPUT_ROOT, dirs_exist_ok=True)
    optimized, missing = copy_static_assets(files, require_optimized)
    if optimized:
        subprocess.run(["node", "tools/lod.mjs", str(OUTPUT_ROOT)], cwd=ROOT, check=True)
    output = write_zip(version)
    print(f"Pasta para inspecao: {OUTPUT_ROOT.relative_to(ROOT)}")
    print(f"ZIP: {output.relative_to(ROOT)} ({output.stat().st_size / 1024 / 1024:.1f} MiB)")
    print(f"Arquivos oficiais copiados: {len(files)}; GLBs otimizados: {len(optimized)}")
    if missing:
        print("GLBs usando originais: " + ", ".join(Path(path).name for path in missing))
    print("index.html esta na raiz do ZIP para o upload HTML5 do itch.io.")
    return output


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--require-optimized", action="store_true", help="Falha se qualquer modelo oficial nao tiver copia otimizada atual.")
    args = parser.parse_args()
    pkg = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))
    print("Gerando build web do Vite...", flush=True)
    run_build()
    package_itch(pkg["version"], load_and_validate_asset_map(), args.require_optimized)
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except (OSError, ValueError, RuntimeError, subprocess.SubprocessError, zipfile.BadZipFile) as exc:
        print(f"ERRO: {exc}", file=sys.stderr)
        sys.exit(1)
