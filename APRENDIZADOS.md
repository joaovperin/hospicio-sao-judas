# Registro de engenharia do jogo

## Escopo de 29 de dezembro

1. Reproduzir a troca de GPU no navegador, separar avisos de áudio, identificação do adaptador e mapas de código do WebAssembly. Verificar o clique direito durante o pointer lock.
2. Conferir o relatório do otimizador, comparar os modelos distribuídos e evitar refazer a simplificação de malhas no navegador.
3. Medir a iluminação PBR, testar pré-cálculo das contribuições estáticas e comparar a imagem nas portas, perto da câmera e com a lanterna.
4. Corrigir os metadados e o ícone do Electron, medir a etapa do executável e verificar os ZIPs de Windows e itch.io.
5. Atualizar a biblioteca de logs, gerar uma release e validar o pacote no jogo.
6. Documentar os resultados, explicar quads, triângulos e alternativas de produção, e atualizar o PR #3.

Cada registro deve ligar o sintoma à evidência, à mudança e ao teste de regressão. Os números deste jogo servem como referência para investigação em outros projetos.

## Diagnóstico no navegador

- Reproduzir a sequência com cliques reais e registrar o backend. No Firefox automatizado a preferência percorreu AUTO, dedicada e integrada. O navegador expôs WebGPU sem disponibilizar um adaptador e o jogo entrou em WebGL2. O seletor expressa uma preferência. A confirmação precisa vir do adaptador informado pelo navegador ou das ferramentas do sistema. Os nomes ocultos agora recebem uma descrição legível.
- A mensagem sobre blocos por estágio é informativa. Na cena atual, 64 blocos permitem dez luzes por material, enquanto doze permitem oito. Quatro blocos ficam reservados ao shader. O limite efetivo também considera a sobreposição das luzes. Aplicar o valor após importar os GLBs evita que o loader aumente o número de slots. Revalidar os limites na troca de backend.
- Separar a decodificação da reprodução. O contexto offline prepara os sete efeitos, a trilha e o ruído de vento durante o loading. O contexto de saída abre no gesto de jogar ou testar o áudio. Testar com autoplay bloqueado e conferir o instante de criação do contexto.
- Com o mouse bloqueado, cliques no Firefox tentavam capturar um ponteiro já bloqueado. Instrumentar `setPointerCapture` mostrou a origem na câmera do Babylon. Suspender os botões de arraste enquanto o bloqueio está ativo mantém a rotação por movimento relativo. A sequência direito, esquerdo e direito continuou renderizando sem a exceção. Ao sair do bloqueio, a câmera recupera os botões.
- A origem do aviso de source map era o WebAssembly do simplificador. A geração de índices saiu do navegador. A versão de produção recebe os índices em `lod/`. No desenvolvimento o servidor Vite prepara e guarda o resultado por arquivo. A validação exige contexto seguro para Web Crypto. Um pacote ausente ou incompatível mantém a malha próxima.

## Modelos e decisões de produção

