import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Texture, Vector3 } from '../site/vendor/three/three.module.js';
import { createTerrain } from '../site/js/terrain.js';
import { createSun } from '../site/js/sky.js';
import { direction } from '../site/js/controls.js';
import { selectQuality } from '../site/js/quality.js';
import { parseTaipei } from '../site/js/clock.js';
import { nightObserver, solarObserver } from '../site/js/ephemeris.js';
import { createNight, readStars, starPosition, nightLight, starOpacity } from '../site/js/night.js';

const at = nightObserver(1996.35);
const data = name => readFile(new URL('../site/data/' + name, import.meta.url));
function close(actual, expected, delta = 0.1) {
  assert.ok(Math.abs(actual - expected) <= delta, actual + ' vs ' + expected);
}

test('lunar positions include refraction and the illuminated fraction follows the date', () => {
  for (const [date, az, alt, percent] of [
    ['2026-12-21T18:45', 82.59, 55.67, 90],
    ['2026-12-24T21:00', 74.97, 42.49, 99.6],
    ['2027-01-10T18:30', 246.08, 12.46, 5.9],
    ['2027-01-08T20:00', 254.90, -27.93],
    ['2027-01-08T22:00', 262.49, -53.91, 0.5],
  ]) {
    const { moon } = at(parseTaipei(date));
    close(moon.azimuth, az);
    close(moon.altitude, alt);
    if (percent != null) close(moon.fraction * 100, percent, 0.5);
  }
});

test('rise and set stay on the simulated Taiwan date, and all five planets have magnitudes', () => {
  // Local times 17:28:36 and 07:41:46 round up to the next minute.
  assert.equal(at(parseTaipei('2026-12-24T21:00')).moonrise, '17:29');
  assert.equal(at(parseTaipei('2026-12-25T21:00')).moonset, '07:42');
  assert.equal(at(parseTaipei('2026-12-31T12:00')).moonrise, '無');
  assert.equal(at(parseTaipei('2026-12-17T12:00')).moonset, '無');
  const { planets } = at(parseTaipei('2027-01-08T22:00'));
  assert.deepEqual(Object.keys(planets), ['Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn']);
  assert.ok(Object.values(planets).every(p => Number.isFinite(p.mag)));
  close(planets.Jupiter.azimuth, 84.69);
  close(planets.Jupiter.altitude, 23.78);
  close(planets.Jupiter.mag, -2.5);
});

test('J2000 catalogue projects to the named stars at two hours without a reflection', async () => {
  const stars = readStars(await data('stars.bin'), 6.5);
  for (const [hour, hip, az, alt] of [
    [22, 32349, 148.83, 43.95], [22, 11767, 359.65, 24.06], [22, 24436, 179.48, 58.33],
    [20, 27989, 105.78, 47.94], [20, 37279, 94.72, 23.54], [20, 24608, 40.29, 56.35],
  ]) {
    const state = at(parseTaipei('2027-01-08T' + hour + ':00'));
    const actual = starPosition(stars.find(s => s.hip === hip), state.rotation);
    close(actual.azimuth, az, 0.7);
    close(actual.altitude, alt, 0.7);
  }
});

test('both quality levels use magnitude-limited catalogues and local files within budget', async () => {
  const raw = await data('stars.bin');
  const all = readStars(raw, 6.5), low = readStars(raw, 5);
  assert.ok(raw.length <= 400000 && all.length > 8000 && low.length > 1000);
  assert.ok(all.every(s => s.mag <= 6.5 && Number.isFinite(s.ci)));
  assert.equal(low.length, all.filter(s => s.mag <= 5).length);
  assert.ok(low.every(s => s.mag <= 5));
  for (const [name, max] of [['milky-way.jpg', 1500000], ['milky-way-low.jpg', 400000], ['moon.jpg', 400000]]) {
    const bytes = await data(name);
    assert.ok(bytes.length <= max && bytes.readUInt16BE() === 0xffd8);
  }
});

test('twilight reveals bright stars first and moonlight washes out faint stars and the band', () => {
  const dark = { altitude: -10, fraction: 1 }, full = { altitude: 40, fraction: 0.996 };
  assert.equal(starOpacity(0, -4, 0), 0);
  assert.ok(starOpacity(0, -8, 0) > starOpacity(6, -8, 0));
  assert.equal(starOpacity(6.5, -18, 0), 1);
  assert.equal(nightLight(-12, dark).galaxy, 0);
  const clear = nightLight(-18, dark), moonlit = nightLight(-18, full);
  assert.equal(clear.galaxy, 1);
  assert.ok(moonlit.galaxy < 0.3 && moonlit.light > clear.light);
  assert.equal(starOpacity(4.1, -18, moonlit.wash), 0);
  assert.equal(starOpacity(4, -18, moonlit.wash), 1);
  assert.ok(starOpacity(-4, -1, 0, true) > 0);
  assert.equal(starOpacity(-2, -1, 0, true), 0);
});

test('the sky shader maps the observed arc to the galactic equator and follows time', async () => {
  const ground = createTerrain({ meta: { radius: 40 }, height: () => 0 }, [{ radius: 40, step: 40 }]);
  const { sky } = createSun(ground);
  const night = createNight(ground, sky, await data('stars.bin'), new Texture(), new Texture(),
                            selectQuality('high', 1920, false));
  const sunAt = solarObserver(1996.35);
  function update(date) {
    const ms = parseTaipei(date);
    return night.update(sunAt(ms), at(ms));
  }
  const galactic = (az, alt) => new Vector3().copy(direction(az, alt))
    .applyMatrix3(sky.material.uniforms.toGalactic.value);
  const latitude = (az, alt) => Math.asin(galactic(az, alt).z) * 180 / Math.PI;
  update('2027-01-08T20:00');
  // Hipparcos HIP 24608. Betelgeuse and Procyon straddle the band.
  const capella = galactic(40.29, 56.35);
  close(Math.atan2(capella.y, capella.x) * 180 / Math.PI, 162.588);
  close(latitude(40.29, 56.35), 4.567);
  assert.ok(latitude(105.78, 47.94) < 0 && latitude(94.72, 23.54) > 0);
  assert.ok(Math.abs(latitude(100, 36)) < 2);
  const dark = update('2027-01-08T22:00');
  assert.ok(galactic(40.29, 56.35).distanceTo(capella) > 0.2);
  assert.equal(night.disk.visible, false);
  assert.equal(ground.material.uniforms.moonlight.value, 0);
  assert.ok(night.points.isPoints);
  const positions = night.points.geometry.getAttribute('position');
  for (let i = 0; i < night.points.geometry.drawRange.count; i++) {
    assert.ok(positions.getY(i) >= Math.sin(-2 * Math.PI / 180));
  }
  const full = update('2026-12-24T21:00');
  assert.ok(full.visible > 0 && full.visible < 0.4 * dark.visible);
  assert.equal(night.disk.visible, true);
  assert.ok(ground.material.uniforms.moonlight.value > 0);
  assert.equal(night.disk.material.uniforms.moonDirection, ground.material.uniforms.moonDirection);
});
