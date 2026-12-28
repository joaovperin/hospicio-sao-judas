---
name: glb-asset-pipeline
description: Otimizar GLBs existentes para jogos web e preparar exportacoes Trellis/ComfyUI com limites de textura e geometria, mantendo originais e medindo o resultado.
---

# Pipeline de GLBs web

Use esta skill quando o projeto precisar reduzir GLBs para itch.io ou outra distribuicao web, ou quando for criar novos modelos 3D pelo ComfyUI com configuracoes mais adequadas a navegadores.

## Antes de processar

1. Confira o endpoint local declarado no cliente ComfyUI do projeto; neste projeto o padrao confirmado e `http://127.0.0.1:8188`.
2. Inspecione os GLBs com o verificador do projeto ou `gltf-transform inspect`: tamanho, triangulos, resolucao e bytes das texturas.
3. Mostre a estimativa antes de escrever arquivos e pergunte qual perfil usar. Explique que a reducao de tamanho depende de quanto do GLB e textura versus geometria e que so a medicao depois do processamento e exata.

Perfis iniciais (podem ser substituidos por parametros):

| Perfil | Textura maxima | Vertices alvo | JPEG | Estimativa qualitativa |
|---|---:|---:|---:|---|
| Conservador | 1536 px | 100% (sem simplificar) | 95 | Perda visual baixa; triangulos preservados; reducao de arquivo geralmente menor. |
| Balanceado | 1024 px | 60% | 92 | Em texturas 2048 px, 75% menos pixels; geometria tende a perder ate cerca de 40% dos vertices, sujeito ao simplificador. |
| Agressivo | 512 px | 35% | 86 | Pode reduzir bastante o download, mas detalhes de textura e silhueta podem ficar visivelmente mais simples em close. |

Esses numeros sao metas e estimativas, nao garantias. Texturas PNG continuam sem perda de codificacao, mas o redimensionamento remove detalhe espacial; JPEG usa a qualidade indicada. O script registra tamanho real, dimensoes de textura e contagem real de triangulos antes/depois.

## GLBs existentes

- Use `npm run assets:optimize -- --preset <conservative|balanced|aggressive>`.
- O script grava copias numa pasta gerada de otimizacao e seu relatorio; nunca sobrescreve os modelos de origem.
- Parametros podem ser ajustados com `--texture-size`, `--simplify-ratio`, `--simplify-error`, `--jpeg-quality` e `--files`.
- Inspecione o relatorio e compare os modelos no jogo antes de promover arquivos. Se o simplificador gerar defeitos, reduza a razao de simplificacao ou desligue-a com `--simplify-ratio 0`.
- Nao habilite Draco, Meshopt ou KTX2 sem primeiro confirmar que o loader Babylon do projeto tem os decoders/formatos necessarios tambem no Electron offline.

## Novos modelos via ComfyUI

- A otimizacao de GLB existente e local e nao precisa carregar modelos de IA nem usar a API ComfyUI.
- Para gerar modelos novos, use a copia do workflow Trellis com sufixo `web_optimized` ou uma copia do workflow atual. Ela reduz DecimateMesh para 50 mil faces, a textura principal para 1024 px e o bake de normal para 1024 px; o workflow original do usuario fica intacto.
- Confira no workflow os IDs e tipos dos nos antes de alterar parametros: `186` (DecimateMesh), `288` (PrimitiveInt da textura), `224` (normal map) e `322` (Save3DAdvanced). Nao altere `viewport_state`.
- Depois da geracao, valide o GLB, compare a aparencia, copie-o para a pasta de modelos somente quando aprovado, atualize o manifest de assets e execute o gerador do mapa de hashes do projeto. Em seguida, rode o otimizador e confira as metricas.
- Rode um job por vez na GPU local. Nao reinicie ou interrompa o ComfyUI durante uma geracao longa; use o timeout e o polling existentes no cliente local.

## ZIP HTML5 do itch.io

- Rode `npm run build:itch` para criar `release/Hospicio-Sao-Judas-<versao>-itch.zip` e a pasta revisavel `release/itch/`.
- O empacotador usa automaticamente GLBs otimizados atuais quando existem e correspondem ao hash da origem. Para exigir que todos os modelos oficiais estejam otimizados, use `npm run build:itch -- --require-optimized`.
- Confirme que o arquivo de entrada HTML esta na raiz do ZIP e que o manifest aponta para arquivos presentes. O ZIP e gerado localmente; o upload ao itch.io e manual.
