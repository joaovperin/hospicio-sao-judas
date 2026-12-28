# Prompt: Melhoria visual e sonora do hospício com ComfyUI

Você está continuando um jogo de terror em Babylon.js que já existe na pasta do projeto: `C:\projects\ai_playground\hospicio-horror`. Esta é uma conversa nova e curta: comece lendo esses arquivos para entender o estado atual. O objetivo desta etapa é melhorar MUITO o visual e o som usando o meu ComfyUI local, que já está aberto. Trabalhe da forma autônoma até o fim, sem me fazer perguntas e sem pedir confirmação. Não pare até tudo estar pronto e funcionando. Eu não estarei presente.

## REGRAS GERAIS

- Escreva direto, sem explicações longas. Edite os arquivos de forma pontual; não reescreva arquivos grandes sem necessidade.
- Trabalhe só dentro da pasta do projeto. Exceções permitidas: ler os workflows, copiar UMA imagem por vez para as pastas de entrada do ComfyUI e ler a pasta de saída dele (`%LOCALAPPDATA%\Comfy-Desktop\ComfyUI-Shared\`). Nunca apague nem altere meus modelos, workflows originais ou arquivos fora do projeto.
- Não baixe nem instale nada. O Python padrão já existe.
- NÃO mexa na jogabilidade que já funciona (WASD, lanterna, câmera, colisão).
- Antes de qualquer mudança, copie `index.html` e a pasta `js` para `backup_v1` dentro do projeto.
- Crie e mantenha `PROGRESSO.txt` (lista de tarefas com status). Se o seu contexto for resumido ou a conversa reiniciar, releia `PROGRESSO.txt` e os arquivos antes de continuar.
- Comandos longos devem rodar em segundo plano com log em arquivo (pasta `logs`), e você acompanha o log. Nunca deixe o terminal bloqueado por mais de 2 minutos.

## COMO FALAR COM O COMFYUI (sem MCP)

- O ComfyUI está em `http://127.0.0.1:8188`. Use a API HTTP dele com Python (urllib, sem instalar pacotes): `POST /prompt` com `{"prompt": <workflow>, "client_id": ...}`; consulte `GET /history/<prompt_id>` até concluir; baixe os arquivos com `GET /view?filename=...&subfolder=...&type=output` (ou copie da pasta output).
- Crie `tools/comfy_client.py` com funções: checar servidor (`GET /system_stats`), enfileirar, esperar com timeout e log, baixar arquivos e liberar memória (`POST /free` com `{"unload_models": true, "free_memory": true}`).
- Rode UM trabalho por vez, nunca em paralelo. Entre etapas diferentes (imagem, 3D, áudio) chame `/free`.
- Memória: esta máquina tem uma RTX 5070 Ti 16 GB e 64 GB de RAM, e você (Strato) já está ocupando quase toda a VRAM e a RAM. Pode dar erro de memória ou lentidão. Se um trabalho falhar por memória, chame `/free`, espere 20 segundos e tente de novo com configuração menor. Se o ComfyUI parar de responder, NÃO tente reiniciá-lo: registre em `PROGRESSO.txt` e encerre com o relatório do que já foi gerado.

## WORKFLOWS (já exportados em formato API)

Pasta: `C:\projects\ai_playground\comfyui_workflows`

USE SEMPRE estes arquivos como base: carregue o JSON, altere só os campos abaixo e envie. Não monte workflows do zero. Os IDs vêm do meu export; confirme lendo o JSON.

### 1) image_krea2_turbo_t2i.json (texto para imagem, Krea 2 Turbo)

- Prompt do usuário: nó `"30:19"` (campo `value`).
- Seed: nó `"30:3"` (campo `seed`). Troque a cada geração.
- Tamanho: nó `"49"` (`aspect_ratio`, megapixels). Deixe "Refine Prompt" (30:24) e LoRA (30:23) como estão (false).
- Salva em: nó `"29"` (`filename_prefix`). Use um prefixo por asset.

### 2) 3d_pixal3d_trellis2_image_to_model.json (imagem para modelo 3D, Trellis 2)

- Imagem de entrada: nó `"122"` (LoadImage, campo `image`). O arquivo precisa estar na pasta input do ComfyUI.
- Seeds: nós 3, 12, 18 e 23 (KSampler). Troque a cada geração.
- IMPORTANTE para jogo web: o nó `"186"` (DecimateMesh) está com `target_face_count` 700000: reduza para cerca de 40000. O nó `"288"` (resolução de textura) está em 4096: use 2048 (1024 para objetos pequenos).
- Não altere o campo `viewport_state` dos nós de preview e salvamento. O GLB é salvo pelo nó `"322"` (Save3DAdvanced); confirme o formato e o caminho final no `/history`. Se não achar, procure o `.glb` mais novo em `ComfyUI\output\3d`.
- Esse fluxo é lento e pesado. Dê timeout de 40 minutos por modelo e nunca cancele antes.

### 3) audio_stable_audio_3_medium.json (Stable Audio 3)

- Descrição do som: nó `"52:31"` (`value`). Categoria: nó `"52:43"` (`choice`: Music, Instrument, SFX, One-shot).
- Duração em segundos: nó `"52:36"` (`value`). Seed: nó `"52:3"`. Reprompt: nó `"52:35"` (deixe false).
- Leia as ligações do JSON para confirmar que o texto chega ao codificador; se não chegar com o reprompt desligado, ajuste o necessário.
- Salva pelo nó `"57"` (mp3). Escreva os prompts de áudio em INGLÊS, curtos e objetivos (ex.: "heavy wooden door creaking slowly, empty hospital, reverb").
- NÃO use o Yue2.

## PASSO 0: TESTE DE PONTA A PONTA (obrigatório, antes do lote)

Gere UM de cada para provar que o pipeline funciona: 1 textura (Krea), 1 modelo 3D (cadeira de rodas, a partir de uma imagem do Krea) e 1 efeito sonoro (gotejamento). Confira cada resultado: olhe a imagem, abra o GLB e veja se é um objeto reconhecível, e confira se o áudio existe e tem duração. Se algo falhar, diagnostique, corrija o script e tente de novo (até 3 vezes por item); registre em `PROGRESSO.txt`. Só depois siga para o lote.

## LOTE (script único e RETOMÁVEL)

Crie `assets_plan.json` com a lista de tudo o que será gerado (id, tipo, prompt, destino) e `tools/generate_assets.py`, que lê esse plano e gera na ordem: texturas, imagens de ambientação, objetos 3D, áudio. Requisitos do script:

- Retomável: se o arquivo de destino já existe, pula. Pode ser reiniciado a qualquer momento.
- Cada item em try/except: um erro não derruba o lote; registra em `logs/erros.txt` e segue; tenta de novo no final (até 2 retentativas).
- Grava tudo em `assets/` (`assets/textures`, `assets/images`, `assets/models`, `assets/audio`) e escreve `assets/manifest.json` com cada asset (id, tipo, arquivo, tamanho, status).
- Loga o progresso com horário.

## O QUE GERAR

- **Texturas** (Krea, 1:1, 1 MP; prompt em inglês, "seamless tileable texture, flat, top-down view, no perspective, no objects"): azulejo hospitalar sujo e rachado, parede descascada, concreto manchado, piso de linóleo velho, metal enferrujado, manchas de umidade, teto de placas. Converta para JPG/WebP de 1024 a 2048 px e suavize as bordas (blend/crossfade) com Pillow, se ele existir; se não existir, use o que o Krea gerar.
- **Imagens de ambientação**: 5 quadros/cartazes antigos e avisos de hospital, 1 arte de tela de título (logotipo e cena sombria), 1 prontuário/papel.
- **Objetos 3D** (Krea gera a imagem do objeto, depois Trellis 2): prompt de imagem em inglês, "single [object], centered, full object visible, plain light gray background, studio lighting, three-quarter view, photorealistic, abandoned, rusty, horror". Ordem de prioridade: 1 cadeira de rodas, 2 maca, 3 cama hospitalar enferrujada, 4 mesa de autópsia, 5 suporte de soro, 6 armário de remédios, 7 carrinho médico, 8 cadeira velha, 9 gaveteiro de câmara fria, 10 corpo coberto por lençol (apenas formas sob o pano, sem gore explícito).
- **Áudio** (Stable Audio 3, categoria SFX, 4 a 8 s cada, e Music para a trilha): porta rangendo, gotejamento, zumbido de lâmpada fluorescente, passos em azulejo, respiração distante, vento em corredor, batida metálica distante, trilha ambiente de terror (Music, 60 s se o limite permitir, para loop).

## DEPOIS DO LOTE: INTEGRAÇÃO NO JOGO

- Use a mesma versão do Babylon.js já presente, mais o GLTFLoader. O jogo roda por servidor local (`npm run dev`).
- Texturas: troque as texturas procedurais pelas geradas (repeat adequado, anisotropia, sRGB).
- Modelos: carregue os GLB, normalize a escala por altura/comprimento realista (cadeira de rodas ~1 m de altura, maca ~1,9 m de comprimento, cama ~2 m, mesa ~2 m, suporte de soro ~1,8 m), corrija a orientação, ative sombras, use clones/instâncias para repetir e ligue à colisão que já existe (leia os arquivos para ver como funciona).
- Substitua os objetos procedurais correspondentes de `props.js` e mantenha os procedurais como fallback se um GLB falhar ao carregar.
- Imagens: quadros e cartazes nas paredes, tela de título e menu inicial com a arte gerada.
- Áudio: trilha em loop, efeitos com PositionalAudio (porta, gotejamento, lâmpada) e passos ao andar; volume ajustável; iniciar só após o clique do jogador.
- Tela de loading enquanto carrega; manter 60 fps (se pesar, reduza faces ou texturas e registre).
- Se algum asset não existir no manifest, use o procedural antigo.

## REVISÃO FINAL

Confira: arquivos existem, caminhos corretos, sem erros no console (revise o código), WASD/lanterna/câmera funcionando e jogo abrindo pelo servidor local. Atualize `PROGRESSO.txt`. Escreva um resumo curto: o que foi gerado, o que falhou e por quê, e como abrir o jogo.