import * as THREE from '../vendor/three/three.module.js';
import { platform } from './config.js';
import { smooth } from './weather.js';

export function deckFor(params, quality) {
  if (params.get('debug') === '1' && params.get('rail') === '0') return null;
  return quality.scale < 1 ? platform.low : platform.full;
}

const {bearing,west,east,south,north,flat,bend,grade,edge,bank,end,track,head,height,walk,sleepers}=platform;
const a=bearing*Math.PI/180, c=Math.cos(a), s=Math.sin(a);

// Sample one of the two rendered triangles, never the bilinear height field.
export function sample(x,z,k,read) {
  let i=Math.floor(x/k)*k, j=Math.floor(z/k)*k, u=(x-i)/k, v=(z-j)/k;
  if (u+v>1) { i+=k; j+=k; k=-k; u=1-u; v=1-v; }
  return (1-u-v)*read(i,j)+u*read(i+k,j)+v*read(i,j+k);
}

export function bed(x,z,y,floor) {
  const w=-c*x-s*z, t=c*z-s*x, d=Math.max(0,Math.abs(t)-flat);
  const h=floor+Math.sign(t)*grade*(d<bend ? d*d/(2*bend) : d-bend/2);
  const r=Math.hypot(Math.max(0,w-west-edge[0],-w-east-edge[1]),
    Math.max(0,t-south-edge[2],-north-t-edge[2]));
  // A moved vertex affects all six neighbouring faces, including their diagonals.
  if (r>=bank) return y;
  for (const [i,j] of [[0,4],[0,-4],[4,0],[-4,0],[4,-4],[-4,4]]) {
    const u=w-c*i-s*j, v=t+c*j-s*i;
    if (Math.hypot(Math.max(0,u-west,-u-east),Math.max(0,v-south,-north-v))>21) return y;
  }
  const f=r/bank;
  return h+(y-h)*f*f*f*(10+f*(6*f-15));
}

// Lower only the fill outside the west shoulder, bounded by the old hillside.
export function verge(x,z,y,base,floor) {
  const d=-c*x-s*z-west-edge[0];
  if(d<=0) return y;
  const mix=smooth((x+16)/6)*smooth((z+8)/5)*smooth((12-z)/6);
  return y+mix*Math.min(0,Math.max(base,floor-.74*d)-y);
}

const [l,r,b,j]=walk, [pitch,length,width]=sleepers;
export const gravel=trees=>`
  vec2 q=mat2(-${c},-${s},-${s},${c})*p.xz;
  float w=q.x,z=q.y,e=min(${south}.-z,z+${north}.);
  float footprint=fwidth(z);
  if(length(q)<70.){
    float g=texture2D(grain,q/6.).r;
    float m=min(${west}-w,w+${east});
    vec3 gravel=vec3(.11+.23*g);
    float tie=abs(fract(z/${pitch}+.5)-.5)*${pitch};
    float f=smoothstep(.03,.38,footprint);
    float t=mix(1.-smoothstep(${width/2}-.02,${width/2}+.02,tie),${width/pitch},f);
    if(abs(w-${(track[0]+track[1])/2})<${length/2}) gravel*=1.-.67*t*smoothstep(.12,.35,g);
    if(w>${l} && w<${r}){
      float bar=mix(step(.45,fract(z*14.)),.55,smoothstep(.006,.06,footprint));
      gravel=vec3(min(w-${l},${r}-w)<${b}?.4:.06+.22*bar);
      gravel*=1.-.45*(1.-f)*(1.-smoothstep(0.,.022,abs(fract(z/${j}.+.5)-.5)));
    }
    ${trees
      ? 'base=mix(base,mix(vec3(.10,.135,.045),vec3(.20,.20,.085),smoothstep(.3,.75,mottling+.5*detail)),1.-smoothstep(30.,70.,length(q)));'
      : 'base=mix(forest,base,smoothstep(13.,21.,length(min(vec2(m,e),0.))));'}
    base=mix(base,gravel,smoothstep(-.27,.27,m+detail*.56)*smoothstep(0.,${end}.,e));
  }`;

export function createRail(deck, ground, uniforms, lighting) {
  const {distance,post,spacing,gap,top,bar,upper,lower,brace,back} = platform;
  const width = spacing*3+post, run = spacing-post, rise = upper-lower-bar;
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: `
      varying vec3 paint;
      varying float steel;
      uniform vec3 sunDirection, moonDirection, ambient, direct;
      uniform vec2 screen;
      uniform float sunlight, moonlight, brightness, overcast;
      void main() {
        vec3 up = normalize(mat3(modelMatrix*instanceMatrix)*normal);
        ${lighting}
        steel=gl_InstanceID<${4*(north+south)}?1.:0.;
        paint=tint*(steel<.5?vec3(.067,.026,.015):normal.y>0.?vec3(.61):vec3(.16,.085,.054));
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
        float pixels=${head/2}*screen.y*projectionMatrix[1][1]/gl_Position.w;
        steel*=1.-smoothstep(.18,1.,pixels);
      }
    `,
    alphaToCoverage:true,
    fragmentShader: `
      varying vec3 paint;
      varying float steel;
      void main() {
        gl_FragColor=vec4(paint,1.-steel);
        #include <colorspace_fragment>
      }
    `,
  });
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(), material,
    13*(deck+back+1)+4*(north+south));
  mesh.rotation.y=-a;
  mesh.onBeforeRender = renderer => renderer.getDrawingBufferSize(uniforms.screen.value);
  let i=0;
  function box(x,y,z,w,h,d,angle=0,steel=false) {
    const at=t=>ground(c*x-s*t,s*x+c*t)-(steel ? .12*smooth(1-Math.min(t+north,south-t)/end) : 0);
    const m = new THREE.Matrix4().makeRotationX(angle).scale(new THREE.Vector3(w,h,d));
    const v=m.elements;
    const front=at(z-v[10]/2), rear=at(z+v[10]/2);
    v[9]+=rear-front;
    mesh.setMatrixAt(i++,m.setPosition(x,(steel ? (rear+front)/2 : at(z))+y,z));
  }
  for(const x of track) for(let z=-north+.25;z<south;z+=.5)
    box(-x,height/2,z,head,height,.5,0,true);
  for (let g=-deck; g<=back; g++) {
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
