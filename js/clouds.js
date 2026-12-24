import * as THREE from '../vendor/three/three.module.js';
import { vertexShader } from './sky.js';
import { noiseBytes } from './cloud-noise.js';
import { cloudSettings } from './cloud-colors.js';
import { volumeFragment, horizonFragment } from './cloud-shaders.js';

function quad(uniforms, fragmentShader, transparent) {
  const material = new THREE.ShaderMaterial({
    uniforms, vertexShader, fragmentShader, transparent, depthWrite: false,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  mesh.frustumCulled = false;
  return mesh;
}

export function createClouds(scene, terrain, eye, method) {
  const side = 128;
  const noise = new THREE.Data3DTexture(noiseBytes(side), side, side, side);
  noise.format = THREE.RedFormat;
  noise.wrapS = noise.wrapT = noise.wrapR = THREE.RepeatWrapping;
  noise.minFilter = noise.magFilter = THREE.LinearFilter;
  noise.needsUpdate = true;

  const target = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false });
  const ground = terrain.material.uniforms;
  const uniforms = {
    sea: ground.sea, screen: ground.screen, earth: ground.earth, amount: ground.amount,
    flash: ground.flash,
    overcast: ground.overcast, fogDensity: ground.fogDensity, fogColor: ground.fogColor,
    overhead: ground.overhead, grain: ground.grain,
    lattice: { value: noise }, gap: { value: 0 },
    seconds: { value: 0 }, drift: { value: new THREE.Vector2() },
  };
  ground.sea.value = target.texture;
  const pass = new THREE.Scene();
  const surface = quad(uniforms, volumeFragment, false);
  if (method === '單層雲面') surface.material.defines.SINGLE_LAYER = 1;
  pass.add(surface);
  const rim = quad(uniforms, horizonFragment, true);
  // Transparent sky objects don't write depth. Composite the cloud horizon
  // last, pixel by pixel, while the mountains still occlude the distant sky.
  rim.renderOrder = 3;
  scene.add(rim);

  let lastSun, first = true;
  return (renderer, camera, motion, sun, moon, { top, amount }) => {
    ground.amount.value = amount;
    rim.visible = amount > 0;
    if (first && !amount) {
      renderer.initTexture(noise);
      renderer.compile(pass, camera);
      renderer.compile(scene, camera);
    }
    first = false;
    if (!amount) return;
    // Both ephemerides are refreshed together. Camera motion and cloud drift
    // alone need neither new astronomy readings nor new palette allocations.
    if (lastSun !== sun) {
      const light = cloudSettings(sun.altitude, sun.azimuth, moon.altitude, moon.fraction);
      for (const [name, value] of Object.entries(light)) {
        uniforms[name] ??= {};
        uniforms[name].value = value;
      }
      lastSun = sun;
    }
    const size = renderer.getDrawingBufferSize(ground.screen.value);
    target.setSize(Math.ceil(size.x / 2), Math.ceil(size.y / 2));
    uniforms.gap.value = eye.y - top;
    uniforms.seconds.value = motion.seconds;
    uniforms.drift.value.set(motion.x, motion.z);
    ground.cloudTop.value = top;
    renderer.setRenderTarget(target);
    renderer.render(pass, camera);
    renderer.setRenderTarget(null);
  };
}
