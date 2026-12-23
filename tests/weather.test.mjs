import test from 'node:test';
import assert from 'node:assert/strict';
import { weatherAt, createWeather, initialWeather } from '../site/js/weather.js';
import { fixedCloudTime, createCloudClock } from '../site/js/cloud-model.js';

const targets = {
  clear: [0, 1800, 0, 1, 0, false], fog: [.01304, 1920, 1, 1, 0, false],
  rain: [.000489, 1800, 1, .7, .6, false], storm: [.000652, 1800, 1, .5, 1, true],
};
const fields = ['density', 'top', 'overcast', 'brightness', 'rain', 'thunder'];
const state = name => Object.fromEntries(fields.map((key, i) => [key, targets[name][i]]));

for (const start in targets) {
  test('weather transitions from ' + start + ' are monotone, continuous and on time', () => {
    for (const end in targets) {
      if (start === end) continue;
      const a = state(start), b = state(end);
      let last = a;
      for (let i = 0; i <= 110; i++) {
        const value = weatherAt(a, end, i / 10, 1800);
        for (const key of fields.slice(0, -1)) {
          const step = value[key] - last[key], range = b[key] - a[key];
          assert.ok(step * range >= 0 && Math.abs(step) <= .04 * Math.abs(range) + 1e-12, end + key);
        }
        if (end === 'fog' && i <= 40) assert.equal(value.density, a.density);
        if (end === 'fog' && i >= 70) assert.equal(value.top, 1920);
        assert.equal(value.thunder, end === 'storm' && i >= 100);
        if (i >= 100) assert.deepEqual(value, b);
        last = value;
      }
    }
  });
}

test('an interruption starts from the exact live parameters, including a custom top', () => {
  const mid = weatherAt(state('clear'), 'fog', 5, 1800);
  assert.deepEqual(weatherAt(mid, 'rain', 0, 1800), mid);
  const model = createWeather('clear');
  model.select('fog', 1000, 1800);
  assert.equal(model.read(6000, 1800).top, mid.top);
  model.select('clear', 6000, 1800);
  assert.deepEqual(model.read(6000, 1800), { ...mid, name: 'clear', progress: 0 });
  assert.equal(model.read(16000, 1500).top, 1500);
  assert.equal(model.read(16000, 1500).progress, 1);
  assert.equal(createWeather('fog').read(123, 1300).top, 1920);
});

test('only released weather is selectable and fixed cloud time is debug-only', () => {
  for (const name of [null, 'abc', 'constructor']) assert.equal(initialWeather(name), 'clear');
  assert.equal(initialWeather('storm'), 'storm');
  assert.equal(initialWeather('rain'), 'rain');
  assert.equal(initialWeather('fog'), 'fog');
  for (const n of ['-1', '100001', '', 'NaN', 'Infinity', ' ']) {
    assert.equal(fixedCloudTime(new URLSearchParams('debug=1&cloudtime=' + n)), null);
  }
  assert.equal(fixedCloudTime(new URLSearchParams('cloudtime=10')), null);
  for (const seconds of [0, 10.5, 100000]) {
    const clock = createCloudClock(fixedCloudTime(new URLSearchParams('debug=1&cloudtime=' + seconds)));
    const frozen = clock(200, '縮時');
    assert.equal(frozen.rate, 0);
    assert.equal(frozen.seconds, seconds);
    assert.equal(frozen.distance, seconds * 5);
    assert.deepEqual(clock(5500, '停住'), frozen);
  }
});
