# -*- coding: utf-8 -*-
"""Create non-destructive web-ready GLB copies and report measured tradeoffs.

Usage:
  python etc/tools/optimize_glb.py --preset balanced
  python etc/tools/optimize_glb.py --preset conservative --texture-size 1536

Original files in assets/models are never overwritten. Requires Node/npm,
@gltf-transform/cli (fetched at a pinned version by npx), and Pillow for image
resizing inside GLB files.
"""
from __future__ import annotations

import argparse
import hashlib
import io
import json
import math
import os
import shutil
import struct
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DEFAULT_SOURCE = ROOT / "assets" / "models"
DEFAULT_OUTPUT = ROOT / "build" / "optimized-glb" / "assets" / "models"
REPORT = ROOT / "build" / "optimized-glb" / "optimization-report.json"
CLI_VERSION = "4.2.1"
DEFAULT_PRESET = "balanced"

PRESETS = {
    # simplify_ratio means the target vertex ratio passed to glTF Transform.
    "conservative": {"texture_size": 1536, "simplify_ratio": 0.0, "simplify_error": 0.001, "jpeg_quality": 95},
    "balanced": {"texture_size": 1024, "simplify_ratio": 0.60, "simplify_error": 0.005, "jpeg_quality": 92},
    "aggressive": {"texture_size": 512, "simplify_ratio": 0.35, "simplify_error": 0.02, "jpeg_quality": 86},
}


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def parse_glb(path: Path) -> tuple[dict, list[tuple[bytes, bytes]]]:
    data = path.read_bytes()
    if len(data) < 20 or data[:4] != b"glTF":
        raise ValueError(f"arquivo GLB invalido: {path}")
    version, declared = struct.unpack_from("<II", data, 4)
    if version != 2 or declared != len(data):
        raise ValueError(f"cabecalho GLB inesperado: {path}")
    chunks: list[tuple[bytes, bytes]] = []
    offset = 12
    while offset < len(data):
        size, kind = struct.unpack_from("<II", data, offset)
        offset += 8
        payload = data[offset:offset + size]
        if len(payload) != size:
            raise ValueError(f"chunk GLB truncado: {path}")
        chunks.append((struct.pack("<I", kind), payload))
        offset += size
    json_chunks = [payload for kind, payload in chunks if kind == b"JSON"]
    if len(json_chunks) != 1:
        raise ValueError(f"GLB precisa conter exatamente um chunk JSON: {path}")
    document = json.loads(json_chunks[0].decode("utf-8").rstrip(" \t\r\n\0"))
    return document, chunks


def triangle_count(document: dict) -> int:
    accessors = document.get("accessors", [])
    total = 0
    for mesh in document.get("meshes", []):
        for primitive in mesh.get("primitives", []):
            if primitive.get("mode", 4) != 4:
                continue
            accessor = accessors[primitive["indices"]] if "indices" in primitive else accessors[primitive["attributes"]["POSITION"]]
            count = accessor.get("count", 0)
            total += count // 3
    return total


def texture_info(document: dict, chunks: list[tuple[bytes, bytes]]) -> list[dict]:
    binary = next((payload for kind, payload in chunks if kind == b"BIN\0"), b"")
    result = []
    for image in document.get("images", []):
        view_index = image.get("bufferView")
        if view_index is None:
            continue
        view = document.get("bufferViews", [])[view_index]
        start = view.get("byteOffset", 0)
        result.append({
            "mimeType": image.get("mimeType", "unknown"),
            "bytes": view.get("byteLength", 0),
            "width": None,
            "height": None,
            "_start": start,
            "_end": start + view.get("byteLength", 0),
            "_view": view_index,
            "_index": len(result),
        })
        if start + view.get("byteLength", 0) > len(binary):
            raise ValueError("textura fora do chunk BIN do GLB")
    return result


