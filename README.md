# Hospício São Judas — 1974

Cena 3D de terror em **Babylon.js + TypeScript + WebGPU** (fallback automático para WebGL2).

- **Página do projeto (GitHub Pages):** https://joaovperin.github.io/hospicio-sao-judas/
- **Jogue no navegador (itch.io):** https://joaovperin.itch.io/hospicio-sao-judas

Cenário de hospital abandonado / hospício / necrotério. O jogo usa assets
gerados por IA (ComfyUI: Krea 2 Turbo, Trellis 2, Stable Audio 3) com
**fallback procedural** completo — se um asset faltar, o jogo continua.

## Como rodar (dev)

```bash
npm install     # instala dependencias
npm run dev     # webserver de desenvolvimento (vite)
```

Abra no navegador: **http://localhost:5173** e clique em "CLIQUE PARA JOGAR".

O menu permite alternar entre 60 FPS, Livre e 120 FPS. A resolução do 3D começa nativa e pode ser limitada separadamente a 900p, 720p ou 540p. O HUD continua na resolução da janela.

Com Chrome instalado, rode `npm run bench -- 1080` para comparar seis posições. Para medir o custo dos passes com a câmera girando na Radeon, use `npm run bench -- 720 --vendor=amd --motion --gpu-time`. Remova `--gpu-time` para comparar o loop e a vazão em lote. A [comparação visual](docs/performance/optimizer/2026-12-29-passe-principal.md) usa `--capture` em uma execução separada. Consulte [medições e limitações](DESEMPENHO.md) e o [roteiro de otimização para Babylon.js e Three.js](.agents/skills/game-render-performance/SKILL.md).

Build web de produção:

```bash
npm run build   # gera dist/
npm run preview # serve dist/ em http://localhost:4173
```

> **Atenção:** o `dist/` sozinho NÃO basta — o jogo carrega `assets/` em
> runtime (GLB, texturas, áudio, imagens). Para testar fora do dev, use o
> empacotamento Electron abaixo ou sirva `dist/` + `assets/` juntos.

## Publicar como jogo HTML5 no itch.io

Os caminhos de runtime são resolvidos em relação à URL da página. Isso funciona no Vite local, no servidor HTTP do Electron e dentro do iframe do itch.io.

```bash
npm ci
npm run build:itch
```

O ZIP sai em `release/Hospicio-Sao-Judas-<versao>-itch.zip`, com `index.html` na raiz, pronto para upload como **HTML Game**. A pasta `release/itch/` fica disponível para inspeção. O empacotador valida os hashes de `assets_map.json`, inclui só os arquivos oficiais e seleciona GLBs otimizados que ainda correspondem às origens.

`build:itch` e `release:all` geram os GLBs automaticamente. No primeiro uso, o perfil é `balanced`. Para escolher outro perfil, execute por exemplo `npm run assets:optimize -- --preset conservative` antes do build. O empacotador lê as configurações de `build/optimized-glb/optimization-report.json`, confere os hashes das origens e das cópias e refaz apenas modelos ausentes, alterados ou corrompidos. Se uma conversão falhar, corrija a causa e repita o comando. Os modelos concluídos ficam no cache. A opção antiga `--require-optimized` continua aceita.

Perfis do otimizador: `conservative` preserva todos os triângulos e reduz texturas para até 1536 px; `balanced` usa até 1024 px e simplificação moderada; `aggressive` usa até 512 px e simplificação maior. Os GLBs originais nunca são sobrescritos. Métricas de bytes, dimensões de texturas e triângulos ficam no relatório de otimização. Também é possível ajustar `--texture-size`, `--simplify-ratio`, `--simplify-error`, `--jpeg-quality` e `--files`.

O otimizador usa `@gltf-transform/cli` 4.2.1 via `npx` e Pillow para redimensionar texturas embutidas. O primeiro uso do `npx` requer acesso ao npm registry. O workflow Trellis para exportar novos modelos menores está em `etc/workflows/3d_pixal3d_trellis2_web_optimized.json`; ele não substitui a otimização dos GLBs existentes. Scripts e workflows do ComfyUI ficam em `etc/tools/` e `etc/workflows/`; veja [`etc/README.md`](etc/README.md) e `.agents/skills/`.

