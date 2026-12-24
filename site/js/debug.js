import { viewpoint } from './config.js';
import { cloudHit } from './cloud-hit.js';
import { clampTop } from './cloud-model.js';
import { weatherNames } from './weather-ui.js';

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

export function formatVisibility(density) {
  const meters = 3.912 / density;
  return meters >= 100000 ? '不限' : Math.round(meters).toLocaleString('en-US') + ' 公尺';
}

function cloudPanel(panel, options, field, eye, view, method, invalidate) {
  const section = document.createElement('section');
  section.className = 'cloud-info';
  section.innerHTML = `
    <div class="body-jump"><span>雲海</span><button id="clouds" aria-label="雲海"></button></div>
    <label class="body-jump">設定的雲頂
      <input id="cloudtop" type="number" min="1200" max="1920" step="1" inputmode="numeric"> 公尺
    </label>
    <dl>
      <dt>整頁縮放</dt><dd id="page-scale"></dd>
      <dt>天氣</dt><dd id="weather-state"></dd>
      <dt>能見度</dt><dd id="visibility"></dd>
      <dt>目前雲頂</dt><dd id="current-top"></dd>
      <dt>雨滴數</dt><dd id="drops"></dd>
      <dt>聲音狀態</dt><dd id="sound-state"></dd>
      <dt>風／鳥／蟲／雨</dt><dd id="sound-levels"></dd>
      <dt>輸出音量（1 秒）</dt><dd id="sound-rms">−∞</dd>
      <dt>峰值（10 秒）</dt><dd id="sound-peak">−∞</dd>
      <dt>雷雨閃光</dt><dd id="flash-state"></dd>
      <dt>雷雨時鐘</dt><dd id="storm-time">0.00 秒</dd>
      <dt>閃電次數</dt><dd id="strike-count">0</dd>
      <dt>上次閃電</dt><dd id="last-strike">—</dd>
      <dt>距離／雷聲延遲</dt><dd id="strike-delay">—</dd>
      <dt>上次雷聲</dt><dd id="last-thunder">—</dd>
    </dl>
    <div class="body-jump"><button id="strike" disabled>打一次閃電</button></div>
    <dl>
      <dt>準星命中</dt><dd id="hit"></dd>
      <dt>雲的畫法</dt><dd>${method}</dd>
      <dt>雲流動倍率</dt><dd id="cloud-rate"></dd>
      <dt>雲時鐘</dt><dd id="cloud-time"></dd>
      <dt>雲紋累計位移</dt><dd id="cloud-distance"></dd>
    </dl>`;
  panel.querySelector('.angles').after(section);
  const button = section.querySelector('button');
  const height = section.querySelector('input');
  const hit = section.querySelector('#hit');
  const rate = section.querySelector('#cloud-rate');
  const seconds = section.querySelector('#cloud-time');
  const distance = section.querySelector('#cloud-distance');
  function sync() {
    button.setAttribute('aria-pressed', String(options.enabled));
    button.textContent = options.enabled ? '開' : '關';
    height.value = options.top;
  }
  sync();
  button.addEventListener('click', () => {
    options.enabled = !options.enabled;
    sync();
    invalidate();
  });
  function update(commit) {
    // Let the user finish typing a four-digit height before clamping the field.
    if (!commit && height.value.length < 4) return;
    options.top = clampTop(height.value);
    if (commit) sync();
    invalidate();
  }
  height.addEventListener('input', () => update(false));
  height.addEventListener('change', () => update(true));
  height.addEventListener('keydown', event => {
    if (event.key === 'Enter') update(true);
  });
  let lastRay, tick, lastRate;
  const status = section.querySelector('#weather-state');
  const visibility = section.querySelector('#visibility');
  const currentTop = section.querySelector('#current-top');
  const drops = section.querySelector('#drops');
  return (motion, air, count) => {
    const percent = Math.floor(air.progress * 100);
    const text = weatherNames[air.name] + ' ' + percent + '%';
    const range = formatVisibility(air.density);
    const heightText = Math.round(air.top).toLocaleString('en-US') + ' 公尺';
    if (status.textContent !== text) status.textContent = text;
    if (visibility.textContent !== range) visibility.textContent = range;
    if (currentTop.textContent !== heightText) currentTop.textContent = heightText;
    if (drops.textContent !== String(count)) drops.textContent = count;
    if (motion.rate !== lastRate) {
      rate.textContent = motion.rate + ' 倍';
      lastRate = motion.rate;
    }
    const key = [view.bearing, view.pitch, air.top, options.enabled].join('/');
    if (key !== lastRay) {
      const result = cloudHit(field, eye, view.bearing, view.pitch, air.top, options.enabled);
      hit.textContent = result.kind + (result.distance === null ? '' :
        ' ' + (Math.round(result.distance / 10) * 10).toLocaleString('en-US') + ' 公尺');
      lastRay = key;
    }
    const value = motion.seconds.toFixed(1);
    if (value !== tick) {
      seconds.textContent = value + ' 秒';
      distance.textContent = Math.round(motion.distance) + ' 公尺';
      tick = value;
    }
  };
}

export function createDebug(view, eye, field, invalidate, quality, clock, showGalaxy, clouds, hidePanel, limit) {
  const radius = field.meta.radius;
  const panel = document.createElement('details');
  panel.open = debugStartsOpen(window.innerWidth, navigator.maxTouchPoints);
  panel.className = 'debug';
  panel.hidden = hidePanel;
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
        <dt>畫格上限</dt><dd id="frame-limit">${limit === Infinity ? '無' : limit}</dd>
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
  document.body.append(panel);
  if (clouds.crosshair) document.body.append(cross);
  const updateClouds = cloudPanel(panel, clouds, field, eye, view, quality.clouds, invalidate);
  const input = panel.querySelector('#target');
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

  const scale = panel.querySelector('#page-scale');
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
  const [flash, seconds, count, strike, delay, thunder, manual] =
    ['flash-state', 'storm-time', 'strike-count', 'last-strike', 'strike-delay', 'last-thunder', 'strike']
      .map(id => panel.querySelector('#' + id));
  return (now, sun, night, motion, air, drops, storm, enabled, played, hold) => {
    meter.record(now);
    show(scale, window.visualViewport?.scale.toFixed(2) ?? '—');
    show(flash, enabled ? '開' : '關');
    show(seconds, (storm?.seconds ?? 0).toFixed(2) + ' 秒');
    const last = storm?.last;
    show(count, String(last?.id ?? 0));
    show(strike, last ? '#' + last.id + '　' + last.start.toFixed(2) + ' 秒' : '—');
    show(delay, last ? last.distance + ' m ／ ' + last.delay.toFixed(2) + ' 秒' : '—');
    show(thunder, played ? '#' + played.id + '　' + played.start.toFixed(2) + ' 秒 · ' + played.clip : '—');
    const disabled = !storm || hold;
    if (manual.disabled !== disabled) manual.disabled = disabled;
    updateClouds(motion, air, drops);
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
