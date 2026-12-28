import json
import random
import sys
import urllib.error
import urllib.request

sys.path.insert(0, r"hospicio-horror\tools")
import comfy_client as c

wf = c.load_workflow(r"C:\projects\ai_playground\comfyui_workflows\3d_pixal3d_trellis2_image_to_model.json")
wf["122"]["inputs"]["image"] = "hospicio_wheelchair.png"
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
    print("OK", r.read()[:200])
except urllib.error.HTTPError as e:
    print("ERRO", e.code)
    print(e.read().decode()[:2000])