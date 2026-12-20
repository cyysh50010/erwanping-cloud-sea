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

export function createClock(text) {
  const fixed = parseTaipei(text);
  if (text !== null && fixed === null) console.warn('時間參數 t 無效，改用臺灣現在時間。');
  return {
    state: fixed === null ? '現在' : '停住',
    read: () => fixed ?? Date.now(),
  };
}
