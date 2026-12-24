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
import { execFileSync } from 'node:child_process';
import * as config from '../site/js/config.js';

const floor = field.height(0, 0);
const close = (a, b) => assert.ok(Math.abs(a - b) <= .01, a + ' vs ' + b);
const deck = (q, query = '') => deckFor(new URLSearchParams(query), q);

test('only debug=1&rail=0 removes the entire foreground and preserves the old terrain', () => {
  const q = selectQuality('high');
  for (const query of ['', 'rail=0', 'debug=0&rail=0', 'debug=1&rail=1']) assert.ok(deck(q, query));
  const off = deck(q, 'debug=1&rail=0');
  assert.ok(!off);
  const bare = createTerrain(field, q.grid, off);
  assert.equal(bare.children.length, 0);
  const down = new Raycaster(new Vector3(0, floor + 1.6, 0), new Vector3(0, -1, 0));
  close(down.intersectObject(bare)[0].distance, 1.6);
});

const angle = 17*Math.PI/180, c = Math.cos(angle), s = Math.sin(angle);
function grade(z) {
  const u = Math.max(0, Math.abs(z)-6);
  return floor + Math.sign(z)*.042*(u <= 8 ? u*u/16 : u-4);
}

// Index the actual triangles under the sampling area, independently of terrain generation.
function surface(mesh) {
  const { index, attributes: {position} } = mesh.geometry;
  const bins = new Map(), edges = new Map(), vertices = new Map();
  const bin = x => Math.floor(x/4);
  for(let i=0; i<index.count; i+=3) {
    const ids = [0,1,2].map(j => index.getX(i+j));
    const [a,b,d] = ids.map(j => new Vector3().fromBufferAttribute(position,j));
    if(Math.abs(a.x)>200 || Math.abs(a.z)>200) continue;
    const n = b.clone().sub(a).cross(d.clone().sub(a));
    assert.ok(n.y>0, 'vertical, inverted or degenerate face');
    const slope = Math.atan2(Math.hypot(n.x,n.z),n.y)*180/Math.PI;
    const face = {a,b,d,n,slope};
    for(const [j,id] of ids.entries()) {
      const other=ids[(j+1)%3], key=[Math.min(id,other),Math.max(id,other)].join('/');
      edges.set(key,(edges.get(key)||0)+1);
      vertices.set(id,[a,b,d][j]);
    }
    for(let x=bin(Math.min(a.x,b.x,d.x));x<=bin(Math.max(a.x,b.x,d.x));x++) {
      for(let z=bin(Math.min(a.z,b.z,d.z));z<=bin(Math.max(a.z,b.z,d.z));z++) {
        const key=x*1000+z;
        if(!bins.has(key)) bins.set(key,[]);
        bins.get(key).push(face);
      }
    }
  }
  const at = (x,z) => {
    const left = (a,b) => (b.z-a.z)*(x-a.x) >= (b.x-a.x)*(z-a.z)-1e-7;
    const group=bins.get(bin(x)*1000+bin(z));
    for(const {a,b,d,n,slope} of group) {
      if(left(a,b) && left(b,d) && left(d,a)) {
        return {y:a.y-((x-a.x)*n.x+(z-a.z)*n.z)/n.y,slope};
      }
    }
    throw Error('hole at '+x+'/'+z);
  };
  return {at,edges,vertices};
}

test('height resources match v1.4 git blobs', () => {
  for(const [name,hash] of [['terrain-v2.bin','7d6b59a47997975da5600b49200ed3e60073c16b'],
    ['terrain.json','7691181118669b1a27518e131337529551cbda56']]) {
    const blob = execFileSync('git',['hash-object','site/data/'+name],{cwd:new URL('../',import.meta.url)});
    assert.equal(blob.toString().trim(),hash);
  }
});

