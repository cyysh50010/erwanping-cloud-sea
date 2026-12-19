import * as THREE from '../vendor/three/three.module.js';
import { viewpoint, verticalFov } from './config.js';
import { decodeTerrain, eyePosition } from './geo.js';
import { createTerrain } from './terrain.js';
import { View, attachControls, direction } from './controls.js';
import { createDebug } from './debug.js';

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

  const view = new View();
  const dragging = attachControls(canvas, view, invalidate);
  const debug = new URLSearchParams(location.search).get('debug') === '1'
    ? createDebug(view, eye, metadata.radius, invalidate) : null;
  let pending = false;
  let previous = 0;
  function invalidate() {
    if (pending) return;
    pending = true;
    previous = performance.now();
    requestAnimationFrame(draw);
  }
  function draw(now) {
    pending = false;
    const gliding = !dragging() && view.advance(Math.max(0, now - previous));
    previous = now;
    if (camera.fov !== view.fov) {
      camera.fov = view.fov;
      camera.updateProjectionMatrix();
    }
    const d = direction(view.bearing, view.pitch);
    camera.lookAt(eye.x + d.x, eye.y + d.y, eye.z + d.z);
    renderer.render(scene, camera);
    if (debug) debug(now);
    if (debug || gliding) {
      pending = true;
      requestAnimationFrame(draw);
    }
  }
  function resize() {
    const width = canvas.clientWidth, height = canvas.clientHeight;
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    invalidate();
  }

  window.addEventListener('resize', resize);
  resize();
}

start().catch(error => {
  console.error(error);
  document.querySelector('[role="alert"]').hidden = false;
});
