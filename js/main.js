import * as THREE from '../vendor/three/three.module.js';
import { viewpoint, verticalFov } from './config.js';
import { decodeTerrain, eyePosition } from './geo.js';
import { unpackTerrain } from './unpack-terrain.js';
import { deckFor } from './rail.js';
import { createTrees, treesEnabled } from './trees.js';
import { createTerrain } from './terrain.js';
import { View, attachControls, direction } from './controls.js';
import { createDebug } from './debug.js';
import { selectQuality, frameLimit, frameGate } from './quality.js';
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
import { setupPhoto } from './photo.js';
import { createStorm, flashLevel } from './lightning.js';

async function load(path) {
  const response = await fetch(new URL(path, import.meta.url));
  if (!response.ok) throw new Error(path + ' HTTP ' + response.status);
  return response;
}

async function start() {
  const canvas = document.querySelector('canvas');
  const params = new URLSearchParams(location.search);
  const quality = selectQuality(params.get('quality'), window.innerWidth, navigator.maxTouchPoints > 0);
  const limit = frameLimit(params, quality);
  const canRender = frameGate(limit);
  const loader = new THREE.TextureLoader();
  async function texture(name) {
    const map = await loader.loadAsync(new URL('../data/' + name, import.meta.url).href);
    map.flipY = false; // The celestial maps start at the north pole.
    return map;
  }
  const [metadata, binary, stars, galaxy, moon] = await Promise.all([
    load('../data/terrain.json').then(r => r.json()),
    load('../data/terrain-v2.bin').then(r => r.arrayBuffer()),
    load('../data/stars.bin').then(r => r.arrayBuffer()).then(b => new Uint8Array(b)),
    texture(quality.galaxy), texture('moon.jpg'),
  ]);
  const field = decodeTerrain(metadata, await unpackTerrain(metadata, binary));
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.setPixelRatio(quality.scale);
  const scene = new THREE.Scene();
  const deck = deckFor(params, quality);
  const trees = treesEnabled(params, deck);
  const terrain = createTerrain(field, quality.grid, deck, trees);
  const sun = createSun(terrain);
  const night = createNight(terrain, sun.sky, stars, galaxy, moon, quality);
  scene.add(terrain, sun.sky, sun.mesh, night.points, night.disk);
  const eye = eyePosition(field, viewpoint);
  if (trees) {
    scene.add(createTrees(renderer, field, eye, quality, terrain.material.uniforms));
    renderer.setClearAlpha(1);
  }
  const clouds = cloudOptions(params);
  const debugEnabled = params.get('debug') === '1';
  const drawClouds = createClouds(scene, terrain, eye, quality.clouds);
  const cloudClock = createCloudClock(fixedCloudTime(params));
  const initial = initialWeather(params.get('weather'));
  const weather = createWeather(initial, clouds.enabled);
  const rain = createRain(quality.scale, params);
  rain.mesh.material.uniforms.fogColor = terrain.material.uniforms.fogColor;
  scene.add(rain.mesh);
  const flashEnabled = createWeatherMenu(initial, name => {
    const now = performance.now();
    const air = weather.read(now, clouds.top);
    if (air.name !== name) sound.capture(air);
    if (storm && name !== 'storm') {
      storm.clear();
      storm = null;
      sound.stopThunder();
    }
    weather.select(name, now, clouds.top);
    invalidate();
  }, invalidate, clouds.enabled, weather.toggle);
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
    ? createDebug(view, eye, field, invalidate, quality, clock, showGalaxy, clouds, params.get('panel') === '0', limit)
    : null;
  const sound = createSound(debugEnabled);
  const hold = debugEnabled && params.get('flash') === 'hold';
  const automatic = !hold && !(debugEnabled && params.get('autoflash') === '0');
  const opening = direction(view.bearing);
  const flash = terrain.material.uniforms.flash.value;
  let storm, played;
  function playThunder(event, start) {
    const clip = sound.thunder(event);
    if (clip) played = { id: event.id, start, clip };
  }
  if (debug) document.querySelector('#strike').addEventListener('click', () => {
    if (!hold) storm?.manual(performance.now());
    invalidate();
  });
  function visibility(hidden) {
    if (!storm) return;
    if (hidden) storm.pause(performance.now());
    else storm.resume(performance.now());
  }
  document.addEventListener('visibilitychange', () => visibility(document.hidden));
  window.addEventListener('pagehide', () => visibility(true));
  window.addEventListener('pageshow', () => visibility(document.hidden));
  function updateStorm(now, air) {
    flash[2] = 0;
    if (!air.thunder) return;
    if (!storm) {
      played = null;
      storm = createStorm(crypto.getRandomValues(new Uint32Array(1))[0], automatic, playThunder);
      if (document.hidden) storm.pause(now);
    }
    storm.advance(now);
    if (!flashEnabled()) return;
    const level = hold ? 1 : flashLevel(storm.last, storm.seconds);
    if (level > 0) {
      const axis = hold ? opening : direction(storm.last.bearing);
      flash[0] = axis.x;
      flash[1] = axis.z;
      flash[2] = level;
    }
  }
  let sunPosition, nightPosition, lastSecond, lastState, motion, air;
  // Reuse the displayed frame for photos without advancing any clocks.
  function paint() {
    drawClouds(renderer, camera, motion, sunPosition, nightPosition.moon, air);
    renderer.render(scene, camera);
  }
  setupPhoto(renderer, night.points.material.uniforms.photoScale, paint, () => sunPosition.time, credit);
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
    air = weather.read(realTime, clouds.top);
    sound.update(sunPosition.altitude, air);
    updateStorm(realTime, air);
    updateWeather(terrain.material.uniforms, air, sunPosition, nightPosition.moon);
    const obscured = air.overcast === 1;
    sun.mesh.material.visible = night.disk.material.visible = night.points.material.visible = !obscured;
    const hideCredit = obscured || !showGalaxy.value || galaxyStrength.value <= 0;
    if (credit.hidden !== hideCredit) credit.hidden = hideCredit;
    motion = cloudClock(realTime, clock.state);
    const drops = rain.update(realTime, air.rain);
    paint();
    if (firstFrame) {
      firstFrame = false;
      requestAnimationFrame(() => revealScene(metadata));
    }
    if (debug) debug(now, sunPosition, nightPosition, motion, air, drops, storm, flashEnabled(), played, hold);
    // With both clocks frozen, keep the exact presented frame until an input
    // invalidates it. Camera inertia and real-time weather still animate.
    const running = motion.rate !== 0 || clock.state !== '停住';
    if (gliding || clock.state === '縮時' || air.progress < 1 || drops > 0 || air.thunder ||
        air.fading || (running && (debug || air.amount))) {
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
  if (!debug) setInterval(() => {
    if (clock.state === '現在' && !terrain.material.uniforms.amount.value) invalidate();
  }, 1000);
  window.addEventListener('resize', resize);
  resize();
}

start().catch(error => {
  console.error(error);
  document.querySelector('.loading').remove();
  document.querySelector('[role="alert"]').hidden = false;
});
