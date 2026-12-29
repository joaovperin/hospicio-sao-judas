# Hospício São Judas — diagnóstico de renderização

## Saída do loading

Medições no Chrome em modo headless com aceleração gráfica, servidor Vite, 1280 × 720, gore SMALL e opção de 60 FPS. O ponto de partida foi a cópia com as mudanças não commitadas do agente anterior. Em cada execução, o jogador iniciou no corredor, avançou com W e ligou a lanterna após dois segundos.

| WebGPU | Maior intervalo nos primeiros 3 s, antes | Depois | Erros de validação observados, antes → depois |
| --- | ---: | ---: | ---: |
| NVIDIA GeForce RTX 5070 Ti | 873 ms | 23 ms | 200 → 0 |
| AMD Radeon integrada | 685 ms | 20 ms | 198 → 0 |

Os intervalos foram medidos com `performance.now()` no fim da renderização da cena. Eles incluem esperas do navegador. Não medem diretamente o tempo de execução de shaders na GPU. São amostras individuais, sujeitas a variação de cache, driver e carga da máquina. No fallback WebGL2 da RTX ainda houve um intervalo de 59 ms.

O carregador glTF do Babylon 7.54.3 aumenta `maxSimultaneousLights` nos materiais da cena durante a importação. O aquecimento anterior habilitava as 15 luzes juntas e um dos layouts solicitava 18 buffers em um estágio com limite de 12. Após o menu, o número de pipelines WebGPU criados subia de 48 para 70. Com o novo aquecimento, permaneceu em 26 nas duas GPUs.

O limite é calculado uma vez por cena com os limites negociados do dispositivo e a sobreposição dos raios ao longo do corredor. Os shaders atuais reservam quatro blocos para dados que não são de luz. Nas duas GPUs testadas, sobraram oito luzes por material, incluindo a hemisférica e a lanterna. Revalidar essa reserva ao trocar a versão do Babylon ou introduzir novos shaders. A seleção das luminárias acompanha a câmera, mantendo estável a quantidade de entradas no shader.

## FPS Livre e memória

No loop antigo, a cena avançou 165 quadros com o contador da engine parado em 90 e o de envios à GPU em 92. Em cerca de um segundo, o total acumulado de criações de buffers subiu de 6.936 para 11.553. Esse contador mede criações, não memória residente. A correção mantém o ciclo de quadros do Babylon nos dois modos. FPS Livre remove o limite do jogo e respeita o ritmo de apresentação do navegador.

No teste de 60 s com a correção do loop, a Radeon rodou o build de produção em 1920 × 1080, gore FULL, alternando lanterna, pausa, modos de FPS e posições nos dois quartos e no corredor. As dez amostras do contador de memória de GPU do Windows para o processo gráfico do Chrome indicaram 1.059 a 1.092 MiB dedicados e 49 MiB compartilhados na Radeon. O processo inclui o compositor. Não houve perda do dispositivo. O teste não esgotou deliberadamente a memória e não garante estabilidade em sessões de várias horas.

Em seguida, a filtragem de objetos encobertos pelas paredes e o congelamento das transformações estáticas reduziram a média de chamadas de desenho de 133 para 111 por quadro. A média de quadros renderizados no trecho de 32 s passou de 36,6 para 40,0 FPS. A medição inclui as pausas automatizadas. Os dois testes usaram os mesmos efeitos e resolução. Foram carregados 12 arquivos GLB distintos para 35 objetos.

## Segunda rodada na Radeon integrada

O alvo de 120 FPS permite 8,33 ms por quadro. A janela de teste tinha 1920 × 1080, gore FULL, FPS Livre e todos os efeitos WebGPU. A resolução nativa continua sendo o padrão. Os limites de resolução do menu afetam apenas o 3D e reduzem a nitidez. Os limites de FPS dependem da cadência fornecida pelo navegador.

### Tempo de GPU a 1080p

Comparação entre a primeira correção do loop e a segunda rodada. Para cada posição, o Chrome coletou timestamps WebGPU de 12 quadros e foram somadas as medianas das passagens de renderização. É uma aproximação do custo das passagens, sem apresentação nem todo o trabalho de CPU.

| Posição | Antes | Depois |
|---|---:|---:|
| Entrada | 19,60 ms | 10,16 ms |
| Entrada com lanterna | 21,82 ms | 11,08 ms |
| Porta da necropsia com lanterna | 29,56 ms | 15,66 ms |
| Enfermaria com lanterna | 21,23 ms | 12,98 ms |
| Porta da enfermaria com lanterna | 29,95 ms | 18,09 ms |
| Volta | 20,84 ms | 13,96 ms |

