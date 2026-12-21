export function revealScene(metadata) {
  const link = document.querySelector('.sources-link');
  const dialog = document.querySelector('#sources');
  dialog.querySelector('.credit').textContent = metadata.attribution;
  for (const link of document.querySelectorAll('a[data-url]')) {
    link.href = link.dataset.url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
  }
  link.addEventListener('click', () => dialog.showModal());
  dialog.addEventListener('click', event => {
    if (event.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right ||
        event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
  });
  const details = dialog.querySelector('details');
  const license = details.querySelector('pre');
  details.addEventListener('toggle', async () => {
    if (!details.open || license.textContent) return;
    try {
      const response = await fetch(new URL('../vendor/three/LICENSE', import.meta.url));
      if (!response.ok) throw new Error('LICENSE HTTP ' + response.status);
      license.textContent = await response.text();
    } catch (error) {
      console.error(error);
      license.textContent = '無法載入授權全文，請重新整理後再試。';
    }
  });
  link.hidden = false;
  document.querySelector('.loading').classList.add('ready');
}
