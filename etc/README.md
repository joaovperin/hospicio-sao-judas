# Ferramentas e workflows locais

Esta pasta reúne utilitários de desenvolvimento ligados ao ComfyUI e à preparação de assets. Os arquivos aqui não são necessários para executar o jogo já empacotado.

## `tools/`

- `comfy_client.py`: cliente HTTP leve para o servidor ComfyUI local. O endpoint padrão é `http://127.0.0.1:8188`; use `COMFYUI_BASE_URL` para outro endereço.
- `generate_assets.py`: gera assets descritos em `assets_plan.json`.
- `run_lote.py`: inicia ou retoma a geração em lote; aceita `--only models`.
- `teste_ponta_a_ponta.py`: valida um job de imagem, um de modelo e um de áudio.
- `inspect_glb.py`: inspeciona geometria e dados de um GLB.
- `optimize_glb.py`: cria versões web otimizadas em `build/optimized-glb/`, preservando os originais.
- `build_itch.py`: cria o build Vite e empacota o ZIP HTML5 em `release/`.

Comandos principais, na raiz do repositório:

```powershell
python etc/tools/teste_ponta_a_ponta.py
python etc/tools/run_lote.py --only models
npm run build:itch
```

`build:itch` e `release:all` otimizam automaticamente os GLBs oficiais ausentes ou desatualizados. O primeiro build usa o perfil `balanced`. Para alterar o perfil manualmente, use `npm run assets:optimize -- --preset conservative`. O otimizador requer `@gltf-transform/cli` (via `npx`) e Pillow. No primeiro uso, `npx` pode baixar a versão fixada da ferramenta do npm registry.

## `workflows/`

Workflows ComfyUI exportados no formato API e usados pelos scripts de geração. O script lê esta pasta por padrão; a variável `COMFYUI_WORKFLOW_DIR` pode apontar para outra pasta. O workflow Trellis com sufixo `web_optimized` limita geometria e texturas para geração de modelos voltados à web.

As instruções de operação ficam em [`.agents/skills/comfyui-local`](../.agents/skills/comfyui-local/SKILL.md) e [`.agents/skills/glb-asset-pipeline`](../.agents/skills/glb-asset-pipeline/SKILL.md).
