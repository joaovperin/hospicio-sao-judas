# 2026-12-29 — arquitetura do passe principal e do pós-processamento

## Contexto e sintoma

Sexta rodada. Na revisão dd1647a a porta da enfermaria ultrapassava o orçamento de 8,33 ms só na renderização principal. A meta é 120 FPS com o 3D nativo em 1920 × 1080, FULL, FPS Livre, sem alterar PBR, HDR, sombras, luzes, geometria ou efeitos. Ryzen 7 9800X3D com Radeon integrada RDNA 2, WebGPU, Babylon 7.54.3 e Chrome headless via Vite. A preferência de energia não identifica o dispositivo. O ensaio exige AMD antes de abrir a cena e confere o fabricante no dispositivo e na engine. Neste computador a outra GPU é NVIDIA. As sessões de medição são sequenciais. Carga de CPU e frequência não são controladas.

## Reprodução

Usar a ferramenta desta rodada nas duas condições. A usa os arquivos de execução da revisão dd1647a e B usa a nova versão. Nesta comparação o Vite substituiu os módulos na transformação inicial de A, com conteúdo conferido contra o Git. As diferenças na execução estão em `src/game.ts` e `src/postProcessing.ts`. Também é possível usar duas árvores de trabalho e copiar apenas a ferramenta nova para A.

```sh
npm run bench -- 1080 --vendor=amd --gpu-time --motion
npm run bench -- 1080 --vendor=amd --motion
npm run bench -- 1080 --vendor=amd --capture
node tools/compare-frames.mjs build/frames-ANTES build/frames-DEPOIS
npm run bench -- 720 --vendor=amd --gpu-time --motion
```

Executar as duas primeiras séries separadamente em A/B/B/A. O giro é de ±0,16 rad em 48 quadros, com 24 de aquecimento por posição. Aguarde quadros efetivamente concluídos também ao recriar efeitos. Numa sonda separada a espera fixa de 400 ms encontrou um destino ainda nulo. A captura tem relógio e condições próprias. Os nomes das pastas variam por execução.

## Hipótese e isolamento

Se a GPU sombreia polígonos opacos que outros objetos vão cobrir, gravar a profundidade primeiro pode poupar cálculos de iluminação. O custo é desenhar parte da geometria duas vezes. As sondas abaixo mostram o p50 isolado do passe principal em ms. Foram usadas para escolher o conjunto de materiais, antes da comparação controlada final.

| Profundidade antecipada | Entrada | Porta da necropsia | Porta da enfermaria | Volta |
|---|---:|---:|---:|---:|
| Sem pré-passagem | 5,57 | 7,27 | 9,57 | 8,00 |
| Todos os opacos sem teste de alfa | 5,31 | 7,93 | 9,24 | 7,27 |
| Paredes e concreto | 5,51 | 7,34 | 9,37 | 7,41 |
| Madeira e cartazes | 5,31 | 7,27 | 9,31 | 7,86 |
| Parede inferior, madeira e cartazes | 5,24 | 7,27 | 9,11 | 7,73 |

A abordagem global penalizou a necropsia. Também foram testadas portas, ferragens e combinações com piso e teto. O conjunto maior com oito materiais teve p50 total de 11,60 e 11,93 ms na necropsia contra 11,53 ms nas duas referências. Priorizar a rota inteira.

A sonda de pós mostrou aproximadamente 0,26 ms para a extração, 0,39 ms por direção do bloom, 1,51 ms para composição, 0,33–0,39 ms para deslocamento de canais e 0,92–1,05 ms para FXAA. O teste do FXAA deve incluir o custo do efeito anterior. A composição continua sendo a etapa mais cara do pós.

## Mudança

