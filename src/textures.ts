import { DynamicTexture, Texture, Scene } from '@babylonjs/core';

// ---------------------------------------------------------------------------
// Texturas 100% procedurais desenhadas em <canvas>. Sem assets externos.
// ---------------------------------------------------------------------------

type Ctx = CanvasRenderingContext2D;

function makeCanvas(size: number): { cv: HTMLCanvasElement; ctx: Ctx } {
  const cv = document.createElement('canvas');
  cv.width = size;
  cv.height = size;
  const ctx = cv.getContext('2d')!;
  return { cv, ctx };
}

function toTexture(name: string, cv: HTMLCanvasElement, scene: Scene, hasAlpha = false): DynamicTexture {
  const tex = new DynamicTexture(name, { width: cv.width, height: cv.height }, scene, true);
  const c = tex.getContext() as unknown as Ctx;
  // copia via ImageData: compativel com qualquer implementacao de canvas
  // (browser, @napi-rs/canvas em testes), enquanto drawImage cruza classes.
  const src = (cv.getContext('2d') as unknown as Ctx).getImageData(0, 0, cv.width, cv.height);
  const dst = c.createImageData(cv.width, cv.height);
  dst.data.set(src.data);
  c.putImageData(dst, 0, 0);
  tex.update(false);
  tex.wrapU = Texture.WRAP_ADDRESSMODE;
  tex.wrapV = Texture.WRAP_ADDRESSMODE;
  if (hasAlpha) tex.hasAlpha = true;
  return tex;
}

function rand(a: number, b: number): number {
  return a + Math.random() * (b - a);
}

function speckle(ctx: Ctx, size: number, count: number, alpha: number, maxR = 2): void {
  for (let i = 0; i < count; i++) {
    const g = Math.floor(rand(0, 60));
    ctx.fillStyle = `rgba(${g},${g},${g},${alpha})`;
    const r = rand(0.4, maxR);
    ctx.beginPath();
    ctx.arc(rand(0, size), rand(0, size), r, 0, Math.PI * 2);
    ctx.fill();
  }
}