def resize_glb_images(document: dict, chunks: list[tuple[bytes, bytes]], max_edge: int, jpeg_quality: int) -> tuple[dict, list[dict]]:
    try:
        from PIL import Image
    except ImportError as exc:
        raise RuntimeError("Pillow necessario para redimensionar texturas: python -m pip install Pillow") from exc

    bin_index = next((i for i, (kind, _) in enumerate(chunks) if kind == b"BIN\0"), None)
    if bin_index is None:
        return document, []
    binary = chunks[bin_index][1]
    infos = texture_info(document, chunks)
    replacements: dict[int, bytes] = {}
    measured: list[dict] = []
    for info in infos:
        view = document["bufferViews"][info["_view"]]
        original = binary[info["_start"]:info["_end"]]
        with Image.open(io.BytesIO(original)) as image:
            image.load()
            width, height = image.size
            info["width"], info["height"] = width, height
            if max(width, height) <= max_edge:
                measured.append({k: info[k] for k in ("mimeType", "bytes", "width", "height")})
                continue
            ratio = max_edge / max(width, height)
            resampling = getattr(Image, "Resampling", Image)
            resized = image.resize((max(1, round(width * ratio)), max(1, round(height * ratio))), resampling.LANCZOS)
            mime = info["mimeType"]
            out = io.BytesIO()
            if mime == "image/jpeg":
                if resized.mode not in ("RGB", "L"):
                    resized = resized.convert("RGB")
                resized.save(out, format="JPEG", quality=jpeg_quality, optimize=True, progressive=True, subsampling=0)
            elif mime == "image/png":
                resized.save(out, format="PNG", optimize=True, compress_level=9)
            else:
                raise RuntimeError(f"formato de textura nao suportado para redimensionamento: {mime}")
            encoded = out.getvalue()
            replacements[info["_view"]] = encoded
            info["bytes_after"] = len(encoded)
            info["width_after"], info["height_after"] = resized.size
            measured.append({
                "mimeType": mime,
                "bytes": info["bytes"],
                "bytes_after": len(encoded),
                "width": width,
                "height": height,
                "width_after": resized.width,
                "height_after": resized.height,
            })

    if not replacements:
        return document, measured

    views = document.get("bufferViews", [])
    ordered = sorted(enumerate(views), key=lambda pair: pair[1].get("byteOffset", 0))
    rebuilt = bytearray()
    cursor = 0
    for index, view in ordered:
        start = view.get("byteOffset", 0)
        length = view["byteLength"]
        if start < cursor:
            raise RuntimeError("bufferViews sobrepostos; nao vou reescrever este GLB automaticamente")
        rebuilt.extend(binary[cursor:start])
        while len(rebuilt) % 4:
            rebuilt.append(0)
        view["byteOffset"] = len(rebuilt)
        payload = replacements.get(index, binary[start:start + length])
        view["byteLength"] = len(payload)
        rebuilt.extend(payload)
        cursor = start + length
    declared_buffer = document.get("buffers", [{}])[0].get("byteLength", len(binary))
    rebuilt.extend(binary[cursor:declared_buffer])
    document["buffers"][0]["byteLength"] = len(rebuilt)
    while len(rebuilt) % 4:
        rebuilt.append(0)
    chunks[bin_index] = (chunks[bin_index][0], bytes(rebuilt))
    return document, measured


