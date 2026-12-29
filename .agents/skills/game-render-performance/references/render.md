# Diagnóstico por etapa

## Medição

- Separe tempo até o menu, primeiro quadro útil, três primeiros segundos, movimento sustentado e retomada. Use timestamps monotônicos. Para p95, ordene os intervalos e use a posição `ceil(0,95 × N)` contando desde 1. Não misture pausas voluntárias com o percurso. Inspecione amostras lentas individualmente.
- Registre nome do adaptador quando disponível, backend, limites negociados, versão do driver se acessível e mensagens do console. Em WebGPU, timestamp queries são opcionais. Em WebGL, descarte amostras inválidas por disjoint. Resolva consultas de forma assíncrona. O tempo da chamada JS de render mede principalmente submissão.
- Compare CPU e GPU na linha do tempo, pois podem trabalhar em paralelo. Separe profundidade, sombras e blur, opacos, transparência, partículas, reflexos, bloom, mapeamento de tons, antialiasing e composição. Use dados do mesmo quadro para calcular percentis do total.
- Monitores de 60 Hz, abas ocultas e o compositor limitam a apresentação. No Chrome headless até uma animação CSS pode alterar a frequência de callbacks em testes sem VSync. Registre o ritmo de requestAnimationFrame e o de quadros concluídos. Não injete animações ou contadores artificiais para aumentar FPS.
- Se medir vazão sem apresentação, isole o ensaio, drene a fila antes e depois, limite o número de quadros em voo e mantenha todas as etapas do motor. Relate quadros em lote separadamente. Não desative VSync na versão entregue para reproduzir esse teste.

## Babylon.js

1. Inspecione o loop de `engine.runRenderLoop`, pausa, retomada e `engine.maxFPS` na versão instalada. Verifique duplicações de callbacks, proporção entre frames da cena, engine e submissões. Um caminho manual deve sempre fechar `beginFrame` com `endFrame`, inclusive em exceção. Não aguarde a fila inteira por quadro no jogo.
2. Antes de liberar o loading, aguarde recursos essenciais e shaders. Exercite variantes de sombras, materiais, transparência, partículas raras, modelos fora da vista e pós, sem avançar a simulação do jogador. Restaure o estado em caso de falha. Confira se novos pipelines aparecem no primeiro giro ou ao ligar a lanterna.
3. Inspecione `maxSimultaneousLights` após a última carga glTF. Verifique os layouts de shader e os limites por estágio do dispositivo e backend. Reserve blocos reais de cena, materiais e objetos, e espaço para luzes essenciais. Não copie a reserva de outro shader. Em WebGL1 verifique uniforms individuais. Conte luzes sobrepostas, priorize e estabilize a seleção com histerese. Compare recompilações com custo de slots inativos.
4. Compare malhas clonadas e instâncias, matrizes estáticas, picking e colisão. Não congele portas móveis, esqueletos ou pais animados. Teste ordenar opacos por proximidade da caixa em cenas com muita sobreposição. Mantenha a ordenação de transparência. Confira a lista própria do mapa de sombras.
5. Antes de especializar PBR, confirme a equação de atenuação e que a contribuição inteira, inclusive especular, é nula fora do domínio. Isole a variante por material e mantenha o shader padrão se os includes mudarem. Não extrapole o corte linear para luzes físicas.

## Three.js

1. Confirme a versão e o renderer. Use um único agendador compatível com o modo de execução, incluindo `setAnimationLoop` em XR. Verifique chamadas duplicadas entre `renderer.render` e o compositor. Quando disponível, leia `renderer.info` acumulando as passagens do quadro e restaurando a configuração de reset após o ensaio.
2. Compare `compileAsync` quando disponível, preparação de texturas e uma renderização representativa dos passes reais. Verifique se materiais ou contagens de luzes alteram programas. Evite marcar `needsUpdate` sem mudança estrutural. Inspecione a escala efetiva após `setPixelRatio`, `setSize` e resize do compositor.
3. Use `InstancedMesh` por regiões quando materiais e geometria coincidem. Atualize os limites após mudanças nas instâncias. Avalie `LOD` e histerese. Compare os custos de sombras, alcance e frequência de atualização. Congele apenas sombras cujo conteúdo não mudou.
4. Verifique descarte de geometrias, texturas, materiais, render targets e controles sob responsabilidade da cena. Remover um nó não garante liberação. Evite liberar recursos compartilhados ainda em uso e verifique caches de loaders.

## Em ambas

- Em CPU, procure alocação por quadro, GC, leituras de GPU, física sem limite de subpassos, colisores detalhados, reconstrução de listas, eventos duplicados e trabalho no DOM. Teste movimento, animação e áudio em FPS diferentes.
- Em GPU, teste resolução interna mantendo HUD nativo. Avalie frustum, oclusão, front-to-back, transparência, luzes e raios, custo de texturas, filtros e sombras. Reduza passagens redundantes preservando espaço de cor, precisão e ordem. Só reduza precisão depois de medir banding, clipping e grão nas regiões escuras.
- Teste várias pausas, reinícios, trocas de resolução e de cena. Amostre heap, GPU dedicada e compartilhada, objetos e recursos vivos ao longo do tempo. Diferencie pico de upload, cache que estabiliza e crescimento contínuo. Contadores acumulados de criação não provam vazamento.
