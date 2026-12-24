export function photoSize({ clientWidth: w, clientHeight: h, width: screen }, ratio) {
  const factor = Math.min(ratio, 2560 / Math.max(w, h));
  const width = Math.round(w * factor);
  return { width, height: Math.round(h * factor), scale: width / screen };
}

function download(file) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = file.name;
  try { link.click(); }
  finally { setTimeout(() => URL.revokeObjectURL(link.href), 60000); }
}

export async function takePhoto(button, capture, time, failed, device = navigator, save = download) {
  if (button.disabled) return;
  button.disabled = true;
  try {
    const image = await capture();
    if (!image) throw Error();
    const name = '二萬平雲海_' + time.slice(0,16).replace(' ', '_').replace(':', '') + '.png';
    const file = new File([image], name, { type: 'image/png' });
    const data = { files: [file] };
    if (device.maxTouchPoints && device.share) {
      try {
        if (device.canShare?.(data)) return await device.share(data);
      } catch (error) {
        if (error.name === 'AbortError') return;
      }
    }
    save(file);
  } catch {
    failed();
  } finally {
    button.disabled = false;
  }
}

export function setupPhoto(renderer, stars, paint, timestamp, credit) {
  const button = document.querySelector('#photo');
  const notice = document.querySelector('#photo-notice');
  const canvas = renderer.domElement;
  let timer;
  function failed() {
    clearTimeout(timer);
    notice.hidden = false;
    timer = setTimeout(() => notice.hidden = true, 4000);
  }
  function capture() {
    const { width, height, scale } = photoSize(canvas, devicePixelRatio);
    const ratio = renderer.getPixelRatio();
    const out = document.createElement('canvas');
    out.width = width;
    out.height = height;
    const ctx = out.getContext('2d', { alpha: false });
    try {
      renderer.setDrawingBufferSize(width, height, 1);
      stars.value = scale;
      paint();
      ctx.drawImage(canvas, 0, 0);
    } finally {
      stars.value = 1;
      renderer.setDrawingBufferSize(canvas.clientWidth, canvas.clientHeight, ratio);
      paint();
    }
    if (!credit.hidden) {
      const text = credit.textContent, size = height * .015;
      ctx.font = size + 'px sans-serif';
      ctx.textAlign = 'right';
      ctx.fillStyle = '#061523cc';
      const box = ctx.measureText(text).width + size;
      ctx.fillRect(width - box - size, height - 2.7*size, box, 1.7*size);
      ctx.fillStyle = 'white';
      ctx.fillText(text, width - 1.5*size, height - 1.5*size);
    }
    return new Promise(resolve => out.toBlob(resolve));
  }
  button.onclick = () => takePhoto(button, capture, timestamp(), failed);
}
