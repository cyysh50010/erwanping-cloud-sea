import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { viewpoint } from '../site/js/config.js';
import { project, unproject, decodeTerrain, eyePosition } from '../site/js/geo.js';

const origin = { lat: 23.50856, lon: 120.79072 };

test('origin, true north and east have the correct axes and metric scale', () => {
  const center = project(origin, origin);
  assert.ok(Math.hypot(center.x, center.z) < 1e-6);
  const north = project({ ...origin, lat: origin.lat + 0.01 }, origin);
  assert.ok(Math.abs(north.x) < 1e-6);
  assert.ok(north.z < -1110 && north.z > -1114);
  const east = project({ ...origin, lon: origin.lon + 0.01 }, origin);
  assert.ok(east.x > 1018 && east.x < 1023);
  assert.ok(Math.abs(east.z) < 0.1);
});

test('projection round trip around the outer boundary and center', () => {
  for (const [x, z] of [[0, 0], [20000, 0], [-15000, 13000], [0, -20000]]) {
    const p = project(unproject(x, z, origin), origin);
    assert.ok(Math.hypot(x - p.x, z - p.z) < 0.001);
  }
});

test('read the actual height field at the configured viewpoint and fix eye height', async () => {
  const meta = JSON.parse(await readFile(new URL('../site/data/terrain.json', import.meta.url)));
  const bytes = await readFile(new URL('../site/data/terrain.bin', import.meta.url));
  const field = decodeTerrain(meta, bytes);
  const { x, z } = project(viewpoint, meta.center);
  const ground = field.height(x, z);
  assert.ok(ground >= 1980 && ground <= 2040, 'ground: ' + ground);
  assert.deepEqual(eyePosition(field, viewpoint), { x, y: ground + 1.6, z });
  const delta = project(viewpoint, origin);
  assert.ok(Math.hypot(delta.x, delta.z) <= 100);
  assert.ok(meta.radius >= 20000);
  assert.ok((meta.size - 1) * meta.spacing / 2 >= meta.radius + meta.spacing);
});
