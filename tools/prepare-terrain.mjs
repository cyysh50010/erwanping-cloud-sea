// Run fetch-tiles.ps1 first. Pass the same external working folder here.
import { readFileSync, writeFileSync, realpathSync } from 'node:fs';
import { join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { viewpoint } from '../site/js/config.js';
import { bilinear, unproject } from '../site/js/geo.js';
import { packTerrain } from './pack-terrain.mjs';
import { sourcePixel, terrarium } from './terrarium.mjs';

const folder = realpathSync(process.argv[2]);
const repo = realpathSync(fileURLToPath(new URL('../', import.meta.url)));
if ((folder + sep).toLowerCase().startsWith((repo + sep).toLowerCase())) {
  throw new Error('Use a temporary directory outside the repository.');
}

const radius = 20000;
const spacing = 25;
const unit = 0.25;
const mid = radius / spacing + 1;
const size = 2 * mid + 1;
const pixels = Buffer.alloc(size * size * 2);
const tiles = new Map();

function sample(x, y) {
  const tx = Math.floor(x / 256), ty = Math.floor(y / 256);
  const id = tx * 4096 + ty;
  let rgb = tiles.get(id);
  if (!rgb) {
    const name = tx + '-' + ty + '.rgb';
    rgb = readFileSync(join(folder, name));
    if (rgb.length !== 256 * 256 * 3) throw new Error('Invalid tile: ' + name);
    tiles.set(id, rgb);
  }
  const i = (y % 256 * 256 + x % 256) * 3;
  return terrarium(rgb[i], rgb[i + 1], rgb[i + 2]);
}

let min = Infinity, max = -Infinity;
for (let row = 0; row < size; row++) {
  for (let col = 0; col < size; col++) {
    const location = unproject((col - mid) * spacing, (row - mid) * spacing, viewpoint);
    const { x, y } = sourcePixel(location);
    const h = bilinear(x, y, sample);
    if (!Number.isFinite(h) || h < 0 || h > 4000) throw new Error('Invalid elevation: ' + h);
    const value = Math.round(h / unit);
    min = Math.min(min, value * unit);
    max = Math.max(max, value * unit);
    pixels.writeInt16LE(value, (row * size + col) * 2);
  }
}

const meta = {
  center: viewpoint, radius, size, spacing, unit, min, max,
  projection: 'Azimuthal equidistant, R=6371008.8 m, +X east, +Z south',
  format: 'gzip, ZigZag of signed 16-bit delta (value - left - above + upper left, missing neighbors zero), low then high byte planes; restored int16 LE, row-major NW to SE, multiply by unit for meters',
  source: 'Mapzen Terrain Tiles, AWS elevation-tiles-prod, Terrarium z12',
  attribution: 'SRTM and GMTED2010 terrain data courtesy of the U.S. Geological Survey.',
};
const ground = pixels.readInt16LE((mid * size + mid) * 2) * unit;
if (ground < 1980 || ground > 2040) throw new Error('Check center elevation: ' + ground);
const packed = packTerrain(meta, pixels);
writeFileSync(join(folder, 'terrain-v2.bin'), packed);
writeFileSync(join(folder, 'terrain.json'), JSON.stringify(meta, null, 2) + '\n');
console.log({ tiles: tiles.size, size, min, max, ground, bytes: packed.length });