function stain(ctx: Ctx, size: number, x: number, y: number, r: number, color: string, alpha: number): void {
  const grad = ctx.createRadialGradient(x, y, r * 0.15, x, y, r);
  grad.addColorStop(0, color);
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = grad;
  // forma irregular: varios circulos sobrepostos
  for (let i = 0; i < 5; i++) {
    ctx.beginPath();
    ctx.ellipse(x + rand(-r * 0.4, r * 0.4), y + rand(-r * 0.4, r * 0.4), r * rand(0.5, 1), r * rand(0.4, 0.9), rand(0, Math.PI), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function crack(ctx: Ctx, x: number, y: number, len: number, width: number, color: string): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(x, y);
  let px = x, py = y;
  let ang = rand(0, Math.PI * 2);
  const steps = Math.floor(len / 6);
  for (let i = 0; i < steps; i++) {
    ang += rand(-0.7, 0.7);
    px += Math.cos(ang) * 6;
    py += Math.sin(ang) * 6;
    ctx.lineTo(px, py);
    // ramificacao ocasional
    if (Math.random() < 0.08) {
      ctx.stroke();
      crack(ctx, px, py, len * 0.35, width * 0.6, color);
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(px, py);
    }
  }
  ctx.stroke();
}

// --- Azulejo rachado e encardido (parede de hospital) ----------------------
export function tileTexture(scene: Scene): DynamicTexture {
  const size = 512;
  const { cv, ctx } = makeCanvas(size);
  // rejunte sujo por baixo
  ctx.fillStyle = '#3d3a33';
  ctx.fillRect(0, 0, size, size);
  const tile = 62;
  const gap = 4;
  for (let ty = 0; ty < size / tile; ty++) {
    for (let tx = 0; tx < size / tile; tx++) {
      const x = tx * tile + gap / 2;
      const y = ty * tile + gap / 2;
      const v = rand(-14, 10);
      ctx.fillStyle = `rgb(${168 + v},${172 + v},${158 + v})`;
      ctx.fillRect(x, y, tile - gap, tile - gap);
      // desgaste vertical (mais sujo embaixo do azulejo)
      const grad = ctx.createLinearGradient(0, y, 0, y + tile);
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(1, 'rgba(30,26,18,0.35)');
      ctx.fillStyle = grad;
      ctx.fillRect(x, y, tile - gap, tile - gap);
      // azulejos faltando / quebrados
      if (Math.random() < 0.045) {
        ctx.fillStyle = '#241f1a';
        ctx.beginPath();
        ctx.moveTo(x + rand(0, 20), y + rand(0, 20));
        ctx.lineTo(x + rand(20, tile), y + rand(0, 15));
        ctx.lineTo(x + rand(30, tile), y + rand(25, tile));
        ctx.lineTo(x + rand(0, 25), y + rand(30, tile));
        ctx.closePath();
        ctx.fill();
      }
    }
  }
  // manchas de umidade e ferrugem
  for (let i = 0; i < 10; i++) {
    stain(ctx, size, rand(0, size), rand(0, size), rand(30, 90), 'rgba(74,52,30,1)', rand(0.12, 0.3));
  }
  for (let i = 0; i < 6; i++) {
    stain(ctx, size, rand(0, size), rand(0, size), rand(20, 70), 'rgba(35,40,28,1)', rand(0.15, 0.35));
  }
  // rachaduras
  for (let i = 0; i < 7; i++) {
    crack(ctx, rand(0, size), rand(0, size), rand(60, 180), rand(0.7, 1.6), 'rgba(30,26,22,0.8)');
  }
  speckle(ctx, size, 900, 0.08);
  return toTexture('tile', cv, scene);
}

// --- Concreto rachado ------------------------------------------------------
export function concreteTexture(scene: Scene, tint = '#6b6862'): DynamicTexture {
  const size = 512;
  const { cv, ctx } = makeCanvas(size);
  ctx.fillStyle = tint;
  ctx.fillRect(0, 0, size, size);
  // variacao de tom
  for (let i = 0; i < 40; i++) {
    stain(ctx, size, rand(0, size), rand(0, size), rand(20, 120), Math.random() < 0.5 ? 'rgba(40,38,34,1)' : 'rgba(130,126,118,1)', rand(0.05, 0.14));
  }
  // fissuras
  for (let i = 0; i < 10; i++) {
    crack(ctx, rand(0, size), rand(0, size), rand(80, 260), rand(0.6, 1.8), 'rgba(28,26,24,0.75)');
  }
  // infiltrações escuras descendo
  for (let i = 0; i < 5; i++) {
    const x = rand(0, size);
    ctx.fillStyle = 'rgba(28,24,18,0.25)';
    ctx.fillRect(x, 0, rand(3, 14), size);
  }
  speckle(ctx, size, 1600, 0.09);
  return toTexture('concrete', cv, scene);
}

// --- Piso de linóleo/azulejo escuro de corredor ------------------------------
export function floorTexture(scene: Scene): DynamicTexture {
  const size = 512;
  const { cv, ctx } = makeCanvas(size);
  ctx.fillStyle = '#4a453d';
  ctx.fillRect(0, 0, size, size);
  const cell = 128;
  for (let ty = 0; ty < size / cell; ty++) {
    for (let tx = 0; tx < size / cell; tx++) {
      const v = rand(-12, 8);
      ctx.fillStyle = `rgb(${86 + v},${80 + v},${70 + v})`;
      ctx.fillRect(tx * cell + 2, ty * cell + 2, cell - 4, cell - 4);
    }
  }
  // arranhoes no piso
  for (let i = 0; i < 22; i++) {
    ctx.strokeStyle = `rgba(${rand(20, 45)},${rand(18, 40)},${rand(14, 32)},0.5)`;
    ctx.lineWidth = rand(0.5, 1.6);
    ctx.beginPath();
    const x = rand(0, size), y = rand(0, size);
    ctx.moveTo(x, y);
    ctx.lineTo(x + rand(-90, 90), y + rand(-30, 30));
    ctx.stroke();
  }
  for (let i = 0; i < 12; i++) {
    stain(ctx, size, rand(0, size), rand(0, size), rand(25, 90), 'rgba(30,22,12,1)', rand(0.15, 0.4));
  }
  speckle(ctx, size, 1400, 0.1);
  return toTexture('floor', cv, scene);
}

// --- Metal enferrujado (camas, gavetas, cadeira de rodas) --------------------
export function rustTexture(scene: Scene, base = '#5e5a55'): DynamicTexture {
  const size = 256;
  const { cv, ctx } = makeCanvas(size);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 30; i++) {
    stain(ctx, size, rand(0, size), rand(0, size), rand(8, 45), Math.random() < 0.65 ? 'rgba(122,62,26,1)' : 'rgba(84,44,20,1)', rand(0.25, 0.7));
  }
  for (let i = 0; i < 8; i++) {
    stain(ctx, size, rand(0, size), rand(0, size), rand(6, 20), 'rgba(30,20,14,1)', rand(0.3, 0.6));
  }
  speckle(ctx, size, 700, 0.14, 1.6);
  return toTexture('rust', cv, scene);
}

// --- Madeira podre ----------------------------------------------------------
export function woodTexture(scene: Scene): DynamicTexture {
  const size = 256;
  const { cv, ctx } = makeCanvas(size);
  ctx.fillStyle = '#4d3b28';
  ctx.fillRect(0, 0, size, size);
  for (let y = 0; y < size; y += 3) {
    ctx.fillStyle = `rgba(${rand(30, 70)},${rand(22, 50)},${rand(12, 32)},${rand(0.15, 0.5)})`;
    ctx.fillRect(0, y, size, rand(1, 3));
  }
  for (let i = 0; i < 6; i++) {
    stain(ctx, size, rand(0, size), rand(0, size), rand(10, 40), 'rgba(20,14,8,1)', rand(0.3, 0.55));
  }
  speckle(ctx, size, 400, 0.12);
  return toTexture('wood', cv, scene);
}

// --- Tecido sujo (lencol, pano dos corpos) ---------------------------------
export function clothTexture(scene: Scene, base = '#8f8a7d'): DynamicTexture {
  const size = 256;
  const { cv, ctx } = makeCanvas(size);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);
  // trama
  for (let i = 0; i < size; i += 3) {
    ctx.fillStyle = 'rgba(0,0,0,0.06)';
    ctx.fillRect(0, i, size, 1);
    ctx.fillRect(i, 0, 1, size);
  }
  for (let i = 0; i < 10; i++) {
    stain(ctx, size, rand(0, size), rand(0, size), rand(15, 60), 'rgba(58,48,30,1)', rand(0.15, 0.4));
  }
  for (let i = 0; i < 4; i++) {
    stain(ctx, size, rand(0, size), rand(0, size), rand(8, 25), 'rgba(60,16,14,1)', rand(0.12, 0.25)); // marcas velhas de fluido, sem gore
  }
  speckle(ctx, size, 500, 0.07);
  return toTexture('cloth', cv, scene);
}

