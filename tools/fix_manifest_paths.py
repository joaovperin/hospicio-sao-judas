import json
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MP = os.path.join(ROOT, "assets", "manifest.json")

fix = {
    "mdl_body": "assets/models/covered_body.glb",
    "aud_door": "assets/audio/door_creak.mp3",
    "aud_drip": "assets/audio/drip.mp3",
    "aud_hum": "assets/audio/fluorescent_hum.mp3",
    "aud_steps": "assets/audio/footsteps.mp3",
    "aud_breath": "assets/audio/breath.mp3",
    "aud_wind": "assets/audio/wind_corridor.mp3",
    "aud_metal": "assets/audio/metal_bang.mp3",
    "aud_music": "assets/audio/theme_loop.mp3",
}

with open(MP, encoding="utf-8") as f:
    m = json.load(f)
n = 0
for a in m["assets"]:
    if a["id"] in fix and a["arquivo"] != fix[a["id"]]:
        a["arquivo"] = fix[a["id"]]
        n += 1
with open(MP, "w", encoding="utf-8") as f:
    json.dump(m, f, indent=2, ensure_ascii=False)
print("corrigidos:", n)