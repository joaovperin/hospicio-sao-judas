---
name: glb-asset-pipeline
description: Otimizar GLBs existentes para jogos web e preparar exportacoes Trellis/ComfyUI com limites de textura e geometria, mantendo originais e medindo o resultado.
---

# Pipeline de GLBs web

## Orçamento e critérios de aceitação

1. Defina o alvo em ms por quadro, GPU, backend, resolução interna e enquadramentos. Meça o custo da cena sem o novo objeto e com a maior quantidade simultânea esperada. Reserve espaço para sombras, efeitos, simulação e interface. Não fixe uma contagem universal por modelo.
2. Faça inventário por arquivo e instância. Registre triângulos, vértices após costuras, primitivas, materiais, transparência, dupla face, dimensões por mapa, bytes embutidos, memória estimada e custo de desenho nas passagens de cor e sombra. Se disponível, use o inventário de `game-render-performance`. Confira também os arquivos realmente carregados.
3. Atribua detalhe pelo tamanho projetado, distância mínima e função visual. Preserve silhueta, pivô, escala, UVs, tangentes, normais e regiões interativas. Teste LOD compartilhado entre cópias, com transição em pixels ou cobertura de tela e histerese quando necessário. Compare geração no build e no loading. Evite gerar níveis a cada instância ou durante a partida.
4. Em um caso medido, até objetos pequenos tinham 40 mil triângulos. Abaixo de 480 e 180 pixels de diâmetro, alvos de 20% e 5% com erros de 0,003 e 0,008 produziram níveis úteis. São pontos de partida para malhas rígidas. Meça o resultado real, preserve a malha de perto e teste a troca em movimento, em luz rasante e no mapa de sombras. Exclua malhas animadas do fluxo estático.
5. Confira se as costas realmente precisam ser visíveis. Antes de descartar faces em sólidos opacos, verifique costuras, arestas abertas, orientação por componente, interiores acessíveis, escala negativa e materiais compartilhados. Não aplique o corte indiscriminadamente a tecido, folhas, planos, vidro ou modelos abertos.
6. Avalie memória após decodificação. Dois mapas 2048² e um 1024² em RGBA8 com mipmaps podem consumir cerca de 48 MiB por conjunto. Reutilize texturas e canais compatíveis. Preserve cor em sRGB e dados de normal e rugosidade em espaço linear. Compare legibilidade, detalhes especulares e costuras após compressão. JPEG ou PNG menor não garante menor alocação de GPU.
7. No jogo, valide carregamento frio, uploads e compilação antes do controle, primeira aparição, descarte, troca de cena e fallback offline. Confira oclusão nas portas, objetos que penetram o piso, colisores simples e sombras fora do campo da câmera. Compare tempos p50/p95/p99, memória estabilizada e capturas nas mesmas posições. Registre o custo residual e só promova derivados validados.

Use esta skill quando o projeto precisar reduzir GLBs para itch.io ou outra distribuicao web, ou quando for criar novos modelos 3D pelo ComfyUI com configuracoes mais adequadas a navegadores.

## Derivados para tempo real

- Para ComfyUI ou Tripo3D, guarde a referência densa e a versão editável. Faça retopologia onde a decimação deformar juntas, aberturas ou a silhueta. Um quad normalmente vira dois triângulos no GLB. Fixe a triangulação, as UVs e a base tangente antes do bake de normais. Inspecione o resultado exportado em luz rasante.
- Compare compartilhamento de geometria com instanciamento por região, material e nível de detalhe. Meça o descarte de instâncias ocultas e o custo da lista de sombras. Preserve colisores, pivôs e interações.
- Compare KTX2/Basis com os mapas originais em alvos reais. Valide transcodificação offline, sRGB e dados lineares, custo de upload, mipmaps, reflexos e memória residente antes de promover.
- Pré-calcule índices para cada GLB final após simplificação e reordenação. Confira identidade, limites e formato de índices. Reutilize os buffers entre cópias e preserve a geometria próxima como fallback. No projeto com `tools/lod.mjs`, valide separadamente os GLBs do Electron e do itch.io. Compare `npm run bench -- 1080 --no-lod` e `npm run bench -- 1080` no mesmo adaptador, com a mesma câmera e sombras.

## Antes de processar

1. Somente ao gerar com ComfyUI, confira o endpoint local declarado no cliente ComfyUI do projeto; neste projeto o padrao confirmado e `http://127.0.0.1:8188`.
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

## Cache de vértices

Antes de reduzir mais a malha, compare a ordem original dos triângulos opacos com uma ordem que agrupe faces vizinhas após a simplificação de cada LOD. Verifique primeiro se o importador já faz isso. Preserve os limites de cada primitiva. Evite alterar a ordem de transparências e de superfícies coplanares cuja sobreposição seja intencional.

Se vários níveis compartilham atributos, reverta a renumeração de vértices do otimizador nos índices ou remapeie todos os fluxos em conjunto. Compare os trios orientados com multiplicidade, inclusive índices esparsos e costuras. Verifique a largura dos índices. Repita o percurso em ordem A/B/B/A com câmera fixa e em movimento. Registre tempo de GPU, tamanho final e diferenças por pixel. Descarte a mudança se provocar cintilação ou regressão de custo no alvo.

## ZIP HTML5 do itch.io

- Rode `npm run build:itch` para criar `release/Hospicio-Sao-Judas-<versao>-itch.zip` e a pasta revisavel `release/itch/`.
- O empacotador usa automaticamente GLBs otimizados atuais quando existem e correspondem ao hash da origem. Para exigir que todos os modelos oficiais estejam otimizados, use `npm run build:itch -- --require-optimized`.
- Confirme que o arquivo de entrada HTML esta na raiz do ZIP e que o manifest aponta para arquivos presentes. O ZIP e gerado localmente; o upload ao itch.io e manual.
