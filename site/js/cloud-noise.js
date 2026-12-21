// A fixed volume of independent lattice values. Interpolation is done by the GPU.
export function noiseBytes(side) {
  const data = new Uint8Array(side ** 3);
  let seed = 20261221;
  for (let i = 0; i < data.length; i++) {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    data[i] = seed >>> 24;
  }
  return data;
}
