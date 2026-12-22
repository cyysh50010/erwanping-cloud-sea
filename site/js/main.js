import * as THREE from '../vendor/three/three.module.js';
import { viewpoint, verticalFov } from './config.js';
import { decodeTerrain, eyePosition } from './geo.js';
import { createTerrain } from './terrain.js';
import { View, attachControls, direction } from './controls.js';
import { createDebug } from './debug.js';
import { selectQuality, frameGate } from './quality.js';
import { revealScene } from './ui.js';
import { createClock } from './clock.js';
import { createTimeline } from './timeline.js';
import { solarObserver, nightObserver } from './ephemeris.js';
import { createSun } from './sky.js';
import { createNight } from './night.js';
import { createClouds } from './clouds.js';
import { cloudOptions, createCloudClock, fixedCloudTime } from './cloud-model.js';
import { createWeather, initialWeather } from './weather.js';
import { updateWeather } from './weather-colors.js';
import { createWeatherMenu } from './weather-ui.js';
import { createRain } from './rain.js';
import { createSound } from './sound.js';

async function load(path) {
  const response = await fetch(new URL(path, import.meta.url));
  if (!response.ok) throw new Error(path + ' HTTP ' + response.status);
  return response;
}

async function start() {
  const canvas = document.querySelector('canvas');
  const params = new URLSearchParams(location.search);
  const quality = selectQuality(params.get('quality'), window.innerWidth, navigator.maxTouchPoints > 0);
  const canRender = frameGate(quality.fps);
  const loader = new THREE.TextureLoader();
  async function texture(name) {
    const map = await loader.loadAsync(new URL('../data/' + name, import.meta.url).href);
    map.flipY = false; // The celestial maps start at the north pole.
    return map;
  }
  const [metadata, binary, stars, galaxy, moon] = await Promise.all([
    load('../data/terrain.json').then(r => r.json()),
    load('../data/terrain.bin').then(r => r.arrayBuffer()),
    load('../data/stars.bin').then(r => r.arrayBuffer()).then(b => new Uint8Array(b)),
    texture(quality.galaxy), texture('moon.jpg'),
  ]);
  const field = decodeTerrain(metadata, new Uint8Array(binary));
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.setPixelRatio(quality.scale);
  const scene = new THREE.Scene();
  const terrain = createTerrain(field, quality.grid);
  const sun = createSun(terrain);
  const night = createNight(terrain, sun.sky, stars, galaxy, moon, quality);
  scene.add(terrain, sun.sky, sun.mesh, night.points, night.disk);
  const eye = eyePosition(field, viewpoint);
  const clouds = cloudOptions(params);
  const debugEnabled = params.get('debug') === '1';
  const drawClouds = clouds.enabled || debugEnabled
    ? createClouds(scene, terrain, eye, clouds, quality.clouds) : null;
  const cloudClock = createCloudClock(fixedCloudTime(params));
  const initial = initialWeather(params.get('weather'));
  const weather = createWeather(initial);
  const rain = createRain(quality.scale, params);
  rain.mesh.material.uniforms.fogColor = terrain.material.uniforms.fogColor;
  scene.add(rain.mesh);
  createWeatherMenu(initial, name => {
    const now = performance.now();
    const air = weather.read(now, clouds.top);
    if (air.name !== name) sound.capture(air);
    weather.select(name, now, clouds.top);
    invalidate();
  });
  const credit = document.querySelector('.galaxy-credit');
  const { showGalaxy, galaxyStrength } = sun.sky.material.uniforms;
  const clock = createClock(params.get('t'));
  const sunAt = solarObserver(eye.y);
  const nightAt = nightObserver(eye.y);
  const camera = new THREE.PerspectiveCamera(verticalFov, 1, 0.25, metadata.radius + 1000);
  camera.position.set(eye.x, eye.y, eye.z);

  const view = new View();
  view.applyDebug(params);
  const dragging = attachControls(canvas, view, invalidate);
  const timeline = createTimeline(clock, quality, view, () => {
    cloudClock(performance.now(), clock.state);
    invalidate();
  });
  const debug = debugEnabled
    ? createDebug(view, eye, field, invalidate, quality, clock, showGalaxy, clouds, params.get('panel') === '0') : null;
  const sound = createSound(debugEnabled);
  let sunPosition, nightPosition, lastSecond, lastState;
  let firstFrame = true;
  let pending = false;
  let previous = 0;
  function invalidate() {
    if (pending) return;
    pending = true;
    previous = performance.now();
    requestAnimationFrame(draw);
  }
  function draw(now) {
    if (!canRender(now)) {
      requestAnimationFrame(draw);
      return;
    }
    pending = false;
    const ms = clock.read();
    const second = Math.floor(ms / 1000);
    if (second !== lastSecond || lastState !== clock.state || clock.state === '縮時') {
      sunPosition = sunAt(ms);
      sun.update(sunPosition);
      nightPosition = night.update(sunPosition, nightAt(ms));
      timeline(sunPosition.time);
      lastSecond = second;
      lastState = clock.state;
    }
    const gliding = !dragging() && view.advance(Math.max(0, now - previous));
    previous = now;
    if (camera.fov !== view.fov) {
      camera.fov = view.fov;
      camera.updateProjectionMatrix();
    }
    const d = direction(view.bearing, view.pitch);
    camera.lookAt(eye.x + d.x, eye.y + d.y, eye.z + d.z);
    // Weather advances on every rendered frame, independent of the ephemeris cache.
    const realTime = performance.now();
    const air = weather.read(realTime, clouds.top);
    sound.update(sunPosition.altitude, air);
    updateWeather(terrain.material.uniforms, air, sunPosition, nightPosition.moon);
    const obscured = air.overcast === 1;
    sun.mesh.material.visible = night.disk.material.visible = night.points.material.visible = !obscured;
    const hideCredit = obscured || !showGalaxy.value || galaxyStrength.value <= 0;
    if (credit.hidden !== hideCredit) credit.hidden = hideCredit;
    const motion = cloudClock(realTime, clock.state);
    const drops = rain.update(realTime, air.rain);
    if (drawClouds) drawClouds(renderer, camera, motion, sunPosition, nightPosition.moon, air.top);
    renderer.render(scene, camera);
    if (firstFrame) {
      firstFrame = false;
      requestAnimationFrame(() => revealScene(metadata));
    }
    if (debug) debug(now, sunPosition, nightPosition, motion, air, drops);
    // With both clocks frozen, keep the exact presented frame until an input
    // invalidates it. Camera inertia and real-time weather still animate.
    const running = motion.rate !== 0 || clock.state !== '停住';
    if (gliding || clock.state === '縮時' || air.progress < 1 || drops > 0 ||
        (running && (debug || clouds.enabled))) {
      pending = true;
      requestAnimationFrame(draw);
    }
  }
  function resize() {
    const width = canvas.clientWidth, height = canvas.clientHeight;
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    rain.mesh.material.uniforms.viewport.value.set(width, height);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    invalidate();
  }

  // Wake the static non-debug view too, without rendering at 60 fps while idle.
  if (!debug && !drawClouds) setInterval(() => {
    if (clock.state === '現在') invalidate();
  }, 1000);
  window.addEventListener('resize', resize);
  resize();
}

start().catch(error => {
  console.error(error);
  document.querySelector('.loading').remove();
  document.querySelector('[role="alert"]').hidden = false;
});
