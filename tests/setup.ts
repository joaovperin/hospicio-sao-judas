// Setup dos testes: happy-dom nao implementa canvas 2D; plugamos o
// @napi-rs/canvas (mesma API) em HTMLCanvasElement.prototype.getContext.
import { createCanvas } from '@napi-rs/canvas';

const HTMLCanvasElementProto = (globalThis as unknown as { HTMLCanvasElement: { prototype: Record<string, unknown> } }).HTMLCanvasElement?.prototype;

if (HTMLCanvasElementProto) {
  HTMLCanvasElementProto.getContext = function getContext(
    this: { width: number; height: number },
    type: string,
  ): unknown {
    const c = createCanvas(this.width || 1, this.height || 1);
    return type === '2d' ? c.getContext('2d') : null;
  };
}