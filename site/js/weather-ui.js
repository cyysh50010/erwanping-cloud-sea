export const weatherNames = { clear: '晴', fog: '霧', rain: '雨', storm: '雷雨' };

export function createWeatherMenu(initial, select, invalidate) {
  const container = document.querySelector('.weather');
  const toggle = container.querySelector('#weather');
  const menu = container.querySelector('#weather-menu');
  const items = [...menu.querySelectorAll('button')];
  const flash = menu.querySelector('#flash-toggle');
  let enabled = !matchMedia('(prefers-reduced-motion: reduce)').matches;
  function markFlash() {
    flash.setAttribute('aria-checked', String(enabled));
    flash.querySelector('span').textContent = enabled ? '開' : '關';
  }
  markFlash();
  function mark(name) {
    toggle.dataset.weather = name;
    toggle.querySelector('span').textContent = weatherNames[name];
    toggle.setAttribute('aria-label', '天氣，' + weatherNames[name]);
    for (const item of items) {
      if (item !== flash) item.setAttribute('aria-checked', String(item.dataset.weather === name));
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
    if (item === flash) {
      enabled = !enabled;
      markFlash();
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
    if (event.target.id === 'sound') return;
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
    if (!menu.hidden && !container.contains(event.target)) open(false);
  });
  container.addEventListener('focusout', event => {
    if (!container.contains(event.relatedTarget) || event.relatedTarget.id === 'sound') open(false);
  });

  const timeline = document.querySelector('.timeline');
  const place = () => {
    const panel = timeline.getBoundingClientRect();
    const lift = panel.right + 12 > container.getBoundingClientRect().left;
    container.style.bottom = lift ? (innerHeight - panel.top + 10) + 'px' : '';
    // Open beside the controls if five rows cannot fit above them.
    const { top, left } = container.getBoundingClientRect();
    menu.classList.toggle('beside', top < 248 && left >= 178);
  };
  const observer = new ResizeObserver(place);
  observer.observe(timeline);
  observer.observe(container);
  window.addEventListener('resize', place);
  container.hidden = false;
  place();
  return () => enabled;
}
