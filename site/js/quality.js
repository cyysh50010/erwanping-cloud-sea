import { layers } from './terrain.js';

const high = { name: '電腦畫質', grid: layers, scale: 1, fps: Infinity, clouds: '體積雲',
               starLimit: 6.5, galaxy: 'milky-way.jpg' };
const low = {
  name: '省電畫質',
  grid: layers.map(({ radius, step }) => ({ radius, step: step * 2 })),
  scale: 0.75,
  fps: 30, clouds: '單層雲面',
  starLimit: 5, galaxy: 'milky-way-low.jpg',
};

export function selectQuality(override, width, touch) {
  if (override === 'high') return high;
  if (override === 'low') return low;
  return width < 900 || touch ? low : high;
}

export function frameLimit(params, quality) {
  return params.get('debug') === '1' && params.get('cap') === '0' ? Infinity : quality.fps;
}

export function frameGate(limit) {
  if (limit === Infinity) return () => true;
  const interval = 1000 / limit;
  const tolerance = 4; // Allow for coarse timestamps and small refresh jitter, in ms.
  let next = -Infinity;
  return now => {
    if (now + tolerance < next) return false;
    // Keep the original cadence. After a missed interval discard the backlog.
    next = (now + tolerance >= next + interval ? now : next) + interval;
    return true;
  };
}
