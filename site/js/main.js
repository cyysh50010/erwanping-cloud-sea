import * as THREE from '../vendor/three/three.module.js';
import { viewpoint, initialBearing, verticalFov } from './config.js';
import { decodeTerrain, eyePosition } from './geo.js';
import { createTerrain } from './terrain.js';
import { attachDrag, direction, dragBearing } from './controls.js';

async function load(path) {
  const response = await fetch(new URL(path, import.meta.url));
  if (!response.ok) throw new Error(path + ' HTTP ' + response.status);
  return response;
}

async function start() {
  const canvas = document.querySelector('canvas');
  const [metadata, binary] = await Promise.all([
    load('../data/terrain.json').then(r => r.json()),
    load('../data/terrain.bin').then(r => r.arrayBuffer()),
  ]);
  const field = decodeTerrain(metadata, new Uint8Array(binary));
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
  const scene = new THREE.Scene();
  scene.add(createTerrain(field));
  const eye = eyePosition(field, viewpoint);
  const camera = new THREE.PerspectiveCamera(verticalFov, 1, 0.25, metadata.radius + 1000);
  camera.position.set(eye.x, eye.y, eye.z);

  let bearing = initialBearing;
  let pending = false;
  function draw() {
    pending = false;
    const d = direction(bearing);
    camera.lookAt(eye.x + d.x, eye.y, eye.z + d.z);
    renderer.render(scene, camera);
  }
  function resize() {
    const width = canvas.clientWidth, height = canvas.clientHeight;
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    draw();
  }

  attachDrag(canvas, dx => {
    bearing = dragBearing(bearing, dx, canvas.clientHeight);
    if (!pending) {
      pending = true;
      requestAnimationFrame(draw);
    }
  });
  window.addEventListener('resize', resize);
  resize();
}

start().catch(error => {
  console.error(error);
  document.querySelector('[role="alert"]').hidden = false;
});
