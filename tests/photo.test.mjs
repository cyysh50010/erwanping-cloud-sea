import assert from 'node:assert/strict';
import test from 'node:test';
import { photoSize, setupPhoto, takePhoto } from '../site/js/photo.js';

test('photo uses display pixels and scales complete star sprites after the two-pixel minimum', () => {
  for (const [w,h,ratio,screen,x,y] of [
    [1920,1080,1,1920,1920,1080], [1920,1080,2,1920,2560,1440],
    [393,852,3,294,1179,2556], [768,1366,3,576,1439,2560],
  ]) {
    const {width,height,scale} = photoSize({ clientWidth:w, clientHeight:h, width:screen },ratio);
    assert.deepEqual([width,height],[x,y]);
    assert.equal(scale,x/screen);
    for (const d of [1.2, 7.3]) {
      const diameter = Math.max(2,d);
      assert.ok(Math.abs(diameter*scale/width - diameter/screen) < 1e-12);
    }
  }
});

test('a stopped scene is repainted at screen resolution in the same click, even if copying fails', async () => {
  const events = [], stars = { value: 1 }, button = {}, notice = {};
  const canvas = { clientWidth: 393, clientHeight: 852, width: 294, height: 639 };
  const renderer = {
    domElement: canvas, getPixelRatio: () => .75,
    setDrawingBufferSize(w,h,dpr) {
      canvas.width = Math.floor(w*dpr);
      canvas.height = Math.floor(h*dpr);
    },
  };
  let fail;
  const ctx = {
    drawImage(source) {
      assert.equal(source,canvas);
      events.push('copy');
      if (fail) throw Error('copy failed');
    },
  };
  const previous = [globalThis.document, globalThis.devicePixelRatio];
  globalThis.devicePixelRatio = 3;
  globalThis.document = {
    querySelector: selector => selector === '#photo' ? button : notice,
    createElement: () => ({
      getContext: () => ctx,
      toBlob(cb) { events.push('encode'); cb(null); },
    }),
  };
  try {
    const paint = () => events.push([canvas.width,canvas.height,stars.value]);
    setupPhoto(renderer, stars, paint, () => '2026-12-21 17:00:00', {hidden:true});
    for (fail of [false,true]) {
      events.length = 0;
      const done = button.onclick();
      const expected = [[1179,2556,1179/294], 'copy', [294,639,1]];
      if (!fail) expected.push('encode');
      assert.deepEqual(events,expected);
      await done;
      assert.equal(button.disabled,false);
    }
  } finally {
    [globalThis.document,globalThis.devicePixelRatio] = previous;
  }
});

for (const mode of ['share','cancel','reject','absent','unsupported','desktop','fail','no blob']) {
  test('photo save: ' + mode, async () => {
    const button = {disabled:false}, events = [];
    const blob = new Blob(['frame'],{type:'image/png'});
    const check = f => {
      assert.ok(button.disabled);
      assert.equal(f.name,'二萬平雲海_2026-12-21_1700.png');
      assert.equal(f.type,'image/png');
      assert.equal(f.size,blob.size);
    };
    const device = {
      maxTouchPoints: mode === 'desktop' ? 0 : 5,
      canShare: ({files}) => files.length === 1 && mode !== 'unsupported' && mode !== 'fail',
      async share({files}) {
        check(files[0]);
        events.push('share');
        if (mode === 'cancel') throw new DOMException('cancel','AbortError');
        if (mode === 'reject') throw new DOMException('refused','NotAllowedError');
      },
    };
    if (mode === 'absent') delete device.share;
    const download = file => {
      check(file);
      events.push('download');
      if (mode === 'fail') throw Error();
    };
    const snap = async () => {
      assert.ok(button.disabled);
      return mode === 'no blob' ? null : blob;
    };
    await takePhoto(button, snap, '2026-12-21 17:00:42', () => events.push('notice'), device, download);
    const expected = {
      share:['share'], cancel:['share'], reject:['share','download'],
      fail:['download','notice'], 'no blob':['notice'],
    };
    assert.deepEqual(events, expected[mode] ?? ['download']);
    assert.equal(button.disabled,false);
  });
}