def write_glb(path: Path, document: dict, chunks: list[tuple[bytes, bytes]]) -> None:
    encoded_json = json.dumps(document, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    encoded_json += b" " * ((-len(encoded_json)) % 4)
    output = bytearray(b"glTF" + struct.pack("<II", 2, 0))
    for kind, payload in chunks:
        if kind == b"JSON":
            payload = encoded_json
        output.extend(struct.pack("<II", len(payload), struct.unpack("<I", kind)[0]))
        output.extend(payload)
    struct.pack_into("<I", output, 8, len(output))
    path.write_bytes(output)


def find_npx() -> str:
    for candidate in ("npx.cmd", "npx", "npx.exe"):
        found = shutil.which(candidate)
        if found:
            return found
    raise RuntimeError("npx nao encontrado; instale Node.js/npm para otimizar GLBs")


def transform_geometry(source: Path, output: Path, ratio: float, error: float) -> None:
    command = [
        find_npx(), "--yes", f"@gltf-transform/cli@{CLI_VERSION}", "optimize",
        str(source), str(output),
        "--compress", "false",
        "--simplify", "true" if ratio > 0 else "false",
        "--simplify-ratio", str(ratio),
        "--simplify-error", str(error),
        "--texture-compress", "false",
    ]
    # npx.cmd is a Windows command shim; shell=True is required for that shim.
    result = subprocess.run(command, cwd=ROOT, check=False, shell=(os.name == "nt"))
    if result.returncode:
        raise RuntimeError(f"glTF Transform terminou com codigo {result.returncode}: {source.name}")


def process(source: Path, destination: Path, options: dict) -> dict:
    destination.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="glb-opt-") as temporary:
        intermediate = Path(temporary) / source.name
        transform_geometry(source, intermediate, options["simplify_ratio"], options["simplify_error"])
        document, chunks = parse_glb(intermediate)
        document, textures = resize_glb_images(document, chunks, options["texture_size"], options["jpeg_quality"])
        final = Path(temporary) / ("final-" + source.name)
        write_glb(final, document, chunks)
        verified, _ = parse_glb(final)
        def display_path(path: Path) -> str:
            try:
                return str(path.resolve().relative_to(ROOT)).replace("\\", "/")
            except ValueError:
                return str(path.resolve())
        item = {
            "source": display_path(source),
            "optimized": display_path(destination),
            "source_sha256": sha256(source),
            "optimized_sha256": sha256(final),
            "source_bytes": source.stat().st_size,
            "optimized_bytes": final.stat().st_size,
            "saved_percent": round((1 - final.stat().st_size / source.stat().st_size) * 100, 1),
            "source_triangles": triangle_count(parse_glb(source)[0]),
            "optimized_triangles": triangle_count(verified),
            "texture_images": textures,
        }
        if item["optimized_triangles"] > item["source_triangles"]:
            raise RuntimeError(f"a contagem de triangulos aumentou: {source.name}")
        temporary_destination = destination.with_suffix(destination.suffix + ".tmp")
        shutil.copyfile(final, temporary_destination)
        os.replace(temporary_destination, destination)
        item["triangle_reduction_percent"] = round(
            (1 - item["optimized_triangles"] / item["source_triangles"]) * 100, 1
        ) if item["source_triangles"] else 0.0
        return item


def save_report(preset: str, options: dict, models: list[dict]) -> None:
    REPORT.parent.mkdir(parents=True, exist_ok=True)
    data = {"preset": preset, "options": options, "models": models}
    temporary = REPORT.with_suffix(".json.tmp")
    temporary.write_text(json.dumps(data, indent=2), encoding="utf-8")
    temporary.replace(REPORT)


def read_cache() -> tuple[str, dict, dict[str, dict]]:
    """Preserve the settings of a previous manual optimization on partial rebuilds."""
    if REPORT.is_file():
        try:
            data = json.loads(REPORT.read_text(encoding="utf-8"))
            preset = data["preset"]
            options = data["options"]
            if preset not in PRESETS or not isinstance(options, dict) or options.keys() != PRESETS[preset].keys():
                raise ValueError("perfil desconhecido")
            validate_options(options)
            models = {item["source"]: item for item in data["models"]}
            return preset, options, models
        except (ValueError, KeyError, TypeError, OverflowError):
            print("Relatorio de GLBs invalido. Reconstruindo o cache.", flush=True)
    return DEFAULT_PRESET, PRESETS[DEFAULT_PRESET].copy(), {}


def validate_options(options: dict) -> None:
    if (not isinstance(options["texture_size"], int) or options["texture_size"] < 64
            or not isinstance(options["jpeg_quality"], int) or not 1 <= options["jpeg_quality"] <= 100):
        raise ValueError("texture-size deve ser >= 64 e jpeg-quality entre 1 e 100")
    ratio, error = options["simplify_ratio"], options["simplify_error"]
    if not math.isfinite(ratio) or not math.isfinite(error) or not 0 <= ratio <= 1 or error < 0:
        raise ValueError("simplify-ratio deve ficar entre 0 e 1 e simplify-error deve ser finito e >= 0")


