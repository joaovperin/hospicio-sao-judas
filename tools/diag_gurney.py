import json
import os
import random
import sys
import urllib.error
import urllib.request

sys.path.insert(0, r"hospicio-horror\tools")
import comfy_client as c

# reproduz EXATAMENTE o gen_model do generate_assets.py
src = r"C:\Users\ADM\AppData\Local\Comfy-Desktop\ComfyUI-Shared\hospicio\obj_mdl_gurney_src_00007_.png"
name = c.upload_image(src, "hospicio_mdl_gurney.png")
print("upload:", name, "->", os.path.join(os.path.dirname(c.COMFY_OUTPUT), "input", name))
print("existe:", os.path.isfile(os.path.join(os.path.dirname(c.COMFY_OUTPUT), "input", name)))

wf = c.load_workflow(r"C:\projects\ai_playground\comfyui_workflows\3d_pixal3d_trellis2_image_to_model.json")
wf["122"]["inputs"]["image"] = name
for k in ("3", "12", "18", "23"):
    wf[k]["inputs"]["seed"] = random.randint(1, 2**48)
wf["186"]["inputs"]["target_face_count"] = 40000
wf["288"]["inputs"]["value"] = 2048
wf["224"]["inputs"]["resolution"] = 1024
wf["233"]["inputs"]["resolution"] = 1024

req = urllib.request.Request(
    c.BASE + "/prompt",
    data=json.dumps({"prompt": wf, "client_id": c.CLIENT_ID}).encode(),
    headers={"Content-Type": "application/json"},
)
try:
    r = urllib.request.urlopen(req, timeout=60)
    print("ACEITOU:", r.read()[:120])
except urllib.error.HTTPError as e:
    print("ERRO", e.code)
    print(e.read().decode()[:1200])