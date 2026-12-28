import json
import os
import shutil
import urllib.error
import urllib.request

src = r"C:\Users\ADM\AppData\Local\Comfy-Desktop\ComfyUI-Shared\hospicio\obj_mdl_cart_src_00006_.png"
only_desktop = r"C:\Users\ADM\AppData\Local\Comfy-Desktop\input\hospicio_onlydesktop.png"
only_shared = r"C:\Users\ADM\AppData\Local\Comfy-Desktop\ComfyUI-Shared\input\hospicio_onlydesktop.png"

shutil.copyfile(src, only_desktop)
if os.path.exists(only_shared):
    os.remove(only_shared)
print("so em Desktop/input:", os.path.exists(only_desktop), "| em Shared:", os.path.exists(only_shared))

wf = json.load(open(r"C:\projects\ai_playground\comfyui_workflows\3d_pixal3d_trellis2_image_to_model.json", encoding="utf-8"))
wf["122"]["inputs"]["image"] = "hospicio_onlydesktop.png"
req = urllib.request.Request(
    "http://127.0.0.1:8188/prompt",
    data=json.dumps({"prompt": wf, "client_id": "diag2"}).encode(),
    headers={"Content-Type": "application/json"},
)
try:
    r = urllib.request.urlopen(req, timeout=30)
    print("ACCEPTED", r.read()[:80])
except urllib.error.HTTPError as e:
    print("REJECTED", e.code, e.read().decode()[:150])