import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from '../site/vendor/three/three.module.js';
import { createClouds } from '../site/js/clouds.js';
import { cloudMotion } from '../site/js/cloud-model.js';
import { createTerrain } from '../site/js/terrain.js';
import { earthRadius } from '../site/js/config.js';
import { createSun } from '../site/js/sky.js';
import { createNight } from '../site/js/night.js';
import { selectQuality } from '../site/js/quality.js';

test('low quality draws a single layer with the same light and cloud clock as the volume', () => {
  const low = selectQuality(null, 375, true);
  assert.equal(low.clouds, '單層雲面');
  for (const q of [low, selectQuality(null, 1920, false)]) {
    const terrain = createTerrain({ meta: { radius: 40 }, height: () => 0 }, [{ radius: 40, step: 40 }]);
    const draw = createClouds(new THREE.Scene(), terrain, { y: 1996 }, q.clouds);
    let material;
    draw({
      getDrawingBufferSize: size => size.set(375, 812),
      setRenderTarget() {},
      render(pass) { material = pass.children[0].material; },
    }, null, cloudMotion(100), { azimuth: 245, altitude: 1 }, { altitude: -5, fraction: 1 }, { top: 1800, amount: 1 });
    assert.equal(Boolean(material.defines.SINGLE_LAYER), q === low);
    assert.equal(material.uniforms.seconds.value, 100);
    assert.equal(material.uniforms.warmth.value, 1);
    assert.equal(terrain.material.uniforms.amount.value, 1);
  }
});

test('volume follows the buffer, skips zero cover and keeps terrain curvature', () => {
  const terrain = createTerrain({ meta: { radius: 40 }, height: () => 1850 }, [{ radius: 40, step: 40 }]);
  const positions = terrain.geometry.attributes.position.array.slice();
  const scene = new THREE.Scene();
  const ground = terrain.material.uniforms;
  const air = { amount: 0, top: 1800 };
  const draw = createClouds(scene, terrain, { y: 1996.35 });
  const rim = scene.children[0];
  const size = new THREE.Vector2(1920, 1080);
  let pass, target, count = 0;
  const renderer = {
    initTexture(map) { assert.ok(map.isData3DTexture); },
    compile() {},
    getDrawingBufferSize(out) { return out.copy(size); },
    setRenderTarget(next) { target = next; },
    render(volume) {
      count++;
      pass = volume.children[0].material.uniforms;
      assert.equal(target.texture, ground.sea.value);
      assert.equal(target.width, Math.ceil(size.x / 2));
      assert.equal(target.height, Math.ceil(size.y / 2));
    },
  };
  draw(renderer, null, cloudMotion(0), null, null, air);
  assert.equal(count, 0);
  assert.equal(rim.visible, false);
  assert.equal(ground.amount.value, 0);
  assert.doesNotMatch(terrain.material.vertexShader, /if\s*\(/);
  assert.match(terrain.material.vertexShader, /projected.y -= dot/);
  air.amount = .4;
  const moon = { altitude: 40, fraction: 1 };
  draw(renderer, null, cloudMotion(10), { altitude: 2.76, azimuth: 295 }, moon, air);
  assert.equal(count, 1);
  assert.equal(target, null);
  assert.equal(rim.visible, true);
  assert.equal(ground.amount.value, .4);
  assert.equal(ground.amount, rim.material.uniforms.amount);
  assert.equal(ground.earth.value, earthRadius);
  assert.equal(pass.earth, ground.earth);
  assert.equal(pass.gap.value, 1996.35 - 1800);
  assert.equal(pass.seconds.value, 10);
  assert.ok(pass.warmth.value > .9);
  assert.equal(pass.moonGlow.value, 0);
  assert.ok(Math.abs(pass.drift.value.length() - 50) < 1e-10);
  size.set(1301, 805);
  air.top = 1500;
  draw(renderer, null, cloudMotion(12), { altitude: -30, azimuth: 0 }, moon, air);
  assert.equal(pass.warmth.value, 0);
  assert.equal(pass.moonGlow.value, 1);
  assert.equal(pass.gap.value, 1996.35 - 1500);
  assert.equal(ground.cloudTop.value, 1500);
  air.amount = 0;
  draw(renderer, null, cloudMotion(15), null, null, air);
  assert.equal(count, 2);
  assert.equal(ground.amount.value, 0);
  assert.equal(rim.visible, false);
  assert.deepEqual(terrain.geometry.attributes.position.array, positions);
});

test('the distant cloud surface covers celestial disks and points but respects terrain depth', () => {
  const terrain = createTerrain({ meta: { radius: 40 }, height: () => 0 }, [{ radius: 40, step: 40 }]);
  const scene = new THREE.Scene();
  const sun = createSun(terrain);
  const night = createNight(terrain, sun.sky, new Uint8Array(0), new THREE.Texture(),
    new THREE.Texture(), { scale: 1, starLimit: 6.5 });
  createClouds(scene, terrain, { y: 1996.35 });
  const rim = scene.children[0];
  assert.ok(rim.material.depthTest && rim.material.transparent);
  for (const body of [sun.mesh, night.points, night.disk]) {
    assert.ok(body.material.transparent && !body.material.depthWrite);
    assert.ok(rim.renderOrder > body.renderOrder);
  }
});
