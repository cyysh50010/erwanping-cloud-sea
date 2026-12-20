import { timeZone } from './config.js';

const local = new Intl.DateTimeFormat('sv-SE', {
  timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
});

export function formatTaipei(ms) {
  const parts = Object.fromEntries(local.formatToParts(ms).map(p => [p.type, p.value]));
  return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}:${parts.second}`;
}

export function parseTaipei(text) {
  if (!/^20\d\d-\d\d-\d\dT\d\d:\d\d$/.test(text)) return null;
  const ms = Date.parse(text + ':00+08:00');
  // Date.parse may silently normalize Feb 30 or 24:00 into the next day.
  if (!Number.isFinite(ms) || formatTaipei(ms) !== text.replace('T', ' ') + ':00') return null;
  return ms;
}

const day = 86400000;
const first = parseTaipei('2000-01-01T00:00');
const last = parseTaipei('2099-12-31T23:59');

export function createClock(text, elapsed = () => performance.now()) {
  let fixed = parseTaipei(text);
  if (text !== null && fixed === null) console.warn('時間參數 t 無效，改用臺灣現在時間。');
  let state = fixed === null ? '現在' : '停住';
  let started;
  function stop(ms) {
    fixed = ms;
    state = '停住';
  }
  function read() {
    if (state === '現在') return Date.now();
    if (state === '停住') return fixed;
    // Anchor playback to elapsed time, independent of frame rate or dropped frames.
    const ms = fixed + Math.round((elapsed() - started) * 600);
    if (ms >= last) stop(last);
    return Math.min(ms, last);
  }
  function setDate(date) {
    const midnight = parseTaipei(date + 'T00:00');
    if (midnight === null) return;
    // Taiwan uses UTC+8 throughout the selectable interval.
    const timeOfDay = (read() - first) % day;
    stop(Math.min(last, midnight + timeOfDay));
  }
  return {
    get state() { return state; },
    read,
    now() { state = '現在'; },
    toggle() {
      const playing = state === '縮時';
      stop(read());
      if (playing || fixed >= last) return;
      started = elapsed();
      state = '縮時';
    },
    seek(minute) {
      if (!Number.isInteger(minute) || minute < 0 || minute > 1439) return;
      const midnight = first + Math.floor((read() - first) / day) * day;
      stop(midnight + minute * 60000);
    },
    setDate,
    stepDay(delta) {
      const ms = read();
      const target = ms + day * delta;
      if (target >= first && target < last + 60000) stop(Math.min(target, last));
    },
  };
}
