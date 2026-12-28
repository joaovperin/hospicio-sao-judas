# Skill: Gerar MODELOS 3D com o ComfyUI (Trellis 2 / Pixal3D — imagem para modelo)

Gera um modelo 3D texturado (GLB) a partir de UMA imagem. O fluxo é em duas
etapas: (1) Krea gera a imagem do objeto; (2) Trellis 2 converte a imagem em
malha + texturas.

## Quando usar

Props de jogo vindos de imagem única: cadeira de rodas, maca, cama, mesa de
autópsia, suporte de soro, armário, carrinho, cadeira, gaveta de câmara
fria, corpo coberto por lençol.

## Servidor e diretórios

| Item | Valor |
|---|---|
| Base da API | `COMFYUI_BASE_URL` ou `http://127.0.0.1:8188` |
| Workflow de origem | `etc/skills/workflows/3d_pixal3d_trellis2_image_to_model.json` |
| Workflow web recomendado | `etc/skills/workflows/3d_pixal3d_trellis2_web_optimized.json` |
| Pasta de ENTRADA que o LoadImage lê | `%LOCALAPPDATA%\Comfy-Desktop\ComfyUI-Shared\input\` |
| Pasta de SAÍDA | `%LOCALAPPDATA%\Comfy-Desktop\ComfyUI-Shared\3d\` (prefixo `3d/WebOptimized` no workflow web) |

> A pasta `Comfy-Desktop\input\` existe, mas NÃO é a que o servidor valida:
> arquivo só lá fora gera `Invalid image file` (HTTP 400 no POST /prompt).
> Copie a imagem para `ComfyUI-Shared\input\` — é o `--input-directory` real
> do processo.

## Regra mais importante: formato API

Todos os campos vivem em `node["inputs"]` (ver `comfyui_imagens.md`).
Escrever fora de `inputs` não gera erro — o ComfyUI roda com os valores de
exemplo do workflow e você recebe o modelo do exemplo.

## Nós que importam

| Nó | Classe | O que mexer |
|---|---|---|
| `"122"` | LoadImage | `image` = nome do arquivo na pasta de input |
| `"3"`, `"12"`, `"18"`, `"23"` | KSampler | `seed` — troque os 4 a cada geração |
| `"186"` | DecimateMesh | `target_face_count`: 50000 no workflow web; ajuste conforme o detalhe |
| `"288"` | PrimitiveInt | resolução de textura: 1024 no workflow web |
| `"224"` | BakeNormalMapFromMesh | `resolution`: 1024 no workflow web |
| `"233"` | BakeAmbientOcclusion | `resolution` 1024 (opcional) |
| `"322"` | Save3DAdvanced | salva o GLB em `3d/` — NÃO mexa em `viewport_state` |

O workflow web usa `filename_prefix` `"3d/WebOptimized"`; os arquivos saem na
pasta `ComfyUI-Shared\3d\`. O workflow de origem continua disponível para
modelos que precisem de resolução maior.

## Fluxo completo

1. **Imagem do objeto** (Krea, ver `comfyui_imagens.md`):
   prompt: `single [objeto], centered, full object visible, plain light
   gray background, studio lighting, three-quarter view, photorealistic,
   abandoned, rusty, horror` (1:1, 1 MP).
2. **Copiar a imagem** UMA a uma para `ComfyUI-Shared\input\` com nome estável
   (ex.: `hospicio_wheelchair.png`).
3. **Enviar o workflow web Trellis**; timeout de **40 minutos
   por modelo** (o fluxo é lento e pesado). **Nunca cancele antes do timeout.**
4. **Concluído?** Consulte `/history/<prompt_id>`; o GLB sai na chave `"3d"`
   do nó `"322"` (não em `"images"`!). Baixe com `/view?...&type=output` ou
   copie de `ComfyUI-Shared\3d\`.
5. **Valide**: compare a contagem ao alvo (50k faces no workflow web), bounding box plausivel e texturas presentes.

## Code (resumo do que está em `etc/skills/tools/teste_ponta_a_ponta.py`)

```python
fname = upload_image(png, "hospicio_<obj>.png")   # -> ComfyUI-Shared\input
wf = json.load(open("etc/skills/workflows/3d_pixal3d_trellis2_web_optimized.json", encoding="utf-8"))
wf["122"]["inputs"]["image"] = fname
for k in ("3", "12", "18", "23"):
    wf[k]["inputs"]["seed"] = random_seed
wf["186"]["inputs"]["target_face_count"] = 50000
wf["288"]["inputs"]["value"] = 1024
# POST /prompt -> wait /history -> node "322" outputs["3d"][0]["filename"]
```

## Memoria

- Consulte `/system_stats` e rode um modelo por vez.
- Entre etapas, use `/free` e aguarde a memoria baixar antes de iniciar outro modelo.
- Se houver erro de memoria, reduza textura ou alvo de faces e registre a configuracao usada.
- Nao reinicie o ComfyUI para recuperar um job sem conferir queue e history.

## Longos: rode em segundo plano

- Um job pode levar 10–40 min. Rode o script desanexado com log em arquivo
  (`logs/`), e acompanhe o log — nunca deixe o terminal bloqueado.
- Timeout de espera: 40 min por modelo; o wait pode ser poll de 5 s em
  `/history`.

## Uso no jogo (Babylon.js)

- `SceneLoader.AppendAsync('', url, scene)` + `@babylonjs/loaders/glTF`.
- Normalize a escala por altura/comprimento realista (cadeira de rodas ~1 m,
  maca ~1,9 m, cama ~2 m, mesa ~2 m, suporte de soro ~1,8 m) via bounding box.
- Apoie no chão (bounding box mínimo em Y = 0), ative `receiveShadows` e
  registre como shadow caster; ligue colisores invisíveis se preciso.
- Mantenha o prop procedural como fallback se o GLB falhar.

## Checklist de depuração

1. `Invalid image file` -> a imagem não está em `ComfyUI-Shared\input\`.
2. Modelo igual ao de exemplo -> campos fora de `inputs` ou seed repetida
   (cache).
3. GLB enorme (60 MB) -> `target_face_count` não reduzido (50k no workflow web).
4. `outputs` vazio no history -> confira a chave `"3d"` do nó 322 e o
   fallback: GLB mais novo em `ComfyUI-Shared\3d\`.
5. Timeout antes de 40 min = você cortou um job que ainda estava rodando.
