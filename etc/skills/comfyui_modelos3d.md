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
| Base da API | `http://127.0.0.1:8188` |
| Workflow base | `C:\projects\ai_playground\comfyui_workflows\3d_pixal3d_trellis2_image_to_model.json` |
| Pasta de ENTRADA que o LoadImage lê | `%LOCALAPPDATA%\Comfy-Desktop\ComfyUI-Shared\input\` |
| Pasta de SAÍDA | `%LOCALAPPDATA%\Comfy-Desktop\ComfyUI-Shared\3d\` (prefixo `3d/ComfyUI`) |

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
| `"186"` | DecimateMesh | `target_face_count`: default 700000 → **use ~40000** p/ web |
| `"288"` | PrimitiveInt | resolução de textura: default 4096 → **use 2048** (1024 p/ objetos pequenos) |
| `"224"` | BakeNormalMapFromMesh | `resolution` 1024 (opcional, alivia VRAM) |
| `"233"` | BakeAmbientOcclusion | `resolution` 1024 (opcional) |
| `"322"` | Save3DAdvanced | salva o GLB em `3d/` — NÃO mexa em `viewport_state` |

O `filename_prefix` do nó 322 é `"3d/ComfyUI"`: os arquivos saem como
`ComfyUI_00001.glb`, `ComfyUI_00002.glb`... em `ComfyUI-Shared\3d\`.

## Fluxo completo

1. **Imagem do objeto** (Krea, ver `comfyui_imagens.md`):
   prompt: `single [objeto], centered, full object visible, plain light
   gray background, studio lighting, three-quarter view, photorealistic,
   abandoned, rusty, horror` (1:1, 1 MP).
2. **Copiar a imagem** UMA a uma para `ComfyUI-Shared\input\` com nome estável
   (ex.: `hospicio_wheelchair.png`).
3. **Enviar o workflow Trellis** com os campos acima; timeout de **40 minutos
   por modelo** (o fluxo é lento e pesado). **Nunca cancele antes do timeout.**
4. **Concluído?** Consulte `/history/<prompt_id>`; o GLB sai na chave `"3d"`
   do nó `"322"` (não em `"images"`!). Baixe com `/view?...&type=output` ou
   copie de `ComfyUI-Shared\3d\`.
5. **Valide**: abra o GLB (triângulos ~40k, bounding box plausível, textura
   presente). Compare hash entre modelos diferentes — iguais = prompt não
   aplicado.

## Code (resumo do que está em `etc/skills/tools/teste_ponta_a_ponta.py`)

```python
fname = upload_image(png, "hospicio_<obj>.png")   # -> ComfyUI-Shared\input
wf = json.load(open(TRELLIS_JSON, encoding="utf-8"))
wf["122"]["inputs"]["image"] = fname
for k in ("3", "12", "18", "23"):
    wf[k]["inputs"]["seed"] = random_seed
wf["186"]["inputs"]["target_face_count"] = 40000
wf["288"]["inputs"]["value"] = 2048
# POST /prompt -> wait /history -> node "322" outputs["3d"][0]["filename"]
```

## Memória (RTX 5070 Ti 16 GB, RAM 64 GB, agente já ocupando recursos)

- Um trabalho POR VEZ, nunca em paralelo.
- Entre etapas (imagem -> 3D -> áudio), chame `POST /free` com
  `{"unload_models": true, "free_memory": true}` e aguarde ~20 s.
- Erro de memória? `/free`, espere 20 s e tente de novo com configuração
  menor (menos faces, textura 1024).
- ComfyUI parado de responder? NÃO reinicie: registre e encerre com o
  relatório do que já foi gerado.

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
3. GLB enorme (60 MB) -> `target_face_count` não reduzido (40k p/ web).
4. `outputs` vazio no history -> confira a chave `"3d"` do nó 322 e o
   fallback: GLB mais novo em `ComfyUI-Shared\3d\`.
5. Timeout antes de 40 min = você cortou um job que ainda estava rodando.