// At 270 degrees, project the actual wood into the marked 1920 x 1080 view.
// Count only the first 21 metres beyond the ballast, excluding the distant hillside.
function nearGrass(rail, at, x0, y0, x1, y1) {
  const f=540*Math.sqrt(3), eye=floor+1.6, blocked=new Uint8Array(1920*1080);
  const {index,attributes:{position}}=rail.geometry;
  const matrix=new Matrix4();
  rail.updateMatrix();
  for(let i=0;i<rail.count;i++) {
    rail.getMatrixAt(i,matrix);
    if (matrix.elements[12]>-2.9) continue;
    matrix.premultiply(rail.matrix);
    const points=Array.from({length:position.count},(_,j)=>{
      const {x,y,z}=new Vector3().fromBufferAttribute(position,j).applyMatrix4(matrix);
      if(x>=-1) return null;
      return [960+f*z/x,540+f*(y-eye)/x];
    });
    if(points.includes(null)) continue;
    for(let j=0;j<index.count;j+=3) {
      const v=[0,1,2].map(k=>points[index.getX(j+k)]);
      const xs=v.map(a=>a[0]), ys=v.map(a=>a[1]);
      for(let row=Math.max(y0,Math.floor(Math.min(...ys)));row<Math.min(y1,Math.max(...ys));row++){
        for(let col=Math.max(x0,Math.floor(Math.min(...xs)));col<Math.min(x1,Math.max(...xs));col++){
          const signs=v.map(([x,y],k)=>{
            const [u,w]=v[(k+1)%3];
            return (col+.5-x)*(w-y)-(row+.5-y)*(u-x);
          });
          if(Math.min(...signs)>=0 || Math.max(...signs)<=0) blocked[row*1920+col]=1;
        }
      }
    }
  }
  let count=0;
  for(let x=x0;x<x1;x++){
    const k=(959.5-x)/f, across=c-s*k, start=3.35/across, end=24.35/across;
    const row=d=>540+f*(eye-at(-d,k*d).y)/d;
    const bottom=row(start);
    let top=Math.min(bottom,row(end));
    for(const rate of [1,Math.abs(k),Math.abs(k-1)]) {
      for(let i=Math.ceil(start*rate);i<end*rate;i++) top=Math.min(top,row(i/rate));
    }
    for(let y=y0;y<y1;y++) if(y+.5>=top && y+.5<bottom && !blocked[y*1920+x]) count++;
  }
  return count;
}

