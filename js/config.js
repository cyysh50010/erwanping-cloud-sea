// Within 100 m of the station reference, on the open west-facing slope.
export const viewpoint = Object.freeze({ lat: 23.50892, lon: 120.78984 });
export const timeZone = 'Asia/Taipei';
export const initialBearing = 270;
export const verticalFov = 60;
export const cloudTop = 1800;
export const earthRadius = 6371000;

export const platform = {
  bearing:17, west:3.35, east:2.6, south:10, north:45, distance:3,
  flat:6, bend:8, grade:.042, edge:[1,2,3], bank:14, end:3,
  walk:[2.45,2.95,.05,1], sleepers:[.6,1.5,.2],
  track:[1.65,.84], height:.094, head:.05,
  post: .12, spacing: .82, gap: .14, top: 1.2, bar: .08, upper: .94, lower: .16, brace: .1,
  back:2, full:10, low:5,
};

// Extinction is per metre. Only fog overrides the visitor's cloud setting.
export const weatherTargets = {
  clear: { density: 0, overcast: 0, brightness: 1, rain: 0 },
  fog: { density: .01304, top: 1920, overcast: 1, brightness: 1, rain: 0 },
  rain: { density: .000489, overcast: 1, brightness: .7, rain: .6 },
  storm: { density: .000652, overcast: 1, brightness: .5, rain: 1 },
};
