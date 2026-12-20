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
