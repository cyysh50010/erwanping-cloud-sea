import test from 'node:test';
import assert from 'node:assert/strict';
import { weatherAt } from '../site/js/weather.js';
import { weatherColors } from '../site/js/weather-colors.js';

const target = name => weatherAt({}, name, 10, 1800);
test('evening fog remains warm but loses the orange cast, preserving daylight and night', () => {
  const fog = target('fog');
  const sunset = weatherColors(2.60, 243.14, 32.61, .875, fog).fogColor;
  const [r, g, b] = sunset.map(c => 255 * (1.055 * c ** (1 / 2.4) - .055));
  assert.ok(r > g && g > b && r - b < 12, 'evening channel spread ' + (r - b));
  const noon = weatherColors(43.05, 181.65, -26.54, .875, fog).fogColor;
  for (const [i, v] of [.546, .578, .613].entries()) assert.ok(Math.abs(noon[i] - v) < 1e-10);
  assert.deepEqual(weatherColors(-61, 266, -53, 0, fog).fogColor, [.006, .008, .013]);
});
const scan = (n, fn) => Array.from({length: n}, (_, i) => Object.values(fn(i)).flat());
function continuous(groups, limit) {
  const all = groups.flat();
  all[0].forEach((_, i) => {
    const values = all.map(row => row[i]);
    assert.ok(values.every(Number.isFinite));
    const tolerance = limit * (Math.max(...values) - Math.min(...values));
    for (const rows of groups) for (let j = 1; j < rows.length; ++j) {
      assert.ok(Math.abs(rows[j][i] - rows[j-1][i]) <= tolerance + 1e-12, 'component ' + i + ' sample ' + j);
    }
  });
}

for (const name of ['fog', 'rain', 'storm']) test(name + ' palette follows solar elevation, lunar phase and elevation continuously', () => {
  const air = target(name);
  continuous([
    scan(351, i => weatherColors(10 - i / 10, 270, -10, 0, air)),
    scan(101, i => weatherColors(-30, 270, 40, i / 100, air)),
    scan(151, i => weatherColors(-30, 270, i / 10 - 5, 1, air)),
  ], .02);
  const night = weatherColors(-30, 270, -10, 0, air);
  assert.ok(night.fogColor[0] < .02);
  assert.ok(weatherColors(-30, 270, 40, 1, air).fogColor[0] > night.fogColor[0]);
  assert.equal(weatherColors(43, 270, -10, 0, air).fogColor[0], .546 * air.brightness);
});

test('all twelve weather transitions have continuous colors at noon, sunset and night', () => {
  const names = ['clear', 'fog', 'rain', 'storm'];
  for (const altitude of [43, 0, -30]) {
    const groups = [];
    for (const a of names) for (const b of names) {
      if (a !== b) groups.push(scan(101, i =>
        weatherColors(altitude, 270, -10, 0, weatherAt(target(a), b, i / 10, 1800))));
    }
    continuous(groups, .04);
  }
});