O descarte pela parede agora inclui objetos com a base ligeiramente abaixo do piso. A ordenação de opacos usa a distância à caixa em vez do centro de paredes longas. A lanterna tem uma lista de sombras filtrada pelo próprio campo de visão. O shader PBR WebGPU pula luzes sem contribuição no modelo de atenuação do jogo. A composição do bloom, ACES, vinheta e grão compartilha uma passagem. Os alvos seguintes usam oito bits por canal. Ao atualizar o Babylon, verificar os includes WGSL e comparar gradientes escuros, recorte da lanterna e materiais brilhantes.

### Modelos

Os 16 GLBs de origem somam 156 MiB e 639.838 triângulos. Cada um tem dois mapas 2048² e um 1024². Isso pode representar 48 MiB por conjunto em RGBA8 com mipmaps completos. Essa é uma estimativa por formato. Os arquivos de origem ficaram intactos. A cena FULL usa 12 arquivos e 35 colocações.

A partir de 1.0.28 o build prepara dois níveis de detalhe por geometria rígida elegível. O Vite calcula sob demanda no servidor de desenvolvimento. Os índices são compartilhados entre cópias e os atributos usam os buffers da malha próxima. A seleção considera o diâmetro projetado, com referências de 480 e 180 pixels e proteção para janelas pequenas. Os alvos são 20% e 5% dos triângulos originais, sujeitos a tolerância de erro. O nível mais distante teve de 2.000 a 7.068 triângulos nos modelos carregados. Na porta da enfermaria em 540p, a contagem aproximada da lista ativa caiu de 245.640 com um nível de distância fixo para 90.528 com os dois níveis. Sombras têm sua própria lista.

O descarte de faces traseiras é restrito aos materiais PBR opacos elegíveis com arestas balanceadas e volume orientado total positivo. Essa heurística funciona para os sólidos atuais e não garante a orientação de cada componente de modelos futuros. Verificar superfícies finas, peças invertidas e interiores antes de incorporar novos assets.

### Benchmark reproduzível

Com as dependências instaladas e o Google Chrome disponível, rode `npm run bench -- 1080`, `npm run bench -- 720` e `npm run bench -- 540` separadamente. O teste inicia um servidor Vite local e solicita a GPU de baixo consumo. Confira o adaptador registrado. Cada posição tem 400 ms de acomodação, uma janela de 1,5 s com o loop normal e um lote de 150 quadros com no máximo dois envios pendentes, aguardando a GPU ao final.

| Posição | FPS do loop 1080p | Lote 1080p | Lote 720p | Lote 540p |
|---|---:|---:|---:|---:|
| Entrada | 60 | 91 | 203 | 316 |
| Entrada com lanterna | 60 | 85 | 186 | 290 |
| Porta da necropsia | 60 | 61 | 122 | 180 |
| Enfermaria | 60 | 74 | 141 | 203 |
| Porta da enfermaria | 53 | 53 | 100 | 160 |
| Volta | 59 | 67 | 145 | 241 |

As colunas de lote medem quadros processados por segundo sem esperar a atualização da tela. Com a apresentação normal, o loop ficou perto de 60 FPS a 720p e 540p. Os monitores locais operavam a 59 e 60 Hz. Em uma experiência separada com a sincronização desativada no Chrome headless a 540p, a cadência oscilou entre 54 e 121 FPS conforme a animação CSS do aviso de lanterna estava ativa, inclusive com a atualização de sombras desligada. Essa experiência não demonstra 120 FPS sustentados. É preciso medir a apresentação em monitor compatível. Em 1080p nativo, a GPU continua acima do orçamento, sobretudo nas portas.

Na repetição final do teste de saída do loading a 720p, gore SMALL, os piores intervalos nos primeiros três segundos foram 27 ms na Radeon e 32 ms na NVIDIA em WebGPU, sem erros de validação. A quantidade de pipelines permaneceu em 22. O fallback WebGL2 na NVIDIA ainda teve um pico de 65 ms. O teste de memória de 60 s acima foi realizado na primeira rodada.

## Terceira rodada na Radeon integrada, versão 1.0.28

O shader PBR WebGPU testa a orientação da superfície antes de avaliar a reflexão de uma luz pontual. No carregamento, 30 malhas de piso, teto, azulejo, parede e concreto receberam a iluminação difusa hemisférica pré-calculada em RGB linear por vértice. A normal é constante em cada face plana. O cálculo conserva a intensidade e as cores da luz de céu e de chão. O albedo, os reflexos, as sombras, a lanterna e as lâmpadas com variação de intensidade continuam dinâmicos. A versão WebGL conserva o shader original. Se uma superfície passar a se mover, usar normal map ou reagir a mudanças na luz ambiente, retire-a do conjunto ou recalcule a iluminação.

