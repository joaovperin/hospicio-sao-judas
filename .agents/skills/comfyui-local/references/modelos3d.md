# Objeto 3D com Trellis 2 e Pixal3D

Use uma imagem de referência do objeto inteiro. Quando necessário, prepare a imagem com Krea seguindo [o guia de imagens](imagens.md). Antes do lote, aplique o [orçamento para tempo real](orcamento-3d.md).

## Preparar o job

1. Consulte [a API local](api.md) e confirme caminhos, fila e memória disponível pelo endpoint de estatísticas. O padrão é `http://127.0.0.1:8188`, configurável por `COMFYUI_BASE_URL`.
2. Se gerar a referência, prefira fundo neutro, vista em três quartos e apenas um objeto centralizado. Para o hospital, uma referência típica é uma cadeira de rodas envelhecida em formato quadrado de 1 MP.
3. Use o diretório real de entrada do servidor. Nesta instalação, a pasta padrão é `ComfyUI-Shared/input` dentro de `Comfy-Desktop` nos dados locais do usuário. Confira o nome retornado pelo upload antes de alimentar o LoadImage. Outra pasta chamada input pode causar o erro Invalid image file.
4. Na pasta de workflows, preserve `3d_pixal3d_trellis2_image_to_model.json` como origem. Para web, trabalhe em cópia de `3d_pixal3d_trellis2_web_optimized.json`. Confira a implementação do cliente em `etc/tools/comfy_client.py` e do exemplo em `etc/tools/teste_ponta_a_ponta.py`.

## Conferir o JSON no formato API

Grave cada campo em `inputs` do respectivo nó. Fora desse objeto o servidor pode usar valores de exemplo. Verifique a classe antes de usar o número. Os valores abaixo correspondem à versão web deste projeto.

| Nó | Classe | Campo e ação |
|---|---|---|
| 122 | LoadImage | Atribua à imagem o nome retornado pelo servidor |
| 3, 12, 18, 23 | KSampler | Registre as quatro seeds, mantendo-as para reproduzir e variando-as para novas gerações |
| 186 | DecimateMesh | Ajuste `target_face_count` conforme o objeto. O exemplo usa 50000 |
| 288 | PrimitiveInt | Confira `value` de 1024 para a textura |
| 224 | BakeNormalMapFromMesh | Confira `resolution` de 1024 |
| 233 | BakeAmbientOcclusion | Confira a oclusão opcional em 1024 |
| 322 | Save3DAdvanced | Use prefixo próprio de saída e preserve `viewport_state` |

## Conferir a malha antes do lote

Siga os vínculos reais de `inputs` dos nós de projeção e exportação. Confira se o bake lê o detalhe da malha densa e se a malha de destino tem as mesmas UVs e triangulação da exportação. Se mudar a retopologia ou as costuras, refaça o bake do destino. Valide um exemplar perto e várias cópias na cena conforme o [roteiro de produção e entrega](orcamento-3d.md#da-malha-de-autoria-ao-glb). Registre custo e defeitos antes de replicar o workflow.

## Acompanhar e validar

- Execute um job de cada vez. Acompanhe o identificador retornado pelo servidor e registre o progresso em log. O cliente consulta o histórico a cada cinco segundos com espera de até 40 minutos por objeto. Se a espera expirar, confira a fila e o histórico antes de repetir. Evite cancelar ou reiniciar uma geração ativa.
- Na conclusão, procure o GLB na chave `3d` do nó 322. Confira o arquivo de saída pelo histórico e pelo prefixo da versão web `3d/WebOptimized`. A pasta local padrão é `ComfyUI-Shared/3d`. Se o resultado coincidir com o exemplo, confira o campo de entrada e o cache de seeds.
- Compare dimensões, número real de triângulos, materiais, mapas e tamanho. Um GLB pesado pode ter a maior parte dos bytes nas texturas. Em caso de falta de memória, aguarde o término dos trabalhos, libere recursos pelo cliente local e ajuste o orçamento de uma cópia. Registre as mudanças.
- Normalize a escala pelo tamanho real e confira o contato com o piso após as transformações. No hospital, use como referências uma cama de 2 m de comprimento, uma maca de 1,9 m e um suporte de soro de 1,8 m de altura. Modele colisores simples e preserve o fallback procedural.
- Em Babylon.js, compartilhe um AssetContainer por cena e arquivo. Em Three.js, reutilize geometrias, materiais e mapas quando compatíveis. Teste instâncias por região, níveis de detalhe, oclusão e sombras. Confira o orçamento no jogo antes de promover o resultado.
