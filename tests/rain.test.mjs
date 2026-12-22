import test from 'node:test';
import assert from 'node:assert/strict';
import { createRain } from '../site/js/rain.js';
import { createWeather } from '../site/js/weather.js';

const rain = (scale = 1, query = '') => createRain(scale, new URLSearchParams(query));
test('draw counts increase and fade with weather, with at most half as many on low', () => {
  const high = rain(), low = rain(.75), weather = createWeather('clear');
  let count = 0;
  for (const name of ['rain', 'fog']) {
    const start = name === 'rain' ? 0 : 10000;
    weather.select(name, start, 1800);
    for (let i = 0; i <= 100; i++) {
      const now = start + i * 100, air = weather.read(now, 1800);
      const n = high.update(now, air.rain);
      const m = low.update(now, air.rain);
      assert.ok(n >= 0 && m >= 0 && m <= n / 2);
      assert.ok(name === 'rain' ? n >= count : n <= count);
      if (i === 50) assert.ok(n > 0 && m > 0 && n < 1440);
      assert.equal(n, high.mesh.geometry.instanceCount);
      assert.equal(high.mesh.visible, n > 0);
      count = n;
    }
    assert.equal(count, name === 'rain' ? 1440 : 0);
  }
});

test('the drop clock uses real milliseconds and rain=0 is restricted to debug', () => {
  const layer = rain(1, 'rain=0');
  assert.equal(layer.update(12345, .6), 1440);
  assert.equal(layer.mesh.material.uniforms.rainSeconds.value, 12.345);
  assert.equal(layer.mesh.material.depthTest, false);
  assert.equal(layer.mesh.material.depthWrite, false);
  assert.equal(rain(.75).update(12345, .6), 480);
  assert.equal(rain(1, 'debug=1&rain=0').update(12345, .6), 0);
  assert.equal(rain(1, 'debug=1').update(12345, .6), 1440);
});
