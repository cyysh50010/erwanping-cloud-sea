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
