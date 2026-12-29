import * as THREE from '../vendor/three/three.module.js';
import { bed, sample, createRail, gravel, verge } from './rail.js';
import { earthRadius } from './config.js';
import { fogShader, cloudFogShader, weatherUniforms } from './weather-colors.js';

export const layers = [
  { radius: 4000, step: 40 },
  { radius: 15000, step: 120 },
  { radius: 20000, step: 480 },
];

export function createTerrain({ meta, height }, grid = layers, deck = null, trees = false) {
  const radius = Math.min(meta.radius, grid.at(-1).radius);
  const positions = [], normals = [], indices = [];
  const vertices = new Map();
  const key = (x, z) => (x + radius) * (radius * 2 + 1) + z + radius;
  const step0 = grid[0].step, floor = height(0,0);
  const road=(x,z)=>sample(x,z,4,(u,v)=>bed(u,v,sample(u,v,step0,height),floor));

  // Share positions and normals across cells of every size.
  function vertex(x, z) {
    const id = key(x, z);
    if (vertices.has(id)) return vertices.get(id);
    const index = positions.length / 3;
    vertices.set(id, index);
    const near = deck && Math.abs(x)<=step0 && z>=-80 && z<=step0;
    const read = f => near ? sample(x,z,step0,f) : f(x,z);
    const y = read(height);
    const lip=near && x>=-16 && x<=0 && z>=-8 && z<=12;
    positions.push(x, lip ? verge(x,z,road(x,z),y,floor) : near ? bed(x,z,y,floor) : y, z);
    normals.push(read((x,z)=>height(x-20,z)-height(x+20,z)),40,
                 read((x,z)=>height(x,z-20)-height(x,z+20)));
    return index;
  }

  // Split any cell touching a finer band, including cells crossing 4 or 15 km.
  const cells = [];
  function visit(x, z, level) {
    const fine=level===-1;
    const step=grid[level]?.step ?? (fine?4:1);
    const nearest = Math.hypot(Math.max(0, x, -x - step), Math.max(0, z, -z - step));
    if (nearest >= radius) return;
    // Include the adjacent coarse cells to share the new boundary vertices.
    const local = deck && level===0 && nearest<=Math.hypot(80,step);
    const inner = local ? {step:4} : fine ? {step:1} : grid[level-1];
    if (fine ? x>=-16 && x<0 && z>=-8 && z<12 :
        local ? x>=-step && x<step && z>=-80 && z<step : nearest<inner?.radius) {
      for (let dz = 0; dz < step; dz += inner.step) {
        for (let dx = 0; dx < step; dx += inner.step) visit(x + dx, z + dz, level - 1);
      }
      return;
    }
    const x0 = Math.max(-radius, x), x1 = Math.min(radius, x + step);
    const z0 = Math.max(-radius, z), z1 = Math.min(radius, z + step);
    cells.push({
      corners: [vertex(x0, z0), vertex(x0, z1), vertex(x1, z1), vertex(x1, z0)],
      divisions: inner ? step / inner.step : 1,
    });
  }
  const outer = grid.at(-1).step;
  const extent = Math.ceil(radius / outer) * outer;
  for (let z = -extent; z < extent; z += outer) {
    for (let x = -extent; x < extent; x += outer) visit(x, z, grid.length - 1);
  }

  // Where a coarse edge meets a finer one, include every existing edge vertex
  // in a triangle fan. Regular cells retain the original two triangles.
  for (const { corners, divisions } of cells) {
    const [a, b, c, d] = corners;
    const border = [];
    for (let side = 0; side < 4; side++) {
      const u = corners[side], v = corners[(side + 1) % 4];
      border.push(u);
      for (let i = 1; i < divisions; i++) {
        const x = positions[u * 3] + (positions[v * 3] - positions[u * 3]) * i / divisions;
        const z = positions[u * 3 + 2] + (positions[v * 3 + 2] - positions[u * 3 + 2]) * i / divisions;
        const mid = vertices.get(key(x, z));
        if (mid !== undefined) border.push(mid);
      }
    }
    if (border.length === 4) {
      indices.push(a, b, d, d, b, c);
    } else if (divisions>4 || positions[c*3]-positions[a*3]===4) {
      // Preserve the original diagonal across the four sides of the patch.
      const pivot = border.indexOf(c)>2 ? d : b;
      for (let i=0; i<border.length; i++) {
        const u=border[i], v=border[(i+1)%border.length];
        if (u!==pivot && v!==pivot) indices.push(pivot,u,v);
      }
    } else {
      const center = vertex((positions[a * 3] + positions[c * 3]) / 2,
                            (positions[a * 3 + 2] + positions[c * 3 + 2]) / 2);
      for (let i = 0; i < border.length; i++) {
        indices.push(center, border[i], border[(i + 1) % border.length]);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setIndex(indices);
  const terrain = new THREE.Mesh(geometry, groundMaterial(radius,deck,trees));
  if (deck) terrain.add(createRail(deck,road,terrain.material.uniforms,lighting));
  return terrain;
}

export const lighting = `float light = sunlight * max(0., dot(up, sunDirection));
        vec3 tint = ambient + light * direct;
        tint += vec3(0.42, 0.63, 1.0) * moonlight * max(0., dot(up, moonDirection));
        if (overcast > 0.) tint = ambient * brightness + (tint - ambient) * (1. - overcast);`;

// A repeatable, mipmapped grain keeps the nearest ground from looking flat.
function grainTexture() {
  const size = 256;
  const pixels = new Uint8Array(size * size);
  let seed = 187;
  for (let i = 0; i < pixels.length; i++) {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    pixels[i] = seed >>> 24;
  }
  const texture = new THREE.DataTexture(pixels, size, size, THREE.RedFormat);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

function groundMaterial(radius,deck,trees) {
  return new THREE.ShaderMaterial({
    uniforms: {
      ...weatherUniforms(),
      radius: { value: radius }, grain: { value: grainTexture() },
      amount: { value: 0 }, earth: { value: earthRadius }, cloudTop: { value: 0 },
      screen: { value: new THREE.Vector2() }, sea: { value: null },
      sunDirection: { value: new THREE.Vector3() }, sunlight: { value: 0 },
      moonDirection: { value: new THREE.Vector3() }, moonlight: { value: 0 },
      ambient: { value: new THREE.Vector3() }, direct: { value: new THREE.Vector3() },
      airNear: { value: new THREE.Vector3() }, airFar: { value: new THREE.Vector3() },
    },
    vertexShader: `
      uniform float earth;
      varying vec3 p;
      varying vec3 n;
      void main() {
        p = position;
        n = normalize(normal);
        vec3 projected = position;
        projected.y -= dot(p.xz, p.xz) / (2. * earth);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(projected, 1.);
      }
    `,
    fragmentShader: `
      ${fogShader}
      ${cloudFogShader}
      uniform float earth, brightness;
      uniform float cloudTop, amount;
      uniform sampler2D sea;
      uniform vec2 screen;
      uniform float radius;
      uniform vec3 sunDirection;
      uniform vec3 moonDirection;
      uniform float moonlight;
      uniform vec3 ambient, direct, airNear, airFar;
      uniform float sunlight;
      varying vec3 p;
      varying vec3 n;

      void main() {
        if (dot(p.xz, p.xz) > radius * radius) discard;
        vec3 up = normalize(n);
        vec2 uv = p.xz + p.y * vec2(0.2, 0.45);
        float mottling = texture2D(grain, uv / 1900.).r * 0.42
                       + texture2D(grain, uv / 310.).r * 0.35
                       + texture2D(grain, uv / 39.).r * 0.23;
        float detail = texture2D(grain, uv / 7.).r - 0.5;
        float pine = smoothstep(900., 2700., p.y + (mottling - 0.5) * 1600.);
        vec3 forest = mix(vec3(0.105, 0.255, 0.135), vec3(0.026, 0.115, 0.099), pine);
        float rock = smoothstep(0.21, 0.48, 1. - up.y + 0.15 * (mottling - 0.5));
        vec3 base = mix(forest, vec3(0.27, 0.27, 0.245), rock);
        ${trees ? 'base=mix(base,vec3(.05,.08,.034),(1.-rock)*(1.-smoothstep(700.,1500.,length(p.xz))));' : ''}
        ${deck ? gravel(trees) : ''}
        ${lighting}
        vec3 ground = base * tint * (0.43 + 1.14 * mottling + 0.35 * detail);
        float distanceKm = length(p.xz) * 0.001;
        float transmission = exp(-0.125 * distanceKm);
        vec3 haze = mix(airNear, airFar, smoothstep(0.0, 19.0, distanceKm));
        vec3 air = sRGBTransferEOTF(vec4(haze, 1.)).rgb;
        gl_FragColor = vec4(mix(air, ground, transmission), 1.);
        ${atmosphere}
      }
    `,
  });
}

// Fog and cloud cover must agree at every silhouette.
export const atmosphere=`vec3 ray;
        if (fogDensity > 0.) {
          vec3 projected = p;
          projected.y -= dot(p.xz, p.xz) / (2. * earth);
          vec3 delta = projected - cameraPosition;
          ray = normalize(delta);
          gl_FragColor.rgb = applyFog(gl_FragColor.rgb, length(delta), ray);
        }
        if (amount > 0. && p.y < cloudTop + 40.) {
          // At the actual terrain fragment, p.y is still geodetic height.
          // Compare the integrated front of the cloud to this full-res depth.
          vec4 cloud = texture2D(sea, gl_FragCoord.xy / screen);
          float delta = cloudTop + 80. * (cloud.a - .5) - p.y;
          float cover = smoothstep(-5., 14., delta);
          vec3 seaColor = fogDensity > 0. ? foggedCloud(cloud, ray, cameraPosition.y - cloudTop, earth)
                                        : sRGBTransferEOTF(cloud).rgb;
          gl_FragColor.rgb = mix(gl_FragColor.rgb, seaColor, cover * amount);
        }
        #include <colorspace_fragment>
        if (overcast > 0.) gl_FragColor.rgb += displayDither(gl_FragCoord.xy);`;
