import json
import random
import sys
import time

sys.path.insert(0, r"hospicio-horror\tools")
import comfy_client as c  # noqa: E402

prompt = ("dark horror video game title key art, abandoned brazilian mental "
          "asylum corridor at night, flickering fluorescent light, wheelchair "
          "silhouette, ominous fog, cinematic, deep red accent, the words "
          "HOSPICIO SAO JUDAS in distressed serif letters")

# 1) 16:9 com prefix unico e espera completa
wf = c.load_workflow(r"C:\projects\ai_playground\comfyui_workflows\image_krea2_turbo_t2i.json")
wf["30:19"]["inputs"]["value"] = prompt
wf["30:3"]["inputs"]["seed"] = random.randint(1, 2**48)
wf["49"]["inputs"]["aspect_ratio"] = "16:9"
wf["49"]["inputs"]["megapixels"] = 1
wf["29"]["inputs"]["filename_prefix"] = "hospicio/title_wait_test"
pid = c.queue_prompt(wf)
print("enfileirado:", pid[:8])
hist = c.wait_prompt(pid, timeout_s=300, quiet_log_s=30)
if hist:
    print("outputs:", list(hist.get("outputs", {}).keys()))
    paths = c.download_output(hist)
    print("arquivos:", paths)