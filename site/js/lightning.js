// Keep the generator independent of render rate and of the random audio choice.
function nextStrike(seed, id, previous) {
  let state = seed + Math.imul(id, 0x9e3779b9);
  function random() {
    // Mulberry32, with a separate stream for each strike.
    let x = state = (state + 0x6d2b79f5) | 0;
    x = Math.imul(x ^ (x >>> 15), 1 | x);
    x ^= x + Math.imul(x ^ (x >>> 7), 61 | x);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  }
  const interval = id === 1 ? 3 + 5 * random() : 8 + 17 * random();
  const start = previous + interval;
  const bearing = 360 * random();
  const distance = 1000 + Math.floor(5001 * random());
  const pulses = random() < .5 ? [0] : [0, .26 + .10 * random()];
  return { id, start, bearing, distance, pulses, ...thunderSettings(distance) };
}

export function lightningSchedule(seed, seconds) {
  const events = [];
  let strike = nextStrike(seed, 1, 0);
  while (strike.start <= seconds) {
    events.push(strike);
    strike = nextStrike(seed, strike.id + 1, strike.start);
  }
  return events;
}

export function thunderSettings(distance) {
  const fraction = (distance - 1000) / 5000;
  return { delay: distance / 340, volume: .9 - .6 * fraction, cutoff: 3800 * .06 ** fraction };
}

export function flashLevel(strike, seconds) {
  if (!strike) return 0;
  const age = seconds - strike.start;
  for (const offset of strike.pulses) {
    const t = age - offset;
    if (t >= 0 && t < .22) {
      const pulse = t < .05 ? t / .05 : ((.22 - t) / .17) ** 2;
      return pulse * (offset ? .68 : 1) * (1 - (strike.distance - 1000) / 10000);
    }
  }
  return 0;
}

// Only time spent in the visible, fully transitioned storm counts. Schedule
// one event ahead, rebasing on the displayed frame to avoid catch-up bursts.
export function createStorm(seed, automatic, play) {
  let last = null, seconds = 0, origin, paused = false;
  let next = nextStrike(seed, 1, 0);
  const pending = [];
  function fire() {
    last = { ...next, start: seconds };
    pending.push(last);
    next = nextStrike(seed, last.id + 1, seconds);
  }
  function advance(now) {
    if (paused) return;
    origin ??= now;
    seconds = (now - origin) / 1000;
    if (automatic && seconds >= next.start) fire();
    // A nearer, later strike can reach the observer first.
    for (let i = 0; i < pending.length;) {
      const event = pending[i];
      if (seconds >= event.start + event.delay) {
        pending.splice(i, 1);
        play(event, seconds);
      } else i++;
    }
  }
  return {
    get last() { return last; },
    get seconds() { return seconds; },
    advance,
    manual(now) {
      advance(now);
      if (!paused && (!last || seconds - last.start >= 2)) fire();
    },
    pause(now) {
      if (paused) return;
      advance(now);
      paused = true;
    },
    resume(now) {
      if (!paused) return;
      origin = now - seconds * 1000;
      paused = false;
    },
    clear() { pending.length = 0; },
  };
}
