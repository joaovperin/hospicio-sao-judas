import json
import urllib.request

q = json.loads(urllib.request.urlopen("http://127.0.0.1:8188/object_info/ResolutionSelector", timeout=15).read())
n = q["ResolutionSelector"]
print(json.dumps(n, indent=1)[:1500])