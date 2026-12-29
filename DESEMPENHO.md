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

## Como conferir

1. Executar `npm test` e `npm run build`. Iniciar com `npm run dev` ou `npm run electron` após o build.
2. Conferir os registros `[gpu]` no console ou no arquivo de logs do Electron. No Windows, a opção do Electron vale na próxima abertura. O Chrome pode ignorar a preferência da página. Nos testes da Radeon foi usado um processo isolado do Chrome com `--force_low_power_gpu`, confirmando o adaptador AMD RDNA 2.
3. Iniciar, andar até a primeira porta, ligar a lanterna e entrar nos quartos. Alternar entre 60 e Livre pelo menu de pausa. Conferir se a imagem continua atualizando e se não surgem erros de validação. No teste do Electron com janela oculta, o Chromium restringiu a cadência. As medições de FPS acima usam o Chrome.
4. Para investigar quedas em 1080p na integrada, comparar os tempos das passagens de sombras, materiais PBR e pós-processamento com captura de GPU antes de mudar qualquer parâmetro de qualidade.
