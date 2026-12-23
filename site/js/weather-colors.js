import { smooth } from './weather.js';

// Values returned here are linear RGB. The weather pass never scales direct light twice.
export function weatherColors(altitude, azimuth, moonAltitude, fraction, weather) {
  const day = smooth((altitude + 14) / 26);
  const twilight = smooth((altitude + 12) / 11) * (1 - smooth((altitude - 1) / 13));
  const moon = smooth(moonAltitude / 12) * fraction * (1 - day);
  const warm = twilight * (.9 - .1 * Math.sin(azimuth * Math.PI / 180));
  const original = [
    .006 + .011 * moon + .54 * day + .12 * warm,
    .008 + .016 * moon + .57 * day + .032 * warm,
    .013 + .023 * moon + .60 * day - .04 * warm,
  ].map(c => c * weather.brightness);
  // Only the westward twilight in dense fog needs a softer tint. Keep its luminance.
  const west = smooth(-Math.sin(azimuth * Math.PI / 180));
  const grey = .2126 * original[0] + .7152 * original[1] + .0722 * original[2];
  const amount = .52 * twilight * west * smooth((weather.density - .000652) / (.01304 - .000652));
  const fogColor = original.map(c => c + (grey - c) * amount);
  return { fogColor, overhead: fogColor.map(c => c * (1.08 + .11 * day)) };
}

// Reuse the same uniforms in all passes, even when the astronomy snapshot is unchanged.
export function weatherUniforms() {
  return {
    fogDensity: { value: 0 }, overcast: { value: 0 }, brightness: { value: 1 },
    fogColor: { value: [0, 0, 0] }, overhead: { value: [0, 0, 0] },
    flash: { value: [0, 0, 0] },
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
  uniform vec3 flash;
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
    vec3 haze = mix(fogColor, overhead, smoothstep(0., .85, d.y)) * (1. + .08 * wisps);
    if (flash.z > 0.) {
      float facing = max(0., dot(d.xz, flash.xy));
      float light = flash.z * (.024 + .17 * facing * facing * facing);
      haze += vec3(.86, .93, 1.) * light;
    }
    return haze;
  }
  vec3 applyFog(vec3 linearColor, float metres, vec3 d) {
    return mix(fogLight(d), linearColor, exp(-fogDensity * metres));
  }

  // Same screen-space seed for land, low sky and sea. Less than half a code
  // value either way, after the final conversion to display RGB.
  float displayDither(vec2 pixel) {
    float noise = fract(52.982 * fract(dot(pixel, vec2(.06711, .00584))));
    return (noise - .5) * (.98 / 255.);
  }
`;

// Fog is resolved at full resolution, so the 8-bit sea texture does not
// quantize the smooth gradient before the final dither. Its alpha stays height.
export const cloudFogShader = `
  vec3 foggedCloud(vec4 cloud, vec3 d, float gap, float radius) {
    vec3 linear = sRGBTransferEOTF(cloud).rgb;
    float k = -d.y;
    float drop = gap - (cloud.a - .5) * 80.;
    float t = k < sqrt(2. * gap / radius) ? sqrt(2. * gap * radius)
        : 2. * drop / (k + sqrt(max(0., k*k - 2.*drop/radius)));
    return applyFog(linear, t, d);
  }
`;