- Em WebGPU, gravar a profundidade das duas faixas de parede, das peças de madeira e dos cartazes opacos antes da cor. O ajuste ocorre antes do aquecimento. Revisar a seleção ao trocar os materiais ou os modelos.
- O desfoque vertical escreve no alvo que continha os destaques já lidos pelo horizontal. No Babylon a entrada de um efeito recebe o resultado do anterior. Por isso `grade.shareOutputWith(blurX)` preserva a cena HDR e a textura que está sendo lida.
- Na tela opaca, escrever uma estimativa de luminância no alfa após a separação de canais. Dois blocos de 2 × 2 cobrem o centro e os quatro vizinhos do FXAA. O arredondamento de RGB e alfa pode somar 1/255 de erro por luminância. Usar folga de 0,008 por extremo e 0,016 no contraste. Só sair se o contraste ainda ficar abaixo do limiar. Incluir diagonais adicionais é conservador porque o limiar cresce mais devagar que a amplitude. Nas bordas, usar o filtro RGB original e restaurar alfa opaco. Para fundo transparente ou incompatibilidade detectada no código WGSL, usar o FXAA do Babylon.
- O benchmark verifica a ordem e a identidade dos alvos intermediários. Somar tempos de GPU por quadro antes dos percentis evita somar medianas de quadros diferentes. A instrumentação fica fora do jogo. Para reverter o comportamento, retirar a seleção de profundidade em `game.ts` e restaurar `postProcessing.ts` da referência.

## Evidência

Todos os números de tempo estão em ms. Cada célula segue a ordem A / B / B / A. São 48 quadros por posição e execução. Os tempos cobrem intervalos de renderização, excluindo possíveis cópias entre passes, apresentação e tempo de CPU.

| Posição | Principal p50 | Principal p95 | Pós p50 | GPU p50 | GPU p95 | GPU máximo |
|---|---|---|---|---|---|---|
| Entrada | 5,57 / 5,24 / 5,31 / 5,51 | 6,03 / 5,57 / 5,77 / 5,7 | 3,8 / 3,67 / 3,67 / 3,74 | 9,37 / 8,91 / 8,98 / 9,31 | 9,76 / 9,24 / 9,31 / 9,5 | 10,22 / 9,44 / 9,5 / 9,5 |
| Entrada com lanterna | 6,16 / 5,83 / 5,83 / 6,16 | 6,36 / 6,23 / 5,96 / 6,29 | 3,87 / 3,74 / 3,74 / 3,8 | 10,29 / 9,83 / 9,83 / 10,09 | 10,75 / 10,22 / 10,22 / 10,49 | 10,88 / 10,29 / 10,55 / 10,62 |
| Porta da necropsia | 7,27 / 7,34 / 7,34 / 7,27 | 7,41 / 7,47 / 7,47 / 7,41 | 3,87 / 3,74 / 3,8 / 3,87 | 11,6 / 11,53 / 11,6 / 11,53 | 11,99 / 11,99 / 11,99 / 11,99 | 12,06 / 12,06 / 12,06 / 12,19 |
| Enfermaria | 6,88 / 6,82 / 6,88 / 6,88 | 7,01 / 6,95 / 7,14 / 7,08 | 3,8 / 3,67 / 3,74 / 3,8 | 10,94 / 10,81 / 10,94 / 11,01 | 11,27 / 11,21 / 11,4 / 11,34 | 11,4 / 11,47 / 11,73 / 11,6 |
| Porta da enfermaria | 9,57 / 9,11 / 9,11 / 9,5 | 9,7 / 9,31 / 9,24 / 9,7 | 4 / 3,93 / 4 / 4 | 13,96 / 13,5 / 13,5 / 13,89 | 14,68 / 14,09 / 14,16 / 14,48 | 15,07 / 14,22 / 14,35 / 14,75 |
| Volta | 7,93 / 7,67 / 7,67 / 7,93 | 8,32 / 8,26 / 7,8 / 8,39 | 3,87 / 3,74 / 3,8 / 3,87 | 11,8 / 11,4 / 11,47 / 11,8 | 12,12 / 12,06 / 11,73 / 12,26 | 12,91 / 12,19 / 11,93 / 12,39 |

Nas duas execuções B o total ultrapassou 8,33 ms em 576 de 576 quadros, assim como em A. Com só 48 amostras o p99 por posição coincide com o máximo pelo método utilizado. O maior ganho consistente na porta da enfermaria está no principal. O FXAA ali caiu de 1,05 para 0,92–0,98 ms, enquanto o conjunto de pós passou de 4,00 para 3,93–4,00 ms. Na necropsia o principal piorou em 0,07 ms e o total ficou na mesma faixa. Na enfermaria o p95 oscilou nos dois sentidos.

Vazão em lote com 150 quadros por posição e até dois em voo, incluindo a espera pela fila no fim. O loop normal registrou 60 FPS nas quatro execuções a 1080p. A vazão sem esperar o monitor não representa a taxa apresentada.

