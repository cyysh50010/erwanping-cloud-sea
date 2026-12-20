import * as vendor from '../vendor/astronomy-engine/astronomy.browser.min.js';
import { viewpoint } from './config.js';
import { formatTaipei } from './clock.js';

// The same official UMD release exports a browser global or a Node module.
const Astronomy = vendor.default ?? globalThis.Astronomy;

export function skyStage(altitude) {
  if (altitude >= 6) return '白天';
  if (altitude >= -1) return '金黃';
  if (altitude >= -8) return '藍調';
  if (altitude >= -18) return '暮光';
  return '夜晚';
}

function dailyEvents(body, observer) {
  let day, events;
  function eventTime(midnight, direction) {
    // Upper limb at a level horizon. The observer's elevation is not the horizon dip.
    const event = Astronomy.SearchRiseSet(body, observer, direction, midnight, 1, 0);
    if (!event || event.date - midnight >= 86400000) return '無';
    return formatTaipei(event.date.getTime() + 30000).slice(11, 16);
  }

  return date => {
    if (date !== day) {
      const midnight = new Date(date + 'T00:00:00+08:00');
      events = [eventTime(midnight, 1), eventTime(midnight, -1)];
      day = date;
    }
    return events;
  };
}

function position(body, instant, observer) {
  const { ra, dec } = Astronomy.Equator(body, instant, observer, true, true);
  const { azimuth, altitude } = Astronomy.Horizon(instant, observer, ra, dec, 'normal');
  return { azimuth, altitude };
}

export function solarObserver(height) {
  const observer = new Astronomy.Observer(viewpoint.lat, viewpoint.lon, height);
  const events = dailyEvents(Astronomy.Body.Sun, observer);
  return ms => {
    const time = formatTaipei(ms);
    const [sunrise, sunset] = events(time.slice(0, 10));
    const sun = position(Astronomy.Body.Sun, new Date(ms), observer);
    return { time, ...sun, stage: skyStage(sun.altitude), sunrise, sunset };
  };
}

export const equatorialToGalactic = Astronomy.Rotation_EQJ_GAL().rot.flat();

export function nightObserver(height) {
  const observer = new Astronomy.Observer(viewpoint.lat, viewpoint.lon, height);
  const events = dailyEvents(Astronomy.Body.Moon, observer);
  return ms => {
    const instant = new Date(ms);
    const [moonrise, moonset] = events(formatTaipei(ms).slice(0, 10));
    const moon = position(Astronomy.Body.Moon, instant, observer);
    moon.fraction = Astronomy.Illumination(Astronomy.Body.Moon, instant).phase_fraction;
    const planets = {};
    for (const body of ['Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn']) {
      planets[body] = position(body, instant, observer);
      planets[body].mag = Astronomy.Illumination(body, instant).mag;
    }
    // Each column maps J2000 to north/west/up. The scene uses east/up/south.
    const rotation = Astronomy.Rotation_EQJ_HOR(instant, observer).rot
      .flatMap(([north, west, up]) => [-west, up, -north]);
    return { moon, moonrise, moonset, planets, rotation };
  };
}
