// Within 100 m of the station reference, on the open west-facing slope.
export const viewpoint = Object.freeze({ lat: 23.50892, lon: 120.78984 });
export const timeZone = 'Asia/Taipei';
export const initialBearing = 270;
export const verticalFov = 60;
export const cloudTop = 1800;
export const earthRadius = 6371000;

export const platform = {
  west: 3.3, east: 2.5, south: 7, thickness: .3, distance: 3,
  post: .12, spacing: .82, gap: .14, top: 1.2, bar: .08, upper: .94, lower: .16, brace: .1,
  back: 2, full: { north: 29, ahead: 10 }, low: { north: 15.5, ahead: 5 },
};

// Extinction is per metre. Only fog overrides the visitor's cloud setting.
export const weatherTargets = {
  clear: { density: 0, overcast: 0, brightness: 1, rain: 0 },
  fog: { density: .01304, top: 1920, overcast: 1, brightness: 1, rain: 0 },
  rain: { density: .000489, overcast: 1, brightness: .7, rain: .6 },
  storm: { density: .000652, overcast: 1, brightness: .5, rain: 1 },
};
