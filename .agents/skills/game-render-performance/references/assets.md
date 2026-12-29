# Modelos e memória

## Ler o inventário

- `triangles` soma os triângulos por malha declarada. `node_triangles` considera cada referência de nó, inclusive em cenas alternativas. O relatório ignora multiplicadores de instanciamento em extensões, culling e LOD em execução. Confirme no quadro real. Uma malha com vários materiais pode exigir várias chamadas por passagem.
- `image_buffer_bytes` soma as imagens armazenadas em buffer views. Não cobre arquivos externos ou URLs de dados. Confira resolução, canais, mipmaps e formato de GPU separadamente. O tamanho do GLB em disco não permite deduzir a memória residente.
- O inventário pula dependências, diretórios de saída, links, fontes minificadas, código acima de 2 MB e JSON acima de 16 MiB. Procure manualmente formatos e assets do projeto fora dessa cobertura. Investigue os itens de `errors` antes de concluir que não há modelos.
- Cruze os caminhos com o manifest e a aba de rede. Agrupe pedidos por arquivo, clones, materiais, texturas e geometria compartilhada. Uma cópia pode compartilhar os buffers e ainda enviar todos os triângulos de novo.

## Decisões por objeto

1. Registre quantas cópias podem aparecer, distância mínima, diâmetro projetado, transparência e custo de sombra. Ordene por custo de todas as cópias visíveis e passagens, além do peso individual. Cinco camas de 40 mil triângulos podem enviar 200 mil só para cor.
2. Reduza trabalho invisível antes de mudar a silhueta. Verifique frustum da câmera e da luz separadamente. Use portais conservadores em ambientes fechados. Caixas cruzando portas e objetos parcialmente visíveis precisam continuar ativos. Bases enterradas no piso podem invalidar testes ingênuos. Não desative colisão, animação ou reflexos junto com o desenho.
3. Examine materiais de dupla face. Para candidatos opacos, verifique arestas com sentido oposto após reunir posições coincidentes, orientação por componente, normais e transformações espelhadas. Mantenha dupla face em folhas, tecido, interiores acessíveis e superfícies abertas que dependam dela. Teste materiais compartilhados e sombras. Volume global positivo sozinho não basta.
4. Teste LOD por tamanho projetado. Como ponto de partida, em perspectiva com FOV vertical, o diâmetro distante em pixels é aproximadamente `altura_interna × raio_mundial / (distância × tan(FOV/2))`. Ajuste ao redimensionar. Em ortográfica use a escala da projeção. Preserve a malha próxima e valide as trocas em movimento. Adicione histerese se houver oscilação.
5. Compare geração offline com preparação no loading. Proteja UVs, tangentes, normais, limites de materiais, juntas, morph targets e skinning. Reutilize cada nível entre cópias. Simplificação por índices pode economizar execução mantendo os vértices originais residentes. Verifique se o erro de simplificação não remove peças finas, detalhes narrativos ou sombra.
6. Estime texturas RGBA8 por `largura × altura × 4` bytes por nível. Uma cadeia completa de mipmaps quadrados grandes acrescenta cerca de um terço. Em uma malha com dois mapas 2048² e outro 1024² seriam cerca de 48 MiB com mipmaps. Meça alocações reais e inclua profundidade, HDR, MSAA, sombras, staging e compositor. Preserve sRGB para cor e dados lineares para normais e máscaras. Verifique suporte e fallback antes de usar compressão de GPU.
7. Teste reposicionamento, escala, pivô, colisor simplificado e descarte na troca de cena. Compare de perto e de longe nas GPUs alvo. Mantenha fontes, derivados e relatório separados. Evite regenerar com IA para resolver duplicação de recursos ou excesso de passagens.

## Exemplo para calibrar, sem limites universais

Em um hospital com modelos rígidos de cerca de 40 mil triângulos, foram testados níveis abaixo de 480 e 180 pixels de diâmetro, mirando 20% e 5% dos triângulos com erros relativos de 0,003 e 0,008. Respeitar a tolerância pode impedir alcançar a razão desejada. Meça a contagem final e valide detalhes como grades de camas e suportes de soro. Recalibre por projeto, estilo, resolução e plataforma.
