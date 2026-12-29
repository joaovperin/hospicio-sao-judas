# 2026-12-29 — iluminação do passe principal

## Contexto e sintoma

Quinta rodada, referência f869731. Ryzen 7 9800X3D, Radeon integrada AMD RDNA 2, Chrome headless com WebGPU e Vite, Babylon 7.54.3. Janela e 3D em 1920 × 1080, FULL, FPS Livre, HDR, bloom, ACES, vinheta, grão e FXAA. A meta de 120 FPS exige 8,33 ms por quadro. A porta da enfermaria ultrapassava esse tempo só no passe principal. Preservar o preset, as luzes, a resolução e os GLBs. Reservar a NVIDIA para o outro jogo.

## Reprodução

Usar uma sessão de Chrome por vez. Validar adaptador antes da carga e na engine. Um filtro por fabricante é suficiente para distinguir estes dois dispositivos. O Windows pode ignorar a preferência de energia. Carga de CPU, memória e frequência da GPU podem variar entre execuções.

```bash
npm run bench -- 1080 --vendor=amd --motion --gpu-time
npm run bench -- 1080 --vendor=amd --motion
npm run bench -- 1080 --vendor=amd --capture
node tools/compare-frames.mjs build/frames-ANTES build/frames-DEPOIS
```

Usar a mesma ferramenta nas duas revisões, trocando somente `src/rendering.ts` numa árvore de teste. O ensaio usou uma substituição local do módulo no Vite antes da transformação TypeScript. A captura imprime uma pasta nova por execução. Trocar os dois nomes do último comando pelas pastas geradas.

## Hipótese e isolamento

O custo de iluminação por fragmento deveria ser maior do que o custo de ler a cor do material. Para refutar essa hipótese, comparar a queda com albedo constante, sem luzes pontuais e com mudança de ordenação. Os valores abaixo são sondas locais com a câmera parada e 12 quadros por posição. As condições simplificadas nunca são ativadas no jogo.

| Experimento | Entrada em ms | Porta da enfermaria em ms | Decisão |
|---|---:|---:|---|
| Referência controlada | 5,64 | 10,16 | Manter a cena como controle |
| Omitir luzes pontuais no shader | 3,41 | 5,83 | Priorizar a matemática de iluminação |
| Albedo constante | 5,44 | 9,76 | Preservar as texturas |
| Omitir a reflexão hemisférica | 4,92 | 9,44 | Preservar a reflexão |
| Avaliar luzes inativas e zerar o peso ao final | 8,91 | 12,78 | Rejeitado |
| Desenhar piso, teto e paredes por último | 5,64 | 10,88 | Rejeitado |
| Passar a projeção por vértice de cada luz nas superfícies planas | 5,44 | 9,44 | Diferença de apenas 0,06 ms na porta frente à variante simples de 9,50 ms. Rejeitado pelo custo de interpoladores |

Outras sondas na porta, em sessão separada, deram 10,29 ms na referência, 7,86 sem os modelos grandes, 9,83 sem materiais Standard e 9,63 sem bump. Desabilitar todas as texturas em tempo de execução deixou um acesso a UV sem a entrada correspondente. A compilação WGSL falhou e os tempos nulos foram descartados. O benchmark agora sinaliza erros de validação mesmo se o console os emitir como aviso. As economias de cada sonda não são aditivas.

## Mudança

Em `src/rendering.ts`, as luzes pontuais compatíveis com atenuação padrão, sem sombra nem projeção, usam a identidade para o vetor médio H de direções unitárias V e L. Como H é a direção normalizada de V + L, vale (V·H)² = (1 + V·L) / 2. Assim N·H = (N·V + N·L) / (2 V·H). Usar o produto original antes da saturação. Preservar o cálculo vetorial se (V·H)² for menor que 0,001 ou rugosidade menor que 0,2. Unir os denominadores GGX e Smith correlacionado. Manter atenuação, ajuste de rugosidade pelo raio da luz, Fresnel colorido e difusa de Burley. A névoa EXP2 usa distância ao olho em coordenadas de mundo, equivalente sob a transformação rígida da câmera atual.

Para a lanterna, materiais com camadas especiais e variantes incompatíveis, preservar a avaliação anterior. WebGL2 mantém os shaders da engine. Revalidar a especialização ao atualizar o Babylon, sobretudo os defines, o modelo de visibilidade, a transformação da câmera e os tratamentos de AA especular. Para desfazer a mudança gráfica isoladamente, usar a versão de `src/rendering.ts` da referência, preservando outras alterações locais e as ferramentas de diagnóstico.

