const world = 256 * 2 ** 12;

export function terrarium(red, green, blue) {
  return red * 256 + green + blue / 256 - 32768;
}

export function sourcePixel({ lat, lon }) {
  const mercator = Math.asinh(Math.tan(lat * Math.PI / 180));
  return {
    x: (lon + 180) / 360 * world - 0.5,
    y: (1 - mercator / Math.PI) * world / 2 - 0.5,
  };
}
