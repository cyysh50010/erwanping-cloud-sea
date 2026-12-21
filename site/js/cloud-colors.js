import { skySettings } from './sky-colors.js';
import { direction } from './controls.js';

function fade(value, start, end) {
  const t = Math.min(1, Math.max(0, (value - start) / (end - start)));
  return t * t * (3 - 2 * t);
}

// Display RGB, matching skySettings and the cloud volume buffer. The moon
// fraction is in [0, 1]. A horizontal vector stays continuous through north.
export function cloudSettings(altitude, azimuth, moonAltitude, fraction) {
  const { horizon, sunHorizon, airNear, airFar } = skySettings(altitude);
  const { x, z } = direction(azimuth);
  const twilight = fade(altitude, -18, -5);
  const day = fade(altitude, -7, 12);
  const palette = (night, dusk, noon) => night.map((c, i) =>
    (c + (dusk[i] - c) * twilight) * (1 - day) + noon[i] * day);

  return {
    heading: [x, z], horizon, sunHorizon, airNear, airFar,
    shade: palette([.026, .043, .084], [.19, .21, .35], [.48, .60, .75]),
    lit: palette([.061, .090, .144], [.47, .46, .60], [1.06, 1.035, .985]),
    warmth: fade(altitude, -14, -5) * (1 - fade(altitude, 2, 12)),
    moonGlow: fraction * fade(moonAltitude, 0, 9) * (1 - fade(altitude, -14, 0)),
  };
}