// --- Papel amarelado (prontuarios espalhados) -------------------------------
export function paperTexture(scene: Scene): DynamicTexture {
  const size = 128;
  const { cv, ctx } = makeCanvas(size);
  ctx.fillStyle = '#b7ad96';
  ctx.fillRect(0, 0, size, size);
  // linhas de texto fake
  ctx.fillStyle = 'rgba(40,36,30,0.7)';
  for (let y = 16; y < size - 10; y += 9) {
    const w = rand(30, size - 30);
    ctx.fillRect(12, y, w, 1.6);
  }
  stain(ctx, size, rand(20, size - 20), rand(20, size - 20), rand(15, 40), 'rgba(96,70,30,1)', 0.4);
  speckle(ctx, size, 200, 0.08);
  return toTexture('paper', cv, scene);
}

// --- Parede inferior pintada (verde hospital classico, descascando) ---------
export function wallLowerTexture(scene: Scene): DynamicTexture {
  const size = 512;
  const { cv, ctx } = makeCanvas(size);
  // metade de cima: reboco claro; metade de baixo: tinta verde descascada
  ctx.fillStyle = '#7a746a';
  ctx.fillRect(0, 0, size, size / 2);
  ctx.fillStyle = '#3f5245';
  ctx.fillRect(0, size / 2, size, size / 2);
  // lascamento da tinta
  for (let i = 0; i < 60; i++) {
    const x = rand(0, size);
    const y = size / 2 + rand(-8, size / 2);
    ctx.fillStyle = Math.random() < 0.5 ? 'rgba(122,116,106,0.8)' : 'rgba(90,84,74,0.7)';
    ctx.beginPath();
    ctx.ellipse(x, y, rand(4, 22), rand(3, 14), rand(0, Math.PI), 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i < 8; i++) {
    stain(ctx, size, rand(0, size), rand(0, size), rand(20, 70), 'rgba(30,26,16,1)', rand(0.12, 0.3));
  }
  for (let i = 0; i < 6; i++) {
    crack(ctx, rand(0, size), rand(0, size), rand(50, 150), rand(0.6, 1.4), 'rgba(25,22,18,0.7)');
  }
  speckle(ctx, size, 900, 0.08);
  return toTexture('wallLower', cv, scene);
}