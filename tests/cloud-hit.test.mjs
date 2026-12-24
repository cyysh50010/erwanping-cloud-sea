import test from 'node:test';
import assert from 'node:assert/strict';
import { field } from './terrain-fixture.mjs';
import { eyePosition } from '../site/js/geo.js';
import { viewpoint } from '../site/js/config.js';
import { cloudHit } from '../site/js/cloud-hit.js';

const eye = eyePosition(field, viewpoint);

test('switching clouds off keeps the same curvature at the horizon', () => {
  const low = { meta: { radius: 20000 }, height: (x,z) => Math.abs(z)>19000 ? eye.y+5 : 0 };
  for (const enabled of [true, false]) assert.equal(cloudHit(low, eye, 0, 0, 1800, enabled).kind, '天空');
});

test('a near slope still wins when the mean cloud surface is less than 150 m away', () => {
  const hit = cloudHit(field, eye, 90, -35, 1920, true);
  assert.equal(hit.kind, '地形');
  assert.ok(hit.distance > 0 && hit.distance < 30);
});

test('a horizontal sightline stops at the terrain boundary while the cloud ray continues', () => {
  let farthest = 0;
  const flat = { meta: { radius: 20000 }, height(x, z) {
    farthest = Math.max(farthest, Math.hypot(x, z));
    return 0;
  } };
  assert.equal(cloudHit(flat, eye, 0, 0, 1800, true).kind, '天空');
  assert.equal(cloudHit(flat, eye, 0, -0.6, 1800, true).kind, '雲海');
  assert.equal(farthest, 20000);
});

for (const [az, alt, kind, meters, top = 1800, enabled = true] of [
  [290, 1, '天空'], [290, 0, '天空'], [290, -0.3, '天空'],
  [290, -0.6, '雲海', 22570], [290, -5, '雲海', 2250],
  [262, -3, '雲海', 3770], [260, -1.2, '地形', 7060],
  [265, -3, '雲海', 3770], [296.71, -1.4, '雲海', 8260],
  [120, -5, '地形'], [0, 8, '地形', 2410],
  [262, -3, '地形', 7040, 1500], [290, -5, '地形', 8980, 1800, false],
  [290, -1.5, '雲海', 7680], [290, -3, '雲海', 3770], [290, -8, '雲海', 1400],
]) {
  test('crosshair ' + az + '/' + alt + ' top ' + (enabled ? top : 'off'), () => {
    const hit = cloudHit(field, eye, az, alt, top, enabled);
    assert.equal(hit.kind, kind);
    if (meters) {
      const tolerance = kind === '地形' ? 0.15 : 0.05;
      assert.ok(Math.abs(hit.distance / meters - 1) <= tolerance, String(hit.distance));
    } else if (kind === '天空') assert.equal(hit.distance, null);
    else assert.ok(hit.distance > 0 && hit.distance < 500);
  });
}
