import * as THREE from '../vendor/three/three.module.js';
import { platform, earthRadius } from './config.js';
import { bed, sample, verge } from './rail.js';
import { smooth } from './weather.js';
import { lighting, layers } from './terrain.js';
import { fogShader, cloudFogShader } from './weather-colors.js';
import { bakeTrees, random } from './tree-atlas.js';

export function treesEnabled(params,deck) {
  return !!deck && !(params.get('debug')==='1' && params.get('trees')==='0');
}

const a=platform.bearing*Math.PI/180, c=Math.cos(a), s=Math.sin(a), deg=Math.PI/180;

// Highest elevation (degrees) that nearby tree tops may reach at each bearing,
// measured from the visitor's photos. The open valley stays below the railing.
const skyline=[[0,2],[8,7.5],[13,12],[21,16],[30,24],[38,29],[60,31],[100,33],[140,31],[157,29],
  [170,24],[180,19],[189,19],[200,20.5],[209,16],[215,12],[227,9],[238,4],[246,-2],[254,-10],[266,-14],
  [305,-14],[325,-11],[340,-7],[352,-1],[360,2]];
function limit(az) {
  const i=skyline.findIndex(p=>p[0]>=az), [x1,y1]=skyline[i], [x0,y0]=skyline[Math.max(0,i-1)];
  return x1===x0 ? y1 : y0+(y1-y0)*(az-x0)/(x1-x0);
}

// Distance of the forest edge east of the track, along the line (+ is south).
const edge=[[-300,6],[-62,7],[-45,10],[-20,19],[0,23],[18,17],[30,11],[44,7],[300,6]];
function forest(t) {
  const i=Math.max(1,edge.findIndex(p=>p[0]>=t)), [x0,y0]=edge[i-1], [x1,y1]=edge[i];
  return y0+(y1-y0)*(t-x0)/(x1-x0);
}

// Height of the ground as drawn, not the smoother source data.
function groundReader(height, step) {
  const floor=height(0,0), coarse=(x,z)=>sample(x,z,step,height);
  const road=(x,z)=>sample(x,z,4,(u,v)=>bed(u,v,coarse(u,v),floor));
  const lip=(x,z)=>verge(x,z,road(x,z),coarse(x,z),floor);
  return (x,z) => {
    if (Math.abs(x)<step && z>-80 && z<step) {
      return x>-16 && x<0 && z>-8 && z<12 ? sample(x,z,1,lip) : road(x,z);
    }
    return coarse(x,z);
  };
}

