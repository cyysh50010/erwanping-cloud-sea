import { gzipSync } from 'node:zlib';

// Store 16-bit prediction errors modulo 65536, low bytes first, then high.
export function packTerrain({ size }, bytes) {
  const count = size * size;
  if (!Number.isInteger(size) || size < 1 || bytes.byteLength !== count * 2) {
    throw new Error('Invalid terrain dimensions');
  }
  const raw = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const read = i => raw.getInt16(i * 2, true);
  const planes = new Uint8Array(count * 2);
  for (let i = 0; i < count; i++) {
    const left = i % size ? read(i - 1) : 0;
    const above = i >= size ? read(i - size) : 0;
    const corner = i >= size && i % size ? read(i - size - 1) : 0;
    // Wrap to int16, then ZigZag: 0, -1, 1, -2, 2 become 0, 1, 2, 3, 4.
    const delta = (read(i) - left - above + corner) << 16 >> 16;
    const code = (delta << 1) ^ (delta >> 15);
    planes[i] = code;
    planes[i + count] = code >> 8;
  }
  return gzipSync(planes, { level: 9 });
}
