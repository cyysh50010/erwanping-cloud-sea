import test from 'node:test';
import assert from 'node:assert/strict';
import { mixWeather, soundLevels, loopChannel, limitCurve, crossfade } from '../site/js/sound-model.js';

const target = name => mixWeather(null, { name, progress: 1 });
const expected = {
  clear: [.5, .6, .5, 0], fog: [.35, .4, .35, 0],
  rain: [.6, 0, 0, .7], storm: [.8, 0, 0, .9],
};

test('daylight and weather set the four independent gains at the five reference elevations', () => {
  for (const [name, [w, b, i, r]] of Object.entries(expected)) {
    for (const [elevation, day] of [[43, 1], [0, 1], [-3, .5], [-6, 0], [-30, 0]]) {
      const value = soundLevels(elevation, target(name));
      [w, b * day, i * (1 - day), r].forEach((gain, k) => assert.ok(Math.abs(value[k] - gain) <= .01));
    }
  }
});

test('the ten second fade follows weather, including an interrupted transition', () => {
  const start = target('clear');
  let previous = start;
  for (let i = 0; i <= 100; i++) {
    const next = mixWeather(start, { name: 'rain', progress: i / 100 });
    next.forEach((gain, k) => assert.ok(Math.abs(gain - previous[k]) <= .05));
    if (i === 50) {
      assert.equal(next[3], .35);
      assert.deepEqual(mixWeather(next, { name: 'fog', progress: 0 }), next);
    }
    previous = next;
  }
  assert.deepEqual(previous, target('rain'));
});

test('overlap preserves the outer samples and removes the jump at the wrap', () => {
  assert.ok(crossfade >= 1);
  const src = Float32Array.from({ length: 300 }, (_, i) => i / 300);
  const out = loopChannel(src, 100);
  assert.equal(out.length, 200);
  assert.equal(out[0], src[200]);
  assert.equal(out[99], src[99]);
  assert.equal(out[199], src[199]);
  assert.ok(Math.abs(out[0] - out.at(-1)) < .004);
});

test('the post-mix limiter has headroom, no DC and a clean linear region', () => {
  const curve = limitCurve();
  for (let i = 0; i < curve.length; i++) {
    assert.ok(Math.abs(curve[i]) <= 10 ** (-1 / 20));
    if (i) assert.ok(curve[i] >= curve[i - 1]);
    const x = i * 2 / (curve.length - 1) - 1;
    if (Math.abs(x) <= .5) assert.ok(Math.abs(curve[i] - x) < 1e-6);
  }
});
