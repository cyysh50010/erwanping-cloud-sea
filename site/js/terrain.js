import * as THREE from '../vendor/three/three.module.js';

const step = 40;
const cells = 100;

// The same 40 m grid covers the entire disc. Blocks allow view-frustum culling.
export function createTerrain(field) {
  const { radius } = field.meta;
  const group = new THREE.Group();
  const material = groundMaterial(radius);
  const block = cells * step;
  const indices = [];
  for (let row = 0; row < cells; row++) {
    for (let col = 0; col < cells; col++) {
      const a = row * (cells + 1) + col;
      const b = a + cells + 1;
      indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const index = new THREE.Uint16BufferAttribute(indices, 1);
  for (let z = -radius; z < radius; z += block) {
    for (let x = -radius; x < radius; x += block) {
      const nearX = Math.max(0, x, -x - block);
      const nearZ = Math.max(0, z, -z - block);
      if (nearX ** 2 + nearZ ** 2 >= radius ** 2) continue;
      const geometry = makeBlock(x, z, field);
      geometry.setIndex(index);
      group.add(new THREE.Mesh(geometry, material));
    }
  }
  return group;
}

function makeBlock(startX, startZ, { height }) {
  const points = new Float32Array((cells + 1) ** 2 * 3);
  const normals = new Float32Array(points.length);
  // A half-step on either side gives identical normals on shared borders.
  const half = step / 2;
  let i = 0;
  for (let row = 0; row <= cells; row++) {
    for (let col = 0; col <= cells; col++) {
      const x = startX + col * step, z = startZ + row * step;
      points[i] = x;
      points[i + 1] = height(x, z);
      points[i + 2] = z;
      normals[i] = height(x - half, z) - height(x + half, z);
      normals[i + 1] = step;
      normals[i + 2] = height(x, z - half) - height(x, z + half);
      i += 3;
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(points, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  return geometry;
}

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

function groundMaterial(radius) {
  return new THREE.ShaderMaterial({
    uniforms: { radius: { value: radius }, grain: { value: grainTexture() } },
    vertexShader: `
      varying vec3 p;
      varying vec3 n;
      void main() {
        p = position;
        n = normalize(normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }
    `,
    fragmentShader: `
      uniform sampler2D grain;
      uniform float radius;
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
        float light = max(0., dot(up, normalize(vec3(-0.85, 0.58, 0.5))));
        vec3 tint = vec3(0.28, 0.37, 0.46) + light * vec3(1.14, 0.95, 0.62);
        gl_FragColor = vec4(base * tint * (0.43 + 1.14 * mottling + 0.35 * detail), 1.);
        #include <colorspace_fragment>
      }
    `,
  });
}
