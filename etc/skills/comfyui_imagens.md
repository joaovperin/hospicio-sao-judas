# Skill: Gerar IMAGENS com o ComfyUI (Krea 2 Turbo — texto para imagem)

Esta skill ensina um agente a gerar imagens a partir de texto usando o
ComfyUI local, via API HTTP, sem MCP e sem instalar pacotes.

## Quando usar

- Texturas (tileable), cartazes, quadros, arte de tela de título, papéis,
  referências para modelos 3D (imagem de objeto sobre fundo neutro).

## Servidor e diretórios

| Item | Valor |
|---|---|
| Base da API | `http://127.0.0.1:8188` |
| Workflow base (formato API) | `C:\projects\ai_playground\comfyui_workflows\image_krea2_turbo_t2i.json` |
| Pasta de SAÍDA do ComfyUI | `%LOCALAPPDATA%\Comfy-Desktop\ComfyUI-Shared\` (subpasta do `filename_prefix`) |
| Pasta de ENTRADA (para LoadImage) | `%LOCALAPPDATA%\Comfy-Desktop\ComfyUI-Shared\input\` — **é esta que o servidor lê** (confirmado por teste: arquivo só em `Comfy-Desktop\input\` gera "Invalid image file") |

> Regra de ouro: nunca trabalhe fora da pasta do projeto, exceto ler os
> workflows, copiar imagens UMA a UMA para a pasta de entrada e ler a pasta
> de saída do ComfyUI.

## Regra mais importante: formato API

Os workflows exportados em "formato API" têm esta forma:

```json
{
  "30:19": { "inputs": { "value": "..." }, "class_type": "PrimitiveStringMultiline" },
  ...
}
```

**Todos os campos vivem dentro de `node["inputs"]`.** Escrever
`wf["30:19"]["value"]` (sem `inputs`) NÃO dá erro: o ComfyUI ignora o campo
inexistente e roda com o valor de EXEMPLO do workflow. Sintoma clássico:
todas as gerações saem iguais / com o tema do exemplo. Sempre:

```python
wf[node_id]["inputs"][campo] = valor
```

## Nós que importam (ID -> campo em `inputs`)

| Nó | Classe | O que mexer |
|---|---|---|
| `"30:19"` | PrimitiveStringMultiline | `value` = prompt do usuário |
| `"30:3"` | KSampler | `seed` — **troque a cada geração** |
| `"49"` | ResolutionSelector | `aspect_ratio` (opções EXATAS do COMBO: `"1:1 (Square)"`, `"2:3 (Portrait Photo)"`, `"3:2 (Photo)"`, `"3:4 (Portrait Standard)"`, `"4:3 (Standard)"`, `"9:16 (Portrait Widescreen)"`, `"16:9 (Widescreen)"`, `"21:9 (Ultrawide)"`) e `megapixels`. Valor inválido faz o grafo abortar em silêncio (roda só o preview de texto, sem SaveImage) |
| `"29"` | SaveImage | `filename_prefix` — use um prefixo por asset (ex.: `"hospicio/tex_tile"`) |
| `"30:24"` | PrimitiveBoolean | "Refine Prompt" — deixar como está no arquivo original |
| `"30:23"` | PrimitiveBoolean | LoRA — deixar como está no arquivo original |

O prompt do usuário passa por um LLM que reescreve (Refine Prompt), então
não precisa caprichar em estilo se o refine estiver ligado; para controle
fino, desligue o refine.

## Como chamar (Python puro, urllib)

```python
import json, urllib.request, uuid

BASE = "http://127.0.0.1:8188"
CLIENT_ID = str(uuid.uuid4())

wf = json.load(open(WORKFLOW_PATH, encoding="utf-8"))
wf["30:19"]["inputs"]["value"] = PROMPT
wf["30:3"]["inputs"]["seed"] = RANDOM_SEED      # troque sempre!
wf["49"]["inputs"]["aspect_ratio"] = "1:1 (Square)"
wf["49"]["inputs"]["megapixels"] = 1
wf["29"]["inputs"]["filename_prefix"] = "hospicio/tex_tile"

req = urllib.request.Request(
    BASE + "/prompt",
    data=json.dumps({"prompt": wf, "client_id": CLIENT_ID}).encode(),
    headers={"Content-Type": "application/json"},
)
prompt_id = json.loads(urllib.request.urlopen(req, timeout=60).read())["prompt_id"]
```

## Endpoints

| Método | Rota | Uso |
|---|---|---|
| GET | `/system_stats` | checar se o servidor responde |
| POST | `/prompt` | `{"prompt": <workflow>, "client_id": ...}` → `{"prompt_id": ...}` |
| GET | `/history/<prompt_id>` | consulta; concluído quando `status.completed == true` |
| GET | `/view?filename=..&subfolder=..&type=output` | baixa o arquivo gerado |
| GET | `/queue` | `queue_running` / `queue_pending` |
| POST | `/free` | `{"unload_models": true, "free_memory": true}` — liberar VRAM entre etapas |

## Cache do ComfyUI (pegadinha serious)

Se você enviar um prompt com entradas IGUAIS a um já executado, o ComfyUI
devolve o resultado do cache em segundos (log `execution_cached`). Trocar a
`seed` resolve. Se todas as suas gerações "terminaram em 5 segundos", algo
não foi aplicado (veja a regra do `inputs`).

## Saída

- O PNG sai em `ComfyUI-Shared\<filename_prefix>_00001_.png`.
- No `/history`, os nós de preview salvam com `type: "temp"`; o SaveImage
  (nó `"29"`) salva com `type: "output"`. Prefira os `output`.
- Verifique o resultado: abra a imagem e confira se reflete o prompt.

## Boas práticas de prompt

- Textura tileable: comece com "seamless tileable texture, ..., flat,
  top-down view, no perspective, no objects".
- Objeto para Trellis 2 (ver skill de modelos 3D): "single [objeto],
  centered, full object visible, plain light gray background, studio
  lighting, three-quarter view, photorealistic".
- Prompts em inglês funcionam melhor.

## Checklist de depuração (gerações erradas/iguais/sem arquivo)

1. Confirme que os campos foram escritos em `node["inputs"][...]`.
2. Confira a seed: se igual à do exemplo, o cache devolve a mesma imagem.
3. Olhe o log do job em `/history` (`execution_cached` = tudo reaproveitado).
4. `execution_success` mas outputs só com preview de texto (sem SaveImage)
   = algum input com valor inválido (ex.: `aspect_ratio` fora do COMBO).
   O grafo aborta em silêncio. Compare com `/object_info/<Classe>`.
5. Valide o arquivo salvo (tamanho em disco, hash entre gerações diferentes).