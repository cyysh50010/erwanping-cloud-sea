import test from 'node:test';
import assert from 'node:assert/strict';
import { View, direction, attachControls } from '../site/js/controls.js';
import { FrameRate, debugStartsOpen } from '../site/js/debug.js';

test('debug panel starts collapsed on narrow or touch screens independently of quality', () => {
  assert.equal(debugStartsOpen(375, 0), false);
  assert.equal(debugStartsOpen(899, 0), false);
  assert.equal(debugStartsOpen(900, 0), true);
  assert.equal(debugStartsOpen(1920, 5), false);
  assert.equal(debugStartsOpen(1920, 0), true);
});

test('camera parameters are debug-only, bounded and independent of a celestial jump', () => {
  const view = new View();
  view.applyDebug(new URLSearchParams('az=12&alt=-25&fov=30'));
  assert.deepEqual([view.bearing, view.pitch, view.fov], [270, 0, 60]);
  view.applyDebug(new URLSearchParams('debug=1&az=385.5&alt=-40&fov=14'));
  assert.deepEqual([view.bearing, view.pitch, view.fov], [25.5, -35, 15]);
  view.applyDebug(new URLSearchParams('debug=1&az=&alt=100&fov=90'));
  assert.deepEqual([view.bearing, view.pitch, view.fov], [25.5, 60, 75]);
  view.applyDebug(new URLSearchParams('debug=1&az=abc&alt=&fov=Infinity'));
  assert.deepEqual([view.bearing, view.pitch, view.fov], [25.5, 60, 75]);
  view.jump(243.14, 2.60);
  assert.ok(Math.abs(view.bearing - 243.14) < 1e-9);
  assert.equal(view.pitch, 2.60);
  view.jump(100, 80);
  assert.equal(view.pitch, 60);
  view.jump(260, -54);
  assert.equal(view.pitch, -35);
  view.jump(150);
  assert.deepEqual([view.bearing, view.pitch, view.fov], [150, 0, 75]);
});

test('drag uses the original horizontal scale, caps pitch and never rolls', () => {
  const view = new View();
  assert.deepEqual([view.bearing, view.pitch, view.fov], [270, 0, 60]);
  view.drag(-1000, 1000, 600, 16);
  assert.equal(view.bearing, 10);
  assert.equal(view.pitch, 60);
  view.drag(0, -2000, 600, 16);
  assert.equal(view.pitch, -35);
  const {x, y, z} = direction(0, 60);
  assert.ok(Math.abs(Math.hypot(x, y, z) - 1) < 1e-9 && Math.abs(z + 0.5) < 1e-9);
});

test('zoom and pinch ratios are reversible away from both limits', () => {
  const view = new View();
  view.zoom(2);
  assert.equal(view.fov, 30);
  view.zoom(0.5);
  assert.equal(view.fov, 60);
  view.zoom(100);
  assert.equal(view.fov, 15);
  view.zoom(0.001);
  assert.equal(view.fov, 75);
  view.zoom(0);
  assert.equal(view.fov, 75);
  assert.deepEqual([view.bearing, view.pitch], [270, 0]);
});

test('a flick decays with time, then stops; a jump cancels motion but keeps FOV', () => {
  const view = new View();
  view.drag(-60, 30, 600, 30);
  const start = view.bearing;
  view.advance(40);
  const first = view.bearing - start;
  view.advance(40);
  const second = view.bearing - start - first;
  assert.ok(first > second && second > 0);
  for (let i = 0; i < 100; i++) view.advance(16);
  const end = view.bearing;
  assert.ok(end > start && end - start < 20);
  assert.equal(view.advance(16), false);
  assert.equal(view.bearing, end);
  view.zoom(2);
  view.drag(15, 25, 600, 20);
  view.jump(-10);
  assert.equal(view.advance(16), false);
  assert.deepEqual([view.bearing, view.pitch, view.fov], [350, 0, 30]);
  view.jump(720);
  view.jump(NaN);
  assert.equal(view.bearing, 0);
});

test('inertia integrates independently of frame rate and stops at a pitch limit', () => {
  const a = new View(), b = new View();
  for (const v of [a, b]) v.drag(30, 599, 600, 25);
  a.advance(100);
  for (let i = 0; i < 10; i++) b.advance(10);
  assert.ok(Math.abs(a.bearing - b.bearing) < 1e-8);
  assert.equal(a.pitch, 60);
  assert.equal(b.pitch, 60);
});

test('FPS uses the last second and a rolling 30 seconds of actual timestamps', () => {
  const fps = new FrameRate();
  for (let i = 0; i <= 60 * 31; i++) fps.record(i * 1000 / 60);
  assert.equal(fps.average, 60);
  for (let i = 1; i <= 30 * 10; i++) fps.record(31000 + i * 1000 / 30);
  assert.equal(fps.current, 30);
  assert.equal(fps.average, 50);
  fps.record(71000);
  assert.ok(fps.average < 1);
});

test('pinch belongs to the browser above 1.01, with no stuck pointers on return', () => {
  const viewport = Object.assign(new EventTarget(), {scale:1});
  const captured = new Set();
  const canvas = Object.assign(new EventTarget(), {
    style:{}, clientHeight:600,
    setPointerCapture(id) { captured.add(id); },
    hasPointerCapture(id) { return captured.has(id); },
    releasePointerCapture(id) { captured.delete(id); },
  });
  const view = new View();
  const active = attachControls(canvas, view, () => {}, viewport);
  function send(type, pointerId, x) {
    canvas.dispatchEvent(Object.assign(new Event(type), {button:0, pointerId, clientX:x, clientY:20}));
  }
  function scale(value) {
    viewport.scale = value;
    viewport.dispatchEvent(new Event('resize'));
  }
  send('pointerdown',1,10);
  assert.ok(active());
  scale(1.02);
  assert.equal(canvas.style.touchAction, 'auto');
  assert.equal(captured.size, 0);
  assert.ok(!active());
  send('pointerdown',2,20);
  send('pointerdown',3,40);
  send('pointermove',3,60);
  assert.equal(view.fov,60);
  assert.equal(view.bearing,270);
  assert.ok(!active());
  scale(1.01);
  assert.notEqual(canvas.style.touchAction, 'auto');
  send('pointerdown',4,20);
  send('pointerdown',5,40);
  send('pointermove',5,60);
  assert.equal(view.fov,30);
  assert.doesNotThrow(() => attachControls(new EventTarget(), new View(), () => {}, null));
});
