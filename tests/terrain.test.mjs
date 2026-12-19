import test from 'node:test';
import assert from 'node:assert/strict';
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
