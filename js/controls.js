import { initialBearing, verticalFov } from './config.js';

export function direction(bearing, pitch = 0) {
  const angle = bearing * Math.PI / 180;
  const tilt = pitch * Math.PI / 180;
  return {
    x: Math.sin(angle) * Math.cos(tilt),
    y: Math.sin(tilt),
    z: -Math.cos(angle) * Math.cos(tilt),
  };
}

function wrap(degrees) {
  return (degrees % 360 + 360) % 360;
}

export function dragBearing(bearing, deltaX, height, fov = verticalFov) {
  return wrap(bearing - deltaX * fov / height);
}

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

export class View {
  bearing = initialBearing;
  pitch = 0;
  fov = verticalFov;
  vx = 0;
  vy = 0;

  stop() {
    this.vx = this.vy = 0;
  }

  jump(degrees, pitch = 0) {
    if (!Number.isFinite(degrees) || !Number.isFinite(pitch)) return;
    this.stop();
    this.bearing = wrap(degrees);
    this.pitch = clamp(pitch, -35, 60);
  }

  applyDebug(params) {
    if (params.get('debug') !== '1') return;
    const read = (key, fallback) => {
      const text = params.get(key)?.trim();
      return text && Number.isFinite(Number(text)) ? Number(text) : fallback;
    };
    this.jump(read('az', this.bearing), read('alt', this.pitch));
    this.fov = clamp(read('fov', this.fov), 15, 75);
  }

  zoom(ratio) {
    if (!(ratio > 0)) return;
    this.stop();
    this.fov = clamp(this.fov / ratio, 15, 75);
  }

  drag(dx, dy, height, elapsed) {
    if (!height) return;
    this.bearing = dragBearing(this.bearing, dx, height, this.fov);
    this.pitch = clamp(this.pitch + dy * this.fov / height, -35, 60);
    const scale = this.fov / height / Math.max(8, elapsed);
    this.vx = clamp(-dx * scale, -0.1, 0.1);
    this.vy = clamp(dy * scale, -0.1, 0.1);
  }

  // Integrate the decay over elapsed milliseconds, regardless of refresh rate.
  advance(ms) {
    if (!this.vx && !this.vy) return false;
    const decay = Math.exp(-ms / 105);
    const time = 105 * (1 - decay);
    this.bearing = wrap(this.bearing + this.vx * time);
    this.pitch = clamp(this.pitch + this.vy * time, -35, 60);
    this.vx *= decay;
    this.vy *= decay;
    if (this.pitch === -35 || this.pitch === 60) this.vy = 0;
    if (Math.hypot(this.vx, this.vy) < 0.0003) this.stop();
    return true;
  }
}

export function attachControls(canvas, view, invalidate, viewport = window.visualViewport) {
  const pointers = new Map();
  let enlarged = false;
  function pageZoom() {
    enlarged = viewport.scale > 1.01;
    canvas.style.touchAction = enlarged ? 'auto' : '';
    if (enlarged) {
      for (const id of pointers.keys()) {
        if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
      }
      pointers.clear();
      view.stop();
    }
  }
  if (viewport) {
    pageZoom();
    viewport.addEventListener('resize', () => { pageZoom(); invalidate(); });
  }
  let lastMove = 0;
  function separation() {
    const [a, b] = pointers.values();
    return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
  }
  canvas.addEventListener('pointerdown', event => {
    if (enlarged || event.button !== 0 || pointers.size >= 2) return;
    canvas.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, event);
    lastMove = event.timeStamp;
    view.stop();
  });
  canvas.addEventListener('pointermove', event => {
    const previous = pointers.get(event.pointerId);
    if (!previous) return;
    if (pointers.size === 2) {
      const before = separation();
      pointers.set(event.pointerId, event);
      if (before) view.zoom(separation() / before);
    } else {
      view.drag(event.clientX - previous.clientX, event.clientY - previous.clientY,
                canvas.clientHeight, event.timeStamp - lastMove);
      pointers.set(event.pointerId, event);
    }
    lastMove = event.timeStamp;
    invalidate();
  });
  function release(event) {
    if (!pointers.delete(event.pointerId)) return;
    if (pointers.size || event.type !== 'pointerup' || event.timeStamp - lastMove > 80) view.stop();
    lastMove = event.timeStamp;
    invalidate();
  }
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);
  canvas.addEventListener('lostpointercapture', release);
  canvas.addEventListener('wheel', event => {
    if (enlarged) return;
    event.preventDefault();
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? canvas.clientHeight : 1;
    view.zoom(Math.exp(-event.deltaY * unit * 0.0015));
    invalidate();
  }, { passive: false });
  return () => pointers.size > 0;
}