export function plantTrees(height, eyeY, step) {
  // Keep all random choices on the same reference grid, before visibility filtering.
  const ground=groundReader(height,layers[0].step), actual=groundReader(height,step), found=[];
  const r=random(7);
  function add(x,z,d,y,h,tile,wide=1,ceiling=Infinity) {
    const tree={x,z,d,y,h,tile,wide,flip:r()<.5?-1:1,tint:.8+.4*r(),hue:r()};
    if (step!==layers[0].step) {
      tree.y+=actual(x,z)-ground(x,z);
      // Anchor the nearby crowns in world space as the coarser ground moves.
      if (tile<6 && d<=130) {
        tree.h+=y-tree.y;
        tree.wide*=h/tree.h;
      } else tree.h=Math.min(h,ceiling-tree.y);
    }
    if (tree.h>0) found.push(tree);
  }
  const bearing=(x,z)=>(Math.atan2(x,-z)/deg+360)%360;
  const line=(w,t)=>[-c*w-s*t,-s*w+c*t];
  // Trees: about one every 3.7 m nearby (roughly the density of a thinned
  // plantation), opening up with distance where single trees cannot be told apart.
  for (const [from,to,cell] of [[0,130,3.7],[130,330,6],[330,900,10]]) {
    const n=Math.ceil(to/cell);
    for (let i=-n;i<n;i++) for (let j=-n;j<n;j++) {
      const x=(i+.12+.76*r())*cell, z=(j+.12+.76*r())*cell, d=Math.hypot(x,z), q=r(), v=r();
      if (d<from || d>=to) continue;
      const w=-c*x-s*z, t=c*z-s*x, az=bearing(x,z);
      const south=t>27, north=t<-52;
      if (!south && !north && w>-forest(t) && w<7) continue;
      if (north && Math.abs(w-2)<4 && d<60) continue;
      const y=ground(x,z)-.35;
      // Leave the cliffs bare.
      if (d>130 && Math.hypot(ground(x+20,z)-ground(x-20,z),ground(x,z+20)-ground(x,z-20))>44) continue;
      const west=smooth((w-2)/9)*(south&&d<70?.35:1);
      const broad=q<.04+.78*west;
      let h=broad ? 7+5*v : 12.5+7*v, ceiling;
      if (d<220) {
        ceiling=eyeY+d*Math.tan((limit(az)+(broad?1.5:3)*(v-.75))*deg);
        const cap=ceiling-y;
        if (cap<h*.42 && cap<3.2) continue;
        h=Math.min(h,cap);
      }
      const pick=broad ? 4+(v*2|0) : north||south||d>60 ? (v*2.99|0) : (v*1.99|0);
      add(x,z,d,y,h,h<3.4&&broad?7:pick,1+.12*r()+(d>330?.5:0),ceiling);
    }
  }
  // Silver grass and shrubs along the forest edge and just outside the fence.
  for (let i=-36;i<36;i++) for (let j=-44;j<40;j++) {
    const [x,z]=line((i+r())*1.3,(j+r())*1.5), d=Math.hypot(x,z), q=r(), v=r();
    const w=-c*x-s*z, t=c*z-s*x, wood=forest(t)+w;
    const patch=Math.sin(x*.31+2)*Math.sin(z*.27+x*.12)+.35*Math.sin(x*.9)*Math.sin(z*.8);
    const outside=w>3.75 && w<8, beyond=(t>15 && t<34 || t<-47) && w<8 && wood>-16;
    const fringe=w<-6 && wood>-16, under=wood<-3;
    if (d<5 || !outside && !beyond && !fringe) continue;
    const near=under ? .55 : beyond ? smooth((Math.abs(t)-14)/12) : smooth((9-wood)/8);
    if (outside ? q>.6 : q>near*.85+.5*smooth((patch-.15)/.3)) continue;
    const bush=under || q*7%1<(outside?.2:.16);
    const y=ground(x,z)-.12;
    let h=(bush?1.6:1.05)*(.7+.7*v)*(.75+.5*near);
    const cap=outside ? eyeY-1.05-.5*v-y : Infinity;
    h=Math.min(h,cap);
    if (h<.35) continue;
    add(x,z,d,y,h*2.3,bush?7:6,1.2,y+cap*2.3);
  }
  // The single conifer outside the fence, a landmark in the photos.
  const [x,z]=line(13,7.5), d=Math.hypot(x,z), y=ground(x,z)-.4;
  const top=eyeY+d*Math.tan(.6*deg);
  add(x,z,d,y,top-y,3);

  // The camera never moves, so hidden trees can be dropped once. Sweep outward
  // and keep the highest thing seen so far in each quarter degree.
  found.sort((p,q)=>p.d-q.d);
  const columns=1440, horizon=new Float32Array(columns).fill(-9);
  let ring=8;
  const visible=[];
  for (const tree of found) {
    while (ring<tree.d) {
      for (let i=0;i<columns;i++) {
        const b=(i+.5)*Math.PI*2/columns;
        const e=(actual(Math.sin(b)*ring,-Math.cos(b)*ring)-eyeY)/ring;
        if (e>horizon[i]) horizon[i]=e;
      }
      ring*=1.045;
    }
    const top=(tree.y+tree.h*(tree.tile>5?.5:1)-eyeY)/tree.d;
    const half=tree.h*tree.wide*.17/tree.d*columns/(Math.PI*2);
    const mid=bearing(tree.x,tree.z)*columns/360;
    let seen=false;
    for (let i=Math.floor(mid-half);i<=mid+half;i++) if (top>horizon[(i+columns)%columns]+.002) seen=true;
    if (!seen) continue;
    visible.push(tree);
    // Bare trunks leave gaps that must still show the forest behind.
    if ([2,3,4,5,6].includes(tree.tile)) continue;
    const solid=(tree.y+tree.h*(tree.tile===7?.25:.6)-eyeY)/tree.d;
    for (let i=Math.ceil(mid-half*.55);i<=mid+half*.55;i++) {
      const k=(i+columns)%columns;
      if (solid>horizon[k]) horizon[k]=solid;
    }
  }
  return { visible, planted:found };
}

