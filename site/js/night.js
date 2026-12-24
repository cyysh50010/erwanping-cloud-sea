import * as THREE from '../vendor/three/three.module.js';
import { direction } from './controls.js';
import { equatorialToGalactic } from './ephemeris.js';
import { vertexShader } from './sky.js';

const radians = Math.PI / 180;
const cutoff = Math.sin(-2 * radians);
const fade = THREE.MathUtils.smoothstep;
const targets = { sirius: 32349, polaris: 11767, rigel: 24436, betelgeuse: 27989, procyon: 37279 };

export function readStars(bytes, limit) {
  // HYG v4.2, brightest first. Each little-endian record has six float32 values:
  // J2000 unit vector, apparent magnitude, B−V colour index and Hipparcos ID.
  const values = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 4);
  const stars = [];
  for (let i = 0; i < values.length; i += 6) {
    const mag = values[i + 3];
    if (mag > limit) break;
    stars.push({ x: values[i], y: values[i + 1], z: values[i + 2], mag,
                 ci: values[i + 4], hip: values[i + 5] });
  }
  return stars;
}

export function starPosition(star, rotation) {
  const d = new THREE.Vector3().copy(star).applyMatrix3(new THREE.Matrix3().fromArray(rotation));
  return {
    azimuth: (Math.atan2(d.x, -d.z) / radians + 360) % 360,
    altitude: Math.atan2(d.y, Math.hypot(d.x, d.z)) / radians,
  };
}

export function nightLight(altitude, moon) {
  const above = fade(moon.altitude, 0, 4);
  const wash = above * fade(moon.fraction, 0.5, 0.62);
  return {
    galaxy: fade(-altitude, 12, 18) * (1 - 0.9 * wash),
    light: above * 0.085 * moon.fraction ** 2,
    wash,
  };
}

export function starOpacity(mag, altitude, wash, planet = false) {
  const start = planet && mag <= -3 ? 0 : 4 + Math.max(0, mag) * 1.6;
  return fade(-altitude, start, start + 3.6) * (mag > 4 ? 1 - wash : 1);
}

// A single point cloud for the catalogue and five planets. Only update the
// buffers on a change of simulated time, never on a camera-only movement.
function pointCloud(capacity, scale, overcast) {
  const geometry = new THREE.BufferGeometry();
  const position = new THREE.BufferAttribute(new Float32Array(capacity * 3), 3);
  const appearance = new THREE.BufferAttribute(new Float32Array(capacity * 3), 3);
  geometry.setAttribute('position', position);
  geometry.setAttribute('appearance', appearance);
  const points = new THREE.Points(geometry, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { scale: { value: scale }, photoScale: { value: 1 }, overcast },
    vertexShader: `
      attribute vec3 appearance;
      uniform float scale, photoScale;
      varying vec3 tint;
      varying float strength, diameter;
      void main() {
        vec3 d = mat3(viewMatrix) * position;
        vec4 clip = projectionMatrix * vec4(d, 1.);
        gl_Position = vec4(clip.xy, clip.w, clip.w);
        float bright = clamp((6.5 - appearance.x) / 8., 0., 1.2);
        float zoom = sqrt(projectionMatrix[1][1] / 1.732);
        diameter = max(2., (2.2 + 8. * bright * bright) * scale * zoom);
        gl_PointSize = diameter * photoScale;
        float warmth = smoothstep(-0.25, 1.7, appearance.y);
        tint = mix(vec3(.80, .89, 1.), vec3(1., .71, .47), warmth);
        strength = (.17 + .41 * bright + .49 * pow(bright, 4.)) * appearance.z;
      }
    `,
    fragmentShader: `
      uniform float overcast;
      varying vec3 tint;
      varying float strength, diameter;
      void main() {
        float r = length(gl_PointCoord - .5) * diameter;
        float core = max(.70, diameter * .112);
        float light = exp(-pow(max(0., r - .38) / core, 2.));
        light += .16 * exp(-16. * r * r / (diameter * diameter));
        gl_FragColor = vec4(tint * strength * light, 1. - overcast);
      }
    `,
  }));
  points.frustumCulled = false;
  return { points, position, appearance };
}

