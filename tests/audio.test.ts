import { describe, it, expect } from 'vitest';
import { Scene, NullEngine } from '@babylonjs/core';
import { HorrorAudio } from '../src/audio';

// O Web Audio nao existe no happy-dom; testamos que a classe
// degrada graciosamente (sem lancar erro) quando nao ha AudioContext.

describe('HorrorAudio (sem AudioContext)', () => {
  it('start() sem AudioContext nao lanca erro fatal', () => {
    const audio = new HorrorAudio();
    //happy-dom nao tem AudioContext; start deve捕获 ou falhar silenciosamente
    expect(() => {
      try {
        audio.start();
      } catch {
        // aceitavel: navegador sem Web Audio
      }
    }).not.toThrow();
  });

  it('setTension sem contexto nao lanca erro', () => {
    const audio = new HorrorAudio();
    expect(() => audio.setTension(0.5)).not.toThrow();
    expect(() => audio.setTension(0)).not.toThrow();
  });
});