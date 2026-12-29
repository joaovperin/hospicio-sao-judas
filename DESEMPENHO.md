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

O loading prepara dois níveis de detalhe por geometria rígida elegível. Os índices são compartilhados entre cópias e os atributos usam os buffers da malha próxima. A seleção considera o diâmetro projetado, com referências de 480 e 180 pixels e proteção para janelas pequenas. Os alvos são 20% e 5% dos triângulos originais, sujeitos a tolerância de erro. O nível mais distante teve de 2.000 a 7.068 triângulos nos modelos carregados. Na porta da enfermaria em 540p, a contagem aproximada da lista ativa caiu de 245.640 com um nível de distância fixo para 90.528 com os dois níveis. Sombras têm sua própria lista.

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

## Como conferir

1. Executar `npm test` e `npm run build`. Iniciar com `npm run dev` ou `npm run electron` após o build.
2. Conferir os registros `[gpu]` no console ou no arquivo de logs do Electron. No Windows, a opção do Electron vale na próxima abertura. O Chrome pode ignorar a preferência da página. Nos testes da Radeon foi usado um processo isolado do Chrome com `--force_low_power_gpu`, confirmando o adaptador AMD RDNA 2.
3. Iniciar, andar até a primeira porta, ligar a lanterna e entrar nos quartos. Alternar entre 60, Livre e 120 pelo menu de pausa. Conferir se a imagem continua atualizando e se não surgem erros de validação. No teste do Electron com janela oculta, o Chromium restringiu a cadência. As medições de FPS acima usam o Chrome.
4. Para investigar quedas em 1080p na integrada, comparar os tempos das passagens de sombras, materiais PBR e pós-processamento com captura de GPU antes de mudar qualquer parâmetro de qualidade.
