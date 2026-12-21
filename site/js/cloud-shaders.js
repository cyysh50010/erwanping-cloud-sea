// The volume buffer stores display RGB and the effective cloud height in alpha.
// No terrain or sky colors enter this buffer, so bilinear upsampling cannot
// smear mountain silhouettes. The full-size terrain shader resolves contact.
export const volumeFragment = `
  precision highp sampler3D;
  uniform sampler3D lattice;
  uniform vec2 drift;
  uniform float seconds, earth, gap;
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
    float horizon = sqrt(2. * gap / earth);
    vec3 haze = vec3(.82, .89, .96);
    if (k < horizon) {
      gl_FragColor = vec4(haze, .5);
      return;
    }
    // Stable inverse of the curved ray height, including distant tangencies.
    float mean = 2. * gap / (k + sqrt(max(0., k*k - 2.*gap/earth)));
    float reliefScale = 1. - smoothstep(10000., 23500., mean);
    float detail = 1. - smoothstep(3000., 12500., mean);
    float opacity = 0., depth = 0., brightness = 0.;
    for (int i=0; i<20; i++) {
      float h = 38. - float(i) * 4.;
      float below = gap - h;
      float t = 2. * below / (k + sqrt(max(0., k*k - 2.*below/earth)));
      vec3 p = vec3(t * d.xz - drift, h);
      float surface = relief(p, detail) * reliefScale;
      float density = smoothstep(-5., 9., surface - h);
      if (density > .001) {
        // Short light probe toward a fixed afternoon key light. The deeper
        // samples contribute softer, cooler light than exposed peaks.
        float shadow = relief(p + vec3(-34., 22., 14.), detail) * reliefScale;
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
    vec3 color = mix(vec3(.48, .60, .75), vec3(1.06, 1.035, .985), value);
    color = mix(color, haze, 1. - exp(-mean * .000076));
    gl_FragColor = vec4(color, .5 + level / 80.);
  }
`;

// The disk and point materials stay in their original transparent pass.
export const horizonFragment = `
  uniform sampler2D sea;
  uniform vec2 screen;
  uniform float earth, gap;
  varying vec3 ray;
  void main() {
    float dip = -normalize(ray).y - sqrt(2. * gap / earth);
    float width = max(fwidth(dip), .00001);
    if (dip < -width) discard;
    vec3 color = texture2D(sea, gl_FragCoord.xy / screen).rgb;
    gl_FragColor = sRGBTransferEOTF(vec4(color, smoothstep(-width, width, dip)));
    #include <colorspace_fragment>
  }
`;
