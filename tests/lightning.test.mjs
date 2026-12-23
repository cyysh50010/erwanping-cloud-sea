import test from 'node:test';
import assert from 'node:assert/strict';
import { lightningSchedule, createStorm, flashLevel, thunderSettings } from '../site/js/lightning.js';

test('five deterministic one-hour storms stay within timing and flash limits', () => {
  const first = new Set();
  for (const seed of [0, 1, 20261223, 0x80000000, 0xffffffff]) {
    const events = lightningSchedule(seed, 3600);
    assert.deepEqual(events, lightningSchedule(seed, 3600));
    assert.ok(events.length > 140 && events.at(-1).start > 3575);
    first.add(events[0].start);
    const times = [];
    let previous = 0;
    for (const event of events) {
      const { start, bearing, distance, pulses } = event;
      assert.ok(start <= 3600);
      assert.ok(previous ? start - previous >= 8 && start - previous <= 25 : start >= 3 && start <= 8);
      assert.ok(bearing >= 0 && bearing < 360 && distance >= 1000 && distance <= 6000);
      assert.ok(pulses.length === 1 || pulses.length === 2);
      assert.equal(pulses[0], 0);
      assert.ok(pulses.at(-1) + .22 <= .6);
      for (const offset of pulses) {
        times.push(start + offset);
        assert.ok(flashLevel(event, start + offset + .05) > 0);
      }
      assert.equal(flashLevel(event, start + .6), 0);
      previous = start;
    }
    for (let i = 2; i < times.length; i++) assert.ok(times[i] - times[i-2] > 1);
  }
  assert.equal(first.size, 5);
});

test('manual strike resets the automatic deadline, hidden time is excluded, leaving clears pending sounds', () => {
  const played = [];
  const storm = createStorm(1, true, event => played.push(event.id));
  storm.advance(0);
  storm.manual(2500);
  storm.manual(4499);
  assert.equal(storm.last.id, 1);
  storm.manual(4500);
  assert.equal(storm.last.id, 2);
  storm.pause(5000);
  storm.advance(15000);
  assert.equal(storm.seconds, 5);
  storm.resume(15000);
  storm.advance(22499);
  assert.equal(storm.last.id, 2);
  storm.advance(39500);
  assert.equal(storm.last.id, 3);
  assert.deepEqual(played.sort(), [1, 2]);
  storm.clear();
  storm.advance(70000);
  assert.equal(played.length, 2);
});

test('thunder uses actual range, less gain and a lower cutoff at longer distances', () => {
  assert.equal(thunderSettings(1000).volume, .9);
  assert.ok(Math.abs(thunderSettings(6000).volume - .3) < 1e-10);
  let previous = thunderSettings(1000);
  for (let metres = 1100; metres <= 6000; metres += 100) {
    const next = thunderSettings(metres);
    assert.equal(next.delay, metres / 340);
    assert.ok(next.volume < previous.volume && next.cutoff < previous.cutoff);
    previous = next;
  }
});

test('manual-only storm waits for the acoustic delay and suppresses repeats', () => {
  const played = [];
  const storm = createStorm(55, false, event => played.push(event.id));
  storm.advance(100);
  storm.advance(60100);
  assert.equal(storm.last, null);
  storm.manual(60100);
  const arrival = 60100 + storm.last.delay * 1000;
  storm.advance(arrival - 1);
  assert.deepEqual(played, []);
  storm.advance(arrival + 1);
  assert.deepEqual(played, [1]);
  storm.advance(90000);
  assert.deepEqual(played, [1]);
});
