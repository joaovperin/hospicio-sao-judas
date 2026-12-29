import { afterEach, it, expect, vi } from 'vitest';
import { HorrorAudio } from '../src/audio';

afterEach(() => vi.unstubAllGlobals());

it('tolera navegadores sem Web Audio', () => {
  vi.stubGlobal('AudioContext', undefined);
  const audio = new HorrorAudio();
  audio.start();
  audio.setTension(0.5);
});

it('pré-carrega os sons uma vez sem abrir a saída antes do gesto', async () => {
  const output = vi.fn();
  const decode = vi.fn(async () => ({ duration: 1 }));
  vi.stubGlobal('AudioContext', output);
  vi.stubGlobal('OfflineAudioContext', class {
    sampleRate = 48000;
    decodeAudioData = decode;
    createBuffer = () => ({ getChannelData: () => new Float32Array(192000) });
  });
  vi.stubGlobal('fetch', async () => new Response(new Uint8Array(8)));
  const audio = new HorrorAudio();
  audio.loadFiles({ aud_music: 'music.mp3', aud_door: 'door.mp3' });
  await audio.preload();
  await audio.preload();
  expect(audio.hasMusicBuffer()).toBe(true);
  expect(audio.loadedSfxIds()).toEqual(['door']);
  expect(decode).toHaveBeenCalledTimes(2);
  expect(output).not.toHaveBeenCalled();
});
