import { viewpoint } from './config.js';

// Count rendered frames in a time window, including any slow or missed frames.
export class FrameRate {
  times = [];
  start = null;

  record(now) {
    this.start ??= now;
    this.times.push(now);
    while (now - this.times[0] >= 30000) this.times.shift();
  }

  rate(window) {
    const now = this.times.at(-1);
    const elapsed = Math.min(window, now - this.start);
    if (!elapsed) return 0;
    let count = 0;
    // Compare durations directly so a fractional start time cannot round
    // back into the window as an extra frame.
    for (let i = this.times.length - 1; i >= 0 && now - this.times[i] < elapsed; i--) count++;
    return count * 1000 / elapsed;
  }

  get current() { return this.rate(1000); }
  get average() { return this.rate(30000); }
}

export function debugStartsOpen(width, touchPoints) {
  return width >= 900 && !touchPoints;
}

export function createDebug(view, eye, radius, invalidate, quality) {
  const panel = document.createElement('details');
  panel.open = debugStartsOpen(window.innerWidth, navigator.maxTouchPoints);
  panel.className = 'debug';
  panel.setAttribute('aria-label', '除錯面板');
  panel.innerHTML = `
    <summary aria-label="除錯資訊">
      <span class="compact-title">資訊</span>
      <span class="panel-title">二萬平觀景台</span>
      <span class="panel-quality">${quality.name}</span>
    </summary>
    <div class="debug-body">
      <div class="angles">
        <span>方位角<strong id="bearing"></strong></span>
        <span>仰角<strong id="pitch"></strong></span>
        <span>視野角<strong id="fov"></strong></span>
      </div>
      <dl>
        <dt>相機座標</dt><dd>${viewpoint.lat}° N　${viewpoint.lon}° E</dd>
        <dt>相機海拔</dt><dd>${eye.y.toFixed(2)} m</dd>
        <dt>地形半徑</dt><dd>${radius / 1000} km</dd>
        <dt>近／中／遠</dt><dd>${quality.grid.map(layer => layer.step).join(' / ')} m</dd>
        <dt>目前畫格</dt><dd><b id="fps">—</b> fps</dd>
        <dt>30 秒平均</dt><dd><b id="average">—</b> fps</dd>
      </dl>
      <form>
        <label for="target">跳到方位角</label>
        <input id="target" type="number" required step="any" placeholder="0–360" inputmode="decimal">
        <button>跳轉</button>
      </form>
    </div>`;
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
