---
name: game-render-performance
allowed-tools: Read
description: Investigue travadas, FPS, memória de GPU e custo de assets em jogos Babylon.js ou Three.js. Faça inventário local, meça CPU, GPU e apresentação, otimize e valide qualidade em WebGL ou WebGPU.
---

# Desempenho de jogos 3D

O inventário requer apenas leitura da pasta indicada e escreve JSON na saída padrão. Faça alterações no projeto apenas quando o pedido as incluir. Os comandos de execução e teste seguem as permissões do ambiente.

## Passo a passo

1. **Defina o cenário.** Leia as instruções do projeto. Identifique engine e versão, backend, plataforma, ativos carregados, resolução interna e de saída, escala do sistema, monitor, preset e GPU realmente em uso. A preferência de energia pode ser ignorada. Registre a meta em ms por quadro com `1000 / FPS`. Para 120 FPS há 8,33 ms. Sem meta explícita, compare com a base sem inventar mínimos.
2. **Faça o inventário.** A partir da pasta da skill, execute `python -X utf8 scripts/audit.py CAMINHO_DO_PROJETO` com Python 3.10 ou mais recente. Leia o JSON. O script percorre arquivos locais, lista até 30 pontos de inspeção por tema e resume GLBs e glTF. Não executa o projeto. Revise erros, dependências reais, assets externos e caminhos ignorados. Leia [Interpretação e geometria](references/assets.md) para investigar modelos, memória e LOD.
3. **Reproduza antes de editar.** Preserve alterações do usuário. Use os comandos locais documentados. Capture erros de console, requisições, arquivos ausentes, perda do dispositivo e fallback. Compare inicialização fria e quente, os primeiros segundos controláveis e uma rota repetível em produção. Registre também a versão de desenvolvimento se o erro só aparecer nela.
4. **Crie uma rota de referência.** Inclua vista vazia, maior densidade, passagem entre ambientes, objeto de perto, giro rápido, iluminação dinâmica, pausa, retomada, redimensionamento e troca de nível. Fixe câmera, opções e sementes quando possível. Use a mesma rota e GPU nos dois lados da comparação. Evite testes de GPU concorrentes.
5. **Separe custos.** Leia [Medição por engine](references/render.md). Colete tempos de quadro p50, p95 e p99, pior intervalo, trabalho da CPU, tempo de GPU por passagem, chamadas, triângulos e memória disponível. Indique quais métricas ficaram indisponíveis. Verifique VSync, limite interno, estado da janela e compositor antes de interpretar FPS.
6. **Isole uma hipótese por vez.** Faça testes reversíveis com escala interna, materiais simples, sombras, pós, grupos de objetos e simulação. Compare o mesmo enquadramento. Se reduzir pixels ajuda muito, investigue fragmentos, transparência e largura de banda. Se tirar modelos ajuda mesmo em baixa resolução, separe custo de vértices, materiais e chamadas. Se os tempos de GPU são baixos, inspecione scripts, GC e apresentação.
7. **Corrija em ordem de impacto medido.** Priorize erros, vazamentos, uploads tardios, trabalho invisível e redundância. Depois avalie LOD, agrupamento, luzes e efeitos. Preserve jogabilidade, colisão, direção visual e opções do jogador. Deixe reduções perceptíveis de qualidade em opções claras. Não use um limite menor de FPS para esconder uma regressão.
8. **Valide e decida.** Repita medições, idealmente três vezes, inclusive em GPU integrada e no backend alternativo quando disponíveis. Faça capturas equivalentes com e sem movimento. Verifique transições, sombras, reflexos, silhuetas, letras, transparência e estabilidade da memória. Reverta experimentos sem ganho ou que quebrem a imagem. Rode testes e build. Adicione regressões para invariantes de renderização verificáveis.
9. **Entregue resultados reproduzíveis.** Para cada ponto, registre versão, hardware, resolução, opções, duração, número de amostras, antes, depois e limitação. Mostre onde a meta falhou. Distinga FPS do loop, tempo da GPU, vazão de lotes e apresentação efetiva. Inclua como reproduzir e qual custo ainda domina. Publique apenas quando solicitado.
