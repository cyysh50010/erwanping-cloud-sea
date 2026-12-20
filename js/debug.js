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

export function createDebug(view, eye, radius, invalidate, quality, clock, showGalaxy) {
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
      <dl class="solar">
        <dt>模擬時間</dt><dd><time id="sim-time"></time> <b id="state"></b></dd>
        <dt>天空階段</dt><dd id="sky-stage"></dd>
        <dt>太陽方位角</dt><dd id="sun-az"></dd>
        <dt>太陽仰角</dt><dd id="sun-alt"></dd>
        <dt>日出／日落</dt><dd><span id="sunrise"></span> ／ <span id="sunset"></span></dd>
        <dt>月亮方位角</dt><dd id="moon-az"></dd>
        <dt>月亮仰角</dt><dd id="moon-alt"></dd>
        <dt>照亮比例</dt><dd id="moon-phase"></dd>
        <dt>月出／月落</dt><dd id="moon-events"></dd>
        <dt>星星數量</dt><dd id="star-count"></dd>
      </dl>
      <div class="body-jump"><span>銀河</span>
        <button id="galaxy" aria-label="銀河" aria-pressed="true">開</button>
      </div>
      <label class="body-jump">跳到天體
        <select id="body-target">
          <option value="">選擇天體</option>
          <option value="sun">太陽</option>
          <option value="moon">月亮</option>
          <option value="jupiter">木星</option>
          <option value="sirius">天狼星</option>
          <option value="polaris">北極星</option>
          <option value="rigel">參宿七</option>
          <option value="betelgeuse">參宿四</option>
          <option value="procyon">南河三</option>
        </select>
      </label>
      <output id="body-position" aria-live="polite"></output>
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
  const target = panel.querySelector('#body-target');
  const galaxy = panel.querySelector('#galaxy');
  galaxy.addEventListener('click', () => {
    showGalaxy.value = !showGalaxy.value;
    galaxy.setAttribute('aria-pressed', String(showGalaxy.value));
    galaxy.textContent = showGalaxy.value ? '開' : '關';
    invalidate();
  });
  const readout = panel.querySelector('#body-position');
  let displayedSun, displayedNight, selected, label;
  // Keep successive keyboard arrows on the chosen option. A new pointer
  // selection can jump to the same target again after a camera drag.
  target.addEventListener('pointerdown', () => { target.value = ''; });
  target.addEventListener('blur', () => { target.value = ''; });
  function showTarget() {
    const body = displayedNight.bodies[selected];
    show(readout, label + '　方位 ' + body.azimuth.toFixed(2) + '°　仰角 ' + body.altitude.toFixed(2) + '°');
    return body;
  }
  target.addEventListener('change', () => {
    if (!target.value || !displayedNight) return;
    selected = target.value;
    label = target.selectedOptions[0].textContent;
    const body = showTarget();
    view.jump(body.azimuth, body.altitude);
    invalidate();
  });

  const meter = new FrameRate();
  const fields = ['bearing', 'pitch', 'fov', 'fps', 'average'].map(id => panel.querySelector('#' + id));
  const [bearing, pitch, fov, current, average] = fields;
  const [time, state, stage, sunAz, sunAlt, sunrise, sunset] =
    ['sim-time', 'state', 'sky-stage', 'sun-az', 'sun-alt', 'sunrise', 'sunset']
      .map(id => panel.querySelector('#' + id));
  let updated = -Infinity;
  function show(element, value) {
    if (element.textContent !== value) element.textContent = value;
  }
  const [moonAz, moonAlt, phase, moonEvents, starCount] =
    ['moon-az', 'moon-alt', 'moon-phase', 'moon-events', 'star-count']
      .map(id => panel.querySelector('#' + id));
  return (now, sun, night) => {
    meter.record(now);
    show(bearing, (Number(view.bearing.toFixed(2)) % 360).toFixed(2) + '°');
    show(pitch, view.pitch.toFixed(2) + '°');
    show(fov, view.fov.toFixed(1) + '°');
    if (displayedSun !== sun) {
      displayedSun = sun;
      show(time, sun.time);
      show(state, clock.state);
      show(stage, sun.stage);
      show(sunAz, sun.azimuth.toFixed(2) + '°');
      show(sunAlt, sun.altitude.toFixed(2) + '°');
      show(sunrise, sun.sunrise);
      show(sunset, sun.sunset);
      displayedNight = night;
      show(moonAz, night.moon.azimuth.toFixed(2) + '°');
      show(moonAlt, night.moon.altitude.toFixed(2) + '°');
      show(phase, (night.moon.fraction * 100).toFixed(1) + '%');
      show(moonEvents, night.moonrise + ' ／ ' + night.moonset);
      show(starCount, String(night.visible));
      if (selected) showTarget();
    }
    if (now - updated >= 200) {
      show(current, meter.current.toFixed(1));
      show(average, meter.average.toFixed(1));
      updated = now;
    }
  };
}
