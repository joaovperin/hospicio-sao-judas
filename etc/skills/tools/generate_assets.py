# -*- coding: utf-8 -*-
"""Gera o lote de assets do hospicio. Retomavel, item a item em try/except.

Uso:
  python tools/generate_assets.py            # gera o lote (pula o que ja existe)
  python tools/generate_assets.py --only models # so uma categoria (textures|images|models|audio)
"""
import argparse
import json
import os
import random
import re
import shutil
import sys
import time

sys.path.insert(0, os.path.dirname(__file__))
import comfy_client as c  # noqa: E402
from teste_ponta_a_ponta import run_krea, run_trellis, run_audio, plog  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))  # hospicio-horror/
ASSETS = os.path.join(ROOT, "assets")
DIRS = {
    "texture": os.path.join(ASSETS, "textures"),
    "image": os.path.join(ASSETS, "images"),
    "model": os.path.join(ASSETS, "models"),
    "audio": os.path.join(ASSETS, "audio"),
}
PLAN = os.path.join(ROOT, "assets_plan.json")
MANIFEST = os.path.join(ASSETS, "manifest.json")
ERROS = os.path.join(ROOT, "logs", "erros.txt")


def seed():
    return random.randint(1, 2 ** 48)


def load_manifest():
    if os.path.isfile(MANIFEST):
        with open(MANIFEST, encoding="utf-8") as f:
            data = json.load(f)
        if not isinstance(data, dict) or not isinstance(data.get("assets"), list):
            raise ValueError("assets/manifest.json precisa ter um array assets")
        if any(not isinstance(entry, dict) or not isinstance(entry.get("id"), str) for entry in data["assets"]):
            raise ValueError("assets/manifest.json contem uma entrada sem id valido")
        return data
    return {"assets": []}


def save_manifest(man):
    os.makedirs(ASSETS, exist_ok=True)
    temporary = MANIFEST + ".tmp"
    with open(temporary, "w", encoding="utf-8") as f:
        json.dump(man, f, indent=2, ensure_ascii=False)
        f.write("\n")
    os.replace(temporary, MANIFEST)


def log_error(item_id, msg):
    os.makedirs(os.path.dirname(ERROS), exist_ok=True)
    with open(ERROS, "a", encoding="utf-8") as f:
        f.write(f"[{time.strftime('%Y-%m-%d %H:%M:%S')}] {item_id}: {msg}\n")


def dest_for(item):
    base = os.path.realpath(DIRS[item["tipo"]])
    destination = os.path.realpath(os.path.join(base, item["destino"]))
    try:
        inside = os.path.commonpath((base, destination)) == base
    except ValueError:
        inside = False
    if not inside:
        raise ValueError(f"destino sai da pasta de assets: {item['destino']}")
    return destination


