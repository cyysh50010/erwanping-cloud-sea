import test from 'node:test';
import assert from 'node:assert/strict';
import { Matrix4, ZeroFactor, OneFactor } from '../site/vendor/three/three.module.js';
import { field } from './terrain-fixture.mjs';
import { createTerrain } from '../site/js/terrain.js';
import { deckFor } from '../site/js/rail.js';
import { selectQuality } from '../site/js/quality.js';
import { viewpoint, earthRadius } from '../site/js/config.js';
import { eyePosition } from '../site/js/geo.js';
import { createTrees, plantTrees, treesEnabled } from '../site/js/trees.js';
import { bakeTrees } from '../site/js/tree-atlas.js';

const eye = eyePosition(field, viewpoint).y, rad = Math.PI / 180;
const reference = [7,15,23,29,31,33,33,33,33,32,31,28,22,21,19,11,7,-4,-9,-13,-14,-11,-7,-1];
const c = Math.cos(17*rad), s = Math.sin(17*rad);

// Independently intersect the actual triangles, including the 1 m lip and seams.
function surface({index, attributes: {position: p}}) {
  const bins = new Map(), cell = v => Math.floor(v/20);
  for (let i=0; i<index.count; i+=3) {
    const j = index.getX(i);
    if (Math.max(Math.abs(p.getX(j)),Math.abs(p.getZ(j)))>1050) continue;
    const face = [j,index.getX(i+1),index.getX(i+2)].map(k=>[p.getX(k),p.getY(k),p.getZ(k)]);
    const xs = face.map(v=>cell(v[0])), zs = face.map(v=>cell(v[2]));
    for (let u=Math.min(...xs);u<=Math.max(...xs);u++) {
      for (let v=Math.min(...zs);v<=Math.max(...zs);v++) {
        const key = u*1000+v;
        if (!bins.has(key)) bins.set(key,[]);
        bins.get(key).push(face);
      }
    }
  }
  return (x,z)=>{
    const side=(a,b)=>(b[2]-a[2])*(x-a[0])-(b[0]-a[0])*(z-a[2]);
    for (const [a,b,d] of bins.get(cell(x)*1000+cell(z))) {
      const l=side(b,d), m=side(d,a), n=side(a,b);
      if (Math.min(l,m,n)>=-1e-7) return (l*a[1]+m*b[1]+n*d[1])/(l+m+n);
    }
    throw Error('No ground at '+x+','+z);
  };
}

// Capture only the painted triangles. Sample four points per texel to find
// the silhouette after the renderer crops the transparent margins.
function silhouette(p, width, height, viewport) {
  const coverage = new Uint8Array(width*height);
  const x=i=>(p.getX(i)*2+.5)*width, y=i=>p.getY(i)*viewport;
  for (let i=0;i<p.count;i+=3) {
    const ax=x(i), ay=y(i), bx=x(i+1), by=y(i+1), cx=x(i+2), cy=y(i+2);
    const left=Math.max(0,Math.floor(Math.min(ax,bx,cx))), right=Math.min(width,Math.ceil(Math.max(ax,bx,cx)));
    const bottom=Math.max(0,Math.floor(Math.min(ay,by,cy))), top=Math.min(height,Math.ceil(Math.max(ay,by,cy)));
    for (let v=bottom;v<top;v++) for (let u=left;u<right;u++) {
      const k=v*width+u;
      if (coverage[k]===15) continue;
      for (let j=0;j<4;j++) {
        const a=u+[3,7,1,5][j]/8, b=v+(2*j+1)/8;
        const ab=(a-ax)*(by-ay)-(b-ay)*(bx-ax), bc=(a-bx)*(cy-by)-(b-by)*(cx-bx);
        const ca=(a-cx)*(ay-cy)-(b-cy)*(ax-cx);
        if (Math.min(ab,bc,ca)>=0 || Math.max(ab,bc,ca)<=0) coverage[k]|=1<<j;
      }
    }
  }
  let left=1, right=-1, top=0;
  for (let i=0;i<coverage.length;i++) {
    const mask=coverage[i];
    if (!(mask & (mask-1))) continue;
    const x=((i%width+.5)/width-.5)*.5/.97, y=((Math.floor(i/width)+.5)/height-.002)/.96;
    if (Math.abs(x)>.25 || y<0) continue;
    left=Math.min(left,x);
    right=Math.max(right,x);
    top=Math.max(top,y);
  }
  assert.ok(right>left && top>0);
  return {left,right,top};
}

