import test from 'node:test';
import assert from 'node:assert/strict';
import { skySettings } from '../site/js/sky-colors.js';
import { createTerrain } from '../site/js/terrain.js';
import { createSun } from '../site/js/sky.js';

test('every sky and ground parameter stays within 2% of its range per 0.1 degree', () => {
  const samples = Array.from({ length: 351 }, (_, i) => skySettings((100 - i) / 10));
  for (const key of Object.keys(samples[0])) {
    for (const channel of [samples[0][key]].flat().keys()) {
      const values = samples.map(s => [s[key]].flat()[channel]);
      assert.ok(values.every(Number.isFinite), key);
      const span = Math.max(...values) - Math.min(...values);
      for (let i = 1; i < values.length; i++) {
        const delta = Math.abs(values[i] - values[i - 1]);
        assert.ok(delta <= 0.02 * span + 1e-12,
          `${key}[${channel}] at ${(100 - i) / 10}°: ${delta} of ${span}`);
      }
    }
  }
});

test('directional dusk color, night floor and low sun light follow the solar altitude', () => {
  const noon = skySettings(43.05);
  assert.ok(noon.zenith[2] > noon.zenith[0]);
  assert.ok(noon.direct[2] > 0.9 * noon.direct[0]);
  for (const angle of [5.99, 2.60, -1, -3.25, -8]) {
    const s = skySettings(angle);
    assert.ok(s.sunHorizon[0] > s.sunHorizon[2]);
    assert.ok(s.horizon[2] > s.horizon[0]);
  }
  const gold = skySettings(2.60);
  assert.ok(gold.direct[0] > 2 * gold.direct[2]);
  assert.ok(gold.airFar[0] > gold.airFar[2]);
  assert.ok(noon.airFar[0] < noon.airFar[2]);
  assert.equal(skySettings(-6).sunlight, 0);
  const night = skySettings(-20);
  assert.equal(night.sunlight, 0);
  assert.ok(night.zenith.every(v => v > 0 && v < 40 / 255));
  assert.deepEqual(night, skySettings(-90));
});

test('sky stays behind terrain after the solar disk sets, with the same settings as the ground', () => {
  const terrain = createTerrain({ meta: { radius: 40 }, height: () => 0 }, [{ radius: 40, step: 40 }]);
  const sun = createSun(terrain);
  const sky = sun.sky.material.uniforms;
  const ground = terrain.material.uniforms;
  for (const altitude of [43.05, 2.6, -3.25, -11.81, -19.44]) {
    sun.update({ azimuth: 245, altitude });
    assert.equal(sun.sky.visible, true);
    assert.equal(sun.mesh.visible, altitude >= -2);
    assert.equal(sun.sky.material.depthWrite, false);
    assert.equal(sky.sunDirection, ground.sunDirection);
    for (const [key, expected] of Object.entries(skySettings(altitude))) {
      const value = (sky[key] ?? ground[key]).value;
      assert.deepEqual(value.isVector3 ? value.toArray() : value, expected, key);
    }
  }
});
