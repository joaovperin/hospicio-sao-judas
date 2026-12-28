# Skill: Build e Release do Hospício São Judas

Pipeline completo para buildar, testar e empacotar o jogo em um exe
Windows portable (Electron). Faz **tudo**: bump de versão, testes, build
web, validação de assets por hash e empacotamento.

## Quando usar

- Sempre que quiser gerar uma versão distribuível do jogo.
- Após gerar novos assets (rodar `tools/assets_map.py` primeiro para
  atualizar o mapa oficial).

## Comandos

| Comando | O que faz |
|---|---|
| `npm run release` | bump de patch + testes + build + empacota (exe portable) |
| `npm run release:zip` | idem + ZIP do diretório empacotado |
| `npm run assets:optimize -- --preset balanced` | cria cópias otimizadas dos GLBs sem alterar os originais |
| `npm run build:itch -- --require-optimized` | build web + ZIP HTML5 para upload manual ao itch.io |
| `python tools/build.py` | mesmo que `npm run release` |
| `python tools/build.py --no-bump` | build sem aumentar a versão |
| `python tools/build.py --zip` | build + ZIP |
| `python tools/assets_map.py` | (re)gera `assets_map.json` a partir do manifest |
| `python tools/assets_map.py --check` | valida hashes do mapa (não builda) |

## O que o `tools/build.py` faz, em ordem

1. **Bump de versão patch** no `package.json` (ex.: `1.0.2` → `1.0.3`),
   a menos de `--no-bump`.
2. **Testes**: executa a checagem TypeScript e a suite Vitest.
   Qualquer falha aborta o build.
3. **Build web**: executa o Vite em modo de produção → `dist/`.
4. **Validação de assets**: lê `assets_map.json`, confere sha256 de cada
   arquivo. Se algum faltar ou o hash divergir, **aborta** (corre o mapa).
5. **Stage limpo**: monta `release/stage/` com `dist/` + SOMENTE os assets
   do mapa (nada de `_bkp/`, `backup_v1/`, `logs/`).
6. **Electron-builder**: gera `release/Hospicio Sao Judas-<versao>-portable.exe`
   e `release/win-unpacked/`.

## Regras de assets (CRÍTICO)

- **Só entra no pacote o que está em `assets_map.json`.** O mapa é gerado a
  partir de `assets/manifest.json` (apenas status `ok`), filtrando
  `_bkp`, `_v2`, `backup_v1`, `node_modules`, `dist`, `logs`.
- Cada asset tem `sha256` para validação de consistência. Hash divergente
  = arquivo foi alterado fora do pipeline = build aborta.
- **Nunca** inclua `assets/_bkp/` (backups antigos, ~350 MB) nem qualquer
  coisa fora do mapa.
- Fluxo correto após gerar assets novos:
  1. `python tools/assets_map.py` (gera o mapa com os novos hashes)
  2. `npm run release` (builda só com os oficiais)

## Estrutura do empacotamento

- `electron/main.cjs` — sobe servidor estático embutido em `127.0.0.1:8765`
  e abre o jogo numa `BrowserWindow`. Resolve `dist/` e `assets/` tanto em
  dev quanto dentro do `asar`.
- `package.json` → campo `build` (electron-builder):
  - `files`: `electron/**/*` + `package.json` (o resto entra via `extraFiles`).
  - `extraFiles`: copia `release/stage/dist` → `dist` e
    `release/stage/assets` → `assets` dentro do app.
  - `asar: true`, alvo `win` portable + dir.
- Os tamanhos variam conforme os assets oficiais incluídos e a versão do Electron.

## Saída

```
release/
  Hospicio Sao Judas-<versao>-portable.exe   <- distribua este
  win-unpacked/                              <- app desempacotado (depurar)
  stage/                                     <- dist/ + assets limpos (temporário)
```

## Checklist antes de distribuir

- [ ] `python tools/assets_map.py --check` passa (hashes ok).
- [ ] `npm run release` termina sem erro.
- [ ] Abrir o `release/win-unpacked/Hospicio Sao Judas.exe` e testar:
      menu, clique para jogar, WASD, lanterna, áudio, colisões.
- [ ] Conferir tamanho do portable (~218 MB é o esperado; se estourar,
      algum asset fora do mapa entrou — rode o `--check`).
- [ ] (Opcional) assinar o exe para evitar aviso do SmartScreen.

## Troubleshooting

| Sintoma | Causa | Correção |
|---|---|---|
| Build aborta em "HASH DIVERGE" | asset alterado fora do pipeline | rode `python tools/assets_map.py` p/ regenerar |
| Build aborta em "FALTANDO" | asset do mapa sumiu | regenere o mapa ou recrie o asset |
| Exe muito grande (>300 MB) | `_bkp` ou outro lixo entrou | confira `build.files`/`extraFiles`; rode o stage limpo |
| Jogo abre mas tela preta | `dist/` ou `assets/` não servidos | confira o `extraFiles` e o `electron/main.cjs` (porta 8765) |
| Sem áudio | autoplay policy | o jogo inicia áudio no clique do menu (esperado) |
| SmartScreen avisa | exe sem assinatura | normal; "Mais informações → Executar mesmo assim" |

## Skills relacionadas

- `comfyui_api.md` — como falar com o ComfyUI (gerar assets novos).
- `comfyui_imagens.md` / `comfyui_texturas.md` / `comfyui_modelos3d.md` —
  geração dos assets que entram no mapa.
- `build_release.md` (esta) — empacotamento e distribuição.
