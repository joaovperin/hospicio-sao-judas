import urllib.request
import json

# o app Electron sobe um server em 127.0.0.1:8765; testamos se ele serve
# o index.html e um asset (prova que a resolucao de ROOT funcionou)
for path in ("/", "/index.html", "/assets/manifest.json"):
    try:
        r = urllib.request.urlopen("http://127.0.0.1:8765" + path, timeout=4)
        body = r.read()
        print(f"{path} -> {r.status} {len(body)} bytes")
        if path == "/":
            txt = body.decode("utf-8", "ignore")
            print("   contem 'Hospicio'?", "Hospicio" in txt or "hospicio" in txt)
            print("   contem canvas?", "<canvas" in txt)
    except Exception as e:
        print(f"{path} -> ERRO {type(e).__name__}: {e}")