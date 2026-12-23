import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../site/vendor/three/three.module.js';
import { createTerrain } from '../site/js/terrain.js';
import { createSun } from '../site/js/sky.js';
import { createClouds } from '../site/js/clouds.js';
import { cloudMotion } from '../site/js/cloud-model.js';
import { formatVisibility } from '../site/js/debug.js';
import { createWeather } from '../site/js/weather.js';
import { updateWeather } from '../site/js/weather-colors.js';

test('visibility displays a finite distance only below 100,000 metres', () => {
  for (const [density, value] of [
    [0, '不限'], [.0000001, '不限'], [3.912 / 100000, '不限'],
    [3.912 / 99999, '99,999 公尺'], [.01304, '300 公尺'],
  ]) assert.equal(formatVisibility(density), value);
});

test('static weather dither is applied once to final display RGB, never to the height buffer', () => {
  const terrain = createTerrain({ meta: { radius: 40 }, height: () => 1850 }, [{ radius: 40, step: 40 }]);
  const scene = new THREE.Scene();
  const draw = createClouds(scene, terrain, { y: 1996 }, { enabled: true, top: 1800 });
  draw({
    getDrawingBufferSize(out) { return out.set(900, 600); },
    setRenderTarget() {},
    render(pass) { assert.doesNotMatch(pass.children[0].material.fragmentShader, /displayDither\(gl_FragCoord/); },
  }, null, cloudMotion(10), { altitude: 43, azimuth: 180 }, { altitude: -10, fraction: 0 });
  for (const mesh of [terrain, createSun(terrain).sky, scene.children[0]]) {
    const shader = mesh.material.fragmentShader;
    assert.equal(shader.match(/displayDither\(gl_FragCoord\.xy\)/g)?.length, 1);
    assert.ok(shader.indexOf('displayDither(gl_FragCoord.xy)') > shader.indexOf('#include <colorspace_fragment>'));
  }
});

for (const method of ['體積雲', '單層雲面']) {
  test(method + ' follows the same weather as the sky and terrain with a fixed sun', () => {
    const terrain = createTerrain({ meta: { radius: 40 }, height: () => 1850 }, [{ radius: 40, step: 40 }]);
    const ground = terrain.material.uniforms;
    const sky = createSun(terrain).sky.material.uniforms;
    const eye = { y: 1996.35 }, options = { top: 1800, enabled: true };
    const draw = createClouds(new THREE.Scene(), terrain, eye, options, method);
    const sun = { altitude: 43, azimuth: 180 }, moon = { altitude: -10, fraction: 0 };
    let sea;
    const renderer = {
      getDrawingBufferSize(out) { return out.set(900, 600); },
      setRenderTarget() {},
      render(pass) { sea = pass.children[0].material.uniforms; },
    };
    const weather = createWeather('clear');
    weather.select('fog', 0, options.top);
    let previous = 0;
    for (let frame = 1; frame <= 600; ++frame) {
      const air = weather.read(frame * 1000 / 60, options.top);
      updateWeather(ground, air, sun, moon);
      draw(renderer, null, cloudMotion(10), sun, moon, air.top);
      for (const key of ['overcast', 'fogDensity', 'fogColor', 'overhead', 'grain']) {
        assert.ok(sky[key] === ground[key] && sea[key] === ground[key], key);
      }
      assert.ok(sea.overcast.value > previous);
      previous = sea.overcast.value;
      assert.equal(ground.cloudTop.value, air.top);
      assert.equal(sea.gap.value, eye.y - air.top);
    }
    assert.equal(previous, 1);
    assert.equal(ground.fogDensity.value, .01304);
    assert.equal(options.top, 1800);
    assert.equal(ground.cloudTop.value, 1920);
  });
}
