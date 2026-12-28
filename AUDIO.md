# Mapa de Áudio — Hospício São Judas

Onde cada asset de áudio gerado pelo ComfyUI (Stable Audio 3) é disparado.
Tudo vive em `src/audio.ts` (classe `HorrorAudio`) e `src/game.ts`.

## Carregamento

- `game.ts loadGeneratedAssets()` chama `audio.loadFiles(manifest)` durante o
  loading (após os cliques do usuário ainda não ocorrerem — o AudioContext
  só nasce em `start()`).
- `audio.loadFiles()` guarda as URLs de `assets/manifest.json`:
  - `aud_music` → trilha (`theme_loop.mp3`)
  - `aud_door/drip/hum/steps/breath/wind/metal` → SFX (portas, gotejamento,
    lâmpada, passos, respiração, vento, metal).
- A decodificação para `AudioBuffer` só acontece **depois do clique** no menu
  (`start()` → `decodePending()`), por exigência dos navegadores (autoplay).
- Se um arquivo falhar/faltar, cada camada tem fallback sintetizado (osciladores).

## Disparo de cada som

| Asset | Arquivo | Quando toca | Como |
|---|---|---|---|
| **Trilha** | `theme_loop.mp3` (`aud_music`) | **Sempre que o jogo começa** (primeiro clique no menu), em **loop infinito** até fechar a aba | `playMusic()` — `AudioBufferSourceNode` com `loop=true`, ganho 0.5. Se faltar o arquivo, entra o `drone()` sintetizado (2 osciladores graves + LFO) |
| **Porta rangendo** | `door_creak.mp3` (`aud_door`) | (1) `tick()` do loop do jogo: evento aleatório a cada 6–20 s, com posição fixa em 7 pontos do mapa (portas do necropsia/hospício, luminárias, interiores). (2) Fallback sintetizado `creak()` quando o arquivo não existe | `playSfx('door', pos)` — PannerNode HRTF na posição do ponto sorteado |
| **Gotejamento** | `drip.mp3` (`aud_drip`) | (1) `tick()` aleatório (mesma rotina acima). (2) `scheduleDrip()`: timer próprio a cada 4–9 s, sem posição (mono, mais baixo) | `playSfx('drip', pos)`; fallback sintetizado `drip()` |
| **Zumbido fluorescente** | `fluorescent_hum.mp3` (`aud_hum`) | `tick()` aleatório; em geral sai nos pontos das luminárias (corredor z=13, necropsia, quarto) | `playSfx('hum', pos)` |
| **Respiração distante** | `breath.mp3` (`aud_breath`) | `tick()` aleatório, em qualquer um dos 7 pontos | `playSfx('breath', pos)` |
| **Vento no corredor** | `wind_corridor.mp3` (`aud_wind`) | `tick()` aleatório. Além disso existe o `wind()` sintetizado contínuo (ruído filtrado) como camada de fundo desde o início | `playSfx('wind', pos)` |
| **Batida metálica distante** | `metal_bang.mp3` (`aud_metal`) | `tick()` aleatório | `playSfx('metal', pos)` |
| **Passos** | `footsteps.mp3` (`aud_steps`) | **Ao andar**: disparado no loop do jogo (`update()`), sincronizado com o "bob" da câmera — uma etapa por ciclo de bob (~0.48 s andando, ~0.32 s correndo). Toca um trecho curto do loop do buffer com pitch levemente aleatório | `footstep(true, sprint, camPos)` — panner na posição da câmera |

## Camadas contínuas sintetizadas (sempre ativas após o clique)

Estas NÃO são arquivos; sustentam a atmosfera enquanto os SFX posicionais
disparam por cima:

- `drone()` — 2 osciladores ~40/55 Hz + LFO (substituído pela trilha quando
  `theme_loop.mp3` existe).
- `electricalHum()` — zumbido elétrico grave contínuo.
- `wind()` — ruído rosa filtrado (vento de fundo).
- `scheduleDrip()/scheduleCreak()/scheduleHeartbeat()` — timers aleatórios
  com versões sintetizadas; mantidos como rede de segurança.

## Modulações

- `setTension(t)` (chamado no `update()` do game a cada pulso da luz de
  emergência): ajusta levemente o ganho mestre.
- `setPaused(bool)`: `suspend()`/`resume()` do AudioContext quando o pointer
  lock sai (ESC) e volta.
- `setVolume(v)`: botões VOLUME +/− no menu (não iniciam o jogo).

## Resumo rápido

1. **Clique no menu** → trilha em loop + camadas contínuas.
2. **Andando** → passos (arquivo, sincronizado com o bob).
3. **A cada 6–20 s** → um SFX posicional aleatório entre os 7 pontos do mapa
   (porta, gotejamento, lâmpada, respiração, vento, metal), com atenuação
   HRTF por distância.
4. **Luz de emergência pulsando** → tensão no ganho mestre.