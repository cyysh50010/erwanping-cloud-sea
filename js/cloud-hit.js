import { earthRadius } from './config.js';
import { direction } from './controls.js';

// Nearest intersection with a sphere, rationalized to keep the near root precise.
function sphereDistance(eye, top, dy) {
  if (dy >= 0) return Infinity;
  const b = -(earthRadius + eye) * dy;
  const c = (eye - top) * (2 * earthRadius + eye + top);
  const discriminant = b * b - c;
  return discriminant < 0 ? Infinity : c / (b + Math.sqrt(discriminant));
}

export function cloudHit(field, eye, bearing, pitch, top, enabled) {
  const d = direction(bearing, pitch);
  const cloud = enabled ? sphereDistance(eye.y, top, d.y) : Infinity;
  const horizontal = Math.hypot(d.x, d.z);
  const limit = Math.min(field.meta.radius, cloud * horizontal);
  // Use the reference's 10 m interval, including the first 150 m. On a
  // steep downward ray even the cloud intersection can be inside that range.
  for (let r = 10; r <= limit; r += 10) {
    const distance = r / horizontal;
    const ground = field.height(eye.x + distance * d.x, eye.z + distance * d.z);
    const drop = enabled ? r * r / (2 * earthRadius) : 0;
    if (ground - drop >= eye.y + distance * d.y) return { kind: '地形', distance };
  }
  return Number.isFinite(cloud) ? { kind: '雲海', distance: cloud } : { kind: '天空', distance: null };
}