Comparação na AMD RDNA 2 em 1080p, FULL, Chrome e WebGPU. Na medição das passagens foram usados 12 quadros por posição com câmera, grão e luzes fixos e partículas desativadas. Cada tempo é a soma das medianas por passagem. As duas últimas colunas vêm de outra execução, com o benchmark normal e a animação ativa.

| Posição | Antes em ms | PBR e iluminação em ms | FPS no loop | Quadros/s em lote |
|---|---:|---:|---:|---:|
| Entrada | 10,09 | 9,76 | 60 | 94 |
| Entrada com lanterna | 10,94 | 10,62 | 61 | 87 |
| Porta da necropsia | 15,40 | 13,24 | 60 | 70 |
| Enfermaria | 12,58 | 12,65 | 60 | 73 |
| Porta da enfermaria | 17,89 | 16,91 | 57 | 56 |
| Volta | 13,83 | 13,70 | 60 | 67 |

Diferença máxima de 1 em 255 por canal RGB nos seis pares de capturas com a mesma semente, excluindo 35 pixels no topo e 40 na base para retirar o HUD. As duas primeiras imagens coincidiram na área comparada. A variação de 0,07 ms na enfermaria está dentro da resolução prática deste ensaio. A amostra avalia a alteração de iluminação no mesmo conjunto de modelos. Ao revisar a versão web, avalie também o efeito das texturas de 1024 px do preset balanced.

### Quanto custa a geometria

Para repetir a comparação de vazão, use `npm run bench -- 1080 --no-lod` e `npm run bench -- 1080` separadamente. O primeiro mantém os modelos próximos a qualquer distância e preserva os outros descartes. Para isolar a GPU, medi também quatro lotes com timestamps na ordem com LOD, sem, sem, com. Cada lote usou 12 quadros por posição nas condições fixas acima.

| Posição | Geometria completa em ms | LOD em ms |
|---|---:|---:|
| Entrada | 9,76 | 9,76 |
| Porta da necropsia | 17,30–18,02 | 13,11–13,43 |
| Enfermaria | 14,09–14,16 | 12,65–12,71 |
| Porta da enfermaria | 20,97–21,50 | 16,78–17,10 |
| Volta | 14,29 | 13,70–13,76 |

Na repetição com o loop normal e lanterna ligada, a porta da enfermaria passou de 45 para 57 FPS e a porta da necropsia de 55 para 60 FPS. Em lote, a porta da enfermaria passou de 46 para 56 quadros/s e a da necropsia de 54 para 70 quadros/s. A entrada sem lanterna permaneceu em 60 FPS no loop e 94 quadros/s em lote.

A geometria pesa nos quartos. Na entrada, reduzir os objetos distantes não muda o custo e o quadro já ultrapassa os 8,33 ms para 120 FPS. A próxima investigação deve separar o custo por pixel dos materiais e do pós-processamento, mantendo a câmera fixa e alternando uma passagem por vez. Na porta da enfermaria o passe principal consumiu 12,26 ms dos 16,91 ms observados. Reduzir a resolução tem impacto mensurável em nitidez e continua sendo uma opção do jogador.

## Quarta rodada na Radeon integrada

O objetivo de 120 FPS deixa 8,33 ms por quadro. O Chrome headless usou WebGPU em AMD RDNA 2 com a janela em 1920 × 1080, gore FULL, FPS Livre e a resolução 3D indicada. O adaptador foi verificado antes da carga e na engine. Outro jogo estava usando a placa dedicada. CPU, largura de banda de memória e limites térmicos podem variar entre execuções. Os valores representam amostras curtas nesta máquina.

### Mudanças e custo visual

