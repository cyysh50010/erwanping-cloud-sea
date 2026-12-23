import { layers, crossfade, loopChannel, limitCurve, mixWeather, soundLevels } from './sound-model.js';

const thunderFiles = ['thunder1', 'thunder2', 'thunder3'];

async function loadClip(ctx, name) {
  const response = await fetch(new URL('../audio/' + name + '.m4a', import.meta.url));
  if (!response.ok) throw new Error(name + ' HTTP ' + response.status);
  const raw = await ctx.decodeAudioData(await response.arrayBuffer());
  if (thunderFiles.includes(name)) return raw;
  const overlap = Math.round(crossfade * raw.sampleRate);
  const loop = ctx.createBuffer(raw.numberOfChannels, raw.length - overlap, raw.sampleRate);
  for (let i = 0; i < raw.numberOfChannels; i++) {
    loop.copyToChannel(loopChannel(raw.getChannelData(i), overlap), i);
  }
  return loop;
}

function fade(param, value, now) {
  // Retarget from the current gain, including during a slider drag or a reversal.
  if (param.cancelAndHoldAtTime) param.cancelAndHoldAtTime(now);
  else {
    const current = param.value;
    param.cancelScheduledValues(now);
    param.setValueAtTime(current, now);
  }
  param.linearRampToValueAtTime(value, now + .4);
}

function decibels(value) {
  return value > 0 ? (20 * Math.log10(value)).toFixed(1) + ' dB' : '−∞';
}

// Measure the actual limited stereo output. A channel split avoids cancelling
// opposite-phase samples. The analyser history covers a delayed timer tick.
function meter(ctx, output) {
  const split = ctx.createChannelSplitter(2);
  output.connect(split);
  const analysers = [0, 1].map(i => {
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 16384;
    split.connect(analyser, i);
    return analyser;
  });
  const data = new Float32Array(analysers[0].fftSize);
  const rms = document.querySelector('#sound-rms'), peak = document.querySelector('#sound-peak');
  const window = [];
  let previous = ctx.currentTime;
  setInterval(() => {
    const now = ctx.currentTime;
    const count = Math.min(data.length, Math.round((now - previous) * ctx.sampleRate));
    previous = now;
    let sum = 0, max = 0;
    if (count > 0) for (const analyser of analysers) {
      analyser.getFloatTimeDomainData(data);
      for (let i = data.length - count; i < data.length; i++) {
        sum += data[i] * data[i];
        max = Math.max(max, Math.abs(data[i]));
      }
    }
    const time = performance.now();
    if (count > 0) window.push({ time, sum, max, n: count * 2 });
    while (window.length && time - window[0].time >= 10000) window.shift();
    let square = 0, total = 0, highest = 0;
    for (const row of window) {
      highest = Math.max(highest, row.max);
      if (time - row.time < 1000) {
        total += row.n;
        square += row.sum;
      }
    }
    rms.textContent = decibels(Math.sqrt(square / (total || 1)));
    peak.textContent = decibels(highest);
  }, 100);
}

function mixer(ctx, clips, debug) {
  const master = ctx.createGain();
  master.gain.value = 0;
  const limiter = ctx.createWaveShaper();
  limiter.curve = limitCurve();
  master.connect(limiter);
  limiter.connect(ctx.destination);
  if (debug) meter(ctx, limiter);
  const thunder = clips.slice(layers.length);
  const playing = new Map();
  let previous = -1;
  const tracks = clips.slice(0, layers.length).map(buffer => {
    const source = ctx.createBufferSource(), gain = ctx.createGain();
    source.buffer = buffer;
    source.loop = true;
    source.connect(gain);
    gain.connect(master);
    source.start();
    return gain.gain;
  });
  let last;
  return {
    volume(value) { fade(master.gain, value, ctx.currentTime); },
    thunder({ volume, cutoff }) {
      // Select in playback order. A later strike may sound before an earlier one.
      const count = thunder.length - (previous < 0 ? 0 : 1);
      let choice = Math.floor(Math.random() * count);
      if (previous >= 0 && choice >= previous) choice++;
      previous = choice;
      const source = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), gain = ctx.createGain();
      source.buffer = thunder[choice];
      filter.type = 'lowpass';
      filter.frequency.value = cutoff;
      filter.Q.value = 0;
      gain.gain.value = volume;
      source.connect(filter).connect(gain).connect(master);
      playing.set(source, gain);
      source.onended = () => playing.delete(source);
      source.start();
      return choice + 1;
    },
    stopThunder() {
      for (const [source, gain] of playing) {
        fade(gain.gain, 0, ctx.currentTime);
        source.stop(ctx.currentTime + .41);
      }
      playing.clear();
    },
    set(levels) {
      levels.forEach((value, i) => {
        if (!last) tracks[i].value = value;
        else if (last[i] !== value) fade(tracks[i], value, ctx.currentTime);
      });
      last = levels;
    },
  };
}