def ensure_web_models(files: list[str]) -> dict[str, Path]:
    """Use only official GLBs from the validated asset map, never a directory scan."""
    paths = {name: REPORT.parent / name for name in files
             if name.startswith("assets/models/") and name.lower().endswith(".glb")}
    if not paths:
        return {}
    preset, options, models = read_cache()
    pending = []
    for name, destination in paths.items():
        source = ROOT / name
        if not destination.resolve().is_relative_to(REPORT.parent.resolve()) or destination.resolve() == source.resolve():
            raise RuntimeError(f"destino de otimizacao invalido: {destination}")
        entry = models.get(name, {})
        if (not destination.is_file() or entry.get("source_sha256") != sha256(source)
                or entry.get("optimized_sha256") != sha256(destination)):
            pending.append(name)

    print(f"GLBs para itch.io: {len(paths) - len(pending)} atuais, {len(pending)} a otimizar ({preset})", flush=True)
    for index, name in enumerate(pending, 1):
        print(f"[{index}/{len(pending)}] Otimizando {name}", flush=True)
        source, destination = ROOT / name, paths[name]
        entry = process(source, destination, options)
        if entry["source_sha256"] != sha256(source) or entry["optimized_sha256"] != sha256(destination):
            raise RuntimeError(f"falha ao verificar GLB otimizado: {name}")
        models[name] = entry
        # A retry after a failed conversion can reuse completed models.
        save_report(preset, options, list(models.values()))
    return paths


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--models-dir", type=Path, default=DEFAULT_SOURCE)
    parser.add_argument("--output-dir", type=Path, default=DEFAULT_OUTPUT)
    parser.add_argument("--preset", choices=PRESETS, default=DEFAULT_PRESET)
    parser.add_argument("--texture-size", type=int)
    parser.add_argument("--simplify-ratio", type=float, help="Vertices a manter (0 desativa, 0.5 mantem aproximadamente metade).")
    parser.add_argument("--simplify-error", type=float)
    parser.add_argument("--jpeg-quality", type=int)
    parser.add_argument("--files", nargs="*", help="Opcional: processar somente estes nomes de GLB.")
    args = parser.parse_args()
    options = dict(PRESETS[args.preset])
    for key in ("texture_size", "simplify_ratio", "simplify_error", "jpeg_quality"):
        value = getattr(args, key)
        if value is not None:
            options[key] = value
    if not args.models_dir.is_absolute():
        args.models_dir = ROOT / args.models_dir
    if not args.output_dir.is_absolute():
        args.output_dir = ROOT / args.output_dir
    try:
        validate_options(options)
    except ValueError as exc:
        parser.error(str(exc))
    if not args.models_dir.is_dir():
        parser.error(f"pasta de modelos nao encontrada: {args.models_dir}")
    source_root = args.models_dir.resolve()
    output_root = args.output_dir.resolve()
    try:
        common = Path(os.path.commonpath((source_root, output_root)))
    except ValueError:
        common = None
    if common in (source_root, output_root):
        parser.error("output-dir e models-dir nao podem se sobrepor; os originais devem ficar intactos")
    files = sorted(args.models_dir.glob("*.glb"))
    if args.files:
        wanted = {Path(name).name.lower() for name in args.files}
        files = [path for path in files if path.name.lower() in wanted]
        missing = wanted - {path.name.lower() for path in files}
        if missing:
            parser.error("GLBs nao encontrados: " + ", ".join(sorted(missing)))
    if not files:
        parser.error("nenhum GLB encontrado")

    print(f"Preset {args.preset}: texture <= {options['texture_size']} px, vertices ratio {options['simplify_ratio']}, JPEG quality {options['jpeg_quality']}")
    print("Os originais nao serao alterados.")
    results = []
    for source in files:
        destination = args.output_dir / source.name
        print(f"\n[{len(results) + 1}/{len(files)}] {source.name}", flush=True)
        results.append(process(source, destination, options))
    save_report(args.preset, options, results)
    original = sum(item["source_bytes"] for item in results)
    optimized = sum(item["optimized_bytes"] for item in results)
    before_tris = sum(item["source_triangles"] for item in results)
    after_tris = sum(item["optimized_triangles"] for item in results)
    print("\nResumo medido")
    print(f"  modelos: {len(results)}")
    print(f"  tamanho: {original / 1024 / 1024:.1f} MiB -> {optimized / 1024 / 1024:.1f} MiB ({(1 - optimized / original) * 100:.1f}% menor)")
    print(f"  triangulos: {before_tris:,} -> {after_tris:,} ({(1 - after_tris / before_tris) * 100:.1f}% a menos)")
    print(f"  relatorio: {REPORT.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except (OSError, ValueError, RuntimeError, subprocess.SubprocessError) as exc:
        print(f"ERRO: {exc}", file=sys.stderr)
        sys.exit(1)
