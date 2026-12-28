import json
import urllib.error
import urllib.request

wf = json.load(open(r"C:\projects\ai_playground\comfyui_workflows\3d_pixal3d_trellis2_image_to_model.json", encoding="utf-8"))
wf["122"]["inputs"]["image"] = "hospicio_gurney_test.png"
req = urllib.request.Request(
    "http://127.0.0.1:8188/prompt",
    data=json.dumps({"prompt": wf, "client_id": "diag"}).encode(),
    headers={"Content-Type": "application/json"},
)
try:
    r = urllib.request.urlopen(req, timeout=30)
    print("ACCEPTED", r.read()[:100])
except urllib.error.HTTPError as e:
    print("REJECTED", e.code, e.read().decode()[:200])