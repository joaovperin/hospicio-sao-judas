import json
import urllib.request

h = json.loads(urllib.request.urlopen("http://127.0.0.1:8188/history?max_items=8", timeout=15).read())
for k in h:
    e = h[k]
    outs = list(e.get("outputs", {}).keys())
    msgs = [m[0] for m in e.get("status", {}).get("messages", [])]
    print(k[:8], "outputs:", outs, "msgs:", msgs[-1] if msgs else "?")