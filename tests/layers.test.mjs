import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Raycaster, Vector3 } from '../site/vendor/three/three.module.js';
import { viewpoint } from '../site/js/config.js';
import { direction } from '../site/js/controls.js';
import { decodeTerrain, eyePosition } from '../site/js/geo.js';
import { createTerrain, layers } from '../site/js/terrain.js';

const meta = JSON.parse(await readFile(new URL('../site/data/terrain.json', import.meta.url)));
const data = await readFile(new URL('../site/data/terrain.bin', import.meta.url));
const field = decodeTerrain(meta, data);
const terrain = createTerrain(field);

test('the three terrain grids meet exactly with no internal boundaries or inverted faces', () => {
  assert.deepEqual(layers.map(l => l.step), [40, 120, 480]);
  const edges = new Map();
  const steps = new Set();
  const {index, attributes: {position: p}} = terrain.geometry;
  for (let i = 0; i < index.count; i += 3) {
    const [a,b,c] = index.array.subarray(i, i + 3);
    const area = (p.getZ(b)-p.getZ(a))*(p.getX(c)-p.getX(a))
               - (p.getX(b)-p.getX(a))*(p.getZ(c)-p.getZ(a));
    assert.ok(area > 0);
    for (const [u,v] of [[a,b], [b,c], [c,a]]) {
      const key = Math.min(u,v) * p.count + Math.max(u,v);
      edges.set(key, (edges.get(key) || 0) + 1);
      const span = Math.max(Math.abs(p.getX(u)-p.getX(v)), Math.abs(p.getZ(u)-p.getZ(v)));
      const distance = Math.hypot((p.getX(u)+p.getX(v))/2, (p.getZ(u)+p.getZ(v))/2);
      assert.ok(span <= (distance < 4000 ? 40 : distance < 15000 ? 120 : 480));
      steps.add(span);
    }
  }
  for (const {step} of layers) assert.ok(steps.has(step));
  for (const [key, count] of edges) {
    if (count === 2) continue;
    const u = Math.floor(key/p.count), v = key % p.count;
    assert.equal(count, 1);
    const x = (p.getX(u)+p.getX(v))/2, z = (p.getZ(u)+p.getZ(v))/2;
    assert.ok(Math.hypot(x,z) >= meta.radius, 'gap at ' + x + ',' + z);
  }
});

test('northern ridges lie between 6 and 13 degrees and the western horizon is open', () => {
  const eye = eyePosition(field, viewpoint);
  const origin = new Vector3(eye.x, eye.y, eye.z);
  function intersects(bearing, pitch) {
    const { x, y, z } = direction(bearing, pitch);
    const ray = new Raycaster(origin, new Vector3(x, y, z), 0, meta.radius);
    return ray.intersectObject(terrain).length > 0;
  }
  for (const bearing of [0, 10, 20, 350]) {
    assert.ok(intersects(bearing, 6));
    assert.ok(!intersects(bearing, 13));
  }
  for (const bearing of [250, 270, 290]) {
    assert.ok(!intersects(bearing, 0));
    assert.ok(intersects(bearing, -4));
  }
});
