import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Raycaster, Vector3 } from '../site/vendor/three/three.module.js';
import { viewpoint } from '../site/js/config.js';
import { decodeTerrain, eyePosition } from '../site/js/geo.js';
import { createTerrain } from '../site/js/terrain.js';
import { direction } from '../site/js/controls.js';
import { parseTaipei } from '../site/js/clock.js';
import { solarObserver, skyStage } from '../site/js/ephemeris.js';
import { createSun } from '../site/js/sky.js';

test('normal refraction and topocentric sun positions at the observation deck', () => {
  const sunAt = solarObserver(1996.35);
  for (const [time, azimuth, altitude, stage] of [
    ['2026-12-21T07:00', 117.98, 4.65, '金黃'],
    ['2026-12-21T12:00', 181.65, 43.05, '白天'],
    ['2026-12-21T16:30', 239.84, 8.48, '白天'],
    ['2026-12-21T17:00', 243.14, 2.60, '金黃'],
    ['2026-12-21T17:30', 246.09, -3.25, '藍調'],
    ['2026-12-21T18:10', 249.59, -11.81, '暮光'],
    ['2026-12-21T18:45', 252.33, -19.44, '夜晚'],
    ['2027-06-21T18:30', 294.53, 2.76, '金黃'],
  ]) {
    const sun = sunAt(parseTaipei(time));
    assert.ok(Math.abs(sun.azimuth - azimuth) <= 0.1, time + ' azimuth ' + sun.azimuth);
    assert.ok(Math.abs(sun.altitude - altitude) <= 0.1, time + ' altitude ' + sun.altitude);
    assert.equal(sun.stage, stage);
  }
});

test('sky labels include the lower boundary in the brighter stage', () => {
  for (const [angle, brighter, darker] of [
    [6, '白天', '金黃'], [-1, '金黃', '藍調'], [-8, '藍調', '暮光'], [-18, '暮光', '夜晚'],
  ]) {
    assert.equal(skyStage(angle), brighter);
    assert.equal(skyStage(angle - 0.001), darker);
  }
});

test('the solar disk and terrain share the same light direction, with separate cutoffs', () => {
  const terrain = createTerrain({ meta: { radius: 40 }, height: () => 0 }, [{ radius: 40, step: 40 }]);
  const sun = createSun(terrain);
  const light = terrain.material.uniforms;
  const uniforms = sun.mesh.material.uniforms;
  assert.equal(uniforms.sunDirection, light.sunDirection);
  const diameter = 4 * Math.asin(uniforms.radius.value / 2) * 180 / Math.PI;
  assert.ok(Math.abs(diameter - 0.53) < 0.0001);
  sun.update({ azimuth: 90, altitude: 0 });
  assert.ok(light.sunDirection.value.distanceTo(new Vector3(1, 0, 0)) < 1e-9);
  assert.equal(light.sunlight.value, 1);
  sun.update({ azimuth: 270, altitude: -2 });
  assert.equal(sun.mesh.visible, true);
  assert.ok(light.sunDirection.value.x < 0);
  sun.update({ azimuth: 270, altitude: -2.01 });
  assert.equal(sun.mesh.visible, false);
  assert.ok(light.sunlight.value > 0 && light.sunlight.value < 1);
  sun.update({ azimuth: 270, altitude: -6.01 });
  assert.equal(light.sunlight.value, 0);
});

test('upper-limb sunrise and sunset use the full Taiwan date, even after sunset', () => {
  const sunAt = solarObserver(1996.35);
  for (const [day, rise, set] of [
    ['2026-12-21', '06:35', '17:15'], ['2027-06-21', '05:11', '18:46'],
  ]) {
    for (const time of ['00:00', '12:00', '23:59']) {
      const sun = sunAt(parseTaipei(day + 'T' + time));
      for (const [actual, expected] of [[sun.sunrise, rise], [sun.sunset, set]]) {
        assert.match(actual, /^\d\d:\d\d$/);
        assert.ok(Math.abs(parseTaipei(day + 'T' + actual) - parseTaipei(day + 'T' + expected)) <= 60000);
      }
    }
  }
});

test('terrain hides the winter morning disk but leaves both evening disks visible', async () => {
  const meta = JSON.parse(await readFile(new URL('../site/data/terrain.json', import.meta.url)));
  const field = decodeTerrain(meta, await readFile(new URL('../site/data/terrain.bin', import.meta.url)));
  const eye = eyePosition(field, viewpoint);
  const sunAt = solarObserver(eye.y);
  const terrain = createTerrain(field);
  for (const [time, hidden] of [
    ['2026-12-21T07:00', true], ['2026-12-21T17:00', false], ['2027-06-21T18:30', false],
  ]) {
    const sun = sunAt(parseTaipei(time));
    for (const offset of [-0.265, 0, 0.265]) {
      const d = direction(sun.azimuth, sun.altitude + offset);
      const ray = new Raycaster(new Vector3().copy(eye), new Vector3().copy(d), 0.25, meta.radius);
      assert.equal(ray.intersectObject(terrain).length > 0, hidden, time);
    }
  }
});
