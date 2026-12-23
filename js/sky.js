import * as THREE from '../vendor/three/three.module.js';
import { direction } from './controls.js';
import { skySettings } from './sky-colors.js';
import { fogShader } from './weather-colors.js';

export const solarDiameter = 0.53;

export const vertexShader = `
  varying vec3 ray;
  void main() {
    vec2 focal = vec2(projectionMatrix[0][0], projectionMatrix[1][1]);
    ray = vec3(position.xy / focal, -1.) * mat3(viewMatrix);
    // Far depth leaves all nearer terrain in front of the sky.
    gl_Position = vec4(position.xy, 1., 1.);
  }
`;

export function createSun(terrain) {
  const ground = terrain.material.uniforms;
  const { sunDirection } = ground;
  const geometry = new THREE.PlaneGeometry(2, 2);
  const colors = {
    flash: ground.flash,
    overcast: ground.overcast, fogColor: ground.fogColor, overhead: ground.overhead,
    fogDensity: ground.fogDensity, grain: ground.grain,
    sunDirection, glow: { value: 0 },
    band: { value: null }, galaxyStrength: { value: 0 }, showGalaxy: { value: true },
    toGalactic: { value: new THREE.Matrix3() },
    zenith: { value: new THREE.Vector3() }, upper: { value: new THREE.Vector3() },
    horizon: { value: new THREE.Vector3() }, sunUpper: { value: new THREE.Vector3() },
    sunHorizon: { value: new THREE.Vector3() },
  };
  const sky = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
    uniforms: colors,
    depthWrite: false,
    vertexShader,
    fragmentShader: `
      uniform vec3 zenith, upper, horizon, sunUpper, sunHorizon, sunDirection;
      uniform float glow;
      ${fogShader}
      uniform sampler2D band;
      uniform mat3 toGalactic;
      uniform float galaxyStrength;
      uniform bool showGalaxy;
      varying vec3 ray;
      void main() {
        vec3 d = normalize(ray);
        float h = max(0., d.y);
        float facing = max(0., dot(d.xz, sunDirection.xz));
        float towardSun = facing * facing * facing;
        vec3 rim = mix(horizon, sunHorizon, towardSun);
        vec3 middle = mix(upper, sunUpper, towardSun);
        vec3 color = mix(middle, zenith, smoothstep(0.02, 0.94, h));
        color = mix(color, rim, exp(-7.5 * h));
        float glare = glow * exp(-7.0 * length(d - sunDirection));
        color = mix(color, vec3(1., 0.96, 0.84), glare);
        if (overcast < 1. && showGalaxy && galaxyStrength > 0. && d.y > -.035) {
          vec3 g = toGalactic * d;
          vec2 uv = vec2(.5 - atan(g.y, g.x) / 6.283185,
                         .5 - asin(clamp(g.z, -1., 1.)) / 3.141593);
          // Longitude wraps at the anticentre. A whole-turn derivative there
          // would select the blurriest mip level and draw a line across the band.
          vec2 dx = dFdx(uv), dy = dFdy(uv);
          dx.x -= round(dx.x);
          dy.x -= round(dy.x);
          vec3 haze = max(vec3(0.), textureGrad(band, uv, dx, dy).rgb - .052);
          color += haze * vec3(.62, .66, .78) * galaxyStrength * smoothstep(-.035, .16, d.y);
        }
        // Stable, sub-pixel intensity variation avoids bands in dark gradients.
        float noise = fract(52.982 * fract(dot(gl_FragCoord.xy, vec2(0.06711, 0.00584))));
        if (overcast == 0.) color += (noise - 0.5) / 255.;
        gl_FragColor = sRGBTransferEOTF(vec4(color, 1.));
        if (overcast > 0.) {
          // Along the horizon sky rays also travel through the valley fog.
          float path = 20000. * (1. - smoothstep(0., .35, h));
          float transmission = (1. - overcast) * exp(-fogDensity * path);
          gl_FragColor.rgb = mix(fogLight(d), gl_FragColor.rgb, transmission);
        }
        #include <colorspace_fragment>
        if (overcast > 0.) gl_FragColor.rgb += displayDither(gl_FragCoord.xy);
      }
    `,
  }));
  sky.frustumCulled = false;
  sky.renderOrder = 1;
  const material = new THREE.ShaderMaterial({
    uniforms: {
      sunDirection, overcast: ground.overcast,
      // Chord length on the unit sphere, measured from the center to the limb.
      radius: { value: 2 * Math.sin(THREE.MathUtils.degToRad(solarDiameter) / 4) },
    },
    transparent: true,
    depthWrite: false,
    vertexShader,
    fragmentShader: `
      uniform vec3 sunDirection;
      uniform float radius;
      uniform float overcast;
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
        halo *= smoothstep(sin(radians(-2.)), 0., sunDirection.y);
        gl_FragColor = vec4(mix(glow, face, disk), mix(halo, 1., disk));
        gl_FragColor.a *= 1. - overcast;
        #include <colorspace_fragment>
      }
    `,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  function update({ azimuth, altitude }) {
    sunDirection.value.copy(direction(azimuth, altitude));
    for (const [key, value] of Object.entries(skySettings(altitude))) {
      const uniform = colors[key] ?? ground[key];
      if (Array.isArray(value)) uniform.value.fromArray(value);
      else uniform.value = value;
    }
    mesh.visible = altitude >= -2;
  }
  return { sky, mesh, update };
}
