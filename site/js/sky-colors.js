// Interpolate sky and haze in display RGB. Ground lighting uses linear multipliers.
const rgb = hex => [hex >> 16, (hex >> 8) & 255, hex & 255].map(c => c / 255);
const stops = [
  {
    altitude: -18, zenith: 0x040817, upper: 0x0a142a, horizon: 0x283958,
    sunUpper: 0x0a142a, sunHorizon: 0x283958, glow: 0,
    airNear: 0x040919, airFar: 0x0c1424, ambient: [0.007, 0.010, 0.024],
    direct: [1.85, 0.40, 0.09], sunlight: 0,
  },
  {
    altitude: -12, zenith: 0x07112d, upper: 0x142b54, horizon: 0x414969,
    sunUpper: 0x233c68, sunHorizon: 0x99546a, glow: 0,
    airNear: 0x10162b, airFar: 0x282b48, ambient: [0.018, 0.026, 0.065],
    direct: [1.85, 0.40, 0.09], sunlight: 0,
  },
  {
    altitude: -6, zenith: 0x0c2050, upper: 0x324e88, horizon: 0x897fab,
    sunUpper: 0x5368a3, sunHorizon: 0xff713c, glow: 0.07,
    airNear: 0x242b4b, airFar: 0x635070, ambient: [0.050, 0.073, 0.16],
    direct: [1.85, 0.40, 0.09], sunlight: 0,
  },
  {
    altitude: 0, zenith: 0x163468, upper: 0x53699c, horizon: 0xb097bf,
    sunUpper: 0xae85a3, sunHorizon: 0xff9137, glow: 0.32,
    airNear: 0x473751, airFar: 0xd98265, ambient: [0.14, 0.12, 0.21],
    direct: [1.85, 0.40, 0.09], sunlight: 1,
  },
  {
    altitude: 6, zenith: 0x154d8b, upper: 0x709bd0, horizon: 0xc1c1df,
    sunUpper: 0x98b8d9, sunHorizon: 0xffd48e, glow: 0.60,
    airNear: 0x727589, airFar: 0xeac69c, ambient: [0.29, 0.28, 0.36],
    direct: [1.55, 0.93, 0.49], sunlight: 1,
  },
  {
    altitude: 14, zenith: 0x104c90, upper: 0x70ade0, horizon: 0xd7e6f5,
    sunUpper: 0x92c6ed, sunHorizon: 0xffeed5, glow: 0.74,
    airNear: 0x6d91a9, airFar: 0xc6d6df, ambient: [0.28, 0.37, 0.46],
    direct: [1.12, 1.02, 0.91], sunlight: 1,
  },
  {
    altitude: 45, zenith: 0x104687, upper: 0x69acdf, horizon: 0xdaeaf5,
    sunUpper: 0x91c2eb, sunHorizon: 0xf0f6fa, glow: 0.85,
    airNear: 0x6f93ab, airFar: 0xc4d6e2, ambient: [0.28, 0.37, 0.46],
    direct: [1.07, 1.05, 1.0], sunlight: 1,
  },
];

// Ease the first and last eighth of each interval. The maximum slope is
// 8/7, keeping even a full-range change over 6 degrees below 2% per 0.1°.
function ease(t) {
  if (t < 0.125) return 32 * t * t / 7;
  if (t > 0.875) return 1 - 32 * (1 - t) ** 2 / 7;
  return (8 * t - 0.5) / 7;
}

export function skySettings(altitude) {
  const a = Math.max(stops[0].altitude, Math.min(stops.at(-1).altitude, altitude));
  const i = stops.findIndex((s, index) => index > 0 && a <= s.altitude);
  const from = stops[i - 1], to = stops[i];
  const t = ease((a - from.altitude) / (to.altitude - from.altitude));
  const mix = (x, y) => x + t * (y - x);
  const blend = (x, y) => x.map((v, k) => mix(v, y[k]));
  const settings = {
    glow: mix(from.glow, to.glow), sunlight: mix(from.sunlight, to.sunlight),
    ambient: blend(from.ambient, to.ambient), direct: blend(from.direct, to.direct),
  };
  for (const key of ['zenith', 'upper', 'horizon', 'sunUpper', 'sunHorizon', 'airNear', 'airFar']) {
    settings[key] = blend(rgb(from[key]), rgb(to[key]));
  }
  return settings;
}
