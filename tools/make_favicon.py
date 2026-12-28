# -*- coding: utf-8 -*-
"""Gera um favicon.ico tematico (luz vermelha de emergencia num corredor escuro)."""
import os
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "public", "favicon.ico")
os.makedirs(os.path.dirname(OUT), exist_ok=True)

# desenha em 64x64 e salva como .ico (multi-size)
sizes = [(16, 16), (32, 32), (48, 48)]
imgs = []
for s in sizes:
    img = Image.new("RGBA", s, (8, 4, 6, 255))  # fundo quase preto
    d = ImageDraw.Draw(img)
    w, h = s
    # corredor em perspectiva: duas paredes convergentes
    d.polygon([(0, h), (w // 2 - w // 8, h // 2), (w // 2 + w // 8, h // 2), (w, h)], fill=(20, 14, 16, 255))
    # luz vermelha de emergencia (glow) no topo central
    r = max(2, w // 8)
    cx, cy = w // 2, h // 3
    for i in range(r, 0, -1):
        alpha = int(200 * (1 - i / r))
        d.ellipse([cx - i, cy - i, cx + i, cy + i], fill=(180, 30, 30, alpha))
    d.ellipse([cx - r // 2, cy - r // 2, cx + r // 2, cy + r // 2], fill=(220, 60, 50, 255))
    imgs.append(img)

imgs[0].save(OUT, format="ICO", sizes=[(im.width, im.height) for im in imgs])
print("favicon gerado:", OUT, os.path.getsize(OUT), "bytes")