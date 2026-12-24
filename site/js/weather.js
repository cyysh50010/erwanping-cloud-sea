import { weatherTargets } from './config.js';

export function initialWeather(name) {
  return name === 'fog' || name === 'rain' || name === 'storm' ? name : 'clear';
}

export function smooth(t) {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
}

export function weatherAt(from, name, seconds, setting, surge = true) {
  const target = weatherTargets[name];
  const top = target.top ?? setting;
  if (seconds >= 10) return { ...target, top, thunder: name === 'storm' };
  const progress = smooth(seconds / 10);
  const fog = name === 'fog';
  const mix = (a, b, t = progress) => t === 1 ? b : a + (b - a) * t;
  return {
    density: mix(from.density, target.density, fog && surge ? smooth((seconds - 4) / 6) : progress),
    top: mix(from.top, top, fog ? smooth(seconds / 7) : progress),
    overcast: mix(from.overcast, target.overcast),
    brightness: mix(from.brightness, target.brightness),
    rain: mix(from.rain, target.rain),
    thunder: false,
  };
}

// This clock takes monotonic milliseconds, independent of the calendar and cloud drift.
export function createWeather(initial, enabled = true) {
  let name = initial, start = -Infinity, from, surge;
  let base = Number(enabled), changed = -Infinity;
  const amount = now => base + (Number(enabled) - base) * smooth((now - changed) / 4000);
  function toggle(now) {
    base = amount(now);
    changed = now;
    enabled = !enabled;
    return enabled;
  }
  function read(now, setting) {
    const elapsed = Math.max(0, (now - start) / 1000);
    return { ...weatherAt(from, name, elapsed, setting, surge), name,
      amount: amount(now), fading: now - changed < 4000, progress: Math.min(1, elapsed / 10) };
  }
  function select(next, now, setting) {
    if (next === name) return;
    from = read(now, setting);
    surge = enabled;
    name = next;
    start = now;
  }
  return { read, select, toggle };
}
