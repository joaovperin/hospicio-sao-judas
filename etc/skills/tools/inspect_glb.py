# -*- coding: utf-8 -*-
"""Inspect GLB structure, triangle count, embedded textures, and bounds."""
from __future__ import annotations

import argparse
import io
import json
import struct
from pathlib import Path


def read_glb(path: Path) -> tuple[dict, bytes]:
    data = path.read_bytes()
    if len(data) < 20 or data[:4] != b"glTF":
        raise ValueError("cabecalho GLB invalido ou arquivo truncado")
    version, declared_length = struct.unpack_from("<II", data, 4)
    if version != 2:
        raise ValueError(f"versao GLB nao suportada: {version}")
    if declared_length != len(data):
        raise ValueError(f"tamanho declarado ({declared_length}) difere do arquivo ({len(data)})")
    chunks = []
    offset = 12
    while offset < len(data):
        if offset + 8 > len(data):
            raise ValueError("header de chunk incompleto")
        size, chunk_type = struct.unpack_from("<II", data, offset)
        offset += 8
        payload = data[offset:offset + size]
        if len(payload) != size:
            raise ValueError("chunk truncado")
        chunks.append((chunk_type, payload))
        offset += size
    json_chunks = [payload for kind, payload in chunks if kind == 0x4E4F534A]
    if len(json_chunks) != 1:
        raise ValueError("esperava exatamente um chunk JSON")
    document = json.loads(json_chunks[0].decode("utf-8").rstrip(" \t\r\n\0"))
    binary = next((payload for kind, payload in chunks if kind == 0x004E4942), b"")
    return document, binary


def count_triangles(document: dict) -> int:
    accessors = document.get("accessors", [])
    count = 0
    for mesh in document.get("meshes", []):
        for primitive in mesh.get("primitives", []):
            if primitive.get("mode", 4) != 4:
                continue
            accessor_index = primitive.get("indices")
            if accessor_index is None:
                accessor_index = primitive.get("attributes", {}).get("POSITION")
            if accessor_index is not None:
                count += accessors[accessor_index].get("count", 0) // 3
    return count


def inspect_textures(document: dict, binary: bytes) -> list[str]:
    details = []
    try:
        from PIL import Image
    except ImportError:
        Image = None
    for index, image in enumerate(document.get("images", [])):
        size_text = "dimensao indisponivel (instale Pillow)"
        view_index = image.get("bufferView")
        if Image is not None and view_index is not None:
            view = document.get("bufferViews", [])[view_index]
            start = view.get("byteOffset", 0)
            end = start + view["byteLength"]
            with Image.open(io.BytesIO(binary[start:end])) as bitmap:
                size_text = f"{bitmap.width}x{bitmap.height}"
        details.append(
            f"  image {index}: {image.get('name', '<sem nome>')} | "
            f"{image.get('mimeType', 'uri')} | {size_text}"
        )
    return details


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("glb", type=Path)
    args = parser.parse_args()
    path = args.glb.resolve()
    document, binary = read_glb(path)
    triangles = count_triangles(document)
    print(f"file: {path}")
    print(f"size: {path.stat().st_size:,} bytes ({path.stat().st_size / 1024 / 1024:.2f} MiB)")
    print(f"version: {document.get('asset', {}).get('version', 'unknown')}")
    print(f"meshes: {len(document.get('meshes', []))}; materials: {len(document.get('materials', []))}; "
          f"images: {len(document.get('images', []))}; nodes: {len(document.get('nodes', []))}")
    print(f"triangles: {triangles:,}")
    print(f"extensions used: {', '.join(document.get('extensionsUsed', [])) or '(none)'}")
    for texture in inspect_textures(document, binary):
        print(texture)
    accessors = document.get("accessors", [])
    bounds = []
    for mesh in document.get("meshes", []):
        for primitive in mesh.get("primitives", []):
            position_index = primitive.get("attributes", {}).get("POSITION")
            if position_index is not None:
                accessor = accessors[position_index]
                if "min" in accessor and "max" in accessor:
                    bounds.append((accessor["min"], accessor["max"]))
    if bounds:
        minimum = [min(box[0][axis] for box in bounds) for axis in range(3)]
        maximum = [max(box[1][axis] for box in bounds) for axis in range(3)]
        print(f"local mesh bounds: min={minimum}; max={maximum}")
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except (OSError, ValueError, KeyError, IndexError, json.JSONDecodeError) as exc:
        print(f"ERRO: {exc}")
        raise SystemExit(1)