def gen_texture(item):
    png = run_krea(item["prompt"], "hospicio/tex_" + item["id"])
    dest = dest_for(item)
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    out = png
    # converte p/ JPG e suaviza bordas (crossfade nas 4 bordas) se Pillow existir
    try:
        from PIL import Image
        im = Image.open(png).convert("RGB")
        w, h = im.size
        # normaliza p/ 1024 (faixa de 1024..2048 px exigida)
        if max(w, h) > 1024:
            scale = 1024 / max(w, h)
            size = (max(1, round(w * scale)), max(1, round(h * scale)))
            resampling = getattr(Image, "Resampling", Image)
            im = im.resize(size, resampling.LANCZOS)
            w, h = im.size
        band = 64
        base = im.copy()
        # blend de faixas via Image.blend em colunas/linhas (rapido)
        flip_h = im.transpose(Image.FLIP_LEFT_RIGHT)
        flip_v = im.transpose(Image.FLIP_TOP_BOTTOM)
        flip_hv = im.transpose(Image.ROTATE_180)

        def blend_cols(dst, src, x0, x1):
            for x in range(x0, x1):
                a = (x - x0 + 1) / (x1 - x0 + 1)
                col_d = dst.crop((x, 0, x + 1, h))
                col_s = src.crop((x, 0, x + 1, h))
                dst.paste(Image.blend(col_d, col_s, a), (x, 0))

        def blend_rows(dst, src, y0, y1):
            for y in range(y0, y1):
                a = (y - y0 + 1) / (y1 - y0 + 1)
                row_d = dst.crop((0, y, w, y + 1))
                row_s = src.crop((0, y, w, y + 1))
                dst.paste(Image.blend(row_d, row_s, a), (0, y))

        # esquerda emendando com a direita e vice-versa
        blend_cols(base, flip_h, 0, band)
        blend_cols(base, flip_h, w - band, w)
        blend_rows(base, flip_v, 0, band)
        blend_rows(base, flip_v, h - band, h)
        # cantos: reforco com a diagonal
        blend_cols(base, flip_hv, 0, band // 2)
        blend_rows(base, flip_hv, 0, band // 2)
        jpg = dest.rsplit(".", 1)[0] + ".jpg"
        base.save(jpg, quality=90)
        out = jpg
    except ImportError:
        dest = os.path.splitext(dest)[0] + ".png"
        shutil.copyfile(png, dest)
        out = dest
    return out


def gen_image(item):
    png = run_krea(item["prompt"], "hospicio/img_" + item["id"], item.get("aspect", "1:1 (Square)"))
    dest = dest_for(item)
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    try:
        from PIL import Image
    except ImportError:
        dest = os.path.splitext(dest)[0] + ".png"
        shutil.copyfile(png, dest)
        return dest
    with Image.open(png) as image:
        image.load()
        if dest.lower().endswith((".jpg", ".jpeg")):
            if image.mode not in ("RGB", "L"):
                image = image.convert("RGB")
            image.save(dest, format="JPEG", quality=92, optimize=True, progressive=True)
        else:
            image.save(dest)
    return dest


def gen_model(item):
    img = run_krea(item["prompt_imagem"], "hospicio/obj_" + item["id"] + "_src")
    glb = run_trellis(img, item["id"])
    dest = dest_for(item)
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    shutil.copyfile(glb, dest)
    return dest


def gen_audio(item):
    mp3 = run_audio(item["prompt"], item.get("categoria", "SFX"),
                    item.get("duracao", 5), "hospicio/aud_" + item["id"])
    dest = dest_for(item)
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    shutil.copyfile(mp3, dest)
    return dest


GEN = {"texture": gen_texture, "image": gen_image, "model": gen_model, "audio": gen_audio}


def run_item(item, man):
    if (not isinstance(item, dict) or item.get("tipo") not in GEN
            or not isinstance(item.get("id"), str)
            or not re.fullmatch(r"[A-Za-z0-9_-]+", item["id"])
            or not isinstance(item.get("destino"), str) or not item["destino"]):
        raise ValueError(f"item do plano invalido: {item!r}")
    entry = next((a for a in man["assets"] if a["id"] == item["id"]), None)
    if entry is None:
        entry = {"id": item["id"], "tipo": item["tipo"], "arquivo": item["destino"], "status": "pendente"}
        man["assets"].append(entry)
    dest = dest_for(item)
    # Retomavel: reuse the manifest path (which may use .png when Pillow is absent).
    previous = entry.get("arquivo") if entry else None
    candidates = []
    if previous:
        previous_path = os.path.realpath(os.path.join(ROOT, previous))
        try:
            if os.path.commonpath((ROOT, previous_path)) == ROOT:
                candidates.append(previous_path)
        except ValueError:
            pass
    candidates.append(dest)
    existing = next((path for path in candidates if os.path.isfile(path) and os.path.getsize(path) > 0), None)
    if existing:
        plog(f"PULAR (ja existe): {item['id']} -> {existing}")
        entry["arquivo"] = os.path.relpath(existing, ROOT).replace("\\", "/")
        entry["tamanho"] = os.path.getsize(existing)
        entry["status"] = "ok"
        return True
    try:
        path = GEN[item["tipo"]](item)
        try:
            entry["arquivo"] = os.path.relpath(os.path.abspath(path), ROOT).replace("\\", "/")
        except ValueError:
            entry["arquivo"] = os.path.abspath(path)
        entry["tamanho"] = os.path.getsize(path)
        entry["status"] = "ok"
        plog(f"OK {item['id']} -> {path}")
        return True
    except Exception as e:
        entry["status"] = "erro"
        log_error(item["id"], str(e))
        plog(f"ERRO {item['id']}: {e}")
        return False


def validate_plan(plan):
    if not isinstance(plan, list):
        raise ValueError("assets_plan.json precisa conter uma lista de itens")
    seen = set()
    for index, item in enumerate(plan):
        if (not isinstance(item, dict) or item.get("tipo") not in GEN
                or not isinstance(item.get("id"), str)
                or not re.fullmatch(r"[A-Za-z0-9_-]+", item["id"])
                or not isinstance(item.get("destino"), str) or not item["destino"]):
            raise ValueError(f"item invalido no plano, indice {index}: {item!r}")
        if item["id"] in seen:
            raise ValueError(f"id repetido no plano: {item['id']}")
        prompt_key = "prompt_imagem" if item["tipo"] == "model" else "prompt"
        if not isinstance(item.get(prompt_key), str) or not item[prompt_key].strip():
            raise ValueError(f"item {item['id']} precisa de {prompt_key}")
        if item["tipo"] == "audio" and (not isinstance(item.get("duracao", 5), (int, float)) or item.get("duracao", 5) <= 0):
            raise ValueError(f"item {item['id']} precisa de duracao positiva")
        seen.add(item["id"])
        dest_for(item)  # rejects path traversal before any API jobs are queued


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", choices=list(DIRS.keys()) + ["textures", "images", "models", "audio"], default=None)
    args = ap.parse_args()

    with open(PLAN, encoding="utf-8") as f:
        plan = json.load(f)
    validate_plan(plan)

    alias = {"textures": "texture", "images": "image", "models": "model", "audio": "audio"}
    only = alias.get(args.only, args.only)
    items = [i for i in plan if only is None or i["tipo"] == only]
    # ordem: texturas, imagens, modelos, audio
    order = {"texture": 0, "image": 1, "model": 2, "audio": 3}
    items.sort(key=lambda i: order.get(i["tipo"], 9))

    man = load_manifest()
    plog(f"=== lote iniciado: {len(items)} itens (only={only}) ===")

    pending = items
    # tentativas: 1a passada + ate 2 retentativas
    for attempt in range(3):
        if not pending:
            break
        plog(f"--- tentativa {attempt + 1}: {len(pending)} pendentes ---")
        retry = []
        for item in pending:
            if run_item(item, man):
                save_manifest(man)
            else:
                retry.append(item)
            time.sleep(1)
        pending = retry
        if pending and attempt < 2:
            plog("liberando memoria antes de retentar...")
            c.free_memory()
            time.sleep(20)

    c.free_memory()
    save_manifest(man)
    ok = sum(1 for a in man["assets"] if a["status"] == "ok")
    plog(f"=== lote concluido: {ok}/{len(man['assets'])} assets ok ===")
    if pending:
        plog("ainda pendentes: " + ", ".join(i["id"] for i in pending))


if __name__ == "__main__":
    main()
