import { smooth } from './weather.js';

// Values returned here are linear RGB. The weather pass never scales direct light twice.
export function weatherColors(altitude, azimuth, moonAltitude, fraction, weather) {
  const day = smooth((altitude + 14) / 26);
  const twilight = smooth((altitude + 12) / 11) * (1 - smooth((altitude - 1) / 13));
  const moon = smooth(moonAltitude / 12) * fraction * (1 - day);
  const warm = twilight * (.9 - .1 * Math.sin(azimuth * Math.PI / 180));
  const fogColor = [
    .006 + .011 * moon + .54 * day + .12 * warm,
    .008 + .016 * moon + .57 * day + .032 * warm,
    .013 + .023 * moon + .60 * day - .04 * warm,
  ].map(c => c * weather.brightness);
  return { fogColor, overhead: fogColor.map(c => c * (1.08 + .11 * day)) };
}

// Reuse the same uniforms in all passes, even when the astronomy snapshot is unchanged.
export function weatherUniforms() {
  return {
    fogDensity: { value: 0 }, overcast: { value: 0 }, brightness: { value: 1 },
    fogColor: { value: [0, 0, 0] }, overhead: { value: [0, 0, 0] },
  };
}

export function updateWeather(uniforms, weather, sun, moon) {
  uniforms.fogDensity.value = weather.density;
  uniforms.overcast.value = weather.overcast;
  uniforms.brightness.value = weather.brightness;
  if (weather.overcast > 0) {
    const palette = weatherColors(sun.altitude, sun.azimuth, moon.altitude, moon.fraction, weather);
    uniforms.fogColor.value = palette.fogColor;
    uniforms.overhead.value = palette.overhead;
  }
}

export const fogShader = `
  uniform float fogDensity, overcast;
  uniform vec3 fogColor, overhead;
  uniform sampler2D grain;

  // World-space variations in scattered light must meet across silhouettes.
  // Reuse the terrain noise texture, with a smooth filter at much larger scales.
  float mist(vec2 uv) {
    vec2 p = floor(uv) + smoothstep(0., 1., fract(uv));
    return textureLod(grain, (p + .5) / 256., 0.).r - .5;
  }
  vec3 fogLight(vec3 d) {
    vec2 uv = vec2(d.x + .73 * d.z, d.y) * vec2(3.4, 6.2);
    float wisps = mist(uv + 17.) + .45 * mist(uv * 2.1 - 9.) + .19 * mist(uv * 4.3);
    return mix(fogColor, overhead, smoothstep(0., .85, d.y)) * (1. + .08 * wisps);
  }
  vec3 applyFog(vec3 linearColor, float metres, vec3 d) {
    return mix(fogLight(d), linearColor, exp(-fogDensity * metres));
  }
`;