export function createTrees(renderer, field, eye, quality, uniforms) {
  const step=quality.grid[0].step;
  const { visible }=plantTrees(field.height,eye.y,step);
  const maps=bakeTrees(renderer,quality.scale<1?512:1024);
  const n=visible.length, place=new Float32Array(n*4), look=new Float32Array(n*4);
  visible.forEach((t,i) => {
    place.set([t.x,t.y,t.z,t.h],i*4);
    look.set([t.tile,t.wide*t.flip,t.tint,t.tile===3?0:t.hue],i*4);
  });
  const geometry=new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute([-1,0,0, 1,0,0, 1,1,0, -1,1,0],3));
  geometry.setIndex([0,1,2,0,2,3]);
  geometry.setAttribute('place',new THREE.InstancedBufferAttribute(place,4));
  geometry.setAttribute('look',new THREE.InstancedBufferAttribute(look,4));
  geometry.instanceCount=n;
  const material=new THREE.ShaderMaterial({
    uniforms:{ ...uniforms, paint:{value:maps[0]}, shape:{value:maps[1]} },
    alphaToCoverage:true, side:THREE.DoubleSide,
    // Keep the canvas opaque where only some samples are covered.
    blending:THREE.CustomBlending, blendSrc:THREE.OneFactor, blendDst:THREE.ZeroFactor,
    blendSrcAlpha:THREE.ZeroFactor, blendDstAlpha:THREE.OneFactor,
    vertexShader:`
      attribute vec4 place, look;
      varying vec3 p, across, toward;
      varying vec2 at;
      varying vec3 tone;
      void main() {
        float tile=look.x, high=tile>5.5?.5:1.;
        toward=vec3(cameraPosition.x-place.x,0.,cameraPosition.z-place.z);
        toward=normalize(toward);
        across=vec3(toward.z,0.,-toward.x)*sign(look.y);
        vec2 q=vec2(position.x*.25*abs(look.y),position.y*high)*place.w;
        p=place.xyz+across*q.x;
        p.y+=q.y;
        at=vec2((mod(tile,4.)+.5+position.x*.485)*.25,(floor(tile/4.)+.002+position.y*high*.96)*.5);
        tone=look.z*mix(vec3(.88,1.,.98),vec3(1.2,1.03,.82),look.w);
        vec3 projected=p;
        projected.y-=dot(p.xz,p.xz)/(2.*${earthRadius}.);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(projected,1.);
      }`,
    fragmentShader:`
      ${fogShader}
      ${cloudFogShader}
      uniform float earth, brightness, cloudTop, amount, moonlight, sunlight;
      uniform sampler2D sea, paint, shape;
      uniform vec2 screen;
      uniform vec3 sunDirection, moonDirection, ambient, direct, airNear, airFar;
      varying vec3 p, across, toward, tone;
      varying vec2 at;
      void main() {
        vec4 texel=texture2D(paint,at);
        float alpha=clamp((texel.a-.42)/max(fwidth(texel.a),.12)+.5,0.,1.);
        if (texel.a==0. || alpha<.04) discard;
        vec3 base=texel.rgb/texel.a;
        base=base*base*.5*tone;
        vec3 bent=texture2D(shape,at).rgb/texel.a*2.-1.;
        vec3 up=normalize(across*bent.x+vec3(0.,bent.y,0.)+toward*bent.z);
        ${lighting}
        // Skylight comes mostly from above; leaves glow a little against the sun.
        tint*=.62+.38*up.y;
        float glow=pow(max(0.,dot(-toward,sunDirection)),6.)*sunlight*(1.-overcast);
        vec3 colour=base*(tint*1.15+direct*glow*.22);
        float km=length(p.xz)*.001;
        vec3 haze=mix(airNear,airFar,smoothstep(0.,19.,km));
        gl_FragColor=vec4(mix(sRGBTransferEOTF(vec4(haze,1.)).rgb,colour,exp(-.125*km)),alpha);
        vec3 delta=p-cameraPosition, ray=normalize(delta);
        if (fogDensity>0.) gl_FragColor.rgb=applyFog(gl_FragColor.rgb,length(delta),ray);
        if (amount>0. && p.y<cloudTop+40.) {
          vec4 cloud=texture2D(sea,gl_FragCoord.xy/screen);
          float cover=smoothstep(-5.,14.,cloudTop+80.*(cloud.a-.5)-p.y);
          vec3 seaColor=fogDensity>0. ? foggedCloud(cloud,ray,cameraPosition.y-cloudTop,earth)
                                    : sRGBTransferEOTF(cloud).rgb;
          gl_FragColor.rgb=mix(gl_FragColor.rgb,seaColor,cover*amount);
        }
        #include <colorspace_fragment>
        if (overcast>0.) gl_FragColor.rgb+=displayDither(gl_FragCoord.xy);
      }`,
  });
  const mesh=new THREE.Mesh(geometry,material);
  mesh.frustumCulled=false;
  // Nearest first, before the ground, so covered pixels are shaded only once.
  mesh.renderOrder=-1;
  return mesh;
}
