# Skill: Usar o ComfyUI via API HTTP (visão geral)

Guia-mestre para um agente conversar com o ComfyUI local sem MCP:
endpoints, formato de workflow, memória, longos em segundo plano e como
criar um lote retomável. As skills específicas estão em:

- `comfyui_imagens.md` — texto para imagem (Krea 2 Turbo)
- `comfyui_texturas.md` — texturas tileable + pré-processamento
- `comfyui_modelos3d.md` — imagem para modelo 3D (Trellis 2)

## Conexão

| Item | Valor |
|---|---|
| Base | `COMFYUI_BASE_URL` or `http://127.0.0.1:8188` |
| Health check | `GET /system_stats` |
| Workflows (formato API) | `etc/skills/workflows/`; override: `COMFYUI_WORKFLOW_DIR` |
| Entrada (LoadImage) | `%LOCALAPPDATA%\Comfy-Desktop\ComfyUI-Shared\input\`; override: `COMFYUI_INPUT_DIR` |
| Saída | `%LOCALAPPDATA%\Comfy-Desktop\ComfyUI-Shared\`; override: `COMFYUI_OUTPUT_DIR` |

## Endpoints

| Método | Rota | Payload / uso |
|---|---|---|
| GET | `/system_stats` | servidor vivo? versão, RAM |
| POST | `/prompt` | `{"prompt": <workflow>, "client_id": <uuid>}` → `{"prompt_id"}` |
| GET | `/history/<prompt_id>` | polling até `status.completed == true`; outputs por nó |
| GET | `/queue` | `queue_running`, `queue_pending` |
| GET | `/view?filename=&subfolder=&type=output` | baixar arquivo (type `temp` = preview) |
| POST | `/free` | `{"unload_models": true, "free_memory": true}` — liberar VRAM/RAM |
| POST | `/interrupt` | **evitar**: cancelar job que pode estar a minutos de finir |

## Formato API do workflow (a regra que mais causa bug)

```json
{ "30:19": { "inputs": { "value": "..." }, "class_type": "..." } }
```

- Todo campo é `node["inputs"][campo]`. Fora de `inputs` o ComfyUI ignora
  silenciosamente e roda com o valor de EXEMPLO do arquivo.
- Carregue o JSON do workflow, altere SOMENTE os campos documentados, envie.
- Se um POST retornar `400 prompt_outputs_failed_validation`, o `/history`
  nem sempre detalha; leia `node_errors` do corpo do erro (ex.: LoadImage
  com imagem inexistente na pasta de input).

## Cache (por que tudo saiu igual)

Entradas idênticas a um job anterior => `execution_cached` no log e o
resultado antigo volta em segundos. Mitigação: trocar `seed` (Krea: nó
`30:3`; Trellis: nós `3/12/18/23`; Stable Audio: nó `52:3`).

## Memoria e concorrencia

- Confira a VRAM disponivel em `/system_stats` antes de enfileirar um modelo pesado.
- Rode um job por vez neste servidor. Entre etapas, use `POST /free` e aguarde a liberacao antes do proximo job pesado.
- Em falha de memoria, libere memoria e reduza faces ou resolucao; mantenha o original do workflow.
- Se o servidor parar de responder, nao reinicie automaticamente. Registre o estado e preserve os outputs concluidos.

## Jobs longos sem bloquear o terminal

- O Trellis pode levar ate 40 minutos; o cliente consulta `/history` a cada 5 segundos e nao cancela ao atingir timeout.
- Para iniciar o lote em segundo plano, rode `python etc/skills/tools/run_lote.py --only models`. O launcher retorna com o PID; acompanhe `logs/lote.log`.
- Se o timeout ocorrer, confira ComfyUI e history antes de tentar de novo. Nao envie um job duplicado enquanto o primeiro ainda estiver rodando.

## Lote retomável (padrão usado em `tools/generate_assets.py`)

- `assets_plan.json`: lista de itens `{id, tipo, prompt, destino, ...}`.
- Regras: pula item cujo destino já existe; cada item em try/except; erros
  vão para `logs/erros.txt`; até 2 retentativas no fim; `POST /free` entre
  tentativas; tudo gravado em `assets/` + `assets/manifest.json`
  (id, tipo, arquivo, tamanho, status); log com horário.

## Validação de resultado (sempre!)

1. Arquivo existe e tem tamanho > 0.
2. SHA-256 idêntico indica arquivo idêntico; confira também o preview, pois
   objetos ou imagens podem coincidir por acaso.
3. Imagem: olhe se bate com o prompt. GLB: triângulos e bounding box
   plausíveis (`etc/skills/tools/inspect_glb.py <arquivo.glb>`). Áudio:
   duração e conteúdo.

## Passos de bootstrap (pipeline já pronto NESTA pasta de skills)

- `etc/skills/tools/comfy_client.py` — ping, upload de imagem, enfileirar,
  esperar com timeout/log, baixar saída, `/free`.
- `etc/skills/tools/teste_ponta_a_ponta.py` — prova de pipeline (1 de cada tipo).
- `etc/skills/tools/generate_assets.py` + `assets_plan.json` (na raiz do
  projeto) — lote completo.
- `etc/skills/tools/run_lote.py` — inicia um processo desanexado e registra o PID.
- `etc/skills/tools/inspect_glb.py <arquivo.glb>` — valida GLB (triângulos,
  bounding box, texturas).

As tools calculam a raiz do projeto (`hospicio-horror/`) a partir da própria
posição e funcionam de qualquer cwd. Uso típico, a partir da raiz do jogo:

```
python etc\skills\tools\teste_ponta_a_ponta.py
python etc\skills\tools\run_lote.py                 # lote inteiro
python etc\skills\tools\run_lote.py --only models   # so modelos
```
