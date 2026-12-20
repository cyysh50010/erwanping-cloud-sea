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

export function solarObserver(height) {
  const observer = new Astronomy.Observer(viewpoint.lat, viewpoint.lon, height);
  const body = Astronomy.Body.Sun;
  let day, sunrise, sunset;

  function eventTime(midnight, direction) {
    // Upper limb at a level horizon. The observer's elevation is not the horizon dip.
    const event = Astronomy.SearchRiseSet(body, observer, direction, midnight, 1, 0);
    if (!event || event.date - midnight >= 86400000) return '無';
    return formatTaipei(event.date.getTime() + 30000).slice(11, 16);
  }

  return ms => {
    const time = formatTaipei(ms);
    const date = time.slice(0, 10);
    if (date !== day) {
      const midnight = new Date(date + 'T00:00:00+08:00');
      sunrise = eventTime(midnight, 1);
      sunset = eventTime(midnight, -1);
      day = date;
    }
    const instant = new Date(ms);
    const { ra, dec } = Astronomy.Equator(body, instant, observer, true, true);
    const { azimuth, altitude } = Astronomy.Horizon(instant, observer, ra, dec, 'normal');
    return { time, azimuth, altitude, stage: skyStage(altitude), sunrise, sunset };
  };
}