1. Medir a cena carregada e a lista de modelos separadamente. Aqui há 16 arquivos, 12 deles usados nas 35 colocações em FULL. Uma cópia compartilha atributos e texturas, mas pode acrescentar desenhos à câmera e às sombras.
2. Preservar os originais. O relatório existente do preset `balanced` foi conferido pelos hashes de origem e saída. A soma dos 16 modelos cai de 156,0 para 71,1 MiB e de 639.838 para 383.862 triângulos. O preset também reduz texturas. O Windows usa os originais de perto e o itch.io usa as cópias otimizadas. Essa redução já pertencia ao projeto.
3. Gerar os índices de cada nível a partir do GLB efetivamente distribuído. Uma troca de ordem dos vértices invalida os índices anteriores. Conferir o SHA-256, a contagem de vértices, os limites dos índices e o material. Para as 16 malhas do Windows, as somas nos níveis intermediário e distante foram 138.916 e 59.340 triângulos. No itch.io foram 116.414 e 57.082. São totais de catálogo. A câmera combina níveis diferentes durante o jogo.
4. Em objetos novos, escolher quads no Tripo3D quando ajudarem a controlar loops, juntas, UVs ou retoques. O [glTF 2.0, seção 5.24.4](https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html#mesh-primitive-mode) representa superfícies por triângulos. Um quad comum vira dois na exportação. Conferir a diagonal antes de assar normais e medir os vértices após divisões de UV e normais. Para grades e canos, preservar a silhueta e reduzir segmentos nas partes pequenas. Para relevos rasos, comparar uma malha simples com normal map contra o custo de mais uma textura e amostragem.
5. Validar primeiro os objetos que aparecem em várias passagens. Comparar a mesma câmera com e sem LOD, inclusive perto das transições e nas sombras. Malhas animadas, múltiplas primitivas, morph targets e modelos fora do limite de índices de 16 bits ficam com sua geometria original. Avaliar retopologia manual para esses casos. Não foi necessário instalar nodes ou modelos de IA.

Os dados de GPU, o teste de imagem e os limites da iluminação pré-calculada estão em [DESEMPENHO.md](DESEMPENHO.md).

## Validação das otimizações

- Verificar a GPU em uso antes de confiar na preferência do sistema. Registrar carga concorrente, distinguir o tempo medido pela GPU, a vazão da engine em lote e os quadros apresentados. Repetir o pior trecho com rotação. Na entrada, os modelos distantes tiveram pouco efeito. Na enfermaria, alterar apenas a ordem das faces foi decisivo para se aproximar de 120 quadros/s em lote a 720p.
- Experimentar o cache de vértices antes de reduzir a qualidade. Contar faces por primitiva, preservar transparências, validar a permutação e comparar os trios de índices antes e depois. A versão próxima continua com as mesmas faces. O pacote cresce cerca de dois bytes por triângulo elegível antes da compressão.
- Conferir o custo do mapa de sombra parado e em movimento. A sombra da lanterna depende da transformação da câmera e dos objetos, enquanto o piscar das lâmpadas altera apenas a iluminação. Invalidar o cache ao mudar projeção ou habilitar a lanterna e abandonar o reuso se os objetos passarem a se mover.
- Reavaliar as variantes WGSL ao mudar a versão do Babylon. Comparar a cena com o shader original, principalmente em metal, refletância colorida, normal maps, iluminação rasante e névoa. O registro da quarta rodada em [DESEMPENHO.md](DESEMPENHO.md) contém as medições e os testes de imagem.

## Empacotamento e biblioteca de logs

- A release [GudangJS 1.2.2](https://github.com/joaovperin/gudang/releases/tag/1.2.2) separa a entrada web dos appenders de arquivo. Com a publicação da [versão 1.2.3 no npm](https://www.npmjs.com/package/gudangjs/v/1.2.3), o projeto passou a usar essa versão exata do registro com integridade no lockfile. O CI da biblioteca passou no Node 16, 18 e 20 e os 97 testes passaram. O build do jogo com Vite 5.4.21 deixou de resolver `fs` e `path` para o navegador.
- O executável antigo incluía o conteúdo de stage dentro do ASAR e novamente ao lado dele. O ASAR passou de 235.040.075 para 8.565 bytes e contém os dois scripts do Electron e o manifesto. Somente o Vite precisa empacotar as bibliotecas do navegador. O ícone próprio e os metadados ficam no projeto.
- O empacotamento isolado levou 134,4 s antes e 16,0 s depois da deduplicação, com compressão 3 e sem recompilar dependências nativas. O portable caiu de aproximadamente 426 para 280,1 MiB. Na repetição com cache verificado, o builder levou 14,3 s mais cerca de 2 s de preparação do Electron. O cache evitou as tentativas de rename com EPERM. Em máquinas sem cache validado vale o fluxo padrão do builder. Os tempos variam com disco, cache e carga do computador.
- O comando completo passou em 41 s na última execução. A compilação web é compartilhada. O Vite separa shaders, engine e materiais com suas dependências estáticas para evitar ciclos. Os testes usam o armazenamento isolado do happy-dom. O Windows continua sem certificado de assinatura.
- Antes de distribuir, validar CRC dos ZIPs, caminhos relativos, HTML na raiz, lista oficial de assets, correspondência dos 16 pares de GLB e índices nos dois pacotes e ausência de logs. Abrir o portable e servir a árvore do itch.io via HTTP local. Na versão 1.0.28 ambos ativaram `hospitalBaked` em 30 malhas, carregaram os sete efeitos e continuaram a renderizar depois dos cliques. Nenhum upload do jogo é parte desse teste.