function atlas(height, fail=false) {
  const shapes=[], disposed=new Set(), copies=[];
  let target, material, geometry, alpha=1;
  const renderer={
    getClearAlpha:()=>alpha, setClearAlpha:a=>alpha=a,
    getRenderTarget:()=>null, setRenderTarget:t=>target=t,
    render(scene) {
      const mesh=scene.children[0];
      if (!material) {
        material=mesh.material;
        material.addEventListener('dispose',()=>disposed.add(material));
        const buffer=target;
        buffer.addEventListener('dispose',()=>disposed.add(buffer));
      }
      if (geometry!==mesh.geometry) {
        geometry=mesh.geometry;
        geometry.addEventListener('dispose',e=>disposed.add(e.target));
        if (fail) throw Error('interrupted');
        shapes.push(silhouette(geometry.attributes.position,target.width,target.height,target.viewport.w));
      }
    },
    copyTextureToTexture(src,dst,region,at) {
      copies.push([src,dst,at.x,at.y]);
    },
  };
  if (fail) assert.throws(()=>bakeTrees(renderer,height),/interrupted/);
  else {
    const bounds=[];
    const maps=bakeTrees(renderer,height,bounds);
    assert.equal(bounds.length,8);
    let cropped=0;
    shapes.forEach(({left,right,top},i)=>{
      const {x,y,z}=bounds[i];
      assert.ok(x<=left && y>=right && z>=top,'unclipped silhouette '+i);
      const full=i>5?.5:1;
      assert.ok(x>=-.25 && y<=.25 && z<=full);
      cropped+=(y-x)*z;
    });
    assert.ok(cropped<3.5,'omit empty borders');
    assert.equal(shapes.length,8);
    assert.equal(copies.length,16);
    for (const map of maps) {
      const tiles=copies.filter(([src,dst])=>src!==map && dst===map);
      assert.equal(new Set(tiles.map(([, ,x,y])=>[x,y].join())).size,8);
      assert.ok(map.generateMipmaps && map.mipmapsAutoUpdate);
    }
  }
  assert.equal(alpha,1);
  assert.equal(target,null);
  assert.equal(disposed.size,fail?3:10);
  return shapes;
}

test('atlas disposes temporary GPU resources even on interruption',()=>atlas(512,true));

