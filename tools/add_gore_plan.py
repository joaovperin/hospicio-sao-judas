# -*- coding: utf-8 -*-
"""Adiciona os itens de GORE ao assets_plan.json (retomavel, idempotente).

Modelos 3D (Trellis 2, um por vez): corpo inteiro, cabeca, braco, perna,
tronco. Texturas de sangue: decalhas com fundo branco convertidas em alpha
por tools/gen_decal.py (nao passam pelo crossfade tileable do gen_texture).

Uso: python tools/add_gore_plan.py
"""
import json
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PLAN = os.path.join(ROOT, "assets_plan.json")

# descricao compartilhada -> consistencia estetica entre os modelos:
# mesmo "paciente" de 1974, pele palida acinzentada, camisao de lino sujo,
# sangue escuro seco.
SUBJECT = (
    "corpse of a 1970s hospital patient, pale gray skin, dirty white linen "
    "patient gown, dried dark red blood, cadaver"
)

ITEMS = [
    # --- modelos 3D (imagem -> trellis) -----------------------------------
    {
        "id": "gore_body",
        "tipo": "model",
        "destino": "gore_body.glb",
        "prompt_imagem": (
            f"single {SUBJECT}, whole body lying flat, arms at sides, "
            "bloody wound on torso, centered, full object visible, plain "
            "light gray background, studio lighting, three-quarter view, "
            "photorealistic, abandoned, horror"
        ),
    },
    {
        "id": "gore_head",
        "tipo": "model",
        "destino": "gore_head.glb",
        "prompt_imagem": (
            f"single severed human head, {SUBJECT}, closed eyes, neck cut "
            "with dried blood, centered, full object visible, plain light "
            "gray background, studio lighting, three-quarter view, "
            "photorealistic, horror"
        ),
    },
    {
        "id": "gore_arm",
        "tipo": "model",
        "destino": "gore_arm.glb",
        "prompt_imagem": (
            f"single severed human arm, {SUBJECT}, sleeve of linen gown on "
            "the shoulder, cut edge with dried blood, centered, full object "
            "visible, plain light gray background, studio lighting, "
            "three-quarter view, photorealistic, horror"
        ),
    },
    {
        "id": "gore_leg",
        "tipo": "model",
        "destino": "gore_leg.glb",
        "prompt_imagem": (
            f"single severed human leg, {SUBJECT}, trouser leg of gray "
            "hospital pants, cut edge with dried blood, centered, full "
            "object visible, plain light gray background, studio lighting, "
            "three-quarter view, photorealistic, horror"
        ),
    },
    {
        "id": "gore_torso",
        "tipo": "model",
        "destino": "gore_torso.glb",
        "prompt_imagem": (
            f"single human torso without head and limbs, {SUBJECT}, open "
            "bloody chest cavity with stylized organs, cut edges with "
            "dried blood, centered, full object visible, plain light gray "
            "background, studio lighting, three-quarter view, "
            "photorealistic, horror"
        ),
    },
]


def main() -> None:
    with open(PLAN, encoding="utf-8") as f:
        plan = json.load(f)
    ids = {i["id"] for i in plan}
    added = 0
    for item in ITEMS:
        if item["id"] in ids:
            print(f"ja existe: {item['id']}")
            continue
        plan.append(item)
        added += 1
        print(f"adicionado: {item['id']}")
    with open(PLAN, "w", encoding="utf-8") as f:
        json.dump(plan, f, indent=2, ensure_ascii=False)
    print(f"ok: {added} itens novos, total {len(plan)}")


if __name__ == "__main__":
    main()