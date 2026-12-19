import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { decodeTerrain } from '../site/js/geo.js';
import { createTerrain } from '../site/js/terrain.js';
import { FrameRate } from '../site/js/debug.js';
import { selectQuality, frameGate } from '../site/js/quality.js';

test('detect touch and width on load, including the exact 900px boundary', () => {
  assert.equal(selectQuality(null, 899, false).name, '省電畫質');
  assert.equal(selectQuality(null, 900, false).name, '電腦畫質');
  assert.equal(selectQuality(null, 1920, true).name, '省電畫質');
  assert.equal(selectQuality('invalid', 375, false).name, '省電畫質');
});

test('quality overrides affect resolution, frame cap and all three grid steps together', () => {
  const high = selectQuality('high', 375, true);
  const low = selectQuality('low', 1920, false);
  assert.equal(high.name, '電腦畫質');
  assert.equal(low.name, '省電畫質');
  assert.deepEqual(high.grid.map(l => l.step), [40, 120, 480]);
  assert.deepEqual(low.grid.map(l => l.step), [80, 240, 960]);
  assert.equal(low.grid.at(-1).radius, 20000);
  assert.ok(low.scale > 0 && low.scale < high.scale);
  assert.equal(low.fps, 30);
  assert.equal(high.fps, Infinity);
});

test('every rolling second has at most 30 rendered low-quality frames, even across stalls', () => {
  for (const hz of [60, 90, 120, 144]) {
    const permit = frameGate(30);
    const drawn = [];
    for (let i = 0; i < hz * 32; i++) {
      const time = Math.round(i * 10000 / hz) / 10 + (i >= hz * 12 ? 600 : 0);
      if (permit(time)) drawn.push(time);
    }
    for (let i = 30; i < drawn.length; i++) assert.ok(drawn[i] - drawn[i - 30] >= 1000);
    assert.ok(drawn.length > 32 * 25, 'unexpected stutter at ' + hz + ' Hz');
  }
  const high = frameGate(Infinity);
  assert.ok([0, 8, 16, 24].every(high));
});

test('rounded browser timestamps do not count the first frame twice in the FPS panel', () => {
  for (const offset of [0, 0.1, 143.7, 388.9]) {
    const meter = new FrameRate();
    const permit = frameGate(30);
    for (let i = 0; i < 300; i++) {
      const now = Math.round((offset + i * 1000 / 60) * 10) / 10;
      if (!permit(now)) continue;
      meter.record(now);
      assert.ok(Number(meter.current.toFixed(1)) <= 30, 'current ' + meter.current);
      assert.ok(Number(meter.average.toFixed(1)) <= 30, 'average ' + meter.average);
    }
  }
});

test('low quality draws the coarser mesh without cracks and clips at 20 km', async () => {
  const meta = JSON.parse(await readFile(new URL('../site/data/terrain.json', import.meta.url)));
  const data = await readFile(new URL('../site/data/terrain.bin', import.meta.url));
  const field = decodeTerrain(meta, data);
  const low = selectQuality('low', 1200, false);
  const { geometry, material } = createTerrain(field, low.grid);
  assert.equal(material.uniforms.radius.value, 20000);
  const p = geometry.attributes.position;
  const edges = new Set();
  const spans = new Set();
  for (let i = 0; i < geometry.index.count; i++) {
    const u = geometry.index.getX(i);
    const v = geometry.index.getX(i % 3 === 2 ? i - 2 : i + 1);
    const span = Math.max(Math.abs(p.getX(u) - p.getX(v)), Math.abs(p.getZ(u) - p.getZ(v)));
    const distance = Math.hypot(p.getX(u) + p.getX(v), p.getZ(u) + p.getZ(v)) / 2;
    assert.ok(span <= (distance < 4000 ? 80 : distance < 15000 ? 240 : 960));
    spans.add(span);
    if (distance < 20000 && !edges.delete(v * p.count + u)) edges.add(u * p.count + v);
  }
  assert.equal(edges.size, 0);
  for (const step of [80, 240, 960]) assert.ok(spans.has(step));
});
