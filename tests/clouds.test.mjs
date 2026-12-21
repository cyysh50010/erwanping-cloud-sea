import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from '../site/vendor/three/three.module.js';
import { createClouds } from '../site/js/clouds.js';
import { cloudMotion } from '../site/js/cloud-model.js';
import { createTerrain } from '../site/js/terrain.js';
import { earthRadius } from '../site/js/config.js';

test('volume pass follows the drawing buffer and toggles curvature without rewriting the terrain', () => {
  const terrain = createTerrain({ meta: { radius: 40 }, height: () => 1850 }, [{ radius: 40, step: 40 }]);
  const positions = terrain.geometry.attributes.position.array.slice();
  const scene = new THREE.Scene();
  const ground = terrain.material.uniforms;
  const options = { enabled: false, top: 1800 };
  const draw = createClouds(scene, terrain, { y: 1996.35 }, options);
  const rim = scene.children[0];
  const size = new THREE.Vector2(1920, 1080);
  let pass, target, count = 0;
  const renderer = {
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
  draw(renderer, null, cloudMotion(0));
  assert.equal(count, 0);
  assert.equal(rim.visible, false);
  assert.equal(ground.useClouds.value, false);
  options.enabled = true;
  draw(renderer, null, cloudMotion(10));
  assert.equal(count, 1);
  assert.equal(target, null);
  assert.equal(rim.visible, true);
  assert.equal(ground.useClouds.value, true);
  assert.equal(ground.earth.value, earthRadius);
  assert.equal(pass.earth, ground.earth);
  assert.equal(pass.gap.value, 1996.35 - 1800);
  assert.equal(pass.seconds.value, 10);
  assert.ok(Math.abs(pass.drift.value.length() - 50) < 1e-10);
  size.set(1301, 805);
  options.top = 1500;
  draw(renderer, null, cloudMotion(12));
  assert.equal(pass.gap.value, 1996.35 - 1500);
  assert.equal(ground.cloudTop.value, 1500);
  options.enabled = false;
  draw(renderer, null, cloudMotion(15));
  assert.equal(count, 2);
  assert.equal(ground.useClouds.value, false);
  assert.equal(rim.visible, false);
  assert.deepEqual(terrain.geometry.attributes.position.array, positions);
});
