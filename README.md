# Hospício São Judas — 1974

Cena 3D de terror em **Babylon.js + TypeScript + WebGPU** (fallback automático para WebGL2).

Cenário de hospital abandonado / hospício / necrotério 100% procedural:
nenhum modelo ou textura externa — tudo gerado com primitivas e `<canvas>`.

## Como rodar

```bash
npm install     # instala dependencias
npm run dev     # webserver de desenvolvimento (vite)
```

Abra no navegador: **http://localhost:5173** e clique em "CLIQUE PARA JOGAR".

Build de produção:

```bash
npm run build   # gera dist/
npm run preview # serve dist/ em http://localhost:4173
```

## Controles

| Tecla  | Ação             |
|--------|------------------|
| Mouse  | Olhar            |
| WASD   | Mover            |
| Shift  | Correr           |
| F      | Lanterna on/off  |
| ESC    | Pausa (menu)     |

## Estrutura

- `src/main.ts` — bootstrap, detecção de WebGPU (fallback WebGL2)
- `src/game.ts` — engine, câmera FPS, colisões, pós-processamento, loop
- `src/world.ts` — corredor, necropsia, quarto do hospício, layout narrativo
- `src/props.ts` — cadeira de rodas, macas, camas com tiras, gavetas frias, mesa de autópsia, soros, papéis
- `src/textures.ts` — texturas procedurais (azulejo rachado, concreto, ferrugem, tecido, papel)
- `src/materials.ts` — materiais PBR
- `src/audio.ts` — som ambiente procedural (Web Audio): drone, zumbido, gotejamento, rangidos

## Efeitos

ACES tone mapping, bloom, vinheta, grão de filme, aberração cromática,
névoa densa (exp2), fluorescentes piscando com defeito, luz vermelha de
emergência pulsando, sombras suaves na lanterna, poeira em suspensão,
gotejamento, head-bob.