# Análise — Build de release e empacotamento (Electron/exe)

> Documento de ANÁLISE (nada foi desenvolvido). Objetivo: permitir que outra
> pessoa teste o jogo sem precisar de Node/npm.

## Estado atual do build

| Item | Medida |
|---|---|
| `npm run build` (Vite) | OK, ~5 s |
| `dist/` (só o app compilado) | **5,2 MB** (bundle JS ~5,4 MB, gzip ~1,2 MB) |
| `assets/` (o que o jogo carrega em runtime) | **451 MB** |
| — `models/*.glb` (10 ativos) | ~102 MB |
| — `assets/_bkp/` (backups antigos, NÃO usados) | ~350 MB |
| — `images/*.jpg` (14) | ~10 MB |
| — `audio/*.mp3` (8) | ~3 MB |
| — `textures/*.jpg` (7) | ~1 MB |

**Conclusão nº 1: o jogo NÃO está pronto para distribution.** O `dist/` do
Vite não inclui a pasta `assets/` (ela é carregada via `fetch`/URL em
runtime). Quem receber só o `dist/` vai jogar 100% procedural (fallback).

## Problemas encontrados

1. **Assets fora do build**: `index.html`/`src` carregam `assets/manifest.json`
   e os GLB/MP3/JPG por URL absoluta (`/assets/...`). Em release é preciso
   copiar `assets/` (sem `_bkp/`) para junto do `dist/` e servir tudo por um
   servidor estático.
2. **`_bkp/` pesa 350 MB** dentro de `assets/` — nunca deve ir pro pacote.
3. **Bundle único de 5,4 MB** (Babylon + loaders): funciona, mas o warning do
   Rollup é real; dá para dividir em chunks (não é bloqueante).
4. **Caminhos absolutos `/assets/...`**: quebram se o jogo for aberto via
   `file://` (Electron sem servidor). Precisa de caminho relativo (`./assets`)
   ou de um servidor embutido.
5. **WebGPU**: o jogo tenta WebGPU e cai para WebGL. Em Electron/WebView2 o
   suporte a WebGPU varia por versão do Windows — manter o fallback WebGL é
   obrigatório (já existe).
6. **Áudio exige gesto do usuário** (autoplay policy): já resolvido (clique no
   menu). Em Electron isso continua valendo.

## Opções de empacotamento

### Opção A — ZIP estático (mais simples, RECOMENDADA para começar)
- `npm run build` → copiar `dist/` + `assets/` (sem `_bkp`) → ZIP.
- Quem recebe extrai e roda **um** servidor estático local:
  `npx serve` (precisa de Node) OU um binário pequeno como
  `caddy.exe`/`http-server` embutido no ZIP, OU abrir com o servidor
  embutido do próprio jogo.
- Prós: zero trabalho extra, ~110 MB no ZIP (assets comprimem bem).
- Contras: usuário precisa de um passo para servir os arquivos.

### Opção B — Electron (exe instalável/portável) — o que você ouviu dizer
Funciona bem para esse caso e resolve o servidor automaticamente:

- **Como**: `electron` + `electron-builder`. O `main.js` cria um
  `BrowserWindow`, sobe um servidor estático embutido (ex.: `serve-handler`
  ou `express`) apontando para `dist/` + `assets/`, e carrega
  `http://localhost:<porta>` (ou `loadFile` se os caminhos forem relativos).
- **Prós**: duplo-clique no exe e joga; sem Node do usuário; empacota tudo.
- **Contras/exigências**:
  - Instalar `electron`, `electron-builder` (~200 MB de devDependencies).
  - Assinatura de código: sem assinatura o SmartScreen avisa (diz para
    "Executar mesmo assim"); não bloqueia, só assusta.
  - WebGPU em WebView2: depender do fallback WebGL (já existe no jogo).
  - Tamanho do instalador: Electron ~150–200 MB + assets ~110 MB ⇒ **~300 MB**.
  - `asar` empacota os arquivos, mas `fetch('/assets/...')` precisa de
    servidor mesmo dentro do asar — por isso o servidor embutido é o caminho.
- **Esforço estimado**: meio dia (config + servidor embutido + testar empacotar).

### Opção C — Tauri (exe menor)
- Rust no lugar do Electron: exe ~10–20 MB + assets.
- Contras: precisa do Rust toolchain na máquina de build; WebView2 ainda é
  necessário no Windows; curva de aprendizado maior que Electron.
- Só vale se o tamanho final importar muito.

### Opção D — Jogo web hospedado (itch.io etc.)
- ZIP estático + subir no itch.io (eles servem os arquivos). Zero empacotamento
  local; a pessoa só abre no navegador. Ótimo para "outra pessoa testar".
- Limitação: itch serve via HTTP (resolves o problema de `file://`).

## Recomendação

1. **Agora (esforço mínimo)**: gerar ZIP com `dist/` + `assets/` limpos
   (remover `_bkp/`) + um `INSTRUCOES.txt` mandando rodar `npx serve` ou
   abrir num servidor. Resolve 90% do caso "alguém quer testar".
2. **Depois, se quiser exe de verdade**: **Electron** (Opção B) é a escolha
   certa para este projeto — o jogo já é web, o fallback WebGL existe, e o
   servidor embutido elimina o problema de caminhos. Orçamento: ~300 MB e
   meio dia de trabalho.
3. **Independente da opção**: corrigir os caminhos para **relativos**
   (`./assets/...`) para o jogo funcionar via `file://` e sob qualquer
   servidor/subpasta. É pré-requisito de qualquer empacotamento.

## Checklist para um release real (quando Developfor)

- [ ] Remover `assets/_bkp/` do pacote (e do repo, se possível).
- [ ] Trocar URLs absolutas `/assets/...` por relativas.
- [ ] Script `npm run package` que monta `dist/` + `assets/` limpos.
- [ ] (Electron) `main.js` com servidor embutido + `electron-builder`.
- [ ] Testar em máquina limpa (sem Node) e em WebView2.
- [ ] Decidir sobre assinatura de código (SmartScreen).
- [ ] Considerar dividir o bundle (chunks) para o warning do Rollup sumir.