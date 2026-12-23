import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { gzipSync } from 'node:zlib';
import { packTerrain } from '../tools/pack-terrain.mjs';
import { unpackTerrain } from '../site/js/unpack-terrain.js';
import { terrarium, sourcePixel } from '../tools/terrarium.mjs';
import { decodeTerrain, bilinear } from '../site/js/geo.js';

test('Terrarium uses all three channels including offset and fractional heights', () => {
  assert.equal(terrarium(128, 0, 0), 0);
  assert.equal(terrarium(127, 255, 128), -0.5);
  assert.equal(terrarium(135, 217, 64), 2009.25);
});

test('z12 Web Mercator samples are relative to pixel centers', () => {
  const { x, y } = sourcePixel({ lat: 23.50856, lon: 120.79072 });
  assert.equal(Math.floor(x / 256), 3422);
  assert.equal(Math.floor(y / 256), 1772);
  assert.ok(Math.abs(x % 256 - 83.97226) < 0.001);
  assert.ok(Math.abs(y % 256 - 175.59283) < 0.001);
});

test('bilinear interpolation keeps fractions across tile borders', () => {
  const value = bilinear(255.25, 511.5, (x, y) => (x - 255) * 10 + (y - 511) * 100);
  assert.equal(value, 52.5);
});

test('row order, signed height scale, invalid lengths and bounds', () => {
  const meta = { size: 3, spacing: 25, unit: 0.25, center: { lat: 0, lon: 0 } };
  const bytes = Buffer.alloc(18);
  for (let i = 0; i < 9; i++) bytes.writeInt16LE(4 * (i - 4), i * 2);
  const field = decodeTerrain(meta, bytes);
  assert.equal(field.height(-25, -25), -4);
  assert.equal(field.height(12.5, -12.5), -1);
  assert.equal(field.height(25, 25), 4);
  assert.throws(() => field.height(25.1, 0));
  assert.throws(() => decodeTerrain(meta, bytes.subarray(0, 16)));
});

const digest = 'd75aa651b788215e4cbe6d598b225a56a594c81ac63dfa094fd4ecf13aedd595';
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const data = name => readFile(new URL('../site/data/' + name, import.meta.url));

test('signed prediction errors wrap losslessly at row edges and int16 extremes', async () => {
  const raw = Buffer.alloc(18);
  [-32768, 32767, 0, 32767, -32768, 1, -1, 0, -32768].forEach((n, i) => raw.writeInt16LE(n, i * 2));
  const meta = { size: 3 };
  assert.deepEqual(await unpackTerrain(meta, packTerrain(meta, raw)), new Uint8Array(raw));
});

test('the shipped terrain and a fresh round trip reproduce every original byte', async () => {
  const packed = await data('terrain-v2.bin');
  const meta = JSON.parse(await data('terrain.json'));
  const raw = await unpackTerrain(meta, packed);
  assert.equal(raw.byteLength, 5139218);
  assert.equal(hash(raw), digest);
  const again = await unpackTerrain(meta, packTerrain(meta, raw));
  assert.equal(hash(again), digest);
});

test('cached v1.3 metadata still decodes the shipped terrain', async () => {
  const meta = JSON.parse(execFileSync('git', ['show', 'b0d7e4c:site/data/terrain.json'],
    { cwd: new URL('../', import.meta.url) }));
  assert.equal(hash(await unpackTerrain(meta, await data('terrain-v2.bin'))), digest);
});

test('reject truncated, corrupted and wrong-length terrain before decoding elevations', async () => {
  const packed = await data('terrain-v2.bin');
  const meta = JSON.parse(await data('terrain.json'));
  const middle = Math.floor(packed.length / 2);
  await assert.rejects(unpackTerrain(meta, packed.subarray(0, middle)));
  packed[middle] ^= 1;
  await assert.rejects(unpackTerrain(meta, packed));
  await assert.rejects(unpackTerrain(meta, gzipSync(Buffer.alloc(5139216))), /尺寸/);
});