| Posição | Quadros/s em lote A / B / B / A |
|---|---|
| Entrada | 96 / 99 / 99 / 95 |
| Entrada com lanterna | 88 / 91 / 90 / 88 |
| Porta da necropsia | 78 / 79 / 79 / 78 |
| Enfermaria | 82 / 83 / 81 / 82 |
| Porta da enfermaria | 65 / 67 / 66 / 65 |
| Volta | 76 / 79 / 79 / 76 |

Controle de resolução em B a 720p, sem alteração do preset nativo. Nenhum dos 288 quadros excedeu 8,33 ms nos passes. Na porta da enfermaria o p50 total foi 6,82 ms, o p95 foi 7,47 ms e o máximo foi 7,67 ms. O loop ficou em 60 FPS. A sensibilidade à quantidade de pixels sustenta investigar fragmentos e tráfego de memória. Essa sonda não comprova apresentação a 120 Hz.

O bloom deixou de exigir uma textura de 960 × 540 × 8 bytes. Os alvos de cor da cadeia, incluindo a cena, passaram de 45.619.200 a 41.472.000 bytes em 1080p. A economia de 3,96 MiB exclui alinhamento, profundidade, caches e a saída para a tela. Em uma sonda WebGPU com a mesma cadeia foram verificados os quatro alvos intermediários distintos, as dimensões e a identidade do destino compartilhado antes e depois de desligar e religar o pós em 1080p, 720p, 900p, 540p e 1080p. Aguardar 35 quadros em cada estado. Não foram medidas a residência do processo, a latência da inicialização ou a estabilidade de uma sessão longa.

As 18 imagens com a semente 400 coincidiram nos 104.198.400 canais RGB comparados. A comparação exclui 35 linhas no topo e 40 na base pelo HUD e sincroniza iluminação e grão com partículas suspensas. Inclui aproximações, giros, piso, teto e ângulo rasante. Isso não cobre todas as transições temporais, drivers ou condições de transparência. Os 57 testes passaram, incluindo o ciclo de criação e liberação dos alvos e o caminho de fundo transparente no NullEngine. O build TypeScript/Vite passou.

### Sonda adicional de iluminação

Numa execução isolada por condição, substituir temporariamente o bloco `pointLight` de `src/rendering.ts` na transformação do Vite. Envolvê-lo com `#ifndef HOSPITAL_NEUTRAL` para omitir as luzes pontuais diretas na variante das paredes, concreto, piso e teto. Inverter a condição para omiti-las nos outros materiais que usam o caminho direto. Repetir o benchmark em giro a 1080p e restaurar o shader para o controle. A geometria e o pós continuam presentes. As duas imagens simplificadas são deliberadamente incorretas e foram descartadas.

| Passe principal p50, ms | Controle | Sem pontuais na arquitetura | Sem pontuais nos demais |
|---|---:|---:|---:|
| Entrada | 5,24 | 3,21 | 5,24 |
| Entrada com lanterna | 5,83 | 3,54 | 5,83 |
| Porta da necropsia | 7,27 | 5,24 | 5,77 |
| Enfermaria | 6,88 | 4,78 | 6,82 |
| Porta da enfermaria | 9,18 | 6,23 | 8,65 |
| Volta | 7,67 | 3,93 | 7,34 |

Na porta da enfermaria a diferença de 2,95 ms na arquitetura supera os 0,53 ms dos outros materiais. Na necropsia ambos pesam. Omitir a iluminação da arquitetura ainda deixou 10,42 ms na soma dos passes da porta da enfermaria. Não somar as diferenças como ganhos disponíveis. Alterar o shader muda o programa compilado e alterar a imagem afeta o custo do FXAA.

## Decisão

Adotado na configuração medida. Rejeitada a pré-passagem global. O pior total mediano de 13,50 ms ainda requer remover pelo menos 5,17 ms, cerca de 38%, mais margem para o resto do quadro. Mesmo uma composição gratuita deixaria o passe principal da porta em 9,11 ms. Priorizar as luzes das superfícies arquitetônicas, mantendo sombras e a lanterna. Medir, por grupo de malhas, quantas luzes realmente alcançam a superfície antes de introduzir listas locais ou novas variantes de shader. Repetir o giro, as imagens e a troca de resolução em cada hipótese.