function lunarDisk(terrain, texture) {
  const { sunDirection, moonDirection } = terrain.material.uniforms;
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: {
      sunDirection, moonDirection, surface: { value: texture }, overcast: terrain.material.uniforms.overcast,
      fraction: { value: 0 }, north: { value: new THREE.Vector3() },
    },
    vertexShader,
    fragmentShader: `
      varying vec3 ray;
      uniform sampler2D surface;
      uniform vec3 sunDirection, moonDirection, north;
      uniform float fraction, overcast;
      void main() {
        vec3 delta = (normalize(ray) - moonDirection) / sin(radians(.26));
        float r = length(delta);
        float edge = .5 * fwidth(r);
        if (r > 13.) discard;
        vec3 right = normalize(cross(moonDirection, north));
        vec3 up = cross(right, moonDirection);
        vec2 xy = vec2(dot(delta, right), dot(delta, up));
        float z = sqrt(max(0., 1. - dot(xy, xy)));
        vec2 toward = vec2(dot(sunDirection, right), dot(sunDirection, up));
        toward /= max(.00001, length(toward));
        float phase = 2. * fraction - 1.;
        float cosine = dot(xy, toward) * sqrt(max(0., 1. - phase * phase)) + z * phase;
        float lit = smoothstep(-edge, edge, cosine);
        vec2 uv = vec2(.5 + atan(xy.x, max(.00001, z)) / 6.283185,
                       .5 - asin(clamp(xy.y, -1., 1.)) / 3.141593);
        vec3 albedo = texture2D(surface, uv).rgb;
        vec3 face = clamp(.47 + albedo * .88, .5, 1.) * (.78 + .22 * max(0., cosine));
        float day = smoothstep(-.12, .08, sunDirection.y);
        float disk = 1. - smoothstep(1. - edge, 1. + edge, r);
        float halo = fraction * (.32 * exp(-1.4 * r) + .1 * exp(-.3 * r))
                     * (1. - smoothstep(9., 13., r));
        float opacity = mix(halo, mix(.012, 1., lit), disk) * (1. - .52 * day);
        gl_FragColor = vec4(mix(vec3(.73, .82, 1.), face * lit, disk), opacity * (1. - overcast));
      }
    `,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  return mesh;
}

export function createNight(terrain, sky, bytes, galaxy, moonMap, quality) {
  const stars = readStars(bytes, quality.starLimit);
  const named = Object.entries(targets).map(([name, hip]) => [name, stars.find(s => s.hip === hip)]);
  const { points, position, appearance } = pointCloud(stars.length + 5, quality.scale, sky.material.uniforms.overcast);
  const disk = lunarDisk(terrain, moonMap);
  const moonUniforms = disk.material.uniforms;
  const { moonDirection, moonlight } = terrain.material.uniforms;
  const { band, galaxyStrength, toGalactic } = sky.material.uniforms;
  galaxy.wrapS = THREE.RepeatWrapping;
  band.value = galaxy;
  const rotation = new THREE.Matrix3();
  const d = new THREE.Vector3();

  function update(sun, state) {
    const { moon, planets } = state;
    const { galaxy, light, wash } = nightLight(sun.altitude, moon);
    rotation.fromArray(state.rotation);
    moonDirection.value.copy(direction(moon.azimuth, moon.altitude));
    moonlight.value = light;
    disk.visible = moon.altitude >= -2;
    moonUniforms.fraction.value = moon.fraction;
    moonUniforms.north.value.set(0, 0, 1).applyMatrix3(rotation);
    toGalactic.value.fromArray(equatorialToGalactic).multiply(rotation.clone().transpose());
    galaxyStrength.value = galaxy;

    let count = 0, visible = 0;
    function put(mag, ci, opacity) {
      if (d.y < cutoff || opacity <= 0) return;
      if (disk.visible && d.dot(moonDirection.value) > Math.cos(.26 * radians)) return;
      position.setXYZ(count, d.x, d.y, d.z);
      appearance.setXYZ(count++, mag, ci, opacity);
    }
    for (const s of stars) {
      const opacity = starOpacity(s.mag, sun.altitude, wash);
      if (!opacity) continue;
      d.copy(s).applyMatrix3(rotation);
      if (d.y > 0) visible++;
      put(s.mag, s.ci, opacity);
    }
    for (const p of Object.values(planets)) {
      d.copy(direction(p.azimuth, p.altitude));
      put(p.mag, .48, starOpacity(p.mag, sun.altitude, wash, true));
    }
    position.needsUpdate = appearance.needsUpdate = true;
    points.geometry.setDrawRange(0, count);
    const bodies = { sun, moon, jupiter: planets.Jupiter };
    for (const [name, star] of named) bodies[name] = starPosition(star, state.rotation);
    return { ...state, visible, bodies };
  }
  return { points, disk, update };
}
