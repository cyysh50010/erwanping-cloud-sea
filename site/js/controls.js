import { verticalFov } from './config.js';

export function direction(bearing) {
  const angle = bearing * Math.PI / 180;
  return { x: Math.sin(angle), z: -Math.cos(angle) };
}

export function dragBearing(bearing, deltaX, height) {
  const degrees = bearing - deltaX * verticalFov / height;
  return (degrees % 360 + 360) % 360;
}

export function attachDrag(canvas, onMove) {
  let active = null;
  let lastX = 0;
  canvas.addEventListener('pointerdown', event => {
    if (event.button !== 0 || active !== null) return;
    canvas.setPointerCapture(event.pointerId);
    active = event.pointerId;
    lastX = event.clientX;
  });
  canvas.addEventListener('pointermove', event => {
    if (event.pointerId !== active) return;
    onMove(event.clientX - lastX);
    lastX = event.clientX;
  });
  function release(event) {
    if (event.pointerId === active) active = null;
  }
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);
  canvas.addEventListener('lostpointercapture', release);
}
