import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Raycaster, Vector3, REVISION } from '../site/vendor/three/three.module.js';
import { initialBearing, verticalFov, viewpoint } from '../site/js/config.js';
import { decodeTerrain, eyePosition } from '../site/js/geo.js';
import { createTerrain } from '../site/js/terrain.js';
import { direction, dragBearing } from '../site/js/controls.js';

test('r187, horizontal west on opening with a vertical FOV of 60 degrees', () => {
  assert.equal(REVISION, '187');
  assert.equal(initialBearing, 270);
  assert.equal(verticalFov, 60);
  for (const [bearing, x, z] of [[0, 0, -1], [90, 1, 0], [180, 0, 1], [270, -1, 0]]) {
    const d = direction(bearing);
    assert.ok(Math.hypot(d.x - x, d.z - z) < 1e-8);
  }
});

test('continuous movement across north in both directions for multiple turns', () => {
  let bearing = 359;
  for (const sign of [-1, 1]) {
    for (let i = 0; i < 1080; i++) {
      const next = dragBearing(bearing, sign * 5, 600);
      const a = direction(bearing), b = direction(next);
      assert.ok(next >= 0 && next < 360);
      const delta = Math.atan2(a.x * b.z - a.z * b.x, a.x * b.x + a.z * b.z);
      assert.ok(Math.abs(delta + sign * Math.PI / 180 * 0.5) < 1e-8);
      bearing = next;
    }
  }
  assert.equal(bearing, 359);
});

test('rendered terrain meets the eye point, has an open west and a nearby eastern slope', async () => {
  const meta = JSON.parse(await readFile(new URL('../site/data/terrain.json', import.meta.url)));
  const bytes = await readFile(new URL('../site/data/terrain.bin', import.meta.url));
  const field = decodeTerrain(meta, bytes);
  const terrain = createTerrain(field);
  const eye = eyePosition(field, viewpoint);
  const from = new Vector3(eye.x, eye.y, eye.z);
  const down = new Raycaster(from, new Vector3(0, -1, 0));
  assert.ok(Math.abs(down.intersectObject(terrain)[0].distance - 1.6) < 0.001);
  for (const bearing of [250, 270, 290, 120, 150]) {
    const d = direction(bearing);
    const hits = new Raycaster(from, new Vector3(d.x, 0, d.z), 0, 200).intersectObject(terrain);
    assert.equal(hits.length > 0, bearing < 180, 'horizontal obstruction at ' + bearing);
  }
});
