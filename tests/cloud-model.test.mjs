import test from 'node:test';
import assert from 'node:assert/strict';
import { cloudOptions, cloudMotion, clampTop, createCloudClock } from '../site/js/cloud-model.js';
import { noiseBytes } from '../site/js/cloud-noise.js';

test('only clouds=0 is active outside debug mode', () => {
  const options = text => cloudOptions(new URLSearchParams(text));
  assert.deepEqual(options('cloudtop=1500&crosshair=0'), { enabled: true, top: 1800, crosshair: true });
  assert.deepEqual(options('clouds=0&debug=1&cloudtop=1500&crosshair=0'),
    { enabled: false, top: 1500, crosshair: false });
  assert.equal(options('clouds=0').enabled, false);
  for (const [input, expected] of [['1000',1200], ['2000',1920], ['1510.6',1511],
    ['abc',1800], ['',1800], ['Infinity',1800]]) {
    assert.equal(options('debug=1&cloudtop=' + input).top, expected);
    assert.equal(clampTop(input), expected);
  }
});

test('cloud motion starts at zero, advances 5 m/s southwest independent of frame rate', () => {
  const start = cloudMotion(0);
  assert.equal(start.distance, 0);
  const a = cloudMotion(10);
  assert.equal(a.distance, 50);
  assert.ok(a.x < 0 && a.z > 0);
  assert.equal(-a.x, a.z);
  assert.ok(Math.abs(Math.hypot(a.x, a.z) - 50) < 1e-10);
  assert.deepEqual(cloudMotion(10), a);
});

test('cloud time integrates real intervals at 20x only during playback', () => {
  const read = createCloudClock();
  assert.equal(read(0, '現在').seconds, 0);
  assert.equal(read(2000, '停住').seconds, 2);
  assert.equal(read(3000, '縮時').rate, 20);
  assert.equal(read(3050, '縮時').seconds, 4);
  const stop = read(8000, '停住');
  assert.equal(stop.rate, 1);
  assert.equal(stop.seconds, 103);
  assert.equal(stop.distance, 515);
  assert.equal(read(8000, '停住').seconds, 103);
  assert.equal(read(8500, '現在').seconds, 103.5);
  assert.equal(read(9000, '縮時').seconds, 104);
  assert.equal(read(10000, '現在').seconds, 124);
});

test('the spatial noise source is repeatable and has useful contrast', () => {
  const a = noiseBytes(16);
  assert.equal(a.length, 16 ** 3);
  assert.deepEqual(noiseBytes(16), a);
  assert.ok(Math.max(...a) > 248 && Math.min(...a) < 8);
});
