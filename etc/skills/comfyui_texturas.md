# Skill: Gerar TEXTURAS com o ComfyUI (Krea 2 Turbo, tileable)

Textura é um caso específico da geração de imagem: o resultado precisa
funcionar como tile (sem emenda visível) e como albedo do jogo (sRGB,
resolução controlada). Esta skill usa o mesmo pipeline da skill
`comfyui_imagens.md`, com regras extras.

## Pipeline recomendado

1. Gerar com Krea usando `etc/skills/workflows/image_krea2_turbo_t2i.json`, 1:1, 1 MP.
2. Baixar/copiar o PNG da pasta de saída.
3. Pre-processar com Pillow quando disponivel; sem Pillow, preservar PNG e registrar a extensao `.png` no manifest.
   - redimensionar mantendo proporcao;
   - crossfade das bordas;
   - salvar JPG qualidade ~90 quando a conversao concluir.

## Prompt (sempre em inglês)

Estrutura fixa que funciona:

```
seamless tileable texture, <descrição do material>, flat, top-down view,
no perspective, no objects
```

Exemplos do hospício:

| Textura | Descrição |
|---|---|
| Azulejo hospitalar | `dirty cracked white hospital wall tiles, grimy grout lines, chipped ceramic, mold stains` |
| Parede descascada | `peeling dark green hospital paint on plaster wall, flakes and cracks, damp stains` |
| Concreto | `stained gray concrete wall with cracks and water damage` |
| Linóleo velho | `old worn dark linoleum hospital floor, scuffed, cracked vinyl tiles` |
| Metal enferrujado | `rusted metal surface with orange and brown corrosion flakes` |
| Umidade | `dark water damp stains and mold on old plaster wall, dripping marks` |
| Teto de placas | `old ceiling drop panels, water stained yellowed tiles, missing pieces` |

Evite: "photo", "realistic lighting", objetos — tudo que quebre o tile.

## Code (resumo do que está em `etc/skills/tools/generate_assets.py`)

```python
wf = json.load(open("etc/skills/workflows/image_krea2_turbo_t2i.json", encoding="utf-8"))
wf["30:19"]["inputs"]["value"] = PROMPT        # SEMPRE via inputs!
wf["30:3"]["inputs"]["seed"] = random_seed     # troque sempre
wf["49"]["inputs"]["aspect_ratio"] = "1:1 (Square)"
wf["49"]["inputs"]["megapixels"] = 1
wf["29"]["inputs"]["filename_prefix"] = "hospicio/tex_<id>"
# -> POST /prompt, GET /history/<id>, baixar de /view?type=output
```

## Crossfade de bordas (Pillow)

```python
from PIL import Image
im = Image.open(png).convert("RGB").resize((1024, 1024), Image.LANCZOS)
w = h = 1024; band = 64
base = im.copy()
flip_h, flip_v = im.transpose(Image.FLIP_LEFT_RIGHT), im.transpose(Image.FLIP_TOP_BOTTOM)

def blend_cols(dst, src, x0, x1):
    for x in range(x0, x1):
        a = (x - x0 + 1) / (x1 - x0 + 1)
        dst.paste(Image.blend(dst.crop((x,0,x+1,h)), src.crop((x,0,x+1,h)), a), (x, 0))

def blend_rows(dst, src, y0, y1):
    for y in range(y0, y1):
        a = (y - y0 + 1) / (y1 - y0 + 1)
        dst.paste(Image.blend(dst.crop((0,y,w,y+1)), src.crop((0,y,w,y+1)), a), (0, y))

blend_cols(base, flip_h, 0, band); blend_cols(base, flip_h, w-band, w)
blend_rows(base, flip_v, 0, band); blend_rows(base, flip_v, h-band, h)
base.save(jpg, quality=90)
```

## Uso no jogo (Babylon.js)

- `texture.gammaSpace = true` (sRGB para albedo), `uScale/vScale` por
  superfície (ex.: piso 8x40 num corredor 3.4x44 m; parede 6x1.6).
- `anisotropicFilteringLevel = 8`.
- Se o arquivo falhar, manter a textura procedural como fallback.

## Verificação

- Compare hashes entre texturas diferentes: `hashlib.sha256` de dois arquivos
  IGUAIS = o prompt/seed não foi aplicado (veja `comfyui_imagens.md`).
- Abra a imagem e confira se o material bate com o prompt.
