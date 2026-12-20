import test from 'node:test';
import assert from 'node:assert/strict';
import { createClock, formatTaipei, parseTaipei } from '../site/js/clock.js';

test('UTC and explicit Taiwan time agree independently of the browser time zone', () => {
  const instant = Date.UTC(2026, 11, 21, 9);
  assert.equal(formatTaipei(instant), '2026-12-21 17:00:00');
  assert.equal(parseTaipei('2026-12-21T17:00'), instant);
  assert.equal(formatTaipei(Date.UTC(2026, 11, 31, 16)), '2027-01-01 00:00:00');
  for (const t of ['2000-01-01T00:00', '2028-02-29T14:59', '2099-12-31T23:59']) {
    assert.equal(formatTaipei(parseTaipei(t)), t.replace('T', ' ') + ':00');
  }
});

test('reject malformed, normalized and out-of-range local dates', () => {
  for (const t of ['2026-02-30T10:00', '1990-01-01T00:00', 'abc', '', '2100-01-01T00:00',
    '2026-12-21T24:00', '2026-11-31T09:00', '2026-12-21T9:00', '2026-12-21T09:60',
    '2026-12-21T17:00Z', '2026-12-21T17:00:00', '2001-02-29T00:00']) {
    assert.equal(parseTaipei(t), null, t);
  }
});

test('a valid t freezes time, missing or invalid t follows the clock with one warning for invalid t', t => {
  const init = Date.UTC(2026, 11, 20, 23, 59, 59);
  t.mock.timers.enable({ apis: ['Date'], now: init });
  const warn = t.mock.method(console, 'warn', () => {});
  const live = createClock(null);
  const stopped = createClock('2026-12-21T17:00');
  assert.equal(warn.mock.callCount(), 0);
  const fallback = createClock('abc');
  assert.equal(warn.mock.callCount(), 1);
  assert.equal(stopped.state, '停住');
  assert.equal(live.state, '現在');
  assert.equal(fallback.state, '現在');
  assert.equal(live.read(), init);
  t.mock.timers.tick(120000);
  assert.equal(live.read(), init + 120000);
  assert.equal(fallback.read(), live.read());
  assert.equal(stopped.read(), Date.UTC(2026, 11, 21, 9));
});

test('600x advances by elapsed time across midnight, pauses at the instant of the second click', () => {
  let tick = 10;
  const clock = createClock('2026-12-21T23:50', () => tick);
  clock.toggle();
  assert.equal(clock.state, '縮時');
  tick += 1000;
  assert.equal(formatTaipei(clock.read()), '2026-12-22 00:00:00');
  tick += 9000;
  clock.toggle();
  tick += 60000;
  assert.equal(clock.state, '停住');
  assert.equal(formatTaipei(clock.read()), '2026-12-22 01:30:00');
});

test('all three states can seek, change day, toggle playback and return to live Taiwan time', t => {
  const start = parseTaipei('2028-02-28T14:22') + 35000;
  t.mock.timers.enable({ apis: ['Date'], now: start });
  for (const state of ['現在', '停住', '縮時']) {
    const setup = () => {
      const clock = createClock(null, () => 100);
      if (state === '停住') clock.seek(862);
      if (state === '縮時') clock.toggle();
      assert.equal(clock.state, state);
      return clock;
    };
    const slider = setup();
    slider.seek(1035);
    t.mock.timers.tick(60000);
    assert.equal(slider.state, '停住');
    assert.equal(formatTaipei(slider.read()), '2028-02-28 17:15:00');
    const byDay = setup();
    const before = byDay.read();
    byDay.stepDay(1);
    assert.equal(byDay.state, '停住');
    assert.equal(byDay.read(), before + 86400000);
    byDay.stepDay(-1);
    assert.equal(byDay.read(), before);
    const picker = setup();
    const hms = formatTaipei(picker.read()).slice(11);
    picker.setDate('2027-06-21');
    assert.equal(picker.state, '停住');
    assert.equal(formatTaipei(picker.read()), '2027-06-21 ' + hms);
    const play = setup();
    play.toggle();
    assert.equal(play.state, state === '縮時' ? '停住' : '縮時');
    const live = setup();
    live.now();
    t.mock.timers.tick(2000);
    assert.equal(live.state, '現在');
    assert.equal(live.read(), Date.now());
  }
});

test('calendar limits and the last minute are inclusive and cannot overflow', () => {
  let tick = 0;
  const clock = createClock('2000-01-01T00:00', () => tick);
  clock.stepDay(-1);
  assert.equal(formatTaipei(clock.read()), '2000-01-01 00:00:00');
  clock.setDate('2099-12-31');
  clock.seek(1438);
  clock.stepDay(1);
  clock.setDate('2100-01-01');
  clock.setDate('2026-02-30');
  assert.equal(formatTaipei(clock.read()), '2099-12-31 23:58:00');
  clock.toggle();
  tick += 2000;
  assert.equal(formatTaipei(clock.read()), '2099-12-31 23:59:00');
  assert.equal(clock.state, '停住');
  clock.toggle();
  assert.equal(clock.state, '停住');
});
