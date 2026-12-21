import * as THREE from '../vendor/three/three.module.js';
import { vertexShader } from './sky.js';
import { noiseBytes } from './cloud-noise.js';
import { volumeFragment, horizonFragment } from './cloud-shaders.js';

function quad(uniforms, fragmentShader, transparent) {
  const material = new THREE.ShaderMaterial({
    uniforms, vertexShader, fragmentShader, transparent, depthWrite: false,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  mesh.frustumCulled = false;
  return mesh;
}

export function createClouds(scene, terrain, eye, options) {
  const side = 128;
  const noise = new THREE.Data3DTexture(noiseBytes(side), side, side, side);
  noise.format = THREE.RedFormat;
  noise.wrapS = noise.wrapT = noise.wrapR = THREE.RepeatWrapping;
  noise.minFilter = noise.magFilter = THREE.LinearFilter;
  noise.needsUpdate = true;

  const target = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false });
  const ground = terrain.material.uniforms;
  const uniforms = {
    sea: ground.sea, screen: ground.screen, earth: ground.earth,
    lattice: { value: noise }, gap: { value: 0 },
    seconds: { value: 0 }, drift: { value: new THREE.Vector2() },
  };
  ground.sea.value = target.texture;
  const pass = new THREE.Scene();
  pass.add(quad(uniforms, volumeFragment, false));
  const rim = quad(uniforms, horizonFragment, true);
  rim.renderOrder = -1;
  scene.add(rim);

  return (renderer, camera, motion) => {
    rim.visible = ground.useClouds.value = options.enabled;
    if (!options.enabled) return;
    const size = renderer.getDrawingBufferSize(ground.screen.value);
    target.setSize(Math.ceil(size.x / 2), Math.ceil(size.y / 2));
    uniforms.gap.value = eye.y - options.top;
    uniforms.seconds.value = motion.seconds;
    uniforms.drift.value.set(motion.x, motion.z);
    ground.cloudTop.value = options.top;
    renderer.setRenderTarget(target);
    renderer.render(pass, camera);
    renderer.setRenderTarget(null);
  };
}
