import * as THREE from '../vendor/three/three.module.js';

// One instanced quad per streak. The same prefix of the sequence stays in
// motion while the weather changes the number of visible drops.
export function createRain(scale, params) {
  const disabled = params.get('debug') === '1' && params.get('rain') === '0';
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([
    -1, -1, 0,  1, -1, 0,  1, 1, 0,  -1, 1, 0,
  ], 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  const uniforms = {
    rainSeconds: { value: 0 }, viewport: { value: new THREE.Vector2() },
    fogColor: { value: [0, 0, 0] },
  };
  const material = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, depthTest: false,
    vertexShader: `
      uniform float rainSeconds;
      uniform vec2 viewport;
      varying vec2 local;
      varying float strength;
      void main() {
        // A fixed integer sequence keeps adjacent instance IDs uncorrelated.
        uint seed = uint(gl_InstanceID) + 1u;
        uvec3 hash = seed * uvec3(1597334677u, 3812015801u, 2798796415u);
        hash = (hash ^ (hash >> 16u)) * 2246822519u;
        vec3 random = vec3(hash >> 8u) / 16777216.;
        float depth = random.z;
        float fall = rainSeconds * mix(.72, 1.64, depth);
        vec2 offset = vec2(.21 * viewport.y / viewport.x, -1.) * fall;
        vec2 center = fract(random.xy + offset) * 2.08 - 1.04;
        local = position.xy;
        float y = local.y * mix(6., 15., depth);
        vec2 pixels = vec2(local.x * (.7 + .55 * depth) - .21 * y, y);
        gl_Position = vec4(center + 2. * pixels / viewport, 0., 1.);
        strength = .18 + .22 * depth;
      }
    `,
    fragmentShader: `
      uniform vec3 fogColor;
      varying vec2 local;
      varying float strength;
      void main() {
        float fade = (1. - abs(local.x)) * (1. - abs(local.y) * .8);
        vec3 highlight = vec3(.84, .93, 1.) * (.13 + 1.28 * sqrt(fogColor.g));
        gl_FragColor = vec4(highlight, strength * fade);
      }
    `,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  function update(now, amount) {
    const count = disabled ? 0 : Math.floor(2400 * amount);
    geometry.instanceCount = scale < 1 ? Math.floor(count / 3) : count;
    mesh.visible = geometry.instanceCount > 0;
    uniforms.rainSeconds.value = now / 1000;
    return geometry.instanceCount;
  }
  return { mesh, update };
}
