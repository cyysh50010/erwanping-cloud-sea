import { smooth } from './weather.js';

export const layers = ['wind', 'birds', 'insects', 'rain'];
export const crossfade = 2;
const gains = {
  clear: [.5, .6, .5, 0],
  fog: [.35, .4, .35, 0],
  rain: [.6, 0, 0, .7],
  storm: [.8, 0, 0, .9],
};

// The starting mix is captured on selection, even during a previous transition.
export function mixWeather(from, { name, progress }) {
  const target = gains[name];
  if (progress >= 1) return target;
  const t = smooth(progress);
  return from.map((v, i) => v + (target[i] - v) * t);
}

export function soundLevels(altitude, [wind, birds, insects, rain]) {
  const day = smooth((altitude + 6) / 6);
  return [wind, birds * day, insects * (1 - day), rain];
}

// Equal-power tail/head overlap. At the buffer wrap the tail starts at the
// very next sample. Beyond the overlap the head continues without a splice.
export function loopChannel(input, width) {
  const out = input.slice(0, input.length - width);
  for (let i = 0; i < width; i++) {
    const angle = i * Math.PI / (2 * (width - 1));
    out[i] = input[out.length + i] * Math.cos(angle) + input[i] * Math.sin(angle);
  }
  return out;
}

export function limitCurve() {
  return Float32Array.from({ length: 4097 }, (_, i) => {
    const x = i / 2048 - 1;
    if (Math.abs(x) <= .6) return x;
    return Math.sign(x) * (.6 + .27 * Math.tanh((Math.abs(x) - .6) / .27));
  });
}
