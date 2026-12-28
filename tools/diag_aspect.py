import json
import random
import sys
import urllib.error
import urllib.request

sys.path.insert(0, r"hospicio-horror\tools")
import comfy_client as c  # noqa: E402

prompt = ("dark horror video game title key art, abandoned brazilian mental "
          "asylum corridor at night, flickering fluorescent light, wheelchair "
          "silhouette, ominous fog, cinematic, deep red accent, the words "
          "HOSPICIO SAO JUDAS in distressed serif letters")

for aspect in ("16:9", "16:9 (16:9)", "Widescreen 16:9", "16:9 Landscape"):
    wf = c.load_workflow(r"C:\projects\ai_playground\comfyui_workflows\image_krea2_turbo_t2i.json")
    wf["30:19"]["inputs"]["value"] = prompt
    wf["30:3"]["inputs"]["seed"] = random.randint(1, 2**48)
    wf["49"]["inputs"]["aspect_ratio"] = aspect
    wf["49"]["inputs"]["megapixels"] = 1
    wf["29"]["inputs"]["filename_prefix"] = "hospicio/diag_aspect"
    try:
        pid = c.queue_prompt(wf)
        print(f"{aspect!r} -> ACEITOU {pid[:8]}")
    except urllib.error.HTTPError as e:
        print(f"{aspect!r} -> ERRO {e.code}: {e.read().decode()[:200]}")