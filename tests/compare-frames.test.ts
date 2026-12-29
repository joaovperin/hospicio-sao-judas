import { expect, it } from 'vitest';
import { compareRGB } from '../tools/compare-frames.mjs';

it('mede os canais RGB, ignora alfa e localiza o primeiro pixel do maior erro', () => {
  const zero = new Uint8ClampedArray(8);
  const changed = new Uint8ClampedArray([0, 1, 3, 255, 5, 7, 7, 0]);
  expect(compareRGB(zero, changed)).toEqual({ changed: 5, over3: 3, peak: 7, offset: 1 });
  expect(compareRGB(changed, zero)).toEqual(compareRGB(zero, changed));
  expect(compareRGB(zero, zero)).toEqual({ changed: 0, over3: 0, peak: 0, offset: -1 });
  expect(() => compareRGB(zero, zero.slice(1))).toThrow();
});
