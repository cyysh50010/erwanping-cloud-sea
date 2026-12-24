import * as THREE from '../vendor/three/three.module.js';
import { platform } from './config.js';

export function deckFor(params, quality) {
  if (params.get('debug') === '1' && params.get('rail') === '0') return null;
  return quality.scale < 1 ? platform.low : platform.full;
}

// The entire deck lies inside the six triangles incident on the origin.
// Clip their two radial edges, preserving the height plane of each triangle.
export function cutDeck(deck, origin, p, normals, indices) {
  const { west, east, south } = platform;
  const floor = p[origin*3+1];
  function triangle(a, b, c) {
    if (origin !== a && origin !== b && origin !== c) return indices.push(a,b,c);
    const [u,v] = origin === a ? [b,c] : origin === b ? [c,a] : [a,b];
    const x = i => p[i*3], y = i => p[i*3+1], z = i => p[i*3+2];
    function point(X, Z) {
      const det = x(u)*z(v) - z(u)*x(v);
      const s = (X*z(v) - Z*x(v))/det, t = (Z*x(u) - X*z(u))/det;
      const mix = (k, data) => data[3*origin+k]*(1-s-t) + data[3*u+k]*s + data[3*v+k]*t;
      normals.push(mix(0,normals), 40, mix(2,normals));
      return p.push(X, mix(1,p), Z)/3-1;
    }
    function rim(i) {
      const k = Math.min((x(i)<0 ? west : east)/Math.abs(x(i)),
                         (z(i)<0 ? deck.north : south)/Math.abs(z(i)));
      return point(k*x(i), k*z(i));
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
    const l = rim(u), r = rim(v);
    if (x(l) === x(r) || z(l) === z(r)) {
      indices.push(l,u,v,l,v,r);
      wall(l,r);
    } else {
      const outer = (a,b) => Math.abs(a)>Math.abs(b) ? a : b;
      const corner = point(outer(x(l),x(r)), outer(z(l),z(r)));
      indices.push(l,u,corner,corner,u,v,corner,v,r);
      wall(l,corner);
      wall(corner,r);
    }
  }
  return triangle;
}

export function createRail(deck, floor, uniforms, lighting) {
  const { west,east,south,thickness,distance,post,spacing,gap,top,bar,upper,lower,brace,back } = platform;
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: `
      varying vec3 paint;
      uniform vec3 sunDirection, moonDirection, ambient, direct;
      uniform float sunlight, moonlight, brightness, overcast;
      void main() {
        vec3 up = normalize(mat3(instanceMatrix) * normal);
        ${lighting}
        paint = tint * instanceColor;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position,1.);
      }
    `,
    fragmentShader: `
      varying vec3 paint;
      void main() {
        gl_FragColor = vec4(paint,1.);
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
  const width = spacing*3+post, run = spacing-post, rise = upper-lower-bar;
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