export function createSound(debug) {
  const button = document.querySelector('#sound');
  const notice = document.querySelector('#sound-notice');
  const label = button.querySelector('span');
  const status = document.querySelector('#sound-state');
  const values = document.querySelector('#sound-levels');
  let ctx, mix, state, from, levels, hideTimer, pauseTimer;
  let enabled = false, hinted = false, loading = false, hidden = document.hidden;
  function change(next) {
    if (state === next) return;
    state = next;
    button.disabled = loading;
    button.setAttribute('aria-pressed', String(enabled));
    label.textContent = loading ? '載入中' : enabled ? '關聲音' : '開聲音';
    if (debug) {
      status.textContent = state;
      console.log('[聲音]', performance.now().toFixed(1) + ' ms', state);
    }
  }
  function message(text, duration) {
    clearTimeout(hideTimer);
    notice.textContent = text;
    notice.hidden = false;
    if (duration) hideTimer = setTimeout(() => { notice.hidden = true; }, duration);
  }
  function pause() {
    if (!enabled) mix?.stopThunder();
    mix?.volume(0);
    clearTimeout(pauseTimer);
    pauseTimer = setTimeout(() => {
      if (hidden || !enabled) ctx.suspend().catch(() => {});
    }, 450);
    change(enabled ? '暫停' : '靜音');
  }
  function interrupted() {
    enabled = false;
    pause();
  }
  async function play() {
    clearTimeout(pauseTimer);
    try {
      // Resume directly from the gesture. No silent media or audio-session
      // override: the device keeps control of its mute switch.
      await Promise.race([ctx.resume(), new Promise((_, reject) => setTimeout(reject, 1500))]);
      if (!enabled || hidden) return;
      if (ctx.state !== 'running') throw new Error('interrupted');
      mix.set(levels);
      mix.volume(1);
      change('播放');
    } catch {
      if (!hidden && enabled) interrupted();
    }
  }
  async function toggle() {
    if (enabled) {
      enabled = false;
      pause();
      return;
    }
    notice.hidden = true;
    enabled = true;
    if (!hinted && navigator.maxTouchPoints > 0) {
      hinted = true;
      message('沒聲音的話，請關掉手機的靜音模式並調高音量', 4000);
    }
    if (mix) return play();
    loading = true;
    change('載入中');
    try {
      ctx ??= new AudioContext();
      ctx.onstatechange = () => {
        if (enabled && !hidden && state === '播放' && ctx.state !== 'running') interrupted();
      };
      ctx.resume().catch(() => {});
      const clips = await Promise.all([...layers, ...thunderFiles].map(name => loadClip(ctx, name)));
      mix = mixer(ctx, clips, debug);
      loading = false;
      if (hidden) pause();
      else await play();
    } catch {
      enabled = loading = false;
      ctx?.suspend().catch(() => {});
      change('失敗');
      message('聲音載入失敗，再按一次重試');
    }
  }
  function visibility(value) {
    if (value === hidden) return;
    hidden = value;
    if (!enabled || loading) return;
    if (hidden) pause();
    else play();
  }
  document.addEventListener('visibilitychange', () => visibility(document.hidden));
  window.addEventListener('pagehide', () => visibility(true));
  window.addEventListener('pageshow', () => visibility(document.hidden));
  button.addEventListener('click', toggle);
  change('靜音');
  return {
    thunder(event) {
      if (enabled && !hidden && state === '播放' && ctx.state === 'running') return mix.thunder(event);
    },
    stopThunder() { mix?.stopThunder(); },
    capture(air) { from = mixWeather(from, air); },
    update(altitude, air) {
      levels = soundLevels(altitude, mixWeather(from, air));
      if (debug) {
        const text = levels.map(v => v.toFixed(2)).join('／');
        if (values.textContent !== text) values.textContent = text;
      }
      if (state === '播放') mix.set(levels);
    },
  };
}
