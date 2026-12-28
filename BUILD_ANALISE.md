# Análise — Build de release e empacotamento (Electron/exe)

> Documento de referência. Os tamanhos acima são uma medição anterior; os
> paths relativos e o empacotador HTML5 descritos abaixo já estão implementados.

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

**O `dist/` sozinho não é um pacote completo.** Ele não inclui os assets
carregados em runtime. `npm run build:itch` agora junta o build aos assets
oficiais e gera um ZIP jogável.

## Problemas encontrados

1. **Assets fora do build**: `dist/` não inclui os GLB/MP3/JPG carregados em
   runtime. O empacotador precisa copiar os assets oficiais junto ao `dist/`.
2. **`_bkp/` pesa 350 MB** dentro de `assets/` — nunca deve ir pro pacote.
3. **Bundle único de 5,4 MB** (Babylon + loaders): funciona, mas o warning do
   Rollup é real; dá para dividir em chunks (não é bloqueante).
4. **Caminhos de assets**: resolvidos em relação à URL da página, compatíveis
   com subpastas, Vite, itch.io e o servidor HTTP embutido no Electron. O app
   continua dependendo de HTTP; `file://` direto não é suportado.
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
  - `asar` empacota os arquivos, mas o carregamento de assets precisa de
    servidor mesmo dentro do asar — por isso o servidor embutido é o caminho.
- **Esforço estimado**: meio dia (config + servidor embutido + testar empacotar).

### Opção C — Tauri (exe menor)
- Rust no lugar do Electron: exe ~10–20 MB + assets.
- Contras: precisa do Rust toolchain na máquina de build; WebView2 ainda é
  necessário no Windows; curva de aprendizado maior que Electron.
- Só vale se o tamanho final importar muito.

### Opção D — Jogo web hospedado (itch.io etc.)
- `npm run build:itch` monta um ZIP HTML5 autocontido em `release/` para upload.
- O itch.io serve o jogo e seus assets; a pessoa abre no navegador.

## Recomendação

1. **Para testar no navegador**: `npm run assets:optimize -- --preset balanced`
   e `npm run build:itch -- --require-optimized`; envie o ZIP gerado ao itch.io.
2. **Depois, se quiser exe de verdade**: **Electron** (Opção B) é a escolha
   certa para este projeto — o jogo já é web, o fallback WebGL existe, e o
   servidor embutido elimina o problema de caminhos. Orçamento: ~300 MB e
   meio dia de trabalho.
3. Os paths relativos de runtime e o build do ZIP HTML5 estão implementados;
   assets empacotados são verificados pelo `assets_map.json`.

## Checklist para um release real (quando Developfor)

- [x] Incluir somente assets oficiais do mapa; pastas de backup locais ficam fora.
- [x] Resolver URLs de assets relativas à URL atual da página.
- [x] Montar ZIP para itch.io com `npm run build:itch`.
- [ ] (Electron) `main.js` com servidor embutido + `electron-builder`.
- [ ] Testar em máquina limpa (sem Node) e em WebView2.
- [ ] Decidir sobre assinatura de código (SmartScreen).
- [ ] Considerar dividir o bundle (chunks) para o warning do Rollup sumir.