A publicação do ZIP no itch.io é manual.

Para este jogo, recomendo **Embed in page** com **960 × 540** (16:9), **Fullscreen Button**, **Click to Play** e **Mobile Friendly** ativados e **Scrollbars** desativado. Esse tamanho define a área inicial na página. O 3D acompanha a janela e respeita o limite escolhido no menu. No celular, o [itch.io inicia em tela cheia](https://itch.io/docs/creators/html5#support-for-mobile-html5-games). Em **Click to launch in fullscreen** também no desktop, não é preciso informar dimensões.

## Como distribuir (exe Windows — Electron)

O empacotamento gera um **exe portable** (não precisa instalar nada) com
Electron + servidor embutido, incluindo **somente os assets oficiais**
(listados e validados por hash em `assets_map.json`). Faça o build em Windows
com Node.js/npm instalados:

```powershell
npm ci
npm run release        # bump de patch + validações + build + empacota
npm run release:zip    # idem + ZIP do diretório empacotado
npm run release:all    # exe + ZIP Electron + ZIP HTML5 do itch.io
```

Ou diretamente:

```bash
python tools/build.py            # bump de versão patch automático
python tools/build.py --no-bump  # sem bump de versão
python tools/build.py --help     # opções disponíveis
```

Saída em `release/`:

- `Hospicio Sao Judas-<versao>-portable.exe` — exe único, duplo-clique e joga.
- `win-unpacked/` — pasta com o app desempacotado (para depurar).
- `Hospicio-Sao-Judas-<versao>-windows.zip` — cópia compactada de `win-unpacked/`.
- `Hospicio-Sao-Judas-<versao>-itch.zip` — HTML5 com os modelos otimizados.

Os dois pacotes Windows incluem o Electron e os GLBs originais. O `*-portable.exe`
extrai um arquivo 7z para uma pasta temporária ao abrir o jogo e limpa a pasta ao
sair. É prático para entregar um único arquivo. O `*-windows.zip` usa Deflate
com nível 1 para acelerar o build. Extraia a pasta inteira uma vez e abra
`Hospicio Sao Judas.exe` dentro dela. Essa opção evita a extração a cada partida.
Ambas dispensam a instalação de Node.js.
Para gerar também o ZIP do itch.io na mesma execução, use `npm run release:all`.
Esse comando faz o bump de versão uma vez no release Electron e usa a mesma
versão no ZIP HTML5. Para repetir sem incrementar, rode `npm run release:all -- --no-bump`.
A etapa web roda uma vez. Cada pacote recebe os índices de detalhe de seus próprios GLBs.
Mantenha a pasta `lod/` ao hospedar a versão web e use HTTPS para validar os arquivos.
Não distribua `release/stage/`, que é temporário de build.

O Vite inclui as bibliotecas do navegador no bundle. O Electron usa apenas módulos
embutidos na inicialização. Ao adicionar uma dependência nativa ao processo principal,
revise `dependencies` e `build.npmRebuild`. Veja o [registro de engenharia](APRENDIZADOS.md)
para conferir o que medir e como testar os dois pacotes.

O `electron/main.cjs` sobe um servidor estático embutido em
`http://127.0.0.1:8765` e abre o jogo numa janela — então funciona sem
Node instalado na máquina do jogador.

### Regras de assets no pacote

- **Somente** o que está em `assets_map.json` entra (com hash sha256 validado).
- `assets/_bkp/`, `backup_v1/`, `logs/` **nunca** entram (estão no `.gitignore`).
- Para regenerar/atualizar o mapa após gerar novos assets:
  `python tools/assets_map.py` (gera) e `--check` (valida hashes).

## Controles

No celular, jogue em **paisagem**. Deslize o analógico à esquerda para andar. Leve-o até a borda para correr e veja o aro acender. Recue para voltar a andar. Arraste à direita para olhar e toque na lanterna abaixo do FPS para ligar ou desligar a luz. Girar para retrato pausa a partida. Para retomar, volte à horizontal e toque em **Toque para jogar**.

No menu, mova o **analógico esquerdo** para destacar um botão. Aperte **A** (✕ no PlayStation) para confirmar ou **START** (Menu no Xbox, Options no PlayStation) para jogar direto, mesmo com outro botão em foco.

Durante o jogo, use o analógico esquerdo para andar e o direito para olhar. Para correr, pressione e mantenha o **analógico esquerdo (L3)** clicado enquanto anda. Solte o clique para voltar a andar. Aperte **B** (○ no PlayStation) para alternar a lanterna.

O jogo usa o mapeamento padrão da Gamepad API, incluindo Xbox/XInput, e mantém teclado e mouse disponíveis. Se o navegador ainda não reconhecer o controle, coloque o jogo em foco e pressione um botão. Em páginas incorporadas, o site precisa permitir o acesso ao controle.

| Tecla  | Ação             |
|--------|------------------|
| Mouse  | Olhar            |
| WASD   | Mover            |
| Shift  | Correr           |
| F      | Lanterna on/off  |
| ESC    | Pausa (menu)     |

Com `npm run dev`, **Opções Desenvolvedor** reúne o teste individual de sons e o controle de pós-processamento. A tecla `0` abre ou fecha o painel e `P` alterna os efeitos. O botão e esses atalhos ficam fora da versão publicada.

Para testar no Chrome, rode `node tools/test-controls.mjs`. O teste simula multitoque e um controle Xbox, verifica a navegação do menu, compara o deslocamento com L3, R3 e sem clique e confere teclado e mouse após a desconexão. Acrescente `--itch` para testar a pasta gerada por `npm run build:itch` com o controle em um iframe local e `--vendor=amd` para exigir uma GPU AMD no teste.

## Estrutura

- `src/main.ts` — bootstrap, detecção de WebGPU (fallback WebGL2)
- `src/game.ts` — engine, câmera FPS, colisões, pós-processamento, loop, loading
- `src/world.ts` — corredor, necropsia, quarto do hospício, layout narrativo
- `src/props.ts` — cadeira de rodas, macas, camas com tiras, gavetas frias, mesa de autópsia, soros, papéis
- `src/assets.ts` — carregamento de GLB/manifest com escala normalizada + fallback
- `src/textures.ts` — texturas procedurais (fallback dos assets gerados)
- `src/materials.ts` — materiais PBR (opacos, backface culling)
- `src/audio.ts` — som: trilha em loop, SFX posicionais, passos (Web Audio) + síntese
- `electron/main.cjs` — servidor embutido + janela do exe
- `tools/build.py` — pipeline de release (testa, builda, empacota)
- `tools/assets_map.py` — mapa oficial de assets com hash
- `etc/tools/` e `etc/workflows/` — utilitários locais e workflows do ComfyUI (veja [`etc/README.md`](etc/README.md))
- `.agents/skills/` — instruções reutilizáveis para ComfyUI, pipeline GLB e builds

## Documentação extra

- `AUDIO.md` — onde cada som é disparado.
- `BUILD_ANALISE.md` — análise de empacotamento (por que Electron, opções).
- `PROGRESSO.txt` — histórico da geração de assets via ComfyUI.

## Efeitos

ACES tone mapping, bloom, vinheta, grão de filme, aberração cromática,
névoa densa (exp2), fluorescentes piscando com defeito, luz vermelha de
emergência pulsando, sombras suaves na lanterna, poeira em suspensão,
gotejamento, head-bob.

---

## ☕ Autor & Apoio

Criado e mantido de forma independente por **[João V Perin](https://github.com/joaovperin)**.

Se o Hospício São Judas ajudou nos seus estudos ou você curtiu o experimento e quiser apoiar o desenvolvimento:
- **Jogue no itch.io:** https://joaovperin.itch.io/hospicio-sao-judas
- **Buy Me a Coffee:** https://buymeacoffee.com/joaovperin_dev
- **Pix (chave aleatória):** `81bed730-e279-4074-bcff-2162ac9391f9`
