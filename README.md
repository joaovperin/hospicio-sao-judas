# Hospício São Judas — 1974

Cena 3D de terror em **Babylon.js + TypeScript + WebGPU** (fallback automático para WebGL2).

Cenário de hospital abandonado / hospício / necrotério. O jogo usa assets
gerados por IA (ComfyUI: Krea 2 Turbo, Trellis 2, Stable Audio 3) com
**fallback procedural** completo — se um asset faltar, o jogo continua.

## Como rodar (dev)

```bash
npm install     # instala dependencias
npm run dev     # webserver de desenvolvimento (vite)
```

Abra no navegador: **http://localhost:5173** e clique em "CLIQUE PARA JOGAR".

Build web de produção:

```bash
npm run build   # gera dist/
npm run preview # serve dist/ em http://localhost:4173
```

> **Atenção:** o `dist/` sozinho NÃO basta — o jogo carrega `assets/` em
> runtime (GLB, texturas, áudio, imagens). Para testar fora do dev, use o
> empacotamento Electron abaixo ou sirva `dist/` + `assets/` juntos.

## Como distribuir (exe Windows — Electron)

O empacotamento gera um **exe portable** (não precisa instalar nada) com
Electron + servidor embutido, incluindo **somente os assets oficiais**
(listados e validados por hash em `assets_map.json`).

```bash
npm run release        # bump de patch + testes + build + empacota
npm run release:zip    # idem + ZIP do diretorio empacotado
```

Ou diretamente:

```bash
python tools/build.py            # bump de versao patch automatico
python tools/build.py --no-bump  # sem bump
```

Saída em `release/`:
- `Hospicio Sao Judas-<versao>-portable.exe` — exe único, duplo-clique e joga.
- `win-unpacked/` — pasta com o app desempacotado (para depurar).

O `main.js` do Electron sobe um servidor estático embutido em
`http://127.0.0.1:8765` e abre o jogo numa janela — então funciona sem
Node instalado na máquina do jogador.

### Regras de assets no pacote

- **Somente** o que está em `assets_map.json` entra (com hash sha256 validado).
- `assets/_bkp/`, `backup_v1/`, `logs/` **nunca** entram (estão no `.gitignore`).
- Para regenerar/atualizar o mapa após gerar novos assets:
  `python tools/assets_map.py` (gera) e `--check` (valida hashes).

## Controles

| Tecla  | Ação             |
|--------|------------------|
| Mouse  | Olhar            |
| WASD   | Mover            |
| Shift  | Correr           |
| F      | Lanterna on/off  |
| ESC    | Pausa (menu)     |

## Estrutura

- `src/main.ts` — bootstrap, detecção de WebGPU (fallback WebGL2)
- `src/game.ts` — engine, câmera FPS, colisões, pós-processamento, loop, loading
- `src/world.ts` — corredor, necropsia, quarto do hospício, layout narrativo
- `src/props.ts` — cadeira de rodas, macas, camas com tiras, gavetas frias, mesa de autópsia, soros, papéis
- `src/assets.ts` — carregamento de GLB/manifest com escala normalizada + fallback
- `src/textures.ts` — texturas procedurais (fallback dos assets gerados)
- `src/materials.ts` — materiais PBR (opacos, backface culling)
- `src/audio.ts` — som: trilha em loop, SFX posicionais, passos (Web Audio) + síntese
- `electron/main.js` — servidor embutido + janela do exe
- `tools/build.py` — pipeline de release (testa, builda, empacota)
- `tools/assets_map.py` — mapa oficial de assets com hash
- `etc/skills/` — skills de uso do ComfyUI (imagens, texturas, modelos 3D, API) + tools

## Documentação extra

- `AUDIO.md` — onde cada som é disparado.
- `BUILD_ANALISE.md` — análise de empacotamento (por que Electron, opções).
- `PROGRESSO.txt` — histórico da geração de assets via ComfyUI.

## Efeitos

ACES tone mapping, bloom, vinheta, grão de filme, aberração cromática,
névoa densa (exp2), fluorescentes piscando com defeito, luz vermelha de
emergência pulsando, sombras suaves na lanterna, poeira em suspensão,
gotejamento, head-bob.