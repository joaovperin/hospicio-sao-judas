---
name: comfyui-local
description: Operar a instalação local do ComfyUI deste projeto para gerar imagens, texturas, modelos 3D e áudio usando workflows versionados e os scripts em etc/tools.
---

# ComfyUI local do projeto

Use esta skill para gerar assets pelo ComfyUI já configurado na máquina do usuário. Leia a referência do tipo de asset antes de executar um job e confirme parâmetros de geração que afetem custo, quantidade ou resultado visual.

## Configuração e execução

Para objetos de jogo, leia primeiro o orçamento e a validação em [Modelos 3D](references/modelos3d.md). Planeje geometria, texturas e cópias visíveis antes do lote. Se a tarefa for avaliar GLBs existentes, comece pela inspeção local. Avise e explique dependências ausentes antes de instalar modelos ou nodes.

- O cliente usa `http://127.0.0.1:8188` por padrão. Confirme o endpoint definido em `etc/tools/comfy_client.py`; permita `COMFYUI_BASE_URL` para outra instalação.
- Workflows versionados ficam em `etc/workflows`. O padrão pode ser substituído com `COMFYUI_WORKFLOW_DIR`.
- Diretórios de entrada e saída aceitam `COMFYUI_INPUT_DIR` e `COMFYUI_OUTPUT_DIR`; consulte a referência da API para os caminhos locais padrão.
- Use `python etc/tools/comfy_client.py` para as operações documentadas no script, `python etc/tools/teste_ponta_a_ponta.py` para validar um exemplo por tipo e `python etc/tools/run_lote.py --only models` para executar apenas o lote 3D.
- Jobs de geração usam GPU e podem demorar. Não envie jobs concorrentes nem reinicie o servidor enquanto um job estiver em andamento. Valide arquivos e registros antes de copiar assets para o jogo.
- Para GLBs, aplique também a skill `glb-asset-pipeline` antes de publicar em distribuição web.

## Referências

- [API e caminhos](references/api.md)
- [Geração de imagens](references/imagens.md)
- [Geração de modelos 3D](references/modelos3d.md)
- [Texturas](references/texturas.md)
