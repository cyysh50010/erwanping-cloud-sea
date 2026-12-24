import test from 'node:test';
import assert from 'node:assert/strict';
import { Box3, Matrix4, Vector3, Raycaster } from '../site/vendor/three/three.module.js';
import { createTerrain } from '../site/js/terrain.js';
import { deckFor } from '../site/js/rail.js';
import { selectQuality } from '../site/js/quality.js';
import { skySettings } from '../site/js/sky-colors.js';
import { nightLight } from '../site/js/night.js';
import { weatherAt } from '../site/js/weather.js';
import { field } from './terrain-fixture.mjs';

const floor = field.height(0, 0);
const close = (a, b) => assert.ok(Math.abs(a - b) <= .01, a + ' vs ' + b);
const deck = (q, query = '') => deckFor(new URLSearchParams(query), q);

test('only debug=1&rail=0 removes the entire platform and preserves the old terrain', () => {
  const q = selectQuality('high');
  for (const query of ['', 'rail=0', 'debug=0&rail=0', 'debug=1&rail=1']) assert.ok(deck(q, query));
  const off = deck(q, 'debug=1&rail=0');
  assert.ok(!off);
  const bare = createTerrain(field, q.grid, off);
  assert.equal(bare.children.length, 0);
  const down = new Raycaster(new Vector3(0, floor + 1.6, 0), new Vector3(0, -1, 0));
  close(down.intersectObject(bare)[0].distance, 1.6);
});

