import * as THREE from '../vendor/three/three.module.js';
import { platform } from './config.js';

export function deckFor(params, quality) {
  if (params.get('debug') === '1' && params.get('rail') === '0') return null;
  return quality.scale < 1 ? platform.low : platform.full;
}

// The entire deck lies inside the six triangles incident on the origin.
// Join concentric strips to the original triangle planes outside the bank.
export function cutDeck(deck, origin, p, normals, indices) {
  const { west, east, south } = platform;
  const floor = p[origin*3+1];
  function triangle(a, b, c) {
    if (origin !== a && origin !== b && origin !== c) return indices.push(a,b,c);
    const [u,v] = origin === a ? [b,c] : origin === b ? [c,a] : [a,b];
    const x = i => p[i*3], y = i => p[i*3+1], z = i => p[i*3+2];
    function point(X, Z, d) {
      const det = x(u)*z(v) - z(u)*x(v);
      const s = (X*z(v) - Z*x(v))/det, t = (Z*x(u) - X*z(u))/det;
      const mix = (k, data) => data[3*origin+k]*(1-s-t) + data[3*u+k]*s + data[3*v+k]*t;
      let h = mix(1,p);
      // Fill only on the north and uphill return. Fade out before the western view.
      if (d < 3.5 && Z < 0) {
        const weight = Math.min(1, X > 0 ? -Z : (3-deck.north-d-Z)/3);
        const crest = .52 + .22*Math.sin(.8*X+.4*Z) + .12*Math.cos(1.7*Z-X);
        const rise = Math.min(d*.52, crest) * (X > 0 ? 1+X*.12 : 1);
        h += Math.max(0,weight) * Math.max(0,floor+rise-h);
      }
      normals.push(mix(0,normals), 40, mix(2,normals));
      return p.push(X, h, Z)/3-1;
    }
    // End the wall where the slope crosses the slab, leaving the low side open.
    function wall(i,j) {
      if (Math.max(y(i),y(j)) <= floor) return;
      const dx = x(j)-x(i), dz = z(j)-z(i);
      function at(t,h) {
        normals.push(dz,0,-dx);
        return p.push(x(i)+dx*t,h,z(i)+dz*t)/3-1;
      }
      const crossing = () => at((floor-y(i))/(y(j)-y(i)),floor);
      const l = y(i)>floor ? at(0,y(i)) : crossing();
      const r = y(j)>floor ? at(1,y(j)) : crossing();
      const base = y(i)>floor ? at(0,floor) : l;
      if (l !== base) indices.push(l,r,base);
      if (y(j)>floor) indices.push(r,at(1,floor),base);
    }
    let prev, split;
    for (const d of [0, .6, 1.6, 3.5]) {
      function rim(i) {
        const k = Math.min(((x(i)<0 ? west : east)+d)/Math.abs(x(i)),
                           ((z(i)<0 ? deck.north : south)+d)/Math.abs(z(i)));
        return [k*x(i), k*z(i)];
      }
      const l = rim(u), r = rim(v), row = [point(...l,d)];
      function side(from,to) {
        const steps = Math.min(from[1],to[1]) < 0 ? 16 : 1;
        for (let j=1; j<=steps; j++) {
          const at = k => from[k]+(to[k]-from[k])*j/steps;
          const a = row.at(-1), b = point(at(0),at(1),d);
          if (prev) {
            const i = row.length;
            indices.push(prev[i-1],a,prev[i],prev[i],a,b);
          } else wall(a,b);
          row.push(b);
        }
      }
      if (l[0] !== r[0] && l[1] !== r[1]) {
        const corner = l.map((a,i) => Math.abs(a)>Math.abs(r[i]) ? a : r[i]);
        side(l,corner);
        split = row.length-1;
        side(corner,r);
      } else {
        split = 0;
        side(l,r);
      }
      prev = row;
    }
    indices.push(prev[split],u,v);
    for (let i=1; i<prev.length; i++) indices.push(prev[i-1],i<=split ? u : v,prev[i]);
  }
  return triangle;
}

export function createRail(deck, floor, uniforms, lighting) {
  const { west,east,south,thickness,distance,post,spacing,gap,top,bar,upper,lower,brace,back } = platform;
  const width = spacing*3+post, run = spacing-post, rise = upper-lower-bar;
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: `
      varying vec3 paint;
      varying vec3 surface;
      uniform vec3 sunDirection, moonDirection, ambient, direct;
      uniform float sunlight, moonlight, brightness, overcast;
      void main() {
        vec3 up = normalize(mat3(instanceMatrix) * normal);
        ${lighting}
        paint = tint * instanceColor;
        vec4 p = instanceMatrix * vec4(position,1.);
        surface = vec3(p.xz, float(gl_InstanceID));
        gl_Position = projectionMatrix * modelViewMatrix * p;
      }
    `,
    fragmentShader: `
      varying vec3 paint;
      varying vec3 surface;
      uniform sampler2D grain;
      void main() {
        float shade = 1.;
        if (surface.z < .5) {
          vec2 slab = surface.xy;
          vec2 tile = vec2((slab.x+${west})/${(east+west)/4},slab.y/1.8);
          vec2 w = max(fwidth(tile),vec2(.001));
          vec2 lines = (1.-smoothstep(vec2(0.),w,abs(fract(tile+.5)-.5))) * min(vec2(1.),.009/w);
          float edge = min(${east}-slab.x,min(slab.y+${deck.north.toFixed(1)},${south.toFixed(1)}-slab.y));
          float z = mod(slab.y+${(width+gap)/2},${width+gap});
          float post = length(vec2(slab.x+${distance.toFixed(1)},mod(z-${(width+gap)/2},${spacing})-${spacing/2}));
          shade = .97+.12*texture2D(grain,slab*.11).r - .38*max(lines.x,lines.y);
          shade *= mix(.43,1.,smoothstep(0.,.38,min(edge,post)));
        }
        gl_FragColor = vec4(paint*shade,1.);
        #include <colorspace_fragment>
      }
    `,
  });
  // One slab, then four posts, three bars and six braces per group.
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(), material, 1 + 13*(deck.ahead+back+1));
  const wood = new THREE.Color(0x492d21);
  let i=0;
  function box(x,y,z,w,h,d,angle=0,color=wood) {
    const m = new THREE.Matrix4().makeRotationX(angle).scale(new THREE.Vector3(w,h,d));
    mesh.setMatrixAt(i,m.setPosition(x,floor+y,z));
    mesh.setColorAt(i++,color);
  }
  box((east-west)/2,-thickness/2,(south-deck.north)/2,east+west,thickness,south+deck.north,
      0,new THREE.Color(0x47484a));
  for (let g=-deck.ahead; g<=back; g++) {
    const z = g*(width+gap), x = -distance;
    box(x,top-bar/2,z,post,bar,width);
    for (const y of [lower,upper]) box(x,y,z,post*.9,bar,width-post);
    for (let j = -1.5; j <= 1.5; j++) box(x,(top-bar)/2,z+j*spacing,post,top-bar,post);
    for (let j = -1; j <= 1; j++) {
      for (const sign of [-1,1]) {
        box(x+sign*.023,(upper+lower)/2,z+j*spacing,.044,brace,
            Math.hypot(run,rise)+bar,sign*Math.atan2(rise,run));
      }
    }
  }
  return mesh;
}
