import { cloudTop } from './config.js';

export function clampTop(text) {
  const value = Number(text);
  if (!String(text ?? '').trim() || !Number.isFinite(value)) return cloudTop;
  return Math.min(1920, Math.max(1200, Math.round(value)));
}

export function cloudOptions(params) {
  const debug = params.get('debug') === '1';
  return {
    enabled: params.get('clouds') !== '0',
    top: debug ? clampTop(params.get('cloudtop')) : cloudTop,
    crosshair: !debug || params.get('crosshair') !== '0',
  };
}

export function cloudMotion(seconds) {
  const distance = seconds * 5;
  const component = distance * Math.SQRT1_2;
  return { seconds, distance, x: -component, z: component };
}

export function fixedCloudTime(params) {
  const text = params.get('cloudtime')?.trim();
  const seconds = Number(text);
  return params.get('debug') === '1' && text && seconds >= 0 && seconds <= 100000 ? seconds : null;
}

// Integrate the old rate up to each change of the astronomical clock state.
export function createCloudClock(fixed = null) {
  if (fixed !== null) {
    const frozen = { ...cloudMotion(fixed), rate: 0 };
    return () => frozen;
  }
  let anchor = 0, seconds = 0, rate = 1;
  return (now, state) => {
    const nextRate = state === '縮時' ? 20 : 1;
    const current = seconds + (now - anchor) * rate / 1000;
    if (nextRate !== rate) {
      seconds = current;
      anchor = now;
      rate = nextRate;
    }
    return { ...cloudMotion(current), rate };
  };
}
