// Only size is needed, even if the browser cached the previous metadata.
export async function unpackTerrain({ size }, packed) {
  const stream = new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip'));
  // Read to the end so gzip verifies the checksum before any elevations are used.
  const planes = new Uint8Array(await new Response(stream).arrayBuffer());
  const count = size * size;
  if (!Number.isInteger(size) || size < 1 || planes.length !== count * 2) {
    throw new Error('高程圖尺寸不符');
  }
  const bytes = new Uint8Array(planes.length);
  const raw = new DataView(bytes.buffer);
  const read = i => raw.getInt16(i * 2, true);
  for (let i = 0; i < count; i++) {
    const left = i % size ? read(i - 1) : 0;
    const above = i >= size ? read(i - size) : 0;
    const corner = i >= size && i % size ? read(i - size - 1) : 0;
    const code = planes[i] | (planes[i + count] << 8);
    const delta = (code >>> 1) ^ -(code & 1);
    raw.setInt16(i * 2, delta + left + above - corner, true);
  }
  return bytes;
}