test('the north track end keeps the woodland floor as the grass fades',()=>{
  // At az=27, alt=2, fov=15 the exposed ground is about 60 m away,
  // 16 m outside the track bed. Both colour transitions overlap there.
  for (const name of ['high','low']) {
    const q=selectQuality(name);
    for (const query of ['','debug=1&trees=0','debug=1&rail=0']) {
      const params=new URLSearchParams(query), deck=deckFor(params,q);
      const terrain=createTerrain(field,q.grid,deck,treesEnabled(params,deck));
      const shader=terrain.material.fragmentShader;
      const legacy=/base\s*=\s*mix\(forest,\s*base,/;
      assert.equal(legacy.test(shader),query==='debug=1&trees=0',name+' '+query);
      if (!query) {
        const woodland=shader.indexOf('vec3(.05,.08,.034)');
        const grass=shader.indexOf('smoothstep(30.,70.,length(q))');
        assert.ok(woodland>=0 && grass>woodland && shader.indexOf('base=mix(base,gravel')>grass);
      }
    }
  }
});

test('debug can suppress planting and both grass colours independently of the rail',()=>{
  const q=selectQuality('high');
  for (const [query,enabled,rail] of [['',true,true],['trees=0',true,true],['debug=0&trees=0',true,true],
    ['debug=1',true,true],['debug=1&trees=0',false,true],['debug=1&rail=0',false,false]]) {
    const params=new URLSearchParams(query), deck=deckFor(params,q);
    assert.equal(treesEnabled(params,deck),enabled);
    const terrain=createTerrain(field,q.grid,deck,enabled);
    assert.equal(terrain.children.length,Number(rail));
    const shader=terrain.material.fragmentShader;
    assert.equal(shader.includes('vec3(.05,.08,.034)'),enabled);
    assert.equal(shader.includes('vec3(.10,.135,.045)'),enabled);
    assert.equal(shader.includes('gravel'),rail);
  }
});

const runs=['high','low'].map(name=>{
  const q=selectQuality(name);
  const terrain=createTerrain(field,q.grid,deckFor(new URLSearchParams(),q),true);
  const plant=()=>plantTrees(field.height,eye,q.grid[0].step);
  return {name,terrain,plant,...plant()};
});

for (const {name,terrain,plant,planted,visible} of runs) {
  test(name+' planting is repeatable and rooted outside the road and cliffs',t=>{
    assert.deepEqual(plant(),{planted,visible});
    const ground=surface(terrain.geometry);
    const roots=new Set(planted);
    assert.ok(visible.length>0 && visible.every(tree=>roots.has(tree)));
    let min=Infinity,max=-Infinity,steepest=0;
    for (const {x,z,d,y,h} of planted) {
      assert.ok(d>0 && d<=900 && h>0);
      const w=-c*x-s*z, along=c*z-s*x;
      assert.ok(w>3.35 || w< -2.6 || along>10 || along< -45);
      const depth=ground(x,z)-y;
      min=Math.min(min,depth);
      max=Math.max(max,depth);
      if (d>130) {
        const dx=ground(x+20,z)-ground(x-20,z), dz=ground(x,z+20)-ground(x,z-20);
        steepest=Math.max(steepest,Math.atan2(Math.hypot(dx,dz),40)/rad);
      }
    }
    t.diagnostic(JSON.stringify({planted:planted.length,visible:visible.length,min,max,steepest}));
    assert.ok(min>=0 && max<=.8 && steepest<=48);
  });
}

test('both qualities retain the same foreground layout and species',()=>{
  const layout=run=>run.planted.filter(t=>t.d<=130).map(({x,z,tile,flip,tint,hue})=>[x,z,tile,flip,tint,hue]);
  assert.deepEqual(layout(runs[0]),layout(runs[1]));
  const crowns=run=>run.planted.filter(t=>t.d<=130 && t.tile<6);
  const low=crowns(runs[1]);
  crowns(runs[0]).forEach(({y,h,wide},i)=>{
    assert.ok(Math.abs(y+h-low[i].y-low[i].h)<.001);
    assert.ok(Math.abs(wide*h-low[i].wide*low[i].h)<.001);
  });
});

test('painted treetops match all 24 sectors and stay below the far edge of the top rail',t=>{
  const results=runs.map(({name,terrain,visible})=>{
    const shapes=atlas(name==='high'?1024:512);
    const rail=terrain.children[0], m=new Matrix4();
    let edge,bar;
    for (let i=0;i<rail.count;i++) {
      rail.getMatrixAt(i,m);
      const v=m.elements;
      if (Math.abs(v[14])<.001 && v[10]>2 && v[13]>eye-.5) {
        edge=-v[12]+v[0]/2;
        bar=v[13]+v[5]/2;
      }
    }
    assert.ok(edge && bar);
    const heights=reference.map(()=>-90);
    let margin=Infinity,front=0,lone;
    assert.equal(new Set(visible.map(tree=>tree.tile)).size,8);
    for (const {x,y,z,d,h,wide,tile} of visible) {
      const shape=shapes[tile], az=(Math.atan2(x,-z)/rad+360)%360;
      const alt=Math.atan2(y+h*shape.top-eye-d*d/(2*earthRadius),d)/rad;
      if (tile===3) {
        assert.ok(!lone);
        const width=(Math.atan2(shape.right*h*wide,d)-Math.atan2(shape.left*h*wide,d))/rad;
        lone={az,alt,width};
        assert.ok(Math.abs(az-257)<=2 && Math.abs(alt)<=1.5 && width<=12);
        continue;
      }
      const sector=Math.round(az/15)%24;
      heights[sector]=Math.max(heights[sector],alt);
      if (az>=262 && az<=315) {
        const distance=edge/Math.cos((az-287)*rad);
        margin=Math.min(margin,Math.atan2(bar-eye,distance)/rad-alt);
        front++;
      }
    }
    t.diagnostic(JSON.stringify({name,heights:heights.map(v=>+v.toFixed(2)),lone,front,margin}));
    assert.ok(lone && front>0 && margin>=0);
    return heights;
  });
  reference.forEach((expected,i)=>{
    for (const heights of results) assert.ok(Math.abs(heights[i]-expected)<=4,'sector '+15*i);
    assert.ok(Math.abs(results[0][i]-results[1][i])<=3,'quality difference at '+15*i);
  });
});

test('trees and ground use identical fog distance, cloud cover and weather parameters',()=>{
  const q=selectQuality('low'), terrain=runs[1].terrain;
  const ground=terrain.material.uniforms;
  const renderer={getRenderTarget:()=>null,getClearAlpha:()=>1,setClearAlpha(){},
    setRenderTarget(){},render(){},copyTextureToTexture(){}};
  const mesh=createTrees(renderer,field,{y:eye},q,ground);
  const uniforms=mesh.material.uniforms;
  for (const key of ['sunlight','sunDirection','ambient','direct','moonlight','moonDirection','overcast',
      'brightness','flash','fogDensity','fogColor','overhead','sea','amount','cloudTop','earth','screen']) {
    assert.ok(ground[key] && uniforms[key]===ground[key],key);
  }
  // Curvature affects fog distance. Cloud coverage must use the unprojected altitude.
  const atmosphere=shader=>shader.slice(shader.indexOf('vec3 ray;',shader.indexOf('void main()')),shader.lastIndexOf('}')).replace(/\s/g,'');
  const fragment=atmosphere(mesh.material.fragmentShader);
  assert.ok(fragment.includes('projected.y-=dot(p.xz,p.xz)'));
  assert.ok(fragment.includes('cloudTop+80.*(cloud.a-.5)-p.y'));
  assert.equal(fragment,atmosphere(terrain.material.fragmentShader));
  assert.equal(uniforms.bounds.value.length,8);
  assert.match(mesh.material.vertexShader,/bounds\[int\(tile\)\]/);
  assert.ok(mesh.material.depthTest && mesh.material.depthWrite && mesh.material.alphaToCoverage);
  assert.equal(mesh.material.blendSrcAlpha,ZeroFactor);
  assert.equal(mesh.material.blendDstAlpha,OneFactor);
});