## Evidência

A/B/B/A em movimento. A é a referência e B a mudança. Cada amostra mede 48 quadros após 400 ms de acomodação por posição, giro de ±0,16 rad em um ciclo. O alvo principal é identificado pela textura RGBA16F na resolução interna. A coleta falha em caso de ambiguidade, ausência ou duração nula desse passe. As medianas do total usam a soma dos intervalos de renderização de cada quadro. Ficam de fora as cópias entre passes e a apresentação.

| Posição | Principal p50 A / B / B / A (ms) | Principal p95 A / B / B / A (ms) | Total GPU p50 A / B / B / A (ms) |
|---|---|---|---|
| Entrada | 5,64 / 5,51 / 5,51 / 5,64 | 5,83 / 5,90 / 5,70 / 6,09 | 9,44 / 9,31 / 9,24 / 9,37 |
| Entrada com lanterna | 6,29 / 6,16 / 6,16 / 6,29 | 6,49 / 6,36 / 6,29 / 6,49 | 10,35 / 10,22 / 10,16 / 10,29 |
| Porta da necropsia | 7,80 / 7,27 / 7,27 / 7,80 | 7,93 / 7,34 / 7,41 / 7,86 | 12,12 / 11,53 / 11,47 / 12,12 |
| Enfermaria | 7,21 / 6,88 / 6,82 / 7,14 | 7,47 / 7,08 / 7,01 / 7,41 | 11,34 / 11,01 / 10,88 / 11,34 |
| Porta da enfermaria | 10,16 / 9,63 / 9,50 / 10,09 | 10,29 / 9,76 / 9,63 / 10,22 | 14,68 / 14,09 / 13,83 / 14,55 |
| Volta | 8,85 / 8,00 / 7,93 / 8,78 | 9,31 / 8,52 / 8,19 / 9,37 | 12,78 / 11,93 / 11,80 / 12,65 |

Na pior porta, a média das duas medianas do passe caiu de 10,125 para 9,565 ms, cerca de 5,5%. O total p95 das duas execuções B foi de 14,42 e 14,61 ms. Na entrada houve variação no p95. Todos os 576 quadros medidos de B em 1080p ultrapassaram o orçamento. A verificação adicional em 720p teve 0 de 288 quadros acima do orçamento dos passes e p95 máximo de 7,27 ms. O loop normal ficou em 60–61 FPS.

Em outra sequência, com 150 quadros por posição, até dois em trânsito e espera final pela GPU, a vazão em lote a 1080p foi de 62–95 quadros/s na referência e 66–98 nas duas execuções novas. Na porta da enfermaria foram 62 contra 66 e 67. Na entrada foram 95 contra 96 e 98. Essas taxas incluem o trabalho de CPU do lote e não comprovam apresentação acima de 60 Hz.

A captura sincronizou a semente 400, o grão e as luzes e suspendeu as partículas só na comparação de imagens. Foram seis vistas, nove poses de giro e aproximação, uma parede em ângulo rasante, o piso e o teto. Excluídas 35 linhas no alto e 40 na base pelo HUD. Três dos 104.198.400 valores RGB diferiram mais de 3/255. O pico foi 7/255 nos quadros 03 e 13. Nenhuma diferença relevante apareceu nessa amostra. As poses discretas não detectam toda instabilidade temporal. Foram aprovados 56 testes e o build TypeScript/Vite. A rodada não repetiu o ensaio de residência de memória nem uma sessão de jogo de longa duração.

## Decisão

Adotado para a configuração medida. O processamento de luzes melhorou nas duas réplicas, com maior efeito nas portas e na volta. A meta de 120 FPS a 1080p permanece aberta. Na porta ainda seria preciso economizar 5,50–5,76 ms no total mediano dos passes e reservar margem para outras etapas. Mesmo retirando todas as luzes pontuais, a sonda de câmera fixa ainda gastou 9,57 ms no total e descaracterizou a cena. A próxima hipótese a verificar é o custo conjunto de iluminação e composição em alta resolução. Comparar o tráfego de alvos intermediários e a cobertura de fragmentos com o perfil atual, preservando a precisão HDR, o recorte e a ordem dos efeitos.
