# CONTEXT.md — Estado compactado do projeto (Hospício São Judas)

> Este arquivo resume TODO o estado do projeto para retomar o trabalho sem
> reler tudo. Leia ele primeiro ao continuar.

## O que é o projeto

Jogo de terror 3D em **Babylon.js + TypeScript + Vite** (WebGPU com fallback
WebGL2). Cenário: hospital abandonado/hospício/necrotério 1974. FPS com WASD,
lanterna, colisões. Assets visuais/sonoros gerados por IA via **ComfyUI local**
(Krea 2 Turbo, Trellis 2, Stable Audio 3) com **fallback procedural** completo.
Distribuição via **Electron** (exe portable Windows).

- Pasta: `C:\projects\ai_playground\hospicio-horror`
- Workflows ComfyUI: `C:\projects\ai_playground\comfyui_workflows\`
- ComfyUI: `http://127.0.0.1:8188` (sempre online nas sessões)
- Máquina: RTX 5070 Ti 16GB, 64GB RAM, Windows. Node v26, Python 3.13.

## Estado atual: TUDO FUNCIONANDO, versão 1.0.7

Último commit: `7406e05 fix(firefox+colisao)`. Release gerado:
`release/Hospicio Sao Judas-1.0.7-portable.exe` (~218MB, asar ~49MB).

**Pendências/possíveis próximos passos:**
- Usuário ainda NÃO confirmou que a tela preta do Firefox foi resolvida no
  1.0.7 (fix: pular WebGPU no Firefox + esconder menu no clique + timeout no
  precompile). Se vier preto de novo, pedir o console do Firefox (F12).
- Colisão "bater e parar" melhorada mas não confirmada 100% pelo usuário.
- Limpeza: `tools/diag_*.py`, `tools/debug_*.py`, `tools/fix_manifest_paths.py`,
  `tools/copy_body_img.py`, `tools/wait_body.py` são descartáveis (debug).
- Ferramentas ComfyUI e de assets ficam em `etc/tools/`; workflows usados ficam
  em `etc/workflows/`. As skills do projeto ficam em `.agents/skills/`.

## Estrutura de arquivos

```
src/
  main.ts        boot: probe WebGPU real; Firefox pula WebGPU (bug tela preta);
                 fallback WebGL2 usa canvas NOVO (reusado fica corrompido)
  game.ts        engine, câmera FPS, colisões, pipeline, loading, precompile
                 shaders, toggle FPS (60/LIVRE), begin() esconde menu no clique
  world.ts       corredor + necropsia + quarto; colisores dedicados (caixa
                 invisível com pad 0.12) em vez de marcar a caixa visual
  props.ts       cadeira de rodas, maca, cama, mesa autópsia, soro, papéis
                 (procedural; cria TransformNode 'root' interno!)
  assets.ts      placeModel (GLB→escala normalizada, colisor pad 0.25/min 0.6/
                 altura min 0.9), loadManifest, assetTexture; desativa
                 procedural (filhas diretas + TransformNodes internos) quando
                 GLB carrega
  materials.ts   PBR opacos, backFaceCulling=true, maxSimultaneousLights=6
  audio.ts       trilha loop + SFX posicionais + passos + síntese (fallback)
  textures.ts    texturas procedurais (canvas)
  lightDirector.ts  culling de luzes por distância
electron/main.cjs  servidor embutido 127.0.0.1:8765; resolveRoot() tenta
                 pasta do exe → resourcesPath → dev (extraFiles copia dist/ e
                 assets/ para FORA do asar, ao lado do exe)
tools/           build.py (release), assets_map.py (mapa+hash), comfy_client.py,
                 generate_assets.py, teste_ponta_a_ponta.py, run_lote.py,
                 inspect_glb.py + vários diag/debug descartáveis
etc/tools/       cliente e utilitários locais do ComfyUI, otimização GLB e ZIP
                 HTML5 do itch.io
etc/workflows/   workflows ComfyUI versionados usados pelo pipeline
.agents/skills/  comfyui-local, glb-asset-pipeline e game-release
assets/          manifest.json (32 assets), textures/, images/, models/, audio/
                 _bkp/ = backups ANTIGOS (~350MB) NUNCA entrar em build/git
assets_map.json  33 entradas (32 assets + manifest.json) com sha256 — fonte da
                 verdade do que entra no release
```

## Bugs históricos e suas causas (NÃO REPETIR)

