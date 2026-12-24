import { fogShader, cloudFogShader } from './weather-colors.js';

// The volume buffer stores display RGB and the effective cloud height in alpha.
// No terrain or sky colors enter this buffer, so bilinear upsampling cannot
// smear mountain silhouettes. The full-size terrain shader resolves contact.
export const volumeFragment = `
  uniform float overcast;
  uniform vec3 fogColor;
  precision highp sampler3D;
  uniform sampler3D lattice;
  uniform vec2 drift;
  uniform float seconds, earth, gap;
  uniform vec2 heading;
  uniform vec3 shade, lit, horizon, sunHorizon, airNear, airFar;
  uniform float warmth, moonGlow;
  varying vec3 ray;

  float noiseAt(vec3 p) {
    return textureLod(lattice, p / 128., 0.).r - .5;
  }

  // A rotated, warped field in metres. Time changes the shape as well as
  // advecting it. Keep the low frequencies even at the far horizon.
  float relief(vec3 p, float detail) {
    vec3 q = p * vec3(.0028, .0028, .005) + vec3(0., 0., seconds * .004);
    float roll = noiseAt(q);
    q.xy = mat2(.8, .6, -.6, .8) * q.xy;
    q = q * 2.67 + vec3(13.4, -6.5, 9.7) + roll * 1.45;
    float hills = noiseAt(q);
    q.xy = mat2(.6, -.8, .8, .6) * q.xy;
    q = q * 2.38 + hills * 1.25;
    float puff = noiseAt(q);
    q = q * 2.21 + vec3(puff, hills, roll);
    float fine = noiseAt(q) + .43 * noiseAt(q * 2.19);
    return clamp(48. * roll + 35. * hills + detail * (23. * puff + 11. * fine), -40., 40.);
  }

  void main() {
    vec3 d = normalize(ray);
    float k = -d.y;
    float facing = max(0., dot(d.xz, heading) / max(.001, length(d.xz)));
    float wide = facing * facing * facing;
    vec3 rim = mix(horizon, sunHorizon, wide);
    if (k < sqrt(2. * gap / earth)) {
      if (overcast > 0.) {
        vec3 linear = mix(sRGBTransferEOTF(vec4(rim, 1.)).rgb, fogColor, overcast);
        rim = sRGBTransferOETF(vec4(linear, 1.)).rgb;
      }
      gl_FragColor = vec4(rim, .5);
      return;
    }
    // Stable inverse of the curved ray height, including distant tangencies.
    float mean = 2. * gap / (k + sqrt(max(0., k*k - 2.*gap/earth)));
    float reliefScale = 1. - smoothstep(10000., 23500., mean);
    float detail = 1. - smoothstep(3000., 12500., mean);
    #ifdef SINGLE_LAYER
    // One curved sheet. Sample the moving field at the mean height and
    // use the sunward slope for shading, without marching through a volume.
    vec3 p = vec3(mean * d.xz - drift, 0.);
    float level = relief(p, detail) * reliefScale;
    float ahead = relief(p + vec3(heading * 40., 0.), detail) * reliefScale;
    float value = clamp(.72 + level / 78. + (level - ahead) / 62., 0., 1.);
    #else
    float opacity = 0., depth = 0., brightness = 0.;
    for (int i=0; i<20; i++) {
      float h = 38. - float(i) * 4.;
      float below = gap - h;
      float t = 2. * below / (k + sqrt(max(0., k*k - 2.*below/earth)));
      vec3 p = vec3(t * d.xz - drift, h);
      float surface = relief(p, detail) * reliefScale;
      float density = smoothstep(-5., 9., surface - h);
      if (density > .001) {
        // Probe the density toward the sun. Peaks receive the most direct light.
        float shadow = relief(p + vec3(heading * 40., 14.), detail) * reliefScale;
        float light = smoothstep(-17., 21., h + 10. - shadow);
        float weight = (1. - opacity) * (1. - exp(-density * 1.3));
        opacity += weight;
        brightness += weight * (.67 * light + .33 * clamp(.56 + h / 55., 0., 1.));
        depth += weight * h;
        if (opacity > .991) break;
      }
    }
    float level = depth / max(.01, opacity);
    float value = brightness / max(.01, opacity);
    #endif
    vec3 color = mix(shade, lit, value);
    // At low sun angles, a broad amber band surrounds a brighter path
    // directly beneath the sun. Moonlight also reaches the opposite sky.
    float path = warmth * (.24 * wide + .76 * pow(facing, 22.));
    vec3 amber = mix(vec3(.67, .25, .14), vec3(1.15, .85, .42), value);
    color = mix(color, amber, path);
    // Forward scattering brightens the low sun's path, tapering toward
    // the viewer as well as to either side of the solar azimuth.
    float scatter = warmth * pow(max(0., dot(d.xz, heading)), 22.);
    color += scatter * vec3(.26, .28, .17) * (.8 + .2 * value);
    color += moonGlow * vec3(.065, .113, .185) * (.5 + .9 * value);

    vec3 haze = mix(airNear, airFar, smoothstep(0., 19000., mean));
    haze = mix(haze, rim, smoothstep(6000., 23000., mean));
    color = mix(color, haze, 1. - exp(-mean * .000076));
    color = mix(color, rim, smoothstep(18000., 41000., mean));
    if (overcast > 0.) {
      // Shade the surface here. Both full-resolution passes then use its height for fog.
      vec3 linear = sRGBTransferEOTF(vec4(color, 1.)).rgb;
      vec3 diffuse = fogColor * (.80 + level * .006);
      linear = mix(linear, diffuse, overcast);
      color = sRGBTransferOETF(vec4(linear, 1.)).rgb;
    }
    gl_FragColor = vec4(color, .5 + level / 80.);
  }
`;

// Clip only the submerged part of a disk, leaving its exposed limb visible.
export const horizonFragment = `
  ${fogShader}
  ${cloudFogShader}
  uniform sampler2D sea;
  uniform vec2 screen;
  uniform float earth, gap, amount;
  varying vec3 ray;
  void main() {
    float dip = -normalize(ray).y - sqrt(2. * gap / earth);
    float width = max(fwidth(dip), .00001);
    if (dip < -width) discard;
    vec4 cloud = texture2D(sea, gl_FragCoord.xy / screen);
    gl_FragColor = sRGBTransferEOTF(vec4(cloud.rgb, smoothstep(-width, width, dip) * amount));
    if (fogDensity > 0.) gl_FragColor.rgb = foggedCloud(cloud, normalize(ray), gap, earth);
    #include <colorspace_fragment>
    if (overcast > 0.) gl_FragColor.rgb += displayDither(gl_FragCoord.xy);
  }
`;
