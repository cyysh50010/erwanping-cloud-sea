import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { decodeTerrain } from '../site/js/geo.js';
import { createTerrain } from '../site/js/terrain.js';
import { FrameRate } from '../site/js/debug.js';
import { selectQuality, frameLimit, frameGate } from '../site/js/quality.js';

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

function gaussian() {
  let seed = 20261223;
  const uniform = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  return () => Math.sqrt(-2 * Math.log(uniform())) * Math.cos(2 * Math.PI * uniform());
}

const clocks = {
  'floor 1ms': Math.floor,
  'round 0.1ms': t => Math.round(t * 10) / 10,
};

for (const hz of [30, 60, 90, 120, 144]) {
  for (const [clock, quantize] of Object.entries(clocks)) {
    for (const jitter of [0, .2, 1]) {
      for (const pause of [0, 600]) {
        test(`30 fps at ${hz} Hz, ${clock}, jitter ${jitter}ms, pause ${pause}ms`, () => {
          const permit = frameGate(30);
          const noise = gaussian();
          const drawn = [];
          const meter = new FrameRate();
          for (let i = 0; i < hz * 60; i++) {
            const t = i * 1000 / hz + jitter * noise() + (i >= hz * 20 ? pause : 0);
            const now = quantize(t);
            if (!permit(now)) continue;
            drawn.push(now);
            meter.record(now);
          }
          const rate = pause
            ? drawn.filter(t => t >= 20600 && t < 50600).length / 30
            : drawn.length / 60;
          assert.ok(rate >= 29.5 && rate <= 30.5, 'rendered fps: ' + rate);
          for (let i = 32; i < drawn.length; i++) {
            assert.ok(drawn[i] - drawn[i - 32] >= 1000, 'over 32 in a rolling second');
          }
          assert.ok(meter.average >= 29.5 && meter.average <= 30.5, 'panel: ' + meter.average);
          assert.ok(meter.current <= 32);
        });
      }
    }
  }
}

test('a stall starts a fresh interval without a burst of catch-up frames', () => {
  const permit = frameGate(30);
  assert.deepEqual([0, 33, 645, 645, 653, 662, 678].filter(permit), [0, 33, 645, 678]);
  assert.ok([0, 8, 16, 24].every(frameGate(Infinity)));
});

test('rounded timestamps exclude the initial frame from elapsed panel intervals', () => {
  for (const offset of [0, .1, 143.7, 388.9]) {
    const meter = new FrameRate();
    const permit = frameGate(30);
    const drawn = [];
    for (let i = 0; i < 300; i++) {
      const now = clocks['round 0.1ms'](offset + i * 1000 / 60);
      if (!permit(now)) continue;
      drawn.push(now);
      meter.record(now);
      const elapsed = now - drawn[0];
      if (elapsed) assert.equal(meter.average, (drawn.length - 1) * 1000 / elapsed);
      if (elapsed >= 1000) assert.equal(meter.current, drawn.filter(t => now - t < 1000).length);
    }
    assert.ok(meter.average >= 29.5 && meter.average <= 30.5);
  }
});

test('only debug=1 with an explicit cap=0 removes the low-quality limit', () => {
  const low = selectQuality('low', 1920, false);
  const high = selectQuality('high', 375, true);
  for (const debug of [null, '0', '1']) {
    for (const cap of [null, '0', '1', 'abc', '']) {
      const params = new URLSearchParams();
      if (debug !== null) params.set('debug', debug);
      if (cap !== null) params.set('cap', cap);
      assert.equal(frameLimit(params, low), debug === '1' && cap === '0' ? Infinity : 30);
      assert.equal(frameLimit(params, high), Infinity);
      assert.equal(low.fps, 30);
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