1. **Arquivos de IA saíam todos iguais**: campos escritos fora de
   `node["inputs"]` no workflow API → ComfyUI ignorava e usava prompt/seed de
   exemplo + cache. SEMPRE `wf[nó]["inputs"][campo]`.
2. **HTTP 400 "Invalid image file" no Trellis**: LoadImage só lê de
   `ComfyUI-Shared\input` (o `--input-directory` real), NÃO `Comfy-Desktop\input`.
3. **Grafo abortava em silêncio (sem SaveImage)**: `aspect_ratio` fora do COMBO
   exato do ResolutionSelector (`"16:9 (Widescreen)"`, não `"16:9 (Landscape)"`).
4. **History do Save3DAdvanced**: GLB sai na chave `"3d"` do nó 322 (não `"images"`).
5. **Electron `require is not defined`**: package.json tem `"type":"module"` →
   main precisa ser `.cjs`.
6. **Tela preta no exe (404)**: `extraFiles` copia dist/assets para FORA do
   asar; main.cjs procurava dentro. + `manifest.json` não estava no mapa de
   assets (jogo precisa dele em runtime).
7. **Tela preta no Firefox**: WebGPU da Babylon é instável no Firefox (renderiza
   preto sem lançar erro). Fix: `isFirefox()` → pula WebGPU, vai WebGL2.
   Também: menu só sumia no pointerlockchange (Firefox pode não disparar) →
   `begin()` esconde o menu imediatamente.
8. **Sobreposição de props**: procedural cria TransformNode 'root' interno;
   desativar só filhas diretas deixava o procedural visível sob o GLB.
9. **Passar por cima de macas/cadeiras**: ellipsoid da câmera começava alto.
   Agora: ellipsoid (0.15, 1.0, 0.15), offset Y -0.4.
10. **Shader PBR excedia uniforms (WebGL2)**: limitar `maxSimultaneousLights=6`.
11. **Stutter ao andar**: compilação de shaders sob demanda → precompile no
    loading (forceCompilationAsync por material + warmup de render em 5 pontos,
    timeout global 12s).

## Comandos essenciais

```bash
# dev
npm run dev            # vite, http://localhost:5173
npm test               # vitest (29 testes, 4 arquivos)
npm run build          # tsc + vite build → dist/

# release (bump patch + testes + build + mapa hash + electron-builder)
python tools/build.py            # ou: npm run release
python tools/build.py --no-bump  # sem bump
python tools/assets_map.py       # (re)gera assets_map.json
python tools/assets_map.py --check

# assets via ComfyUI (lote retomável)
python tools/run_lote.py [--only textures|images|models|audio]
# logs em logs/lote.log; erros em logs/erros.txt

# testar exe empacotado
start release\win-unpacked\"Hospicio Sao Judas.exe"
python tools/check_running.py    # confere servidor 8765 (index/manifest/GLB 200)
```

## Convenções de trabalho (do prompt_comfyui.md, ainda válidas)

- Trabalho autônomo até o fim, sem perguntas (exceto dúvida real — usuário
  pediu para perguntar em caso de dúvida).
- Backup antes de mudanças grandes: `backup_v1/` já existe (src + index.html).
- `PROGRESSO.txt` mantido com status das tarefas.
- Comandos longos em segundo plano com log em `logs/`, nunca bloquear terminal
  >2min. O timeout de 600s do shell NÃO mata processos desanexados
  (Start-Process) — apenas o comando de espera; reler o log depois.
- Rodar UM trabalho de IA por vez; `/free` entre etapas; timeout 40min p/ Trellis.
- Bump de versão patch no package.json a cada alteração (build.py faz automático).
- Só assets do `assets_map.json` entram no release; `_bkp`/`backup_v1`/`logs`
  nunca (estão no .gitignore).
- Skills em `.agents/skills/` documentam o pipeline ComfyUI, GLB e build/release.

## Regras de áudio (AUDIO.md)

- Clique no menu → trilha loop + camadas sintetizadas.
- Andando → passos (sincronizados com bob da câmera).
- A cada 6-20s → 1 SFX posicional aleatório em 7 pontos do mapa.
- Luz de emergência pulsando → tensão no ganho mestre.
- ESC → pausa (suspend do AudioContext).

## Controles

WASD move, Shift corre, F lanterna, ESC pausa/menu. Menu tem botões de
volume e toggle FPS (60 ↔ LIVRE).
