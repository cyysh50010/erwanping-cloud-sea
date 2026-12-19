import { viewpoint } from './config.js';
import { layers } from './terrain.js';

// Count rendered frames in a time window, including any slow or missed frames.
export class FrameRate {
  times = [];
  start = null;

  record(now) {
    this.start ??= now;
    this.times.push(now);
    while (this.times[0] <= now - 30000) this.times.shift();
  }

  rate(window) {
    const now = this.times.at(-1);
    const elapsed = Math.min(window, now - this.start);
    if (!elapsed) return 0;
    let count = 0;
    for (let i = this.times.length - 1; i >= 0 && this.times[i] > now - elapsed; i--) count++;
    return count * 1000 / elapsed;
  }

  get current() { return this.rate(1000); }
  get average() { return this.rate(30000); }
}

export function createDebug(view, eye, radius, invalidate) {
  const panel = document.createElement('aside');
  panel.className = 'debug';
  panel.setAttribute('aria-label', '除錯面板');
  panel.innerHTML = `
    <header>二萬平觀景台 <span>電腦畫質</span></header>
    <div class="angles">
      <span>方位角<strong id="bearing"></strong></span>
      <span>仰角<strong id="pitch"></strong></span>
      <span>視野角<strong id="fov"></strong></span>
    </div>
    <dl>
      <dt>相機座標</dt><dd>${viewpoint.lat}° N　${viewpoint.lon}° E</dd>
      <dt>相機海拔</dt><dd>${eye.y.toFixed(2)} m</dd>
      <dt>地形半徑</dt><dd>${radius / 1000} km</dd>
      <dt>近／中／遠</dt><dd>${layers.map(layer => layer.step).join(' / ')} m</dd>
      <dt>目前畫格</dt><dd><b id="fps">—</b> fps</dd>
      <dt>30 秒平均</dt><dd><b id="average">—</b> fps</dd>
    </dl>
    <form>
      <label for="target">跳到方位角</label>
      <input id="target" type="number" required step="any" placeholder="0–360" inputmode="decimal">
      <button>跳轉</button>
    </form>`;
  const cross = document.createElement('div');
  cross.className = 'crosshair';
  cross.setAttribute('aria-hidden', 'true');
  document.body.append(panel, cross);
  const input = panel.querySelector('input');
  panel.querySelector('form').addEventListener('submit', event => {
    event.preventDefault();
    view.jump(input.valueAsNumber);
    invalidate();
  });

  const meter = new FrameRate();
  const fields = ['bearing', 'pitch', 'fov', 'fps', 'average'].map(id => panel.querySelector('#' + id));
  const [bearing, pitch, fov, current, average] = fields;
  let updated = -Infinity;
  function show(element, value) {
    if (element.textContent !== value) element.textContent = value;
  }
  return now => {
    meter.record(now);
    show(bearing, (Number(view.bearing.toFixed(1)) % 360).toFixed(1) + '°');
    show(pitch, view.pitch.toFixed(1) + '°');
    show(fov, view.fov.toFixed(1) + '°');
    if (now - updated >= 200) {
      show(current, meter.current.toFixed(1));
      show(average, meter.average.toFixed(1));
      updated = now;
    }
  };
}
