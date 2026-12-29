import { createCanvas, loadImage } from '@napi-rs/canvas';
import { readdir, readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

// O HUD contém FPS e dicas animadas. Comparar a área 3D sem essas linhas.
const width = 1920;
const height = 1080;
const top = 35;
const bottom = 40;

async function readFrame(file) {
  const image = await loadImage(await readFile(file));
  if (image.width !== width || image.height !== height) throw new Error('Dimensões divergentes em ' + file);
  const ctx = createCanvas(width, height).getContext('2d');
  ctx.drawImage(image, 0, 0);
  return ctx.getImageData(0, top, width, height - top - bottom).data;
}

export function compareRGB(a, b) {
  if (!a.length || a.length !== b.length || a.length % 4) throw new Error('Dados RGBA incompatíveis.');
  let changed = 0, over3 = 0, peak = 0, offset = -1;
  for (let i = 0; i < a.length; i += 4) {
    for (let j = i; j < i + 3; j++) {
      const delta = Math.abs(a[j] - b[j]);
      if (delta) changed++;
      if (delta > 3) over3++;
      if (delta > peak) {
        peak = delta;
        offset = i / 4;
      }
    }
  }
  return { changed, over3, peak, offset };
}

async function compare(before, after) {
  if (!before || !after || resolve(before) === resolve(after)) {
    throw new Error('Informe duas pastas distintas geradas com --capture.');
  }
  const names = async dir => (await readdir(dir)).filter(file => file.endsWith('.png')).sort();
  const files = await names(before);
  if (files.length !== 18 || JSON.stringify(files) !== JSON.stringify(await names(after))) {
    throw new Error('São necessários os mesmos 18 PNGs em cada pasta.');
  }
  const rows = [];
  for (const file of files) {
    const a = await readFrame(join(before, file));
    const b = await readFrame(join(after, file));
    const { changed, over3, peak, offset } = compareRGB(a, b);
    const pixel = offset < 0 ? '-' : (offset % width) + ', ' + (top + Math.floor(offset / width));
    rows.push({ file, changed, over3, peak, pixel });
  }
  console.table(rows);
  const total = files.length * width * (height - top - bottom) * 3;
  console.log(rows.reduce((n, row) => n + row.over3, 0) + ' de ' + total + ' canais RGB variaram mais de 3/255.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await compare(...process.argv.slice(2));
}
