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

// The short interval smooths pacing. The rolling window also enforces the
// ceiling when requestAnimationFrame timestamps are rounded or uneven.
export function frameGate(limit) {
  if (limit === Infinity) return () => true;
  const times = [];
  return now => {
    if (times.length && now - times.at(-1) < 1000 / limit - 0.05) return false;
    if (times.length === limit) {
      if (now - times[0] < 1000) return false;
      times.shift();
    }
    times.push(now);
    return true;
  };
}
