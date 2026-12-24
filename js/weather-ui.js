export const weatherNames = { clear: '晴', fog: '霧', rain: '雨', storm: '雷雨' };

export function createWeatherMenu(initial, select, invalidate, visible, switchClouds) {
  const container = document.querySelector('.weather');
  const toggle = container.querySelector('#weather');
  const menu = container.querySelector('#weather-menu');
  const items = [...menu.querySelectorAll('button')];
  const flash = menu.querySelector('#flash-toggle');
  let enabled = !matchMedia('(prefers-reduced-motion: reduce)').matches;
  function check(item, on) {
    item.setAttribute('aria-checked', String(on));
    item.querySelector('span').textContent = on ? '開' : '關';
  }
  check(flash, enabled);
  check(menu.querySelector('#cloud-toggle'), visible);
  function mark(name) {
    toggle.dataset.weather = name;
    toggle.querySelector('span').textContent = weatherNames[name];
    toggle.setAttribute('aria-label', '天氣，' + weatherNames[name]);
    for (const item of items) {
      if (item.dataset.weather) item.setAttribute('aria-checked', String(item.dataset.weather === name));
    }
  }
  function open(show) {
    menu.hidden = !show;
    toggle.setAttribute('aria-expanded', String(show));
    if (show) menu.querySelector('[data-weather][aria-checked=true]').focus();
  }
  mark(initial);
  toggle.addEventListener('click', () => open(menu.hidden));
  for (const item of items) item.addEventListener('click', () => {
    if (!item.dataset.weather) {
      check(item, item === flash ? enabled = !enabled : switchClouds(performance.now()));
      invalidate();
    } else {
      const name = item.dataset.weather;
      select(name);
      mark(name);
    }
    open(false);
    toggle.focus();
  });
  container.addEventListener('keydown', event => {
    if (event.target !== toggle && !menu.contains(event.target)) return;
    if (event.key === 'Escape') {
      open(false);
      toggle.focus();
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      const step = event.key === 'ArrowDown' ? 1 : -1;
      if (menu.hidden) open(true);
      else items[(items.indexOf(event.target) + step + items.length) % items.length].focus();
    } else return;
    event.preventDefault();
  });
  document.addEventListener('pointerdown', event => {
    if (!menu.hidden && !toggle.contains(event.target) && !menu.contains(event.target)) open(false);
  });
  container.addEventListener('focusout', event => {
    if (event.relatedTarget !== toggle && !menu.contains(event.relatedTarget)) open(false);
  });

  const timeline = document.querySelector('.timeline');
  const place = () => {
    const panel = timeline.getBoundingClientRect();
    const lift = panel.right + 12 > container.getBoundingClientRect().left;
    container.style.bottom = lift ? (innerHeight - panel.top + 10) + 'px' : '';
    // Six rows, padding, border and gap.
    const { top, left } = container.getBoundingClientRect();
    menu.classList.toggle('beside', top < 292 && left >= 178);
  };
  const observer = new ResizeObserver(place);
  observer.observe(timeline);
  observer.observe(container);
  window.addEventListener('resize', place);
  container.hidden = false;
  place();
  return () => enabled;
}