- O shader WebGPU do cenário plano usa Fresnel escalar apenas em dielétricos de refletância neutra, sem normal map nem camadas incompatíveis. A lanterna evita avaliar reflexos fora do alcance e em faces voltadas para trás. A névoa EXP2 combina os expoentes quando a conversão sRGB aproximada está ativa. O limite de luzes continua baseado na capacidade exposta e na sobreposição. Nesta Radeon havia 12 blocos por estágio e espaço para 8 luzes por material, incluindo a lanterna e a hemisférica.
- A etapa de cor lê diretamente o texel da cena. A aberração cromática mantém o deslocamento dos canais e usa o texel central sem interpolação. Foram mantidos HDR, bloom, ACES, vinheta, grão e FXAA. A resolução padrão continua nativa.
- A lanterna presa à câmera reaproveita profundidade e desfoque com os 65 objetos imóveis. Em séries de 14 quadros houve uma atualização ao ligar, zero parado, 14 em rotação, uma na mudança do campo de visão e uma ao religar. A lista de objetos e as matrizes são verificadas. Se a lanterna passar a oscilar independentemente da câmera ou houver deformações por shader, é preciso invalidar também por essas mudanças. As seis capturas do teste isolado de sombras coincidiram pixel a pixel.
- O build agrupa triângulos opacos que reutilizam vértices. Os dois níveis de detalhe mantêm o mesmo número de faces, posições, UVs, normais e índices de vértice por face. Para o nível próximo, a ordem é uma lista de números de triângulo de 16 bits. O carregador valida a permutação antes de trocar os índices. Os originais continuam intactos. Os níveis distantes reutilizam os atributos do original e não duplicam os buffers. Modelos com transparência mantêm a ordem anterior.
- No ensaio A/B/B/A em 720p na porta da enfermaria, com rotação, a mediana dos passes foi de 9,11 / 7,34 / 7,41 / 9,11 ms. A era a ordem original e B a ordem otimizada em todos os níveis. Com apenas os dois níveis reduzidos reordenados, as duas amostras centrais foram de 7,73 ms. Uma execução separada de vazão nessa configuração intermediária ficou em 117 quadros/s no mesmo ponto.

### Medidas com a câmera girando

Cada execução de `--gpu-time` mede 48 quadros por posição, com as animações normais e um ciclo de ±0,16 radiano. O benchmark soma os intervalos de cada passagem de renderização no mesmo quadro e então calcula a mediana e o percentil 95. As cópias, a espera entre passagens e a apresentação podem consumir tempo adicional. A coluna de lote vem de uma execução separada com 150 quadros por posição e até dois em trânsito, incluindo CPU e espera final pela GPU.

| Local | GPU 720p p50 / p95 (ms) | Lote 720p (quadros/s) | GPU 1080p p50 / p95 (ms) | Lote 1080p (quadros/s) |
|---|---:|---:|---:|---:|
| Entrada | 4,52 / 5,05 | 202 e 200 | 9,57 / 9,96 | 93 |
| Entrada com lanterna | 4,85 / 5,44 | 179 e 184 | 10,49 / 10,75 | 86 |
| Porta da necropsia | 5,96 / 6,49 | 149 e 146 | 12,26 / 12,65 | 73 |
| Enfermaria | 5,64 / 6,09 | 161 e 159 | 11,60 / 12,12 | 79 |
| Porta da enfermaria | 7,47 / 8,00 | 122 e 120 | 15,66 / 16,12 | 61 |
| Volta | 5,83 / 6,62 | 154 e 151 | 12,91 / 13,96 | 71 |

Em 720p os 288 quadros medidos ficaram dentro do orçamento dos passes. A 1080p todos os 288 ultrapassaram 8,33 ms. Em 540p o p95 mais alto foi de 5,31 ms. As duas colunas de lote representam vazão média arredondada. O loop observado ficou em 60–61 FPS nas telas de 59/60 Hz. A margem em 720p na porta da enfermaria é pequena. A apresentação sustentada a 120 Hz ainda precisa ser medida em um monitor compatível, com CPU e memória livres e uma sequência longa de caminhada e giros.

### Comparação controlada e validação

Em 1080p com câmera estática, iluminação, grão e semente controlados, partículas desligadas e 12 quadros por posição, repetimos a soma das medianas por passe da rodada anterior. Este ensaio permite separar o custo dos shaders do ganho com a geometria.

| Local | Referência (ms) | PBR e pós (ms) | Com reuso da sombra (ms) | Com índices otimizados (ms) |
|---|---:|---:|---:|---:|
| Entrada | 9,76 | 9,44 | 9,44 | 9,37 |
| Entrada com lanterna | 10,55 | 10,16 | 10,09 | 10,22 |
| Porta da necropsia | 13,17 | 13,24 | 12,78 | 11,80 |
| Enfermaria | 12,65 | 12,52 | 11,93 | 11,14 |
| Porta da enfermaria | 16,78 | 16,58 | 16,06 | 14,22 |
| Volta | 13,76 | 13,30 | 13,30 | 13,11 |

O ganho isolado nos shaders foi pequeno e variou por cena. Na porta da enfermaria o passe principal passou de 12,26 para 10,22 ms e ainda excede sozinho o orçamento de 120 FPS em 1080p. Uma próxima investigação pode medir o custo por material nesse passe e avaliar a cobertura das malhas pela abertura da porta, incluindo a transição entre os ambientes.