for (const [quality, groups, limit] of [['high', 13, 15000], ['low', 8, 8000]]) {
  const q = selectQuality(quality);
  const terrain = createTerrain(field, q.grid, deck(q));
  const rail = terrain.children[0];
  const old = createTerrain(field,q.grid,deck(q,'debug=1&rail=0'));
  const localHeight = (at,x,z) => at(c*x-s*z,s*x+c*z).y;

  test(quality + ' angled X rails, steel, sleepers, drain and ballast', t => {
    assert.ok(Math.abs(rail.rotation.y+angle) <= .1*Math.PI/180, 'bearing 17 degrees');
    const {at} = surface(terrain);
    const unit = new Box3().setFromBufferAttribute(rail.geometry.attributes.position);
    const boxes = [];
    for (let i = 0; i < rail.count; i++) {
      const matrix = new Matrix4();
      rail.getMatrixAt(i, matrix);
      const box = unit.clone().applyMatrix4(matrix);
      const size = box.getSize(new Vector3()), p = box.getCenter(new Vector3());
      boxes.push({ box, size, p, matrix });
    }
    const posts = boxes.filter(b => b.size.y > 1).sort((a,b) => b.p.z - a.p.z);
    assert.equal(posts.length, groups * 4);
    for (let i = 0; i < posts.length; i++) {
      const {p, size, box, matrix} = posts[i];
      close(p.x, -3);
      close(size.z, .12);
      close(size.x, .12);
      close(matrix.elements[4],0);
      close(matrix.elements[6],0);
      close(box.min.y, localHeight(at,p.x,p.z));
      close(p.z, (2 - Math.floor(i / 4)) * 2.72 + (1.5 - i % 4) * .82);
      if (i && i % 4 === 0) close(posts[i-1].box.min.z - box.max.z, .14);
    }
    for (let g = 0; g < groups; g++) {
      const z = (2 - g) * 2.72;
      const bars = boxes.filter(b => b.size.z > 2 && Math.abs(b.p.z - z) < .01);
      const y = localHeight(at,-3,z);
      assert.equal(bars.length, 3);
      for (const h of [.16, .94, 1.16]) {
        const bar = bars.find(b => Math.abs(b.p.y - y - h) <= .01);
        assert.ok(bar,'missing bar '+z+'/'+h);
        close(bar.matrix.elements[5], .08);
        close(bar.p.x, -3);
        if (h === 1.16) { close(bar.p.y+.04, y+1.2); close(bar.size.z, 2.58); }
      }
      for (const center of [z - .82, z, z + .82]) {
        const cross = boxes.filter(b => b.size.y > .5 && b.size.y < 1 && Math.abs(b.p.z - center) < .01);
        assert.equal(cross.length, 2);
        assert.ok(cross[0].matrix.elements[9] * cross[1].matrix.elements[9] < 0);
        for (const b of cross) {
          close(new Vector3().setFromMatrixColumn(b.matrix, 1).length(), .1);
          close(b.p.y, localHeight(at,-3,center) + .55);
        }
      }
    }
    const tracks = [-1.65,-.84].map(x => boxes.filter(b=>Math.abs(b.p.x-x)<.01).sort((a,b)=>a.p.z-b.p.z));
    for(const run of tracks) {
      let z = -45;
      for(const b of run) {
        close(b.box.min.z,z);
        z=b.box.max.z;
        close(b.size.x,.05);
        close(b.matrix.elements[5],.094);
        for(const f of [-.5,0,.5]) {
          const bottom = new Vector3(0,-.5,f).applyMatrix4(b.matrix);
          const h=localHeight(at,bottom.x,bottom.z);
          assert.ok(bottom.y-h <= .01);
          if(bottom.z>=-42 && bottom.z<=7) close(bottom.y,h);
          if(bottom.z===-45 || bottom.z===10) assert.ok(bottom.y+.094 < h);
        }
      }
      close(z,10);
    }
    close(tracks[1][0].box.min.x-tracks[0][0].box.max.x,.76);
    const {west,east,north,south,walk,sleepers} = config.platform;
    assert.deepEqual([west,east,north,south],[3.35,2.6,45,10]);
    assert.deepEqual(walk,[2.45,2.95,.05,1]);
    assert.deepEqual(sleepers,[.6,1.5,.2]);
    // Verify the generated material as well as the settings it consumed.
    const shader=terrain.material.fragmentShader.replace(/\s/g,'');
    for(const expression of ['min(10.-z,z+45.)','min(3.35-w,w+2.6)',
      'w>2.45&&w<2.95','min(w-2.45,2.95-w)<0.05','fract(z/1.+.5)',
      'fract(z/0.6+.5)','abs(w-'+((1.65+.84)/2)+')<0.75','fwidth(z)']) {
      assert.ok(shader.includes(expression),expression);
    }
    assert.equal(old.children.length,0);
    assert.doesNotMatch(old.material.fragmentShader,/gravel/);
    const count = rail.geometry.index.count / 3 * rail.count + (terrain.geometry.index.count - old.geometry.index.count) / 3 + (quality==='high'?12:8);
    t.diagnostic('triangles including replacement and extra border faces '+count);
    assert.ok(count > 0 && count <= limit);
    assert.ok(rail.material.depthTest && rail.material.depthWrite && !rail.material.transparent);
  });

  test(quality + ' foreground grass through the X rails is at most half of 4015fb8', t => {
    const {at}=surface(terrain);
    const pixels=nearGrass(rail,at,350,785,1216,936);
    const baseline=quality==='high'?48668:48677;
    t.diagnostic(JSON.stringify({pixels,baseline}));
    assert.ok(pixels>0 && 2*pixels<=baseline);
  });

  test(quality + ' skirt joins original triangles, slopes and visible limits', t => {
    const {at,edges,vertices}=surface(terrain);
    const bare=surface(old).at;
    const width=q.grid[0].step;
    let frame=0, border=0, outside=0, err=0, visible=0, hidden=0, seen=0;
    for(const [key,count] of edges) {
      const [a,b]=key.split('/').map(i=>vertices.get(+i));
      if([a,b].every(v=>Math.max(Math.abs(v.x),Math.abs(v.z))<=100)) assert.equal(count,2,key);
    }
    for(const {x,y,z} of vertices.values()) {
      if(Math.abs(x)>width || z < -80 || z>width) continue;
      if(Math.abs(x)===width || z===-80 || z===width) {
        frame++;
        border=Math.max(border,Math.abs(y-bare(x,z).y));
      }
    }
    assert.equal(frame, (6*width+160)/4);
    // On this triangulation y is linear between grid crossings, including
    // the x+z diagonals. Test the whole sightline, ignoring the wood and rails.
    const occluded = (x,z,y) => {
      const eye=floor+1.6;
      for(const end of [Math.abs(x),Math.abs(z),Math.abs(x+z)]) {
        for(let k=1;k<end;k++) {
          const f=k/end;
          if(at(f*x,f*z).y>eye+(y-eye)*f+.000001) return true;
        }
      }
      return false;
    };
    for(let x=-100;x<=100;x+=.5) for(let z=-100;z<=100;z+=.5) {
      const {y,slope}=at(x,z);
      const w=-x*c-z*s, along=x*s-z*c;
      const dist=Math.hypot(Math.max(0,w-3.35,-2.6-w),Math.max(0,along-45,-10-along));
      if(dist>21) outside=Math.max(outside,Math.abs(y-bare(x,z).y));
      if(!dist) err=Math.max(err,Math.abs(y-grade(-along)));
      if(occluded(x,z,y)) hidden=Math.max(hidden,slope);
      else { visible=Math.max(visible,slope); seen++; }
    }
    // Include the oblique sides, which the half-metre lattice can narrowly miss.
    for (let j=-4500;j<=1000;j+=2) for (const x of [-3.35,2.6]) {
      err=Math.max(err,Math.abs(localHeight(at,x,j/100)-grade(j/100)));
    }
    t.diagnostic(JSON.stringify({frame,border,outside,err,visible,hidden,seen,samples:401*401}));
    assert.ok(border<=.001 && outside<=.01 && err<=.04);
    assert.ok(visible<=45 && hidden<=60);
  });

  test(quality + ' track, earth and wood use the very same illumination', () => {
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
