import * as THREE from '../vendor/three/three.module.js';
import { direction } from './controls.js';

export const solarDiameter = 0.53;

export function createSun(terrain) {
  const { sunDirection, sunlight } = terrain.material.uniforms;
  const material = new THREE.ShaderMaterial({
    uniforms: {
      sunDirection,
      // Chord length on the unit sphere, measured from the center to the limb.
      radius: { value: 2 * Math.sin(THREE.MathUtils.degToRad(solarDiameter) / 4) },
    },
    transparent: true,
    depthWrite: false,
    vertexShader: `
      varying vec3 ray;
      void main() {
        vec2 focal = vec2(projectionMatrix[0][0], projectionMatrix[1][1]);
        ray = vec3(position.xy / focal, -1.) * mat3(viewMatrix);
        // Far depth leaves all nearer terrain in front of the sky.
        gl_Position = vec4(position.xy, 1., 1.);
      }
    `,
    fragmentShader: `
      uniform vec3 sunDirection;
      uniform float radius;
      varying vec3 ray;
      void main() {
        float r = length(normalize(ray) - sunDirection) / radius;
        float edge = 0.5 * fwidth(r);
        if (r > 32.) discard;
        float disk = 1. - smoothstep(1. - edge, 1. + edge, r);
        float height = clamp(sunDirection.y / sin(radians(5.)), 0., 1.);
        float green = height * height;
        vec3 face = vec3(1., mix(0.065, 0.98, green), mix(0.01, 0.86, green * green));
        vec3 glow = mix(vec3(1., 0.52, 0.12), vec3(1., 0.95, 0.80), green);
        float halo = 0.48 * exp(-0.52 * r) + 0.27 * exp(-0.12 * r);
        gl_FragColor = vec4(mix(glow, face, disk), mix(halo, 1., disk));
        #include <colorspace_fragment>
      }
    `,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  mesh.frustumCulled = false;
  function update({ azimuth, altitude }) {
    sunDirection.value.copy(direction(azimuth, altitude));
    sunlight.value = THREE.MathUtils.smoothstep(altitude, -6, 0);
    mesh.visible = altitude >= -2;
  }
  return { mesh, update };
}
