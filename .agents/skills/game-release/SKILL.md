---
name: game-release
description: Criar builds revisáveis do jogo para Windows Electron e para itch.io HTML5, seguindo os scripts e validando os artefatos locais.
---

# Build e distribuição

Use esta skill quando preparar um executável Windows ou um ZIP HTML5 do jogo. Antes de criar um release, confira a versão em `package.json`, escolha o destino e informe o caminho e o tamanho dos artefatos gerados.

## Windows Electron

- `npm run release` executa o fluxo de release do projeto, incluindo bump de patch, validações e empacotamento.
- `npm run release:zip` executa o mesmo processo e também gera um ZIP.
- Para controlar o processo manualmente, consulte `tools/build.py --help`; os artefatos aparecem em `release/`.
- O instalável distribuído é o arquivo `Hospicio Sao Judas-<versão>-portable.exe`. Faça uma verificação de inicialização do artefato em Windows antes de distribuir.

## itch.io HTML5

- `npm run assets:optimize -- --preset balanced` cria modelos de saída otimizados sem substituir os originais.
- `npm run build:itch -- --require-optimized` gera `release/Hospicio-Sao-Judas-<versão>-itch.zip` e uma pasta `release/itch/` para revisão.
- Confirme que `index.html` está na raiz do ZIP e que os assets existem no pacote. O upload para itch.io é manual.

Consulte [referência detalhada](references.md) para o fluxo completo e solução de problemas.
