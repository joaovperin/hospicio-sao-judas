# -*- coding: utf-8 -*-
"""Regenera os GLBs de gore com ROUPAS ENSOPADAS DE SANGUE e adiciona
gore_guts (visceras). Deleta os GLBs antigos para o generate_assets
regenerar (run_item pula destino existente).

Uso: python tools/regen_gore.py
"""
import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PLAN = os.path.join(ROOT, "assets_plan.json")
MODELS = os.path.join(ROOT, "assets", "models")

SUBJECT = (
    "corpse of a 1970s hospital patient, pale gray skin, cadaver"
)
# roupas SEMPRE ensopadas de sangue escuro/vermelho, rasgadas, coladas ao corpo
GOWN = (
    "torn white linen hospital gown heavily soaked with dark red blood, "
    "fresh blood stains dripping, wet fabric"
)

PROMPTS = {
    "gore_body": (
        f"single {SUBJECT}, whole body lying flat, arms at sides, {GOWN}, "
        "bloody wound on torso with blood running down, centered, full "
        "object visible, plain light gray background, studio lighting, "
        "three-quarter view, photorealistic, abandoned, horror"
    ),
    "gore_head": (
        f"single severed human head, {SUBJECT}, closed eyes, matted hair "
        "with dried blood, neck cut dripping with blood, {GOWN} collar "
        "visible, centered, full object visible, plain light gray "
        "background, studio lighting, three-quarter view, photorealistic, horror"
    ),
    "gore_arm": (
        f"single severed human arm, {SUBJECT}, {GOWN} sleeve covering the "
        "shoulder, cut edge dripping with blood, centered, full object "
        "visible, plain light gray background, studio lighting, "
        "three-quarter view, photorealistic, horror"
    ),
    "gore_leg": (
        f"single severed human leg, {SUBJECT}, gray hospital trouser leg "
        "stained and soaked with blood, cut edge dripping with blood, "
        "centered, full object visible, plain light gray background, studio "
        "lighting, three-quarter view, photorealistic, horror"
    ),
    "gore_torso": (
        f"single human torso without head and limbs, {SUBJECT}, {GOWN}, "
        "open bloody chest cavity with stylized organs, cut edges "
        "dripping with blood, centered, full object visible, plain light "
        "gray background, studio lighting, three-quarter view, "
        "photorealistic, horror"
    ),
    "gore_guts": (
        "single clump of stylized human intestines and organs, dark red "
        "wet viscera, glistening, horror prop, centered, full object "
        "visible, plain light gray background, studio lighting, "
        "three-quarter view, photorealistic"
    ),
}


def main() -> None:
    with open(PLAN, encoding="utf-8") as f:
        plan = json.load(f)
    ids = {i["id"] for i in plan}
    # 1) deleta GLBs antigos dos gore (para regenerar)
    for oid in PROMPTS:
        p = os.path.join(MODELS, oid + ".glb")
        if os.path.isfile(p):
            os.remove(p)
            print(f"removido: {p}")
    # 2) atualiza prompts no plano; adiciona gore_guts se faltar
    for item in plan:
        if item["id"] in PROMPTS:
            item["prompt_imagem"] = PROMPTS[item["id"]]
    if "gore_guts" not in ids:
        plan.append({
            "id": "gore_guts",
            "tipo": "model",
            "destino": "gore_guts.glb",
            "prompt_imagem": PROMPTS["gore_guts"],
        })
        print("adicionado ao plano: gore_guts")
    with open(PLAN, "w", encoding="utf-8") as f:
        json.dump(plan, f, indent=2, ensure_ascii=False)
    print("plano atualizado; rode: python tools/generate_assets.py --only models")


if __name__ == "__main__":
    main()