Nos seis pares de imagens de 1920 × 1080, excluindo 35 linhas superiores e 40 inferiores do HUD, 7 dos 34.732.800 valores RGB mudaram mais de 3/255. A maior diferença foi 20/255. Isolando a ordem dos triângulos, a diferença acima de 3/255 ficou em um pixel na enfermaria. A conferência de imagens fixas não cobre artefatos temporais. Alternativas de bloom com menor precisão e uma troca do FXAA foram descartadas por mudança de contraste ou custo.

A comparação dos 16 arquivos de índices de cada plataforma com a versão anterior confirmou os mesmos trios orientados com multiplicidade nos dois níveis reduzidos. O custo extra antes da compressão foi 1.279.676 bytes para 16 permutações dos originais e 719.784 bytes para 15 permutações do preset web. Na ausência de uma permutação válida, preserva-se a ordem original. O código do meshoptimizer continua restrito às ferramentas de build.

### Repetir na integrada

```bash
npm run bench -- 720 --vendor=amd --motion --gpu-time
npm run bench -- 720 --vendor=amd --motion
npm run bench -- 1080 --vendor=amd --motion --gpu-time
npm run bench -- 1080 --vendor=amd --motion
```

Retire `--motion` para medir com câmera fixa. O filtro `--vendor=amd` exige que o navegador exponha esse fabricante e aborta em caso de divergência. Ele não distingue duas GPUs do mesmo fabricante. `--gpu-time` exige suporte a `timestamp-query`. A instrumentação só existe no navegador do benchmark.

## Quinta rodada na Radeon integrada

O benchmark agora mede separadamente o passe principal em HDR e a soma dos passes de renderização. Com giro em 1080p nativo, a mediana do passe principal na porta da enfermaria passou de 10,09–10,16 para 9,50–9,63 ms. A vazão nessa posição passou de 62 para 66–67 quadros/s em lote. A soma mediana dos passes ainda fica em 13,83–14,09 ms. O cálculo de iluminação das lâmpadas mudou sem reduzir a quantidade de luzes, a resolução, o detalhe ou os efeitos.

O [registro do experimento](docs/performance/optimizer/2026-12-29-passe-principal.md) contém os seis pontos, métodos, alternativas descartadas, limitações e a comparação de 18 pares de imagens. Para gerar o conjunto de referência, rode `npm run bench -- 1080 --vendor=amd --capture` em cada versão com a mesma ferramenta. Compare as duas pastas impressas pelo comando usando `node tools/compare-frames.mjs build/frames-ANTES build/frames-DEPOIS`.

## Sexta rodada na Radeon integrada

Na [comparação A/B/B/A com dd1647a](docs/performance/optimizer/2026-12-29-arquitetura.md), a porta da enfermaria passou de 9,50–9,57 para 9,11 ms no passe principal e de 13,89–13,96 para 13,50 ms na soma dos passes em 1080p. Na necropsia o principal subiu 0,07 ms e o total permaneceu na mesma faixa. O loop marcou 60 FPS. A vazão em lote variou de 66 a 99 quadros/s na nova versão. Os 576 quadros medidos excederam o orçamento de 8,33 ms.

O WebGPU antecipa profundidade em paredes, molduras e cartazes. O bloom reutiliza um alvo HDR de 3,96 MiB. Em tela opaca o FXAA usa a luminância no alfa para identificar regiões planas. As 18 imagens coincidiram nos canais RGB comparados fora do HUD. O argumento `--gpu-time` agora separa os efeitos e mede o total do pós por quadro.

## Como conferir

1. Executar `npm test` e `npm run build`. Iniciar com `npm run dev` ou `npm run electron` após o build.
2. Conferir os registros `[gpu]` no console ou no arquivo de logs do Electron. No Windows, a opção do Electron vale na próxima abertura. O Chrome pode ignorar a preferência da página. Nos testes da Radeon foi usado um processo isolado do Chrome com `--force_low_power_gpu`, confirmando o adaptador AMD RDNA 2.
3. Iniciar, andar até a primeira porta, ligar a lanterna e entrar nos quartos. Alternar entre 60, Livre e 120 pelo menu de pausa. Conferir se a imagem continua atualizando e se não surgem erros de validação. No teste do Electron com janela oculta, o Chromium restringiu a cadência. As medições de FPS acima usam o Chrome.
4. Para investigar quedas em 1080p na integrada, comparar os tempos das passagens de sombras, materiais PBR e pós-processamento com captura de GPU antes de mudar qualquer parâmetro de qualidade.
