import json
import urllib.request

# jobs com saida so no 30:20 vs jobs completos
for prefix in ("a32ac561", "8203f393", "17e27566"):
    h = json.loads(urllib.request.urlopen("http://127.0.0.1:8188/history?max_items=20", timeout=15).read())
    k = next((kk for kk in h if kk.startswith(prefix)), None)
    if not k:
        print(prefix, "nao achado")
        continue
    e = h[k]
    # o workflow enviado fica no prompt (input) se ainda no history
    p = e.get("prompt", [])
    if p:
        wf = p[2] if len(p) > 2 else p[-1]
        try:
            print(prefix, "aspect:", wf["49"]["inputs"].get("aspect_ratio"),
                  "megapx:", wf["49"]["inputs"].get("megapixels"),
                  "prefix:", wf["29"]["inputs"].get("filename_prefix"))
        except Exception as ex:
            print(prefix, "erro lendo wf:", ex)
    else:
        print(prefix, "sem prompt no history; outputs:", list(e.get("outputs", {}).keys()))