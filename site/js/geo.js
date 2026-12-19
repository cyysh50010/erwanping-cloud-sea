const radians = Math.PI / 180;
const radius = 6371008.8;

// Spherical azimuthal equidistant projection. +X is east, -Z is north.
export function project(point, origin) {
  const lat = point.lat * radians;
  const lat0 = origin.lat * radians;
  const delta = (point.lon - origin.lon) * radians;
  const east = Math.cos(lat) * Math.sin(delta);
  const north = Math.cos(lat0) * Math.sin(lat) - Math.sin(lat0) * Math.cos(lat) * Math.cos(delta);
  const dot = Math.sin(lat0) * Math.sin(lat) + Math.cos(lat0) * Math.cos(lat) * Math.cos(delta);
  const sinArc = Math.hypot(east, north);
  if (!sinArc) return { x: 0, z: 0 };
  const scale = radius * Math.atan2(sinArc, dot) / sinArc;
  return { x: east * scale, z: -north * scale };
}

export function unproject(x, z, origin) {
  const distance = Math.hypot(x, z);
  if (!distance) return { ...origin };
  const arc = distance / radius;
  const lat0 = origin.lat * radians;
  const s = Math.sin(arc) / distance;
  const lat = Math.asin(Math.cos(arc) * Math.sin(lat0) - z * s * Math.cos(lat0));
  const delta = Math.atan2(x * s, Math.cos(lat0) * Math.cos(arc) + z * s * Math.sin(lat0));
  return { lat: lat / radians, lon: origin.lon + delta / radians };
}

export function bilinear(x, y, read) {
  const left = Math.floor(x), top = Math.floor(y);
  const u = x - left, v = y - top;
  const right = Math.ceil(x), bottom = Math.ceil(y);
  const a = read(left, top) * (1 - u) + read(right, top) * u;
  const b = read(left, bottom) * (1 - u) + read(right, bottom) * u;
  return a * (1 - v) + b * v;
}

export function decodeTerrain(meta, bytes) {
  const { size, unit, spacing } = meta;
  if (!Number.isInteger(size) || size < 3 || !(size % 2) || !(unit > 0) || !(spacing > 0)
      || bytes.byteLength !== size * size * 2) {
    throw new Error('高程圖尺寸或格式不符');
  }
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const mid = (size - 1) / 2;
  const read = (col, row) => data.getInt16((row * size + col) * 2, true) * unit;
  function height(x, z) {
    const col = mid + x / spacing;
    const row = mid + z / spacing;
    if (!(col >= 0 && row >= 0 && col <= size - 1 && row <= size - 1)) {
      throw new RangeError('座標超出高程圖範圍');
    }
    return bilinear(col, row, read);
  }
  return { meta, height };
}

export function eyePosition(field, point) {
  const { x, z } = project(point, field.meta.center);
  return { x, y: field.height(x, z) + 1.6, z };
}
