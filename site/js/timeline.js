export function createTimeline(clock, quality, view, invalidate) {
  const panel = document.querySelector('.timeline');
  const byId = id => panel.querySelector('#' + id);
  const previous = byId('prev-day'), next = byId('next-day');
  const date = byId('calendar-date'), minutes = byId('minutes');
  const time = byId('local-time'), status = byId('clock-state');
  const toggle = byId('time-toggle'), play = byId('play');
  const playLabel = play.querySelector('span');

  function expand(open) {
    panel.classList.toggle('folded', !open);
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', (open ? '收合' : '展開') + '時間面板');
  }
  expand(quality.fps !== 30);
  toggle.addEventListener('click', () => expand(panel.classList.contains('folded')));
  panel.addEventListener('pointerdown', () => view.stop());

  function change(action) {
    action();
    invalidate();
  }
  previous.addEventListener('click', () => change(() => clock.stepDay(-1)));
  next.addEventListener('click', () => change(() => clock.stepDay(1)));
  byId('live').addEventListener('click', () => change(clock.now));
  play.addEventListener('click', () => change(clock.toggle));
  if (date.showPicker) {
    date.addEventListener('click', event => {
      event.preventDefault();
      date.showPicker();
    });
  }
  date.addEventListener('change', () => {
    if (date.value && date.validity.valid) change(() => clock.setDate(date.value));
    else date.value = time.dateTime.slice(0, 10);
  });
  function seek() {
    change(() => clock.seek(minutes.valueAsNumber));
  }
  // Stop playback on contact, even when the pointer lands on the current thumb.
  minutes.addEventListener('pointerdown', seek);
  minutes.addEventListener('input', seek);
  panel.hidden = false;

  let lastLabel, lastState;
  return stamp => {
    const label = stamp.slice(0, 16);
    if (label !== lastLabel) {
      const day = label.slice(0, 10);
      const minute = Number(label.slice(11, 13)) * 60 + Number(label.slice(14));
      time.textContent = label;
      time.dateTime = label.replace(' ', 'T') + '+08:00';
      if (date.value !== day) date.value = day;
      previous.disabled = day === date.min;
      next.disabled = day === date.max;
      minutes.valueAsNumber = minute;
      minutes.setAttribute('aria-valuetext', label.slice(11));
      minutes.style.setProperty('--position', (minute / 1439 * 100) + '%');
      play.disabled = day === date.max && minute === 1439;
      lastLabel = label;
    }
    if (clock.state !== lastState) {
      const playing = clock.state === '縮時';
      status.textContent = playing ? '600×' : clock.state;
      play.setAttribute('aria-pressed', String(playing));
      playLabel.textContent = playing ? '暫停' : '縮時';
      play.title = playing ? '暫停縮時' : '縮時播放，1 秒前進 10 分鐘';
      lastState = clock.state;
    }
  };
}
