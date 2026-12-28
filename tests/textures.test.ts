import { describe, it, expect } from 'vitest';
import { Scene, NullEngine, DynamicTexture } from '@babylonjs/core';
import {
  tileTexture, concreteTexture, floorTexture, rustTexture, woodTexture,
  clothTexture, paperTexture, wallLowerTexture,
} from '../src/textures';

// Valida que todas as texturas procedurais sao geradas sem erro
// (desenho em canvas roda de verdade no happy-dom).

describe('texturas procedurais', () => {
  const scene = new Scene(new NullEngine());

  const cases: Array<[string, () => DynamicTexture]> = [
    ['azulejo', () => tileTexture(scene)],
    ['concreto', () => concreteTexture(scene)],
    ['piso', () => floorTexture(scene)],
    ['ferrugem', () => rustTexture(scene)],
    ['madeira', () => woodTexture(scene)],
    ['tecido', () => clothTexture(scene)],
    ['papel', () => paperTexture(scene)],
    ['parede inferior', () => wallLowerTexture(scene)],
  ];

  for (const [name, fn] of cases) {
    it('gera textura de ' + name + ' sem erro', () => {
      const tex = fn();
      expect(tex).toBeTruthy();
      expect(tex.getSize().width).toBeGreaterThan(0);
      expect(tex.getSize().height).toBeGreaterThan(0);
    });
  }

  it('textura concreta aceita tint custom', () => {
    const tex = concreteTexture(scene, '#444444');
    expect(tex.getSize().width).toBe(512);
  });
});