import test from 'node:test';
import assert from 'node:assert/strict';
import { cloudSettings } from '../site/js/cloud-colors.js';
import { skySettings } from '../site/js/sky-colors.js';

const scan = (count, at) => Array.from({ length: count }, (_, i) => at(i));
const sweeps = [
  scan(351, i => cloudSettings((100 - i) / 10, 270, -10, 0)),
  scan(101, i => cloudSettings(-30, 270, 40, i / 100)),
  scan(151, i => cloudSettings(-30, 270, (i - 50) / 10, 1)),
];

for (const [i, sweep] of sweeps.entries()) {
  test('cloud settings change by at most 2% per ' + ['sun angle', 'phase', 'moon angle'][i] + ' step', () => {
    for (const key of Object.keys(sweep[0])) {
      for (const index of [sweep[0][key]].flat().keys()) {
        const values = sweep.map(s => [s[key]].flat()[index]);
        assert.ok(values.every(Number.isFinite), key);
        // Even the range of this sweep alone must suffice.
        const span = Math.max(...values) - Math.min(...values);
        for (let j = 1; j < values.length; j++) {
          assert.ok(Math.abs(values[j] - values[j - 1]) <= .02 * span + 1e-12,
            key + '[' + index + '] step ' + j);
        }
      }
    }
  });
}

test('cloud lighting follows the sky, retains blue shadows and warms the sunset side', () => {
  const day = cloudSettings(43, 180, -5, 0);
  assert.ok(day.lit.every(c => c > .94) && day.shade[2] > day.shade[0]);
  assert.equal(day.warmth, 0);
  for (const altitude of [2.76, 0, -3, -5.9]) {
    const s = cloudSettings(altitude, 270, -10, 0);
    assert.ok(s.warmth > .7);
    assert.equal(s.heading[0], -1);
    assert.deepEqual(s.horizon, skySettings(altitude).horizon);
    assert.deepEqual(s.airFar, skySettings(altitude).airFar);
  }
  const a = cloudSettings(-1, 359.999, 0, 1);
  const b = cloudSettings(-1, .001, 0, 1);
  assert.ok(a.heading.every((v, i) => Math.abs(v - b.heading[i]) < .0001));
});

test('moon contribution rises gradually with phase and elevation and vanishes below the horizon', () => {
  for (const sweep of sweeps.slice(1)) {
    assert.equal(sweep[0].moonGlow, 0);
    assert.ok(sweep.at(-1).moonGlow > 0);
    for (let i = 1; i < sweep.length; i++) assert.ok(sweep[i].moonGlow >= sweep[i - 1].moonGlow);
  }
  assert.equal(cloudSettings(-24, 30, -0.1, 1).moonGlow, 0);
  assert.equal(cloudSettings(30, 30, 45, 1).moonGlow, 0);
});