for (const [quality, north, groups, limit] of [['high', 29, 13, 15000], ['low', 15.5, 8, 8000]]) {
  const q = selectQuality(quality);
  const terrain = createTerrain(field, q.grid, deck(q));
  const rail = terrain.children[0];
  test(quality + ' deck and all X rails have the specified dimensions', () => {
    const unit = new Box3().setFromBufferAttribute(rail.geometry.attributes.position);
    const boxes = [];
    for (let i = 0; i < rail.count; i++) {
      const matrix = new Matrix4();
      rail.getMatrixAt(i, matrix);
      const box = unit.clone().applyMatrix4(matrix);
      const size = box.getSize(new Vector3()), p = box.getCenter(new Vector3());
      boxes.push({ box, size, p, matrix });
    }
    const slab = boxes.find(b => b.size.x > 1);
    close(slab.box.min.x, -3.3);
    close(slab.box.max.x, 2.5);
    close(slab.box.min.z, -north);
    close(slab.box.max.z, 7);
    close(slab.box.max.y, floor);
    close(slab.size.y, .3);
    const posts = boxes.filter(b => b.size.y > 1).sort((a,b) => b.p.z - a.p.z);
    assert.equal(posts.length, groups * 4);
    for (let i = 0; i < posts.length; i++) {
      const {p, size, box} = posts[i];
      close(p.x, -3);
      close(size.z, .12);
      close(box.min.y, floor);
      close(p.z, (2 - Math.floor(i / 4)) * 2.72 + (1.5 - i % 4) * .82);
      if (i && i % 4 === 0) close(posts[i-1].box.min.z - box.max.z, .14);
    }
    for (let g = 0; g < groups; g++) {
      const z = (2 - g) * 2.72;
      const bars = boxes.filter(b => b.size.z > 2 && Math.abs(b.p.z - z) < .01);
      assert.equal(bars.length, 3);
      for (const h of [.16, .94, 1.16]) {
        const bar = bars.find(b => Math.abs(b.p.y - floor - h) < .01);
        close(bar.size.y, .08);
        close(bar.p.x, -3);
        if (h === 1.16) { close(bar.box.max.y, floor + 1.2); close(bar.size.z, 2.58); }
      }
      for (const center of [z - .82, z, z + .82]) {
        const cross = boxes.filter(b => b.size.y > .5 && b.size.y < 1 && Math.abs(b.p.z - center) < .01);
        assert.equal(cross.length, 2);
        assert.ok(cross[0].matrix.elements[9] * cross[1].matrix.elements[9] < 0);
        for (const b of cross) {
          close(new Vector3().setFromMatrixColumn(b.matrix, 1).length(), .1);
          close(b.p.y, floor + .55);
        }
      }
    }
    const count = rail.geometry.index.count / 3 * rail.count + (terrain.geometry.index.count - createTerrain(field, q.grid).geometry.index.count) / 3;
    assert.ok(count > 0 && count <= limit);
    assert.ok(rail.material.depthTest && rail.material.depthWrite && !rail.material.transparent);
  });

  test(quality + ' terrain cut stays outside slab and retains every uphill edge', () => {
    const {index, attributes:{position:p}} = terrain.geometry;
    const top = new Vector3(), mid = new Vector3(), edge = new Vector3();
    let walls = 0;
    for (let i = 0; i < index.count; i += 3) {
      const a = index.getX(i), b = index.getX(i+1), c = index.getX(i+2);
      if (Math.abs(p.getX(a)) > 81 || Math.abs(p.getZ(a)) > 81) continue;
      top.fromBufferAttribute(p,a);
      mid.fromBufferAttribute(p,b);
      edge.fromBufferAttribute(p,c);
      const normal = new Vector3().subVectors(mid,top).cross(new Vector3().subVectors(edge,top));
      assert.ok(normal.y >= -1e-4 && normal.length() > 1e-7);
      if (Math.abs(normal.y) < 1e-5) walls++;
      for (let u = 0; u <= 20; u++) for (let v = 0; v <= 20-u; v++) {
        const x = (top.x*u + mid.x*v + edge.x*(20-u-v))/20;
        const z = (top.z*u + mid.z*v + edge.z*(20-u-v))/20;
        assert.ok(x <= -3.2999 || x >= 2.4999 || z >= 6.9999 || z <= -north+.0001);
      }
    }
    assert.ok(walls > 0);
    const old = createTerrain(field, q.grid);
    const down = new Vector3(0,-1,0);
    for (const [x,z] of [[2.5,0],[2.5,5],[-2.9,7],[0,7],[2,7]]) {
      const origin = new Vector3(x, floor + 5, z);
      const y = new Raycaster(origin, down).intersectObject(old)[0].point.y;
      const start = new Vector3(0, floor + (y - floor)/2, 0);
      const hit = new Raycaster(start, new Vector3(x,0,z).normalize()).intersectObject(terrain, false)[0];
      close(hit.distance, Math.hypot(x,z));
    }
  });

  test(quality + ' north and northeast edges meet the bank in the camera view', () => {
    const eye = new Vector3(0, floor + 1.6, 0);
    const bare = createTerrain(field, q.grid);
    const height = (object,x,z) => new Raycaster(new Vector3(x,floor+8,z), new Vector3(0,-1,0))
      .intersectObject(object,false)[0].point.y;
    for (const [x,z,dx,dz] of [[0,-north,0,-1],[-1,-north,0,-1],[2,-north,0,-1],
      [2.5,-north+.1,1,0],[2.5,-north/2,1,0],[2.5,-6,1,0]]) {
      const direction = new Vector3(x+dx*.01, -1.6, z+dz*.01);
      const expected = direction.length();
      const hit = new Raycaster(eye, direction.normalize()).intersectObject(terrain,false)[0];
      assert.ok(hit && Math.abs(hit.distance-expected) < .1, 'gap at ' + x + '/' + z);
      assert.ok(height(terrain,x+dx*.01,z+dz*.01) >= floor-.01);
      close(height(terrain,x+dx*4,z+dz*4),height(bare,x+dx*4,z+dz*4));
    }
    close(height(terrain,-4,0),height(bare,-4,0));
    assert.ok(height(bare,0,-north) < floor-2);
  });

  test(quality + ' deck and rails use the very same illumination as the ground', () => {
    const ground = terrain.material.uniforms, wood = rail.material.uniforms;
    for (const key of ['sunlight','ambient','direct','sunDirection','moonDirection','moonlight','brightness','overcast']) {
      assert.ok(ground[key] && wood[key] === ground[key], key);
    }
    for (let i = -300; i <= 600; i++) {
      ground.sunlight.value = skySettings(i/10).sunlight;
      assert.equal(wood.sunlight.value, ground.sunlight.value);
    }
    for (let i = -100; i <= 600; i++) {
      ground.moonlight.value = nightLight(-18, {altitude:i/10, fraction:1}).light;
      assert.equal(wood.moonlight.value, ground.moonlight.value);
    }
    const types = ['clear','fog','rain','storm'];
    for (const src of types) for (const dest of types) {
      const from = weatherAt(null, src, 10, 1800);
      for (let i = 0; i <= 100; i++) {
        const air = weatherAt(from, dest, i/10, 1800);
        for (const key of ['overcast','brightness']) {
          ground[key].value = air[key];
          assert.equal(wood[key].value, air[key]);
        }
      }
    }
  });
}
