import * as THREE from '../vendor/three/three.module.js';

export function random(seed) {
  return () => {
    seed = seed + 0x6D2B79F5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

// Four columns, two rows. The short plants use only the lower half of a cell.
const tiles = [
  r=>conifer(r,.196,.05,520),
  r=>conifer(r,.178,.12,480),
  r=>conifer(r,.16,.34,340),
  r=>conifer(r,.23,.1,175,true),
  r=>broadleaf(r,34), r=>broadleaf(r,24), grass, shrub,
];

const green=[.052,.105,.034], leaf=[.105,.15,.04], straw=[.24,.265,.085], bark=[.085,.06,.042];
let out;
function tri(a,b,c,n,color,shade) {
  const l=Math.hypot(...n)||1;
  for (const p of [a,b,c]) {
    out.position.push(...p);
    out.normal.push(n[0]/l,n[1]/l,n[2]/l);
    out.color.push(color[0]*shade,color[1]*shade,color[2]*shade);
  }
}

// A ribbon facing the viewer: tapered limbs, trunks and blades of grass.
function limb(a,b,w0,w1,color,shade=1,up=null) {
  const dx=b[0]-a[0], dy=b[1]-a[1], l=Math.hypot(dx,dy)||1, nx=-dy/l, ny=dx/l;
  const at=(p,w)=>[p[0]+nx*w,p[1]+ny*w,p[2]];
  for (const s of [-1,1]) {
    const n=up||[nx*s*.8,ny*s*.8,.6];
    tri(a,at(a,s*w0),at(b,s*w1),n,color,shade);
    tri(a,at(b,s*w1),b,n,color,shade);
  }
}

// A spray of short needles or leaves around an outward direction.
function tuft(r,p,o,size,count,wide,color,shade) {
  const tone=.8+.4*r();
  for (let i=0;i<count;i++) {
    const v=[o[0]+(r()-.5)*1.7,o[1]+(r()-.5)*1.7,o[2]+(r()-.5)*1.7];
    const l=Math.hypot(...v)||1, s=size*(.55+.65*r());
    const u=v.map(x=>x/l), f=Math.hypot(u[0],u[1])||1, w=s*wide;
    const b=p.map((x,k)=>x-u[k]*s*.25), t=p.map((x,k)=>x+u[k]*s);
    const m=p.map((x,k)=>x+u[k]*s*.3), nx=-u[1]/f*w, ny=u[0]/f*w;
    const n=[o[0]*.8+u[0]*.5,o[1]*.8+u[1]*.5+.12,Math.abs(o[2]*.8+u[2]*.5)+.12];
    const q=shade*tone*(.75+.5*r());
    tri(b,[m[0]+nx,m[1]+ny,m[2]],t,n,color,q);
    tri(b,t,[m[0]-nx,m[1]-ny,m[2]],n,color,q);
  }
}

function conifer(r,radius,bare,branches,open=false) {
  const trunk=open ? .985 : bare>.3 ? .8 : bare+.12;
  limb([0,-.02,0],[0,trunk,0],.0115,.0115*(1-trunk)+.002,bark);
  const lean=r()*6;
  for (let i=0;i<branches;i++) {
    const h=(i+r())/branches, y=bare+(.985-bare)*h;
    const a=r()*Math.PI*2, lobe=1+.17*Math.sin(a*2+lean+y*9)+.14*Math.sin(y*37+a);
    let len=radius*lobe*(.72+.38*r())*Math.pow(1-h,open?.75:.59)*(1-.4*Math.pow(1-h,7));
    if (open) len*=.55+.75*Math.pow(r(),.8);
    const dx=Math.cos(a), dz=Math.sin(a), rise=open?.12:.3*h-.14;
    const at=f=>[dx*len*f,y+len*(rise*f+(open?-.1:.16)*f*f),dz*len*f];
    if (open) limb([0,y-len*.05,0],at(.85),.0028,.0009,bark,.75);
    const from=open?.3:.16, n=open?7:Math.max(2,Math.round(12*len/radius));
    for (let k=0;k<n;k++) {
      const f=from+(1.04-from)*(k+r())/n, p=at(f), s=len*(open?.105:.16)*(1-f*.4);
      p[0]+=(r()-.5)*s*2; p[1]+=(r()-.5)*s; p[2]+=(r()-.5)*s*2;
      if (open) limb(at(f*.68),p,.0015,.00095,bark,.8);
      const shade=(.2+.95*f*f)*(.72+.35*h);
      tuft(r,p,[dx*.9,.45,dz*.9],(open?.026:.019)*(1-.48*h),11,open?.115:.143,green,shade);
    }
  }
}

function broadleaf(r,clumps) {
  const fork=.22+.08*r();
  limb([0,-.02,0],[.01,fork,0],.013,.009,bark,1.2);
  for (let i=0;i<clumps;i++) {
    const a=r()*Math.PI*2, h=(i+r())/clumps, y=.3+.6*h;
    const reach=.17*Math.sqrt(Math.max(.03,1-Math.pow((y-.54)/.42,2)))*Math.sqrt(r());
    const c=[Math.cos(a)*reach,y,Math.sin(a)*reach], mid=[c[0]*.4,Math.max(fork,y-.14),c[2]*.4];
    limb([.008,fork-.03,0],mid,.0055,.003,bark,1.2);
    limb(mid,c,.003,.001,bark,1.2);
    const R=.045+.03*r();
    for (let k=0;k<120;k++) {
      const u=[r()-.5,r()-.5,r()-.5], l=Math.hypot(...u)||1, q=Math.pow(r(),.45)*1.15;
      const o=u.map(x=>x/l), p=[c[0]+o[0]*R*q*1.1,c[1]+o[1]*R*q,c[2]+o[2]*R*q];
      const light=(.4+.6*q)*(.6+.4*(o[1]*.5+.5))*(.7+.45*h);
      tuft(r,p,[o[0]*.7+p[0]*2,o[1]*.8+.25,o[2]*.7+p[2]*2],.0105,5,.38,leaf,light);
    }
  }
}

function grass(r) {
  for (let i=0;i<620;i++) {
    const u=r()*2-1, x=u*Math.abs(u)*.11, z=r()-.5;
    const l=(.13+.27*r())*(1-1.6*Math.abs(x)*Math.abs(x)*30), bend=(r()-.5)*.35+x*2.2;
    const shade=.4+.6*r(), foot=.05*Math.abs(u)*r()-.02;
    let p=[x,foot,z];
    for (let k=1;k<=4;k++) {
      const f=k/4, q=[x+bend*f*f*l*1.9,foot+l*(f-(.24+.5*Math.abs(bend))*f*f*f),z];
      limb(p,q,.0017*(1.15-(k-1)/4),.0017*(1.13-f),straw,shade*(.5+.7*f),[x*4,1,.35]);
      p=q;
    }
  }
}

function shrub(r) {
  for (let i=0;i<26;i++) {
    const a=r()*Math.PI*2, h=r(), y=.03+.3*h, q=.17*Math.sqrt(1-h*h*.85)*Math.sqrt(r());
    const c=[Math.cos(a)*q,y,Math.sin(a)*q];
    for (let k=0;k<75;k++) {
      const o=[r()*2-1,r()*2-1,r()*2-.8], p=[c[0]+o[0]*.05,Math.max(0,c[1]+o[1]*.05),c[2]+o[2]*.05];
      tuft(r,p,[o[0],o[1]+.3,o[2]],.0115,5,.34,leaf,.4+.3*(o[1]+1)/2+.55*h);
    }
  }
}

// Paint the trees once. The camera only turns, so each tree is always seen
// from the same side and one flat, lit card per tree is indistinguishable.
export function bakeTrees(renderer, height, bounds=[]) {
  const material = new THREE.ShaderMaterial({
    side: THREE.DoubleSide, uniforms: { normals: { value: false } },
    vertexShader: `
      attribute vec3 color; varying vec3 paint, n;
      void main() { paint=color; n=normal; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `
      uniform bool normals; varying vec3 paint, n;
      void main() { gl_FragColor=vec4(normals ? normalize(n)*.5+.5 : sqrt(min(paint*2.,1.)),1.); }`,
  });
  const camera=new THREE.OrthographicCamera(-.25,.25,1,0,-5,5);
  const clear=renderer.getClearAlpha(), previous=renderer.getRenderTarget();
  const target=new THREE.WebGLRenderTarget(height/2,height,{samples:4});
  target.viewport.w=Math.floor(height*.96);
  const maps=[0,1].map(()=>Object.assign(new THREE.FramebufferTexture(height*2,height*2),{
    generateMipmaps:true, minFilter:THREE.LinearMipmapLinearFilter, magFilter:THREE.LinearFilter
  }));
  // Reuse one multisampled cell. Only the two resolved atlases outlive the bake.
  try {
    renderer.setClearAlpha(0);
    tiles.forEach((make,i)=>{
      const geometry=new THREE.BufferGeometry();
      try {
        out={position:[],normal:[],color:[]};
        make(random(i*97+5));
        for (const name in out) geometry.setAttribute(name,new THREE.Float32BufferAttribute(out[name],3));
        out=null;
        // Match the UV inset and leave space for filtered edges at lower resolutions.
        geometry.computeBoundingBox();
        const {min,max}=geometry.boundingBox;
        bounds.push(new THREE.Vector3(Math.max(-.25,min.x/.97-.01),Math.min(.25,max.x/.97+.01),
          Math.min(i>5?.5:1,max.y+.01)));
        const scene=new THREE.Scene(), mesh=new THREE.Mesh(geometry,material);
        mesh.frustumCulled=false;
        scene.add(mesh);
        const at=new THREE.Vector2(i%4*height/2,(i>>2)*height);
        maps.forEach((map,j)=>{
          material.uniforms.normals.value=!!j;
          renderer.setRenderTarget(target);
          renderer.render(scene,camera);
          renderer.setRenderTarget(previous);
          map.mipmapsAutoUpdate=i===tiles.length-1;
          renderer.copyTextureToTexture(target.texture,map,null,at);
        });
      } finally {
        geometry.dispose();
      }
    });
    return maps;
  } catch (error) {
    for (const map of maps) map.dispose();
    throw error;
  } finally {
    out=null;
    renderer.setRenderTarget(previous);
    renderer.setClearAlpha(clear);
    target.dispose();
    material.dispose();
  }
}
