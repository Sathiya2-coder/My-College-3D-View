import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {EffectComposer} from 'three/addons/postprocessing/EffectComposer.js';
import {RenderPass} from 'three/addons/postprocessing/RenderPass.js';
import {ShaderPass} from 'three/addons/postprocessing/ShaderPass.js';
import {UnrealBloomPass} from 'three/addons/postprocessing/UnrealBloomPass.js';
import {OutputPass} from 'three/addons/postprocessing/OutputPass.js';
import {Water} from 'three/addons/objects/Water.js';
import {FXAAShader} from 'three/addons/shaders/FXAAShader.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

/* Units are metres. x = east, z = south, y = up.
   OSM holds real building footprints and roads, (c) OpenStreetMap contributors, ODbL. */
const OSM=/*__OSM__*/;
// Two campus roads OpenStreetMap does not have. A student described the first; satellite imagery shows its tree line and both ends.
OSM.campus.push(
  [[-162.3,94],[-157.5,96.2],[-150,97],[-143,97.7],[-84.3,104.4],[-56,107.6],[-46.6,108.4]],   // AI & DS, along the front of EEE, to the CSE side
  [[-46.5,25.2],[-44.6,32],[-44.3,40],[-45.4,75],[-46.6,108.4],[-47.6,119]],
  [[-46.5,25.2],[-33,25.9],[-20.5,27]],                                    // Cafeteria road, south of the Tech Park garden
  [[-78,-121.2],[-105,-123.3],[-133,-125.7],[-178.4,-129.4],[-201,-131.6],[-233.6,-134]],   // front of Civil, between it and the Library, to the west road
  [[-27.6,26.3],[-28.6,31],[-28.7,45]]);                                   // its turn along the Cafeteria porch
// The bend by the IT block, moved about 4 m south to the paving visible in satellite imagery.
OSM.campus.find(p=>p[1][0]===-52.2).splice(1,3,[-120,21.4],[-90,23.4],[-58,25.8],[-46.5,25.2],[-43.4,20.6],[-41.4,14.5],[-39.6,5]);                              // cafeteria junction down to the CSE forecourt

const $=id=>document.getElementById(id);
const {PI,sin,cos,hypot,atan2,min,max,abs,round,floor}=Math;
const clamp=(v,a,b)=>min(b,max(a,v)),lerp=(a,b,t)=>a+(b-a)*t,smooth=(a,b,v)=>{v=clamp((v-a)/(b-a),0,1);return v*v*(3-2*v)};
let seed=1984;const R=()=>{seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296};
const rr=(a,b)=>a+R()*(b-a),pick=a=>a[floor(R()*a.length)];
const calm=matchMedia('(prefers-reduced-motion:reduce)').matches,touch=matchMedia('(pointer:coarse)').matches;
let steps=0;const step=async t=>{$('step').textContent=t;introLight(++steps/7);await new Promise(r=>setTimeout(r,20))};

/* ---------- renderer ---------- */
const renderer=new THREE.WebGLRenderer({antialias:false,powerPreference:'high-performance'});
renderer.shadowMap.enabled=true;renderer.shadowMap.type=touch?THREE.PCFShadowMap:THREE.PCFSoftShadowMap;renderer.shadowMap.autoUpdate=false;
renderer.toneMapping=THREE.ACESFilmicToneMapping;
document.body.prepend(renderer.domElement);
const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(48,1,.4,6000);
scene.fog=new THREE.FogExp2(0xffffff,.00045);
const U={time:{value:0},glow:{value:0},pbr:{value:1},noise:{value:null}};

/* ---------- textures drawn in code ---------- */
function noiseTexture(){ // tileable, one octave set per channel
  const n=1024,d=new Uint8Array(n*n*4);
  [4,16,48,128].forEach((f,c)=>{
    const g=Array.from({length:f*f},R);
    for(let y=0;y<n;y++)for(let x=0;x<n;x++){
      const u=x/n*f,v=y/n*f,i=floor(u),j=floor(v),a=u-i,b=v-j,s=a*a*a*(a*(a*6-15)+10),t=b*b*b*(b*(b*6-15)+10),G=(p,q)=>g[(q%f)*f+p%f];
      d[(y*n+x)*4+c]=255*lerp(lerp(G(i,j),G(i+1,j),s),lerp(G(i,j+1),G(i+1,j+1),s),t);
    }});
  const t=new THREE.DataTexture(d,n,n);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.generateMipmaps=true;
  t.minFilter=THREE.LinearMipmapLinearFilter;t.magFilter=THREE.LinearFilter;t.anisotropy=8;t.needsUpdate=true;return t;
}
U.noise.value=noiseTexture();
function canvasTex(w,h,draw){const c=document.createElement('canvas');c.width=w;c.height=h;draw(c.getContext('2d'),w,h);
  const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=8;return t}
const leafTex=canvasTex(256,256,(g)=>{for(let i=0;i<620;i++){const a=R()*6.28,r=Math.sqrt(R())*116,x=128+cos(a)*r,y=128+sin(a)*r,l=rr(48,88);
  g.save();g.translate(x,y);g.rotate(R()*6.28);g.fillStyle=`hsl(${rr(74,102)} ${rr(24,40)}% ${l*.62}%)`;g.beginPath();g.ellipse(0,0,rr(6,10),rr(2.4,4),0,0,7);g.fill();g.restore()}});
const frondTex=canvasTex(128,256,(g)=>{g.strokeStyle='#8d9a4e';g.lineWidth=5;g.beginPath();g.moveTo(64,0);g.lineTo(64,256);g.stroke();
  for(let y=4;y<250;y+=6)for(const s of[-1,1]){const l=60*Math.sqrt(sin(clamp(y/256,.04,.97)*PI));g.strokeStyle=`hsl(${rr(82,104)} 45% ${rr(26,42)}%)`;g.lineWidth=4;g.beginPath();g.moveTo(64,y);g.quadraticCurveTo(64+s*l*.6,y-3,64+s*l,y-22);g.stroke()}});
const glowTex=canvasTex(128,128,(g)=>{const q=g.createRadialGradient(64,64,0,64,64,64);q.addColorStop(0,'#fff');q.addColorStop(.25,'#fff9');q.addColorStop(.6,'#fff2');q.addColorStop(1,'#fff0');g.fillStyle=q;g.fillRect(0,0,128,128)});

/* ---------- PBR surfaces: roughness, grain and bumps from world position ---------- */
let matId=0;
function surf(color,{rough=.85,metal=0,vary=.25,bump=.02,scale=.12,extra='',vert='',inst='',...o}={}){
  const m=new THREE.MeshStandardMaterial({color,roughness:rough,metalness:metal,...o}),key='s'+matId++;
  m.customProgramCacheKey=()=>key;
  m.onBeforeCompile=s=>{
    Object.assign(s.uniforms,{uPbr:U.pbr,uNoise:U.noise,uTime:U.time,uGlow:U.glow});
    s.vertexShader=s.vertexShader.replace('#include <common>',`#include <common>
varying vec3 vWP;varying vec2 vQ;uniform float uTime;${inst}`)
      .replace('#include <begin_vertex>',`#include <begin_vertex>
vQ=uv;${vert}`)
      .replace('#include <project_vertex>',`#include <project_vertex>
vec4 wq=vec4(transformed,1.);
#ifdef USE_INSTANCING
wq=instanceMatrix*wq;
#endif
vWP=(modelMatrix*wq).xyz;`);
    s.fragmentShader=s.fragmentShader.replace('#include <common>',`#include <common>
varying vec3 vWP;varying vec2 vQ;uniform float uTime,uPbr,uGlow;uniform sampler2D uNoise;float hgt;vec3 glow;`+(inst.includes('varying')?inst.match(/varying[^;]+;/g).join(''):''))
      .replace('#include <color_fragment>',`#include <color_fragment>
vec3 gN=normalize((vec4(normalize(vNormal),0.)*viewMatrix).xyz);
vec2 w=abs(gN.y)>.6?vWP.xz:vec2(abs(gN.x)>abs(gN.z)?vWP.z:vWP.x,vWP.y);
vec2 fw2=fwidth(w);float fw=max(fw2.x,fw2.y);   // metres per pixel: fine patterns fade out before they can flicker
vec4 n1=texture2D(uNoise,w*${scale.toFixed(4)}),n2=texture2D(uNoise,w*${(scale*.13).toFixed(5)}+.37);
hgt=n1.b*.45+n1.a*.35+n1.g*.2;glow=vec3(0.);float rg=0.;
diffuseColor.rgb*=1.+uPbr*${vary.toFixed(3)}*((hgt-.5)*.9+(n2.g-.5)*.9+(n2.r-.5)*.5);
${extra}`)
      .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
roughnessFactor=mix(.7,clamp(roughnessFactor+(n1.g-.5)*.3+rg,.04,1.),uPbr);`)
      .replace('#include <metalnessmap_fragment>',`#include <metalnessmap_fragment>
metalnessFactor*=uPbr;`)
      .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
{vec3 a=dFdx(vViewPosition),b=dFdy(vViewPosition),r1=cross(b,normal),r2=cross(normal,a);float d=dot(a,r1);
vec3 g=sign(d)*(dFdx(hgt)*r1+dFdy(hgt)*r2);normal=normalize(abs(d)*normal+uPbr*(1.-smoothstep(.05,.25,fw))*${bump.toFixed(4)}*g+1e-9);}`)
      .replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
totalEmissiveRadiance+=glow;`);
  };
  return m;
}
const rainStreak='float st=texture2D(uNoise,vec2(w.x*.35,w.y*.02)).g;if(abs(gN.y)<.5)diffuseColor.rgb*=1.-uPbr*.22*smoothstep(.55,.9,st);';
const M={
  cream:surf(0xf3e6c8,{vary:.16,bump:.008,extra:rainStreak}),
  white:surf(0xf5f1e8,{vary:.14,bump:.008,extra:rainStreak}),
  pink:surf(0xdfb0b5,{vary:.16,bump:.008,extra:rainStreak}),
  grey:surf(0xa9a9b8,{vary:.14,bump:.008,extra:rainStreak}),
  roof:surf(0xb08672,{vary:.5,bump:.03,extra:'vec2 rt=abs(fract(w*1.2)-.5);float rl=smoothstep(.46,.5,max(rt.x,rt.y))*(1.-smoothstep(.06,.3,fw));diffuseColor.rgb*=1.-.25*rl;'}),
  tile:surf(0xc4574c,{rough:.7,extra:'float rb=mix(abs(fract(vWP.y*4.)-.5)*2.,.5,smoothstep(.12,.5,fwidth(vWP.y*4.)));hgt=rb;diffuseColor.rgb*=.72+.4*rb;',bump:.06}),
  dark:surf(0x2c2a2c,{rough:.7}),
  stone:surf(0x9b968c,{vary:.7,bump:.09,scale:.3,extra:'vec2 bk=vec2(w.x*1.3+floor(w.y*3.)*.5,w.y*3.);vec2 bf=abs(fract(bk)-.5);float bl=smoothstep(.42,.5,max(bf.x,bf.y))*(1.-smoothstep(.03,.15,fw));diffuseColor.rgb*=1.-.45*bl;hgt-=bl*.6;'}),
  granite:surf(0x1b1d22,{rough:.22,vary:.5,bump:.002}),
  cascade:surf(0x23303a,{rough:.12,vary:.3,bump:.05,extra:'float fl=texture2D(uNoise,vec2(w.x*.22,vWP.y*.35+uTime*.35)).b;float f2=texture2D(uNoise,vec2(w.x*.5,vWP.y*.5+uTime*.6)).a;hgt=fl+f2*.5;diffuseColor.rgb+=vec3(.30,.38,.43)*smoothstep(.55,1.2,fl+f2*.35);'}),
  gold:surf(0xd9a441,{rough:.26,metal:1,vary:.1,bump:.002}),
  steel:surf(0x9aa0a6,{rough:.35,metal:.9,vary:.1,bump:.002}),
  wood:surf(0x6e4a2e,{rough:.75,vary:.3,extra:'float gr=texture2D(uNoise,vec2(w.x*.9,w.y*.06)).b;diffuseColor.rgb*=.7+.6*gr;hgt=gr;'}),
  asphalt:surf(0x716c66,{rough:.92,vary:.45,bump:.02,scale:.5}),
  paver:surf(0xb7a596,{rough:.9,vary:.3,bump:.03,scale:.4,extra:'vec2 pk=vec2(w.x*2.+floor(w.y*4.)*.5,w.y*4.);vec2 pf=abs(fract(pk)-.5);float pl=smoothstep(.42,.5,max(pf.x,pf.y))*smoothstep(130.,30.,distance(cameraPosition,vWP))*(1.-smoothstep(.025,.12,fw));diffuseColor.rgb*=1.-.35*pl;hgt-=pl*.5;'}),
  line:surf(0xf2efe6,{vary:.3}),kerb:surf(0xd9d2c4,{vary:.3}),
  lawn:surf(0x5d8a35,{rough:.95,vary:.7,bump:.09,scale:.5}),
  clay:surf(0xb8693f,{rough:.95,vary:.4,bump:.03,scale:.25}),
  track:surf(0x95502f,{rough:.95,vary:.4,bump:.03,scale:.25}),
  court:surf(0x8fa56a,{rough:.8,vary:.15}),slate:surf(0x62668c,{rough:.75,vary:.15}),key:surf(0xc4524a,{rough:.75,vary:.15}),
  solar:surf(0x16305f,{rough:.16,metal:.35,vary:.1,bump:.001,extra:'vec2 sg=abs(fract(vQ*vec2(6.,3.))-.5);diffuseColor.rgb+=vec3(.28)*smoothstep(.45,.5,max(sg.x,sg.y))*(1.-smoothstep(.1,.5,max(fwidth(vQ.x)*6.,fwidth(vQ.y)*3.)));'}),
  soil:surf(0x5a4231,{vary:.6,bump:.08,scale:.4}),pool:surf(0x3f9fb4,{rough:.06,vary:.12}),
  blue:surf(0x2c44a0,{rough:.5,vary:.1}),yellow:surf(0xf0b51c,{rough:.4,vary:.1}),tank:surf(0x1d1e22,{rough:.5}),
  corridor:surf(0x4b4140,{rough:.95,extra:'glow=vec3(1.,.62,.3)*uGlow*.10;'}),
};
// Windows: frame, bars and room light are all in the shader; aLit decides who left the light on
M.glass=surf(0x3a4852,{rough:.1,metal:.1,vary:.1,bump:.001,envMapIntensity:1.5,inst:'attribute float aLit;varying float vLit;',vert:'vLit=aLit;',extra:`
vec2 q=vQ;float fr=step(.94,max(abs(q.x-.5),abs(q.y-.5))*2.)+step(abs(q.x-.5),.022)+step(abs(q.y-.62),.02);
float br=step(.80,abs(fract(q.x*8.)-.5)*2.)*smoothstep(140.,50.,distance(cameraPosition,vWP))*(1.-smoothstep(.15,.5,fwidth(q.x)*8.));fr=clamp(fr,0.,1.);
diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.42,.36,.31),max(fr,br*.6));rg=max(fr,br)*.6;
glow=vec3(1.,.66,.32)*uGlow*step(.001,vLit)*vLit*(1.-fr*.85)*(1.-br*.5)*(.65+.6*q.y);`});
M.lamp=new THREE.MeshStandardMaterial({color:0xfff2d8,emissive:0xffb35c,emissiveIntensity:0});

/* ---------- instanced building kit ---------- */
const boxes=new Map(),cyls=new Map(),V=new THREE.Vector3(),Q=new THREE.Quaternion(),E=new THREE.Euler(0,0,0,'YXZ'),S=new THREE.Vector3(),X=new THREE.Matrix4();
const put=(map,m,x,y,z,ry,rx,rz,sx,sy,sz,lit)=>{let l=map.get(m);if(!l)map.set(m,l=[]);l.push(X.compose(V.set(x,y,z),Q.setFromEuler(E.set(rx,ry,rz)),S.set(sx,sy,sz)).toArray(),lit||0)};
// Frame: a local system on a facade. +x is the viewer's right, +z points out of the wall.
class Fr{
  constructor(x,z,a){Object.assign(this,{x,z,a,rx:cos(a),rz:-sin(a),ox:sin(a),oz:cos(a)})}
  at(x,z){return[this.x+x*this.rx+z*this.ox,this.z+x*this.rz+z*this.oz]}
  sub(x,z,da=0){const p=this.at(x,z);return new Fr(p[0],p[1],this.a+da)}
  box(m,x,y,z,sx,sy,sz,rx=0,rz=0,lit=0){const p=this.at(x,z);put(boxes,m,p[0],y,p[1],this.a,rx,rz,sx,sy,sz,lit)}
  cyl(m,x,y,z,r,h){const p=this.at(x,z);put(cyls,m,p[0],y,p[1],this.a,0,0,r*2,h,r*2)}
}
const TILT=.108,EAST=PI/2-TILT,SOUTH=EAST-PI/2,NORTH=EAST+PI/2,WEST=EAST+PI;
const lightsAt=[],signMats=[],places=[],solids=[],keepOut=[];
const addMesh=(g,m,cast=true)=>{const o=new THREE.Mesh(g,m);o.castShadow=cast;o.receiveShadow=true;scene.add(o);return o};

function sign(f,text,x,y,z,h,color,{bg,depth=4,metal=0,weight='bold'}={}){
  const F=`${weight} 96px Arial, sans-serif`,c=document.createElement('canvas').getContext('2d');c.font=F;
  const w=c.measureText(text).width+(bg?70:10);
  const t=canvasTex(Math.ceil(w),124,(g,W,H)=>{if(bg){g.fillStyle=bg;g.fillRect(0,0,W,H)}g.font=F;g.textAlign='center';g.textBaseline='middle';g.fillStyle=color;g.fillText(text,W/2,H/2+5)});
  const m=new THREE.MeshStandardMaterial({map:t,alphaTest:bg?0:.45,roughness:metal?.3:.55,metalness:metal,emissive:0xffffff,emissiveMap:t,emissiveIntensity:0});signMats.push(m);
  const g=new THREE.PlaneGeometry(h*w/124,h);
  for(let i=0;i<(bg?1:depth);i++){const o=addMesh(g,m,false),p=f.at(x,z+i*.05);o.position.set(p[0],y,p[1]);o.rotation.y=f.a}
}
const area=p=>p.reduce((s,a,i)=>{const b=p[(i+1)%p.length];return s+a[0]*b[1]-b[0]*a[1]},0)/2;
const inPoly=(x,z,p)=>{let c=false;for(let i=0,j=p.length-1;i<p.length;j=i++){const a=p[i],b=p[j];if((a[1]>z)!==(b[1]>z)&&x<(b[0]-a[0])*(z-a[1])/(b[1]-a[1])+a[0])c=!c}return c};
const segD=(x,z,a,b)=>{const dx=b[0]-a[0],dz=b[1]-a[1],t=clamp(((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz||1),0,1);return hypot(x-a[0]-t*dx,z-a[1]-t*dz)};
const polyD=(x,z,p)=>{let d=1e9;for(let i=0;i<p.length;i++)d=min(d,segD(x,z,p[i],p[(i+1)%p.length]));return d};
const mid=p=>{const b=new THREE.Box2().setFromPoints(p.map(q=>new THREE.Vector2(...q))),c=b.getCenter(new THREE.Vector2());return[c.x,c.y]};

/* Facade styles. Each draws one bay of one floor. */
const lit=()=>R()<.42?rr(.5,1.5):0;
const bay={
  // main block: pink piers, paired tall windows, sunshade, vent slots above
  main(f,x,y,b,h){
    for(const s of[-.24,.24]){f.box(M.glass,x+s*b,y+h*.42,.03,b*.32,h*.46,.1,0,0,lit());f.box(M.pink,x+s*b,y+h*.17,.12,b*.36,.1,.28)}
    f.box(M.white,x,y+h*.695,.4,b,.1,.85);
    for(const s of[-.24,.24]){f.box(M.dark,x+s*b,y+h*.83,.04,b*.26,h*.1,.08);f.box(M.pink,x+s*b,y+h*.9,.1,b*.3,.07,.22)}
    f.box(M.pink,x-b/2,y+h/2,.12,.32,h,.3);
  },
  // ribbon windows of the department blocks
  ribbon(f,x,y,b,h){
    f.box(M.glass,x,y+h*.5,.03,b*.86,h*.42,.1,0,0,lit());f.box(M.white,x,y+h*.76,.32,b,.09,.7);
    f.box(M.dark,x,y+h*.87,.04,b*.4,h*.08,.08);f.box(M.pink,x,y+h*.26,.08,b,.1,.2);f.box(M.pink,x-b/2,y+h/2,.08,.24,h,.2);
  },
  square(f,x,y,b,h){
    f.box(M.glass,x,y+h*.52,.03,b*.5,h*.42,.1,0,0,lit());f.box(M.white,x,y+h*.78,.28,b*.66,.09,.6);
    f.box(M.pink,x,y+h*.28,.08,b*.58,.08,.22);if(round(x/b)%2)f.box(M.pink,x-b/2,y+h/2,.14,.55,h,.34);
  },
  // open hostel corridors that face the courtyard
  corridor(f,x,y,b,h){
    f.box(M.corridor,x,y+h*.66,.03,b,h*.36,.06);f.box(M.white,x,y+h*.9,.14,b,h*.18,.3);
    f.box(M.pink,x,y+h*.46,.16,b,.1,.34);f.box(M.cream,x,y+h*.22,.12,b,h*.44,.24);if(round(x/b)%2)f.box(M.pink,x-b/2,y+h/2,.2,.36,h,.42);
  },
  blank(){}
};
function building({poly,hole,floors=3,fh=3.7,style='main',wall=M.cream,inner='corridor',roof=M.roof,gaps=[],bw=3.6,tanks=2}){
  if(area(poly)<0)poly=[...poly].reverse();
  const H=floors*fh,toS=p=>p.map(q=>new THREE.Vector2(q[0],-q[1])),sh=new THREE.Shape(toS(poly));
  if(hole)sh.holes.push(new THREE.Path(toS(hole)));
  const g=new THREE.ExtrudeGeometry(sh,{depth:H,bevelEnabled:false});g.rotateX(-PI/2);addMesh(g,wall);
  const t=new THREE.ShapeGeometry(sh);t.rotateX(-PI/2);t.translate(0,H+.04,0);addMesh(t,roof,false);
  const ring=(p,out,st)=>p.forEach((a,i)=>{
    const b=p[(i+1)%p.length],dx=b[0]-a[0],dz=b[1]-a[1],L=hypot(dx,dz);if(L<.3)return;
    const f=new Fr((a[0]+b[0])/2,(a[1]+b[1])/2,atan2(dz*out,-dx*out));
    f.box(M.white,0,H+.45,-.1,L+.3,1,.3);f.box(M.pink,0,H+1,-.05,L+.5,.16,.56);f.box(M.pink,0,.3,.06,L+.12,.6,.2);
    for(let k=1;k<=floors;k++)f.box(M.pink,0,k*fh-.12,.07,L+.14,.3,.24);
    if(L<3)return;const n=max(1,round(L/bw)),b2=L/n;
    for(let k=0;k<floors;k++)for(let j=0;j<n;j++){const x=(j+.5)*b2-L/2,p2=f.at(x,0);
      if(gaps.some(q=>hypot(q[0]-p2[0],q[1]-p2[1])<q[2]))continue;bay[st](f,x,k*fh,b2,fh)}
    f.box(M.pink,L/2,H/2,.05,.34,H,.24);
  });
  ring(poly,1,style);if(hole)ring(area(hole)<0?[...hole].reverse():hole,-1,inner);
  solids.push({poly,hole,H});
  for(let i=0,k=0;i<60&&k<tanks;i++){const c=mid(poly),x=c[0]+rr(-30,30),z=c[1]+rr(-30,30);if(inPoly(x,z,poly)&&polyD(x,z,poly)>2.5&&!(hole&&(inPoly(x,z,hole)||polyD(x,z,hole)<2.5))){const f=new Fr(x,z,EAST);f.box(M.white,0,H+.7,0,2.6,1.3,2.6);f.cyl(M.tank,0,H+2.1,0,.95,1.6);k++}}
  return H;
}
function porch(f,w,d,h,{roofMat=M.white,cols=2,colMat=M.pink}={}){
  f.box(roofMat,0,h+.25,d/2,w,.5,d);f.box(M.pink,0,h+.58,d/2,w+.3,.16,d+.3);f.box(M.white,0,h-.06,d/2,w-.6,.12,d-.6);
  for(let i=0;i<cols;i++)for(const z of[d-.7,d*.35]){const x=(i/(cols-1)-.5)*(w-1.4);f.box(colMat,x,h/2,z,.55,h,.55);f.box(M.white,x,.35,z,.8,.7,.8)}
  for(let i=0;i<4;i++)f.box(M.stone,0,.1+i*.16,1.7-i*.4,w*.55,.18,1.4);
  f.box(M.dark,0,h*.45,.08,w*.42,h*.8,.14);f.box(M.glass,0,h*.5,.16,w*.3,h*.7,.06,0,0,1.6);
  f.box(M.lamp,0,h-.16,d*.55,1,.08,.3);lightsAt.push([...f.at(0,d*.55),h-.6]);
}
function entrance(f,w,H,label,{proud=1.4,wall=M.white,ph=3.6,pw=w*.8,pd=5,color='#33406e',size=1.3,bg}={}){
  f.box(wall,0,H/2,proud/2-.2,w,H,proud+.4);f.box(M.pink,0,H+.1,proud/2,w+.4,.3,proud+.9);
  for(const s of[-1,1])f.box(M.pink,s*(w/2-.3),H/2,proud+.12,.6,H,.3);
  for(let y=ph+1.4;y<H-2.6;y+=3.6)f.box(M.glass,0,y+1.1,proud+.05,w*.42,1.7,.1,0,0,1.2);
  sign(f,label,0,H-1.25,proud+.22,size,color,{bg});porch(f.sub(0,proud),pw,pd,ph);
}
function solarField(f,y,w,d){for(let z=-d/2+1;z<d/2;z+=2.6)for(let x=-w/2+1.7;x<w/2;x+=3.5){f.box(M.solar,x,y+.75,z,3.3,.06,1.9,.22);f.box(M.steel,x,y+.35,z,.08,.7,.08)}}
function place(name,note,x,z,y,{d=70,a=EAST,e=.32,t=y*.4,o=.42}={}){places.push({name,note,p:[x,y,z],d,a,e,t,o})}
function signboard(f,lines,x,y,z,w,h,size){
  f.box(M.white,x,y,z-.06,w+.16,h+.16,.1);f.box(M.blue,x,y,z,w,h,.08);
  lines.forEach((l,i)=>sign(f,l,x,y+(( lines.length-1)/2-i)*size*.92,z+.06,size,'#ffffff',{depth:1}));
}
const local=(f,pts)=>pts.map(p=>f.at(p[0],p[1]));

// open shelter: flat roof on posts
function shelter(x,z,w,d,h=3,m=M.steel,a=EAST-PI/2){const f=new Fr(x,z,a);f.box(m,0,h,0,w,.16,d);const n=max(1,round(w/5));for(let i=0;i<=n;i++)for(const s of[-1,1])f.cyl(M.steel,(i/n-.5)*(w-.5),h/2,s*(d/2-.25),.07,h);keepOut.push([x,z,max(d,4)/2+3]);for(const s of[-1,1])keepOut.push([...f.at(s*w*.36,0),d/2+3])}
// raised room or light well on a roof
const roofRoom=(x,z,y,w,d,h=2.6,m=M.cream,a=EAST-PI/2)=>{const f=new Fr(x,z,a);f.box(m,0,y+h/2,0,w,h,d);f.box(M.pink,0,y+h,0,w+.3,.16,d+.3)};
const roofWell=(x,z,y,w,d)=>{const f=new Fr(x,z,EAST-PI/2);f.box(M.white,0,y+.3,0,w+.5,.6,d+.5);f.box(M.dark,0,y+.32,0,w,.6,d)};
const ngon=(x,z,q,n=12)=>Array.from({length:n},(_,i)=>[x+cos(i/n*2*PI)*q,z+sin(i/n*2*PI)*q]);

// flat ground shape, and a low wall along a line of points
function patch(pts,y,m){const s=new THREE.Shape(pts.map(p=>new THREE.Vector2(p[0],-p[1]))),g=new THREE.ShapeGeometry(s,24);g.rotateX(-PI/2);return addMesh(g,m,false).position.y=y}
function lowWall(pts,h,w,m,close=true){pts.forEach((a,i)=>{const b=pts[(i+1)%pts.length];if(!close&&i===pts.length-1)return;const L=hypot(b[0]-a[0],b[1]-a[1]);new Fr((a[0]+b[0])/2,(a[1]+b[1])/2,atan2(a[1]-b[1],b[0]-a[0])).box(m,0,h/2,0,L+w*.8,h,w)})}
// Garden in front of the Tech Park. Shapes and positions from satellite imagery; planting and walls from the Innovation Centre's video.
// The fountain stands on the centre line of the entrance (as a student of the college described), where a curved wall with urns shows in the video.
const FOUNTAIN=new Fr(-12.85,2.95,WEST).at(0,12.4);
function techPark(){
  const[cx,cz]=FOUNTAIN,F=new Fr(cx,cz,WEST);
  const kite=[[-27.6,12.2],[-23.8,9.7],[-20.9,11.3],[-21.1,17.2],[-22.2,19.3],[-24.4,21],[-27.6,17.6]],pool=[[-25.7,14.6],[-23,12.4],[-21.5,12.4],[-21.7,17],[-22.8,18.9],[-25.7,15.9]];
  const lawn=[[-33.2,-5.4],[-21.4,-4.2],[-22.3,9.2],[-23.8,9.7],[-27.6,12.2],[-27.6,17.6],[-30.2,19.4],[-30.2,20.8],[-37.6,20.4],[-35.6,12],[-34.3,2]],bed=[[-30.2,19.4],[-27.6,17.6],[-24.4,21],[-25.6,22],[-30.2,21.6]];
  // drive along the building, under the canopy, and out to the avenue
  patch([[-22.3,9.4],[-21.2,-3],[-34.6,-5.2],[-34,-12.4],[-11,-10.6],[-12.2,-3],[-13.3,9],[-15.2,27.5],[-15.6,29.6],[-23.6,29.6],[-24.2,21.4],[-22,19.6],[-20.8,17.2],[-20.7,11]],.05,M.asphalt);
  patch(lawn,.12,M.lawn);lowWall(lawn,.32,.26,M.stone);
  patch(kite,.2,M.lawn);lowWall(kite,.6,.34,M.stone);
  patch(bed,.34,M.soil);lowWall(bed,.5,.3,M.stone);
  // side garden: paved kite with one round bush
  patch(pool,.24,M.paver);lowWall(pool,.34,.2,M.stone);shrubs.push([-23.7,15.5,1.5,.15]);
  // round pool with a two-bowl fountain, straight in front of the entrance, and two stone urns on its wall
  disk([cx,cz],2.6,M.pool,.42);lowWall(ngon(cx,cz,2.6,28),.6,.3,M.stone);
  for(const s of[-1,1]){const x=s*2.1,z=-1.75;F.cyl(M.stone,x,.75,z,.16,.4);F.cyl(M.stone,x,1.05,z,.3,.24);F.cyl(M.stone,x,1.2,z,.38,.08);shrubs.push([...F.at(x,z),.4,1.15])}
  F.cyl(M.stone,0,.4,0,1.05,.8);F.cyl(M.white,0,.85,0,1.2,.14);F.cyl(M.pool,0,.93,0,1.05,.03);F.cyl(M.white,0,1.35,0,.17,.95);F.cyl(M.white,0,1.85,0,.62,.12);F.cyl(M.pool,0,1.92,0,.52,.03);
  lightsAt.push([cx,cz,2.4]);
  // palm clumps in round beds, clipped bushes and flowers
  for(const[x,z]of[[-28,-1.9],[-28.6,8.4]]){disk([x,z],1.8,M.soil,.2);lowWall(ngon(x,z,1.8,18),.34,.2,M.white);for(let i=0;i<5;i++)palms.push([x+cos(i*1.26)*.8,z+sin(i*1.26)*.8,.52+.09*(i%3)])}
  for(const[x,z,s]of[[-28.9,20.6,1.5],[-26.1,20.9,1.1],[-22.4,11.6,1],[-33,16.8,1.2]])shrubs.push([x,z,s,.2]);
  for(let i=0;i<34;i++){const x=rr(-30,-25.4),z=rr(18.6,21.8);if(inPoly(x,z,bed)){shrubs.push([x,z,rr(.35,.6),.25]);blooms.push([x+.2,z,.75])}}
  for(let i=0;i<13;i++){const z=-3.2+i*.95;if(abs(z-cz)<3.4)continue;shrubs.push([-22.4-z*.075,z,rr(.5,.75),.1])}
  trees.push([-33.4,11.6,.85],[-32.6,-3.4,.7]);for(const[x,z]of[[-15,12],[-15.5,20],[-16,27],[-13,-8]])keepOut.push([x,z,8.5]);
  zones.push([new Fr(-26,9,EAST),16,11],[new Fr(-23,-8.5,EAST),4.5,14],[new Fr(-20,27,EAST),5,7],[new Fr(-21,38.6,EAST),5,4]);
  place('Tech Park fountain','Fountain garden in front of the K.R. Innovation Centre, facing the entrance.',cx,cz,4,{a:WEST+.12,d:19,e:.27,t:2.4,o:0});
}

// Campus petrol bunk: right of AI & DS as you face it, behind ECE. A student gave the location; the paved yard, room, tank pit and
// small raised pump roof are traced from Google satellite imagery. The pump, colours and heights are typical, not measured.
function petrolBunk(){
  const a=-.08,yard=[[-279.7,87.6],[-279.7,82.3],[-277.7,79.3],[-277.3,75.7],[-272.6,75.7],[-265.0,77.4],[-263.1,85.3],[-266.5,89.1]];patch(yard,.07,M.stone);
  patch([[-266.5,89.1],[-263.1,85.3],[-259.0,82.7],[-252.2,82.7],[-252.2,96.8],[-269.2,96.5]],.05,M.asphalt);                       // concrete turn where the road ends
  ribbon([[-254.5,86],[-254,92],[-250.5,96.6],[-240,97.4],[-215,98.4],[-185.2,99.5]],4.6,.055,M.asphalt);                 // lane south of ECE to the AI & DS door
  // room
  const r=new Fr(-274.7,73.3,a);r.box(M.white,0,1.6,0,4.4,3.2,4.8);r.box(M.grey,0,3.3,0,4.9,.18,5.3);r.box(M.blue,0,.25,0,4.5,.5,4.9);
  r.box(M.dark,-1,1.1,2.42,1,2.1,.08);r.box(M.glass,1,1.7,2.43,1.4,1,.06,0,0,1);sign(r,'PETROL BUNK',0,2.75,2.44,.42,'#24358c',{depth:2});
  // pump under its raised roof
  const p=new Fr(-267.0,79.1,a);p.box(M.kerb,0,.12,0,1.3,.24,3.2);p.box(M.white,0,3.3,0,2.7,.2,4.2);for(const s of[-1,1]){p.box(M.blue,s*1.36,3.3,0,.08,.36,4.3);p.box(M.blue,0,3.3,s*2.12,2.8,.36,.08);p.box(M.steel,0,1.7,s*1.35,.14,3.2,.14)}
  p.box(M.white,0,1.05,0,.75,1.6,1);p.box(M.blue,0,1.95,0,.82,.25,1.08);for(const s of[-1,1]){p.box(M.dark,s*.39,1.45,0,.04,.4,.6);p.box(M.dark,s*.42,.95,.32,.08,.5,.1)}p.box(M.lamp,0,3.17,0,.3,.05,1.4);
  lightsAt.push([...p.at(0,0),3]);
  // underground tank pit with two round covers
  const k=new Fr(-276.0,82.6,a);k.box(M.kerb,0,.16,0,3.3,.2,5.8);k.box(M.grey,0,.2,0,2.8,.2,5.3);for(const s of[-1,1])k.cyl(M.steel,0,.36,s*1.4,.95,.14);
  for(const[x,z,s]of [[-279.0,68.0,0.8],[-273.0,66.3,0.75],[-265.6,69.1,0.85],[-282.4,72.5,0.8],[-282.4,80.8,0.85],[-259.7,76.3,1],[-261.6,89.5,0.62],[-273.6,90.2,0.5]])trees.push([x,z,s]);
  parked.push(['bus',-256.5,88.5,PI+.05]);
  zones.push([new Fr(-272.2,80.8,0),9,11]);keepOut.push([-259,90,8],[-240,97.4,3],[-228,98,3],[-216,98.4,3],[-204,98.8,3]);
  place('Petrol bunk','Small petrol bunk on the campus, behind ECE and to the right as you face AI & DS.',-271,79,6,{a:.02,d:25,e:.66,t:1,o:0});
}

/* ---------- the campus ---------- */
function buildCampus(){
  const B=OSM.b;petrolBunk();
  // Main block, C-shaped around the library court. The mapped porch corners are replaced by a modelled porch.
  {
    const o=B[335],poly=o.filter((_,i)=>i!==14&&i!==15),a=o[13],b=o[16],f=new Fr((a[0]+b[0])/2,(a[1]+b[1])/2,EAST);
    const H=building({poly,gaps:[[f.x,f.z,7.2]],floors:3,fh:3.9,tanks:3});
    f.box(M.cream,0,H/2+.5,.3,14.4,H+1,1.6);
    for(let i=0;i<=8;i++)f.box(M.pink,(i/8-.5)*11,H*.68,1.15,.16,H*.5,.22);
    for(let i=0;i<=6;i++)f.box(M.pink,0,H*.44+i*H*.081,1.15,11,.14,.22);
    for(const s of[-1,1])f.box(M.pink,s*6.9,H/2+.5,1,.7,H+1,.7);
    // tiled pavilion roof
    const cone=(w,h,y,z)=>{const g=new THREE.CylinderGeometry(w*.42,w,h,4);g.rotateY(PI/4);g.scale(1,1,.62);const m=addMesh(g,M.tile),p=f.at(0,z);m.position.set(p[0],y,p[1]);m.rotation.y=f.a};
    cone(10.6,2.6,H+2.1,-3);f.box(M.white,0,H+3.9,-3,5,1.4,3.4);cone(4.8,1.3,H+5,-3);
    sign(f,'NATIONAL ENGINEERING COLLEGE',0,H*.80,1.4,1.42,'#33365e',{depth:6});
    sign(f,'DST-FIST SPONSORED INSTITUTION',0,H*.63,1.42,1,'#ffffff',{bg:'#2c44a0'});
    sign(f,'SCIENCE & HUMANITIES',0,H*.545,1.42,.75,'#ffffff',{bg:'#44528f'});
    porch(f.sub(0,1),13,9,4,{cols:2});
    const sk=f.sub(0,1);sk.box(M.tile,0,5.25,9.1,13.8,.14,1.8,.55);for(const s of[-1,1])sk.box(M.tile,s*6.9,5.25,4.6,1.8,.14,9.8,0,-s*.55);
    // forecourt, planter and flagpole
    slab(f,-10,18,36,17,M.asphalt,.1);
    f.box(M.pink,0,.45,20,13,.9,5);f.box(M.lawn,0,.93,20,12.4,.1,4.4);keepOut.push([...f.at(0,18),17],[...f.at(-20,18),12],[...f.at(20,18),12],[...f.at(0,32),9]);
    f.cyl(M.steel,0,5.5,21,.06,10);f.box(M.stone,0,1.1,21,1.2,.5,1.2);
    for(let i=0;i<26;i++)shrubs.push([...f.at(rr(-6,6),20+rr(-2,2)),rr(.5,.8),.9]);
    // ashoka columns along the front, as in the photographs
    for(const s of[-1,1])for(let i=0;i<8;i++)if(i%4!==3)ashoka.push([...f.at(s*(12.5+i*3),3.4+rr(-.3,.3)),rr(.85,1.2)]);
    // light well, white annex in the court and the long white shed towards IT, all seen from above
    roofWell(-76.3,-34,H,3,9.5);building({poly:[[-76.9,-50.3],[-71.3,-49.7],[-72.2,-40.4],[-77.8,-41]],floors:2,fh:3.9,style:'blank',wall:M.white,roof:M.white,tanks:0});
    shelter(-69,-15.6,33,5.4,3.2,M.white);
    // solar on the north half
    solarField(f.sub(20,-6.5),H,24,8);solarField(new Fr(-56,-120,NORTH),H,22,6);
    for(let i=0;i<3;i++)for(const s of[-1])parked.push(['car',...f.at(s*(16+i*3.4),12),f.a+PI]);
    place('Main block','The First Year block, home of Science and Humanities. The college opened in 1984.',f.x,f.z,19,{d:66,e:.34,o:-.12,t:7});
    lightsAt.push([...f.at(-15,7),5],[...f.at(15,7),5]);
  }
  // Central Library: two pointed lobes side by side. Outline traced from Google satellite imagery, front from photographs
  {
    const f=new Fr(-116.5,-80.4,PI/2-.087),H=10.4,
      poly=[[-164.4,-98.5],[-143.2,-108.2],[-134,-101.2],[-128.8,-108.8],[-115,-98.9],[-117.9,-65.7],[-134.2,-57.9],[-137.4,-66.9],[-147.9,-61.8],[-167.1,-76]];
    building({poly,floors:2,fh:5.2,style:'blank',tanks:1});
    const face=(F,L,mid)=>{
      const win=x=>{for(const y of[1,5.9]){F.box(M.glass,x,y+1.75,.05,2.4,3.4,.1,0,0,lit());F.box(M.pink,x,y+3.65,.4,3,.35,.9);F.box(M.pink,x,y-.1,.3,2.9,.3,.7);for(let k=0;k<5;k++)F.box(M.white,x,y+.4+k*.65,.35,2.6,.06,.06)}};
      const fin=x=>{for(const y of[2.9,7.3]){F.box(M.pink,x,y+.4,.42,1.25,3.6,.8);F.box(M.pink,x,y-1.7,.3,1.05,.7,.55);F.box(M.dark,x,y-2.05,.12,.9,.5,.2)}};
      for(const s of[-1,1]){win(s*(L/2-2.4));for(let x=L/2-5.6;x>(mid?8.8:1);x-=2.3)fin(s*x)}};
    const q=area(poly)<0?[...poly].reverse():poly;
    q.forEach((a,i)=>{const b=q[(i+1)%q.length],L=hypot(b[0]-a[0],b[1]-a[1]),F=new Fr((a[0]+b[0])/2,(a[1]+b[1])/2,atan2(b[1]-a[1],a[0]-b[0]));const front=cos(F.a-f.a)>.99;face(F,L,front);
      F.box(M.pink,L/2,H/2+.6,.35,.6,H+1.2,.6)});
    // rounded entrance bay, balcony and columned porch
    const disc=(m,r,h,y,z,sz)=>{const g=new THREE.CylinderGeometry(r,r,h,40);g.scale(1,1,sz);const o=addMesh(g,m),p=f.at(0,z);o.position.set(p[0],y,p[1]);o.rotation.y=f.a};
    f.box(M.cream,0,5.4,0,17,10.8,2);disc(M.pink,7,1.5,11.3,0,.5);disc(M.dark,5.6,2.6,8.2,.4,.45);disc(M.pink,7.6,1.7,5.6,1.6,.7);disc(M.white,6.4,.3,6.9,1.2,.6);
    for(let i=-4;i<=4;i++){const a=i*.28;f.box(M.glass,sin(a)*5.7,8.2,.4+cos(a)*2.56,1.45,2.3,.08,0,0,1.3)}
    f.box(M.pink,0,5,5,15.4,1,8);f.box(M.white,0,4.45,5,14.8,.12,7.6);
    for(const x of[-7,-4.2,4.2,7])for(const z of[8.4,3.4]){f.cyl(M.pink,x,2.25,z,.27,4.5);f.box(M.pink,x,.25,z,.8,.5,.8)}
    f.box(M.glass,0,2.1,1.1,5,3.4,.1,0,0,1.6);f.box(M.wood,0,1.6,1.16,2,3.1,.1);for(let i=0;i<4;i++)f.box(M.stone,0,.08+i*.14,2.6-i*.4,9,.15,1.6);
    f.box(M.lamp,0,4.35,5.4,2.4,.08,.4);lightsAt.push([...f.at(0,5.4),3.8]);
    sign(f,'CENTRAL LIBRARY',0,11.35,3.62,1.05,'#9c2640',{depth:4});
    // stepped stone pyramid in the round lawn
    for(let i=0;i<8;i++)f.box(M.stone,0,.2+i*.23,19.6,5-i*.58,.24,5-i*.58);f.box(M.stone,0,2.1,19.6,1,.35,1);
    keepOut.push([...f.at(0,15),14],[...f.at(0,29),9]);
    slab(f,0,5.5,18,11,M.paver,.065);disk(f.at(0,19.6),11.6,M.paver,.07);disk(f.at(0,19.6),10,M.lawn,.1);
    {const q=f.sub(0,-13,-PI/2);solarField(q,H,20,29);solarField(f.sub(3,-29,-PI/2),H,8,12)}
    place('Central Library','Two-storey library with two pointed wings, behind the main block.',f.at(0,-18)[0],f.at(0,-18)[1],15,{d:72,e:.42});
  }
  // Department blocks. Names from the pins in the college's 2024 campus video. EEE and Mechanical are missing on OpenStreetMap, so they are traced from satellite imagery.
  B.EEE=[[-143.4,109.4],[-55.1,119.5],[-56.4,132],[-74.5,130.5],[-75.2,136],[-64.2,137.2],[-65.4,149.6],[-98.4,146],[-134.6,142.9],[-135.8,159.9],[-148.8,158.6],[-144.4,118]];
  const dept=(id,o,ent,name,note,view={})=>{const f=new Fr(ent[0],ent[1],ent[2]),fl=o.floors||3,fh=o.fh||3.7;
    const H=building({poly:o.poly||B[id],style:'ribbon',...o,gaps:[[f.x,f.z,(ent[4]||9)/2+.6]]});entrance(f,ent[4]||9,H+(ent[5]??1.6),ent[3],{...(ent[3].length>8&&ent[4]<9?{size:.85}:{}),...(view.pd?{pd:view.pd,pw:view.pw,wall:view.wall||M.white}:{}),...o.e});
    const c=mid(B[id]);place(name,note,c[0],c[1],H+5,{a:f.a,d:78,...view});return[f,H,c]};
  {const[,H]=dept(334,{},[-94.8,10.4,SOUTH,'IT'],'Information Technology','Department started in 2001.');solarField(new Fr(-73,1,SOUTH),H,28,9);solarField(new Fr(-117,-4,SOUTH),H,24,9)}

  dept(330,{e:{wall:M.grey}},[-174.4,58.6,EAST,'ECE',11,2.4],'Electronics and Communication','Department started in 1984. L-shaped block with a grey entrance tower.',{d:100});
  roofWell(-86.8,131.8,11.1,1.6,3.6);roofWell(-81.7,132.2,11.1,1.6,3.6);
  slab(new Fr(-84.3,116.2,NORTH),0,5.5,11,5,M.paver,.05);
  dept('EEE',{hole:[[-133.1,123.4],[-93.1,127.9],[-93.9,133.9],[-133.7,130.1]]},[-84.3,116.2,NORTH,'EEE'],'Electrical and Electronics','Department started in 1994. Outline traced from satellite imagery.',{d:95,e:.5});
  // CSE: three ribbon-window floors under a terracotta roof, with a glazed entrance tower and forecourt
  {
    const f=new Fr(-31.6,135,WEST),H=building({poly:B[326],style:'ribbon',floors:3,fh:3.8,gaps:[[f.x,f.z,7.4]]}),T=H+2.6;
    f.box(M.cream,0,T/2,.6,13,T,2);f.box(M.pink,0,T+.12,.7,13.8,.34,2.8);
    for(const s of[-1,1]){f.box(M.pink,s*6.1,T/2,1.7,.9,T,.5);f.box(M.pink,s*3.3,T/2-.9,1.66,.4,T-1.8,.3)}
    for(let k=1;k<3;k++){for(const x of[-4.55,-1.6,1.6,4.55])f.box(M.glass,x,k*3.8+2,1.63,x*x>9?2:2.9,2.3,.1,0,0,rr(.7,1.5));f.box(M.white,0,k*3.8+3.4,1.95,12.4,.12,.8)}
    sign(f,'CSE',0,T-1.15,1.72,1.7,'#33365e',{depth:6});
    const q=f.sub(0,1.6);porch(q,12,6.5,3.7,{cols:4});signboard(q,['COMPUTER SCIENCE & ENGINEERING'],0,4.3,6.75,11.6,1.05,.7);
    slab(f,0,17,34,17,M.paver,.09);for(const s of[-1,1]){f.box(M.pink,s*11.5,.25,14,7.4,.5,6.4);f.box(M.lawn,s*11.5,.5,14,6.9,.1,5.9);
      for(let i=0;i<12;i++)shrubs.push([...f.at(s*11.5+rr(-3,3),14+rr(-2.5,2.5)),rr(.4,.7),.6]);for(const x of[9.5,12.5,15.5,18.5])ashoka.push([...f.at(s*x,3),rr(.7,1)]);lightsAt.push([...f.at(s*7,10),3.4])}
    keepOut.push([...f.at(0,10),12],[...f.at(-10,17),10],[...f.at(10,17),10]);
    // second doorway on the north bay
    {const q=new Fr(-26,86.4,WEST);porch(q,8,4.6,3.5);keepOut.push([...q.at(0,8),8])}
    solarField(new Fr(-10,82,WEST),H,38,8);solarField(new Fr(-19,128,WEST),H,24,8);
    place('Computer Science (CSE)','Department started in 1984. Long three-floor block with rooftop solar panels and ten labs.',f.x,f.z,T+3,{a:f.a,d:46,e:.4,t:6,o:.3});
  }
  // Civil: two floors around a long east-west court, joined to the west wing. Floors from its shadow, court and door bay from satellite imagery
  {const hole=[[-151.3,-161],[-124.9,-157.3],[-126.6,-148.9],[-151.9,-151.5]],o={floors:2,fh:3.9};
   const[,H]=dept(337,{...o,hole,style:'main',inner:'ribbon',e:{proud:.6,pd:2.6}},[-140.4,-134.9,SOUTH,'CIVIL'],'Civil Engineering','Department started in 2012. Two storeys around a long green court.',{e:.5,d:86});
   building({poly:[[-170.5,-175.6],[-156.5,-174.4],[-159,-149],[-162,-149.3],[-161.8,-154.3],[-172.2,-155.2]],...o,style:'main',tanks:0});
   roofRoom(-154,-156.8,H,5,10.5);roofRoom(-121,-153.8,H,7.5,10.5)}
  // Mechanical: missing on OpenStreetMap. Position from the MECH pin in the college video, outline traced from satellite imagery,
  // two floors, stair tower and red sunshades from the department's own drawings on nec.edu.in/360-degree-view
  {
    const poly=[[-217.8,-248.5],[-224.8,-182.3],[-295.3,-190],[-292.8,-220.3],[-280.8,-219],[-282.8,-200.8],[-234.8,-196.5],[-229.3,-249.3]];
    const f=new Fr(-220.7,-220.5,EAST),fh=3.7,H=building({poly,floors:2,fh,style:'ribbon',tanks:1,gaps:[[f.x,f.z,7.6]]}),T=H+2.9;
    for(let k=0;k<2;k++)for(const[a,b]of[[-37.6,-8.4],[8.4,27.6]]){f.box(M.tile,(a+b)/2,k*fh+3.05,.75,b-a,.14,1.5);f.box(M.pink,(a+b)/2,k*fh+2.93,1.46,b-a,.36,.14)}
    // stair tower with a canopy and steps on each side
    f.box(M.cream,0,T/2,3.6,5.2,T,7.4);f.box(M.pink,0,T+.1,3.6,5.6,.3,7.8);
    f.box(M.dark,0,5.4,7.34,3.4,1.7,.1);for(let i=-3;i<4;i++)f.box(M.pink,i*.5,5.4,7.42,.12,1.7,.08);f.box(M.pink,0,4.4,7.5,3.8,.12,.5);
    sign(f,'MECH',0,T-1.7,7.36,1.35,'#33406e',{depth:5});signboard(f,['MECHANICAL ENGINEERING'],0,3.55,7.42,5,.72,.42);
    f.box(M.dark,0,1.45,7.34,2.2,2.7,.1);
    for(const s of[-1,1]){const x=s*5.4;f.box(M.tile,x,3.5,3.4,5.6,.2,6.8);f.box(M.pink,x,3.3,3.4,5.6,.3,6.8);f.box(M.pink,s*7.7,1.6,6.2,.45,3.2,.45);
      f.box(M.dark,x,1.6,.1,3,2.7,.14);f.box(M.glass,x,1.7,.18,2.2,2.3,.06,0,0,1.3);for(let i=0;i<4;i++)f.box(M.stone,x,.1+i*.14,2.4-i*.45,4.4,.16,1.3);
      f.box(M.lamp,x,3.12,3.4,1,.08,.3);lightsAt.push([...f.at(x,3.6),2.8]);f.box(M.glass,x,fh+1.9,.06,4.6,1.6,.1,0,0,1)}
    slab(f,0,9,26,18,M.asphalt,.08);keepOut.push([...f.at(0,10),12],[...f.at(-14,8),7],[...f.at(0,24),6]);
    // roof stair room and solar panels at the west end, shed and open ground in the courtyard
    {const q=new Fr(-280.8,-193.5,EAST);q.box(M.white,0,H+1.3,0,4,2.6,8)}solarField(new Fr(-287.3,-213,SOUTH),H,9,9);
    building({poly:[[-242.3,-242.3],[-245.8,-206.5],[-254.1,-207.2],[-250.8,-242.8]],floors:1,fh:4,style:'blank',wall:M.white,roof:M.asphalt,tanks:0});
    {const q=new Fr(-267.8,-228,EAST);slab(q,0,0,32,20,M.clay,.05);zones.push([q,16,10])}
    place('Mechanical Engineering','Department started in 1984. Two-storey U-shaped block with the CAD, CNC, metrology, dynamics and hydraulics labs.',f.at(0,2)[0],f.at(0,2)[1],T+3,{a:EAST,d:74,e:.46,t:3,o:.5});
  }
  // Cafeteria and K.R. Innovation Centre (Tech Park). The mapped outlines include the one-storey entrance canopies, so those corners are dropped.
  {
    const cut=(id,k)=>B[id].filter(q=>!k.includes(q[0]));
    dept(332,{floors:2,fh:3.9,style:'square',poly:cut(332,[-24.4,-23.9])},[-18,38.65,WEST,'CAFETERIA',7,1.4],'Cafeteria','College canteen with more than 320 seats.',{e:.3,d:60,pd:5.2,pw:6.4});
    const[f]=dept(331,{floors:3,fh:4,style:'square',poly:cut(331,[-19.6,-18.4]),e:{color:'#ffffff',bg:'#2c44a0',size:.95}},[-12.85,2.95,WEST,'K.R. INNOVATION CENTRE',11,1.6],'K.R. Innovation Centre','The Tech Park: innovation centre and business incubator, with a fountain garden in front.',{e:.3,wall:M.cream,pd:5,pw:10.6});
    signboard(f,['NEC BUSINESS INCUBATOR'],0,8.1,1.6,7.4,.9,.52);signboard(f,['K.R. INNOVATION CENTRE'],0,4.15,6.62,8.6,.7,.42);
    techPark();
  }
  // AI & DS: entrance copied from the department's 2025 photo (blue board on a canopy, open stair bay, pink piers).
  // Outline traced from Google satellite imagery and fitted to OpenStreetMap. Two floors: its shadow matches the two-storey Mechanical block.
  // The door is mid-way along the north side: GPS stamps on the department's photos, and the porch roof visible from above.
  {
    const poly=[[-205.1,103.2],[-158.9,108.8],[-160.3,121],[-179.5,118.8],[-180.2,125.3],[-167.4,126.6],[-169,138.8],[-204.5,134.6],[-202.8,122.1],[-193.1,123.2],[-192.3,117.2],[-206.5,115.3]];
    const f=new Fr(-178.3,106.45,NORTH),fh=3.7,H=building({poly,floors:2,fh,style:'square',tanks:0,gaps:[[f.x,f.z,4.6]]}),T=H+1.5;
    building({poly:[[-179.7,119.2],[-173,120],[-173.6,125.8],[-180.1,125]],floors:1,fh:3.7,style:'blank',tanks:0});
    building({poly:[[-201.7,118],[-194.5,118.8],[-194.7,120.9],[-201.9,120.2]],floors:1,fh:2.6,style:'blank',wall:M.white,roof:M.white,tanks:0});
    {const q=new Fr(-191.4,122.6,EAST);q.box(M.white,0,H+1.1,0,3.4,2.2,2.6);q.cyl(M.tank,0,H+3,0,.95,1.6);const w=new Fr(-175.7,136,EAST);w.box(M.white,0,H+.5,0,1.2,1,2.2);w.cyl(M.tank,0,H+1.7,-.2,.6,1.3)}
    f.box(M.cream,0,T/2,-.4,9.6,T,1);for(const s of[-1,1])f.box(M.cream,s*4,T/2,1.1,2.2,T,2.4);f.box(M.pink,0,T+.12,.9,10.4,.32,3.4);
    for(const s of[-1,1])f.box(M.pink,s*2.65,T/2,1.5,.6,T,1.9);
    for(let k=1;k<2;k++){const y=k*fh;f.box(M.cream,0,y+.7,1.3,4.8,1.5,1.5);f.box(M.pink,0,y+1.5,1.5,4.8,.18,1.7);f.box(M.dark,0,y+2.6,.12,4.7,2.1,.1);f.box(M.glass,0,y+2.5,.2,2.6,1.5,.08,0,0,1);
      f.box(M.steel,0,y+1.95,2,4.7,.05,.05);f.box(M.steel,0,y+1.75,2,4.7,.04,.04)}
    f.box(M.cream,0,T-1,1.3,4.8,2,1.5);sign(f,'AI & DS',0,T-1,2.1,1.15,'#24358c',{depth:5});
    f.box(M.white,0,3.75,3.1,9.8,1.35,3);signboard(f,['ARTIFICIAL INTELLIGENCE','& DATA SCIENCE'],0,3.8,4.62,9.7,1.7,.78);
    f.box(M.dark,0,1.6,.2,4.6,3,.12);f.box(M.glass,0,1.7,.28,3.4,2.6,.06,0,0,1.5);f.box(M.blue,3.7,1.9,2.34,.6,.9,.05);f.box(M.white,4.45,1.9,2.34,.6,.9,.05);
    for(let i=0;i<3;i++)f.box(M.stone,0,.1+i*.15,3.4-i*.5,5,.16,1.6);
    f.box(M.lamp,0,3.04,3,1.6,.08,.3);lightsAt.push([...f.at(0,3.2),2.7]);
    slab(f,0,8,14,8,M.paver,.09);slab(f,-9.4,11,5.2,3,M.paver,.09);for(const[s,z,d]of[[-1,7,5],[1,2.9,2.6]]){f.box(M.lawn,s*8.6,.12,z,4,.2,d);for(let i=0;i<8;i++)shrubs.push([...f.at(s*8.6+rr(-1.6,1.6),z+rr(-.4,.4)*d),rr(.4,.65),.8])}   // the west bed is short: the lane to the petrol bunk passes it
   
    keepOut.push([...f.at(0,8),10],[...f.at(-10,12),7],[...f.at(-14,22),9],[...f.at(-18,34),8]);
    place('AI and Data Science','B.Tech department opened in 2022, with AI, deep learning and data analytics labs. Two-storey H-shaped block between ECE and EEE.',f.x,f.z,T+3,{a:f.a,d:42,e:.62,t:3,o:-.5});
  }
  // Autonomous Block: long wing, glazed stair and a raised corner over an open porch
  {
    const f=new Fr(-35.6,-148.75,EAST),fh=4.2,H=building({poly:local(f,[[-13.2,0],[4.6,0],[4.6,-8],[13.2,-8],[13.2,-27.2],[-13.2,-27.2]]),floors:2,fh,style:'square',gaps:[[...f.at(2,0),3.2]]});
    f.box(M.pink,1.9,5,.2,5.6,10,.9);f.box(M.glass,1.9,4.5,.68,4.4,8,.1,0,0,1);f.box(M.white,1.9,4.9,.78,1.7,5.6,.08);
    f.box(M.cream,9.2,7.2,-3,9.2,5.8,10.4);f.box(M.pink,9.2,4.3,-3,9.4,.24,10.6);
    for(let i=0;i<6;i++)f.box(M.glass,5.9+i*1.3,6.3,2.22,.55,2.9,.08,0,0,.8);
    const n=f.sub(13.8,-3,PI/2);for(let i=-3;i<4;i++)n.box(M.glass,i*1.2,6.3,.03,.5,2.9,.08,0,0,.8);
    f.box(M.white,8.6,10.9,-2.2,13,.5,14.5,-.07,.07);f.box(M.pink,8.6,10.58,-2.2,12.6,.16,14,-.07,.07);
    sign(f,'AUTONOMOUS BLOCK',9.2,8.75,2.26,.95,'#a3262b',{depth:4});
    for(const x of[5.2,13.2])f.box(M.white,x,2.1,1.6,.8,4.2,.8);for(let i=0;i<4;i++)f.box(M.tile,9,.09+i*.15,-3.4-i*.5,7.6,.16,2.2);
    f.box(M.wood,9,1.8,-7.85,2.2,2.8,.12);f.box(M.lamp,9,4.12,-2.6,1.6,.08,.3);lightsAt.push([...f.at(9,-2.6),3.6]);
    for(let i=0;i<14;i++)shrubs.push([...f.at(-12+i*1.2,3.4),rr(.5,.7),.9]);keepOut.push([...f.at(6,10),12],[...f.at(6,26),12]);
    place('Autonomous Block','Two storeys with a raised corner entrance, beside Civil Engineering.',f.x,f.z,14,{a:EAST,d:46,e:.16,t:5,o:.45});
  }
  for(const[x,z,w,d]of[[-165,-212,5,14.5],[-159.2,-211.5,4.6,12.5],[-139.5,29.4,13.5,4.5],[-59.5,36,7.5,4]])shelter(x,z,w,d,2.8);   // parking shelters
  for(const id of[339,340,341]){building({poly:B[id],floors:1,fh:5,style:'ribbon',roof:M.white,tanks:0,bw:4.5});}
  place('Workshops','Sheds beside the Mechanical block: thermal, CDIO, machine shop, fluid mechanics, strength of materials, smithy, welding and carpentry.',-150,-214,9,{a:NORTH,d:96,e:.5});

  // Auditorium: chamfered hall with a high pillared porch
  {
    const p=B[329],poly=[p[0],p[1],p[2],[(p[5][0]+p[6][0])/2+2,p[5][1]-1],p[6],p[7]],f=new Fr(-18.6,-196.4,EAST),H=11;
    building({poly,floors:2,fh:5.5,style:'square',wall:M.white,gaps:[[f.x,f.z,11],[-24,-184,6],[-20,-210,6]],tanks:0});
    // Porch from the college's photo and satellite imagery: a low gable roof, 20 m by 8 m, on four beams.
    // Each beam ends on a tall pillar; under(x) is the height of the roof's underside, so roof, beam and pillar always meet.
    const SL=.2,RIDGE=9.9,under=x=>RIDGE-abs(x)*Math.tan(SL);
    for(const s of[-1,1]){f.box(M.white,s*5.15,under(5.15)+.2,4.2,10.3/cos(SL)+.1,.42,8.6,0,-s*SL);f.box(M.pink,s*5.15,under(5.15)+.2,8.52,10.3/cos(SL)+.1,.5,.12,0,-s*SL)}
    for(const x of[-9.1,-3.1,3.1,9.1]){const u=under(x);f.box(M.cream,x,u-.22,4.2,.5,.62,8.3);
      f.box(M.pink,x,.2,7.5,1.7,.4,1.7);f.box(M.pink,x,1,7.5,1.35,1.3,1.35);f.box(M.pink,x,1.7,7.5,1.55,.16,1.55);
      f.cyl(M.pink,x,(1.7+u-.5)/2,7.5,.46,u-2.2);f.box(M.pink,x,u-1.1,7.5,1.1,.16,1.1);f.box(M.pink,x,u-.68,7.5,1.15,.5,1.15)}
    // curved balcony with a railing over the doors, on two slimmer pillars
    f.cyl(M.white,0,5.6,-5.6,8,.95);
    for(let i=-9;i<=9;i++){const q=i*.072;f.box(M.dark,sin(q)*7.85,6.55,-5.6+cos(q)*7.85,.05,.95,.05);if(i<9){const k=q+.036,g=new Fr(...f.at(sin(k)*7.85,-5.6+cos(k)*7.85),f.a+k);for(const y of[6.6,7])g.box(M.dark,0,y,0,.58,.05,.05)}}
    for(const s of[-1,1]){f.cyl(M.pink,s*3.4,2.6,1.1,.32,5.2);f.box(M.pink,s*3.4,.3,1.1,1,.6,1);f.box(M.pink,s*3.4,4.9,1.1,.9,.5,.9)}
    f.box(M.glass,0,2.4,.3,5.6,3.8,.2,0,0,1.6);f.box(M.glass,0,7.4,.3,8.4,1.9,.2,0,0,1);for(let i=0;i<4;i++)f.box(M.stone,0,.1+i*.16,3.6-i*.5,9,.18,1.8);
    lightsAt.push([...f.at(0,7),6.5]);f.box(M.lamp,0,9.75,5,1.4,.1,.5);
    {const q=new Fr(-37.3,-197.5,SOUTH);q.box(M.pink,0,H+.35,0,27,.6,20);q.box(M.asphalt,0,H+.4,0,26,.6,19)}
    const a=poly[3],b=poly[4],s=new Fr((a[0]+b[0])/2,(a[1]+b[1])/2,atan2(b[1]-a[1],a[0]-b[0]));
    sign(s,'AUDITORIUM',0,6.6,.2,1.15,'#2b3150',{depth:5});slab(f,0,12,30,20,M.asphalt,.09);keepOut.push([...f.at(0,12),13]);
    place('Auditorium','Chamfered hall with a high porch roof carried on four tall pillars.',f.x-14,f.z,16,{a:EAST-.75,d:66,e:.22});
    for(let i=0;i<5;i++)parked.push(['bus',...new Fr(14,-216,NORTH).at(i*4.2-8,0),NORTH]);slab(new Fr(14,-216,NORTH),0,0,28,17,M.asphalt,.09);keepOut.push([14,-216,16]);
  }
  // Admin Block with the ribbed roof, founder statue court to its east
  {
    const f=new Fr(13.1,-92.2,EAST),poly=[[-9.3,-106.4],[14.3,-103.6],[11.9,-80.9],[-19.6,-83.6],[-18.4,-97],[-10.4,-96.1]];
    building({poly,floors:2,fh:4,style:'square',wall:M.white,gaps:[[f.x,f.z,11]],tanks:0});
    for(let i=0;i<6;i++)f.box(M.white,9-i*2.95,9,-17,.4,1.6,14);
    for(let i=0;i<5;i++)f.box(M.roof,7.5-i*2.95,9.1,-17,2.7,.18,13.6,0,.16);
    f.box(M.white,0,7.2,3.4,19,.7,7.6);f.box(M.white,0,8.3,1.2,22,2.4,.6,-.5);for(const x of[-8.4,-3,3,8.4])f.box(M.white,x,3.5,6.4,.7,7,.7);
    f.box(M.glass,0,2.4,.12,14,4,.2,0,0,1.5);lightsAt.push([...f.at(0,6),6]);f.box(M.lamp,0,6.8,5,1.4,.1,.5);
    slab(f,0,17,26,24,M.paver,.09);keepOut.push([...f.at(0,16),16]);slab(f,-5,13.5,9,8.5,M.white,.11);
    f.box(M.granite,-5,.35,13.5,4,.7,4);f.box(M.granite,-5,1.7,13.5,1.5,2.2,1.5);
    const p=f.at(-5,13.5),bust=(g,y,m=M.gold)=>{const o=addMesh(g,m);o.position.set(p[0],y,p[1]);o.rotation.y=f.a};
    const sh=new THREE.SphereGeometry(.62,24,16);sh.scale(1.05,.8,.62);bust(sh,3.15);bust(new THREE.CylinderGeometry(.17,.22,.4,16),3.68);const hd=new THREE.SphereGeometry(.3,24,18);hd.scale(.88,1.15,.95);bust(hd,4.05);
    for(let i=0;i<8;i++)flags.push([...f.at((i<4?-1:1)*(4+(i%4)*2.4),26),f.a,4.6,[0xff8a1c,0x3558c8,0x2f8a45,0xe8483c][i%4],.8]);
    parked.push(['car',...f.at(3,3.6),f.a+PI/2]);
    place('Admin Block','Ribbed-roof block beside the main block, with the founder statue court in front.',f.x,f.z,15,{a:EAST+.3,d:66,e:.34});
  }
  // Entrance garden: granite name wall, water cascade, pool and six flags
  {
    const f=gate;f.box(M.granite,0,1.3,-.6,14,2.6,.8);f.box(M.granite,0,3.1,-.4,13.4,1.45,.6);
    sign(f,'NATIONAL ENGINEERING COLLEGE',.55,3.1,-.05,.92,'#e2b04c',{depth:3,metal:.6});
    const gear=new THREE.CylinderGeometry(.46,.46,.08,14);gear.rotateX(PI/2);const gm=addMesh(gear,M.line),gp=f.at(-6.1,0);gm.position.set(gp[0],3.1,gp[1]);gm.rotation.y=f.a;
    f.box(M.cascade,0,1.45,2.05,12,.12,4.9,.46);
    for(const s of[-1,1])f.box(M.granite,s*6.25,1.2,2.2,.5,.5,5.4,.42);
    f.box(M.granite,0,.35,8.1,13.4,.7,.4);for(const s of[-1,1])f.box(M.granite,s*6.5,.35,6.1,.4,.7,4.2);f.box(M.granite,0,.12,6,12.8,.1,4.4);
    [0x6a2fa0,0x2a49b8,0x1d8a45,0xf0b41c,0xf07fa6,0xd8283c].forEach((c,i)=>flags.push([...f.at((i-2.5)*2.35,-1.5),f.a,6.6,c,1.1]));
    for(const s of[-1,1]){palms.push([...f.at(s*8.6,-4),1],[...f.at(s*9.6,-9),1.15]);for(let i=0;i<9;i++)shrubs.push([...f.at(s*rr(6.9,8.6),rr(-1,8)),rr(.8,1.4),0])}
    for(let i=0;i<120;i++){const z=rr(8.8,19),x=rr(-1,1)*(6.8-(z-8.8)*.42);shrubs.push([...f.at(x,z),rr(.28,.6),0]);if(R()<.75)blooms.push([...f.at(x+rr(-.4,.4),z+rr(-.4,.4)),rr(.4,.75)])}
    keepOut.push([...f.at(0,6),14],[...f.at(0,20),12],[...f.at(0,34),13],[...f.at(0,48),13]);lightsAt.push([...f.at(-7.6,5),2.6],[...f.at(7.6,5),2.6]);
    place('Entrance garden','Name wall, water cascade and six flags where the two avenues meet.',f.x,f.z,8,{a:f.a,d:27,e:.11,t:2.6,o:.05});
  }
  // Hostels. Shapes and positions from satellite imagery.
  {
    const a=PI/2-.072,f=new Fr(-528.4,48.6,a),F=new Fr(-503.9,50.9,a),o={style:'square'};
    building({poly:[[-548.6,-4.6],[-500.2,-1.3],[-507.6,101.9],[-555.9,98.7]],hole:[[-543.7,2.8],[-506.2,4.9],[-513.3,96.3],[-550.4,93.7]],floors:3,fh:3.4,...o});
    entrance(F,9,12,'GENTS HOSTEL I',{size:.8});slab(f,0,0,88,35,M.clay,.06);court(f,38,34);
    building({poly:[[-559.4,0],[-553.9,.4],[-554.4,8.4],[-559.9,8]],floors:2,fh:3.4,...o,tanks:0});
    building({poly:[[-543.4,106.2],[-526.8,107.3],[-527.2,113],[-543.8,111.9]],floors:1,fh:3.6,...o,tanks:0});
    place('Gents Hostel I','203 triple rooms for 609 students, around a court.',f.x,f.z,17,{d:125,e:.5});
    // mess and kitchen north of the hostel, with round roof vents
    building({poly:[[-536.4,-57.8],[-507.1,-55.4],[-507.9,-23.6],[-519.5,-24.2],[-519.7,-17.1],[-532.4,-17.7],[-532.1,-25.6],[-538.4,-26.3],[-538,-38.3],[-531.5,-37.8],[-531.3,-45.2],[-537.2,-45.8]],hole:[[-517,-51.5],[-512.9,-51],[-513.5,-34.5],[-517.6,-35]],floors:1,fh:4.6,style:'ribbon',inner:'blank',tanks:0});
    building({poly:[[-506.4,-63],[-496.3,-62.3],[-499,-15.6],[-507.3,-16.2]],floors:1,fh:4,style:'blank',roof:M.asphalt,tanks:0});
    {const k=new Fr(0,0,0);for(const[x,z]of[[-525,-49.8],[-520.3,-49.8],[-529.5,-42.9],[-524.6,-42.9],[-525.4,-35.6],[-521,-36]])k.cyl(M.stone,x,5.3,z,1.9,1.3);k.cyl(M.stone,-526,6.5,-29,.5,5);steamAt.push(-526,-29)}
    // white courtyard building with an orange hipped roof, west of the mess
    building({poly:[[-587.2,-65.3],[-579.4,-65.3],[-578.3,-51.1],[-562.5,-50.7],[-561.5,-63.6],[-551.5,-63.1],[-553.2,-44.5],[-559.9,-44.9],[-560.6,-38.1],[-582.1,-39.3],[-581.6,-46.2],[-588.3,-46.9]],floors:1,fh:3.8,...o,wall:M.white,roof:M.white,tanks:0});
    building({poly:[[-578.1,-71.3],[-559.4,-70.4],[-560,-59.4],[-578.6,-60.2]],floors:2,fh:3.6,...o,wall:M.white,roof:M.tile,tanks:0});
    {const g=new THREE.CylinderGeometry(.42,.71,2.2,4);g.rotateY(PI/4);g.scale(20.4,1,12.6);const m=addMesh(g,M.tile);m.position.set(-569,9.1,-65.3);m.rotation.y=-.05}
  }
  {
    const a=PI/2-.066,f=new Fr(-623.2,-126.8,a),F=new Fr(-602.6,-124.2,a),o={style:'square'};
    building({poly:[[-643,-160.4],[-623.4,-178.2],[-619.9,-174.6],[-615.4,-176.7],[-600.4,-158.7],[-604.8,-92.5],[-624.8,-75.7],[-629.7,-75.7],[-646.5,-94.7]],hole:[[-636.8,-159.6],[-620.3,-173.1],[-605.9,-157.3],[-609.9,-93.9],[-626.7,-80.5],[-641.4,-97]],floors:3,fh:3.4,...o});
    entrance(F,8,12,'GENTS HOSTEL II',{size:.72});slab(f,0,0,60,26,M.clay,.06);f.box(M.paver,0,.1,0,3,.1,28);
    building({poly:[[-613,-132],[-608,-131.7],[-608.7,-119],[-613.7,-119.3]],floors:2,fh:3.4,...o,tanks:0});
    // its mess and kitchen sheds on the west side
    building({poly:[[-657.6,-144.9],[-648.6,-144.4],[-650.6,-112.4],[-659.8,-113]],floors:1,fh:4.6,style:'ribbon',tanks:0});
    building({poly:[[-674.8,-144.6],[-661,-144],[-662.6,-113.5],[-676.4,-114.2]],floors:1,fh:4,style:'blank',wall:M.white,roof:M.grey,tanks:0});
    {const k=new Fr(0,0,0);for(const[x,z]of[[-655.5,-134.4],[-651.2,-134.2],[-656,-127],[-651.6,-126.8],[-652.4,-120]])k.cyl(M.stone,x,5.3,z,1.9,1.3)}
    place('Gents Hostel II','322 single rooms in a long six-sided ring.',f.x,f.z,17,{d:135,e:.6});
  }
  {
    // Ladies Hostel: outlines traced from Google satellite imagery
    const wing=(poly,o={})=>building({poly,floors:3,fh:3.6,style:'square',wall:M.white,tanks:1,...o}),low={floors:2,fh:3.6};
    const H=wing([[11.8,-291.2],[55.5,-310.4],[58.5,-313.5],[72.5,-310.5],[120,-273.7],[115.5,-269.8],[69,-304.7],[59.5,-305.3],[13.4,-285.3]],{gaps:[[64.2,-305,7]]});
    wing(ngon(8.1,-287.2,5.4),{style:'blank',tanks:0});wing(ngon(20.8,-341,4.1),{style:'blank',tanks:0,roof:M.asphalt});wing(ngon(105.4,-331.2,3.9),{style:'blank',tanks:0,roof:M.white});
    wing([[12.3,-344],[14.6,-347.8],[19.4,-349.9],[61.8,-346.8],[61.3,-338.8],[23.1,-342.6],[18.4,-336],[14.8,-303],[9.2,-303.7]]);
    wing([[43.7,-337.4],[64.2,-338.6],[65.4,-349.2],[72.9,-348.7],[69.8,-317.6],[60.9,-316.2],[49.1,-317.6],[41.5,-318.5]],{...low,hole:[[50.2,-331.1],[52.8,-331.1],[51.9,-321],[49.3,-321.2]],inner:'blank'});
    wing([[61.8,-395.6],[86.5,-393.5],[80.9,-342.6],[73.4,-343.3],[73.8,-349.6],[66.3,-350.2],[67,-363.8],[58.8,-364.8]],{floors:2,fh:3.2,roof:M.asphalt});
    wing([[58.4,-360.6],[63.6,-360.2],[62.9,-347.4],[57.7,-347.8]],{...low,tanks:0});wing([[72.6,-331.7],[79.5,-331.3],[77.3,-311.5],[74.5,-309.2],[71.4,-311.9]],{floors:1,fh:4,style:'blank',roof:M.grey,tanks:0});
    wing([[87.5,-340.7],[108,-341.9],[112.6,-341],[115.1,-336.9],[113.7,-290.7],[107.8,-290.9],[107.6,-328.4],[102.4,-333.1],[87.3,-333.6]]);
    wing([[135,-407.6],[162.2,-406.1],[162.9,-399.8],[157.9,-351.2],[131.5,-353.3],[130.8,-359.8],[134.5,-401.6]],{hole:[[142.1,-400.5],[154.9,-399.5],[151.6,-359.3],[139.1,-360.2]]});
    const f=new Fr(64.2,-305,0);entrance(f,10,H+2,'LADIES HOSTEL',{size:1,ph:3.8});slab(f,0,21,26,28,M.asphalt,.08);disk([61.2,-281.5],5,M.white,.12);disk([61.2,-281.5],4.5,M.lawn,.14);
    const v=new Fr(59,-220,.03);slab(v,0,0,9,146,M.asphalt,.07);zones.push([v,8,76]);for(let i=0;i<14;i++)for(const s of[-1,1])ashoka.push([...v.at(s*7.5,-50+i*7),rr(.8,1.1)]);
    for(const[x,z,w,d]of[[23,-230,42,66],[92,-236,46,58]]){const q=new Fr(x,z,0);slab(q,0,0,w,d,M.clay,.05);zones.push([q,w/2+1,d/2+1])}
    keepOut.push([62,-286,17]);
    place('Ladies Hostel','251 rooms for up to 856 students, north-east of the auditorium.',f.x,f.z,17,{a:.03,d:92,e:.3})}
  // Sports: stands and pavilion, football ground, courts
  {
    // sizes from the college's outdoor facilities list: 400 m track, 100 x 70 m football ground, courts below
    const f=new Fr(-363,59,EAST);slab(f,0,0,184,106,M.clay,.05);zones.push([f,94,64]);
    const oval=(r,o)=>{const h=42.195,q=o||new THREE.Shape();q.moveTo(-h,-r);q.lineTo(h,-r);q.absarc(h,0,r,-PI/2,PI/2,false);q.lineTo(-h,r);q.absarc(-h,0,r,PI/2,PI*1.5,false);return q};
    const band=(r0,r1,m,y)=>{const q=oval(r1);q.holes.push(oval(r0,new THREE.Path()));const g=new THREE.ShapeGeometry(q,40);g.rotateX(-PI/2);const o=addMesh(g,m,false);o.position.set(f.x,y,f.z);o.rotation.y=f.a};
    band(36.5,43.82,M.track,.07);for(let i=0;i<7;i++)band(36.45+i*1.22,36.55+i*1.22,M.line,.09);
    const lines=(q,x,z,w,d,y=.1)=>{for(const k of[-1,1]){q.box(M.line,x+k*w/2,y,z,.1,.03,d+.1);q.box(M.line,x,y,z+k*d/2,w+.1,.03,.1)}};
    lines(f,0,0,100,70);f.box(M.line,0,.1,0,.1,.03,70);for(const k of[-1,1]){lines(f,k*41.75,0,16.5,40.3);lines(f,k*47.25,0,5.5,18.3);
      for(const z of[-3.66,3.66])f.box(M.line,k*50,1.22,z,.12,2.44,.12);f.box(M.line,k*50,2.44,0,.12,.12,7.4);
      for(let i=0;i<7;i++)f.box(M.white,k*27,.3+i*.45,-56-i*.9,34,.5,1)}
    {const g=new THREE.RingGeometry(9.1,9.2,48);g.rotateX(-PI/2);const o=addMesh(g,M.line,false);o.position.set(f.x,.1,f.z)}
    f.box(M.white,0,1,-59,14,2,7);f.box(M.white,0,6.4,-59,16,.3,8);for(const x of[-7,0,7])f.box(M.steel,x,4,-56,.2,5,.2);
    {const q=f.sub(-9,-27);slab(q,0,0,22,3.2,M.paver,.085);for(const k of[-1,1]){for(const z of[-.12,0,.12])q.box(M.line,k*10,.36,z,.04,.72,.04);q.box(M.line,k*8.8,.1,0,.06,.03,2.6)}}
    place('Main playground','400 m track, football ground and cricket pitch, with stands on the west side.',f.x,f.z,8,{d:135,e:.5});
    // Hockey, tennis, volleyball, basketball and the practice pitch sit where satellite imagery shows them
    const net=(q,x,z,d,h,b)=>{q.box(M.line,x,h-b/2,z,.05,b,d);for(const k of[-1,1])q.cyl(M.steel,x,h/2,z+k*d/2,.06,h+.1)};
    const arc=(q,x,z,r,a0,len,m=M.line,w=.1,y=.1)=>{const g=new THREE.RingGeometry(r-w,r,40,1,a0,len);g.rotateX(-PI/2);const o=addMesh(g,m,false),p=q.at(x,z);o.position.set(p[0],y,p[1]);o.rotation.y=q.a};
    const goal=(q,x,z,w,h,s)=>{for(const k of[-1,1]){q.box(M.line,x,h/2,z+k*w/2,.1,h,.1);q.box(M.line,x+s*.5,h*.5,z+k*w/2,.06,.06,1.1)}q.box(M.line,x,h,z,.1,.1,w+.1)};
    const fence=(q,w,d,h=3.4)=>{for(const s of[-1,1]){const n=round(w/3.5),m=round(d/3.5);for(let i=0;i<=n;i++)q.cyl(M.steel,(i/n-.5)*w,h/2,s*d/2,.04,h);for(let i=1;i<m;i++)q.cyl(M.steel,s*w/2,h/2,(i/m-.5)*d,.04,h);
      for(const y of[.15,h/2,h]){q.box(M.steel,0,y,s*d/2,w,.05,.05);q.box(M.steel,s*w/2,y,0,.05,.05,d)}}};
    const ground=(q,w,d,m=M.clay)=>{slab(q,0,0,w,d,m,.05);zones.push([q,w/2+1.5,d/2+1.5])};
    const k0=new Fr(-343,-112,EAST);ground(k0,98,60);lines(k0,0,0,91.4,55);k0.box(M.line,0,.1,0,.1,.03,55);
    for(const s of[-1,1]){k0.box(M.line,s*22.8,.1,0,.1,.03,55);arc(k0,s*45.7,0,14.63,s>0?PI/2:-PI/2,PI);goal(k0,s*45.7,0,3.66,2.14,s)}
    place('Hockey field','91.4 by 55 m clay pitch with striking circles and goals.',k0.x,k0.z,6,{d:88,e:.5});
    const e=new Fr(-293,-109,EAST);ground(e,38,19,M.court);slab(e,0,0,23.77,10.97,M.slate,.07);lines(e,0,0,23.77,10.97);lines(e,0,0,23.77,8.23);lines(e,0,0,12.8,8.23);e.box(M.line,0,.1,0,12.8,.03,.1);net(e,0,0,11.9,1,.95);fence(e,38,19);
    place('Tennis court','Fenced hard court beside the hockey field.',e.x,e.z,5,{d:42,e:.5});
    const v=new Fr(-297,-76,EAST);ground(v,27,18);lines(v,0,0,18,9);for(const s of[-1,1])v.box(M.line,s*3,.1,0,.1,.03,9);net(v,0,0,9.6,2.43,1);fence(v,27,18);
    place('Volleyball court','Fenced clay net court next to the tennis court. The sport is inferred from its size.',v.x,v.z,5,{d:36,e:.5});
    const b=new Fr(2.5,-137,EAST);ground(b,32,19,M.court);slab(b,0,0,30,16,M.slate,.07);lines(b,0,0,28,15);b.box(M.line,0,.1,0,.1,.03,15);disk([b.x,b.z],1.8,M.key,.08);arc(b,0,0,1.85,0,2*PI);
    for(const s of[-1,1]){slab(b,s*11.1,0,5.8,4.9,M.key,.08);lines(b,s*11.1,0,5.8,4.9);arc(b,s*8.2,0,1.8,s>0?PI/2:-PI/2,PI);arc(b,s*12.4,0,6.75,s>0?PI/2:-PI/2,PI);
      b.box(M.steel,s*15.2,1.7,0,.22,3.4,.22);b.box(M.steel,s*14.2,3.3,0,2.1,.14,.14);b.box(M.white,s*13.1,3.45,0,.07,1.05,1.8);b.box(M.key,s*13.05,3.3,0,.05,.45,.6);
      const g=new THREE.TorusGeometry(.23,.025,8,24);g.rotateX(PI/2);const o=addMesh(g,M.key),p=b.at(s*12.75,0);o.position.set(p[0],3.05,p[1])}
    keepOut.push([...b.at(0,14),9],[...e.at(0,18),10],[...e.at(0,30),8]);
    place('Basketball court','28 by 15 m hard court just north of the Admin Block.',b.x,b.z,5,{d:36,e:.62,o:.3});
    const h=new Fr(-270,23.5,EAST);ground(h,52,20);lines(h,0,0,42,18);h.box(M.line,0,.1,0,.1,.03,18);for(const s of[-1,1])goal(h,s*21,0,3,2,s);
    place('Practice ground','Clay pitch with two small goals, east of the main playground.',h.x,h.z,5,{d:62,e:.5});
    // the college also lists these courts; imagery shows the open ground but not their lines
    const u=new Fr(-197,-91,EAST);slab(u,-1.6,0,68.8,48,M.clay,.05);zones.push([new Fr(...u.at(-1.6,0),EAST),35.4,25.5]);slab(u,-2,27,70,2.2,M.paver,.07);
    for(const x of[-21.5,6]){lines(u,x,12,24,12);net(u,x,12,12.6,1.8,.8)}                // ball badminton
    lines(u,-24,-11,18,9);net(u,-24,-11,9.6,2.43,1);                                 // second volleyball court
    lines(u,-2,-11,18.3,12.2);net(u,-2,-11,12.8,2.2,.9);                             // throwball
    lines(u,20,-11,12.5,15);u.box(M.line,20,.1,-11,.1,.03,15);                       // kabaddi
    lines(u,25.4,12,12.2,5.5);net(u,25.4,12,6.1,1.83,.6);                                // tennikoit
    place('Library playground','Open ground behind the library. Ball badminton, volleyball, throwball, kabaddi and tennikoit courts are placed here by estimate.',u.x,u.z,6,{d:78,e:.55});
    slab(new Fr(-105,60,EAST),0,0,26,46,M.clay,.05);zones.push([new Fr(-105,60,EAST),12,22]);
    const t=new Fr(-412,-170,EAST);t.cyl(M.white,0,15,0,4,5);for(const a of[-1,1])for(const b of[-1,1])t.box(M.white,a*2.4,6.4,b*2.4,.5,12.8,.5);keepOut.push([t.x,t.z,7]);
  }
  // Entrance pillars and frontage wall
  {const f=new Fr(299,54,atan2(20,18));for(const s of[-1,1]){f.box(M.pink,s*7,2.4,0,1.4,4.8,1.4);f.box(M.white,s*7,4.95,0,1.9,.3,1.9);f.box(M.lamp,s*7,5.35,0,.5,.5,.5);lightsAt.push([...f.at(s*7,0),5.6]);
    for(let i=0;i<13;i++)f.box(M.cream,s*(12+i*8),1,0,7.7,2,.2),f.box(M.pink,s*(8.1+i*8),1.15,0,.4,2.3,.4)}}
}
const gate=new Fr(154,-67.5,atan2(.93,.30)),shrubs=[],ashoka=[],palms=[],blooms=[],parked=[],flags=[],steamAt=[],zones=[];
function slab(f,x,z,w,d,m,y=.08){const g=new THREE.PlaneGeometry(w,d);g.rotateX(-PI/2);const o=addMesh(g,m,false),p=f.at(x,z);o.position.set(p[0],y,p[1]);o.rotation.y=f.a}
function disk(p,r,m,y){const g=new THREE.CircleGeometry(r,48);g.rotateX(-PI/2);const o=addMesh(g,m,false);o.position.set(p[0],y,p[1])}
function court(f,w,d){for(const x of[-22,22]){f.cyl(M.stone,x,.3,0,3,.6);trees.push([...f.at(x,0),.7])}f.box(M.paver,0,.1,0,3,.1,d)}
const trees=[];

/* ---------- roads ---------- */
function ribbon(pts,w,y,m,off=0){
  const v=[],ix=[];pts.forEach((p,i)=>{const a=pts[max(0,i-1)],b=pts[min(pts.length-1,i+1)];let n1=[p[0]-a[0],p[1]-a[1]],n2=[b[0]-p[0],b[1]-p[1]];if(!i)n1=n2;if(i===pts.length-1)n2=n1;
    const u=([x,z])=>{const l=hypot(x,z)||1;return[-z/l,x/l]},A=u(n1),B=u(n2);let nx=A[0]+B[0],nz=A[1]+B[1];const l=hypot(nx,nz)||1;nx/=l;nz/=l;const k=1/max(.5,nx*A[0]+nz*A[1]);
    for(const s of[-1,1]){const o=(off+s*w/2)*k;v.push(p[0]+nx*o,y,p[1]+nz*o)}
    if(i)ix.push(2*i-2,2*i,2*i-1,2*i-1,2*i,2*i+1)});
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(v,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(new Float32Array(v.length/3*2),2));
  g.setIndex(ix.reduce((a,_,i)=>i%3?a:[...a,ix[i],ix[i+2],ix[i+1]],[]));g.computeVertexNormals();if(g.attributes.normal.getY(0)<0){const q=g.index.array;for(let i=0;i<q.length;i+=3)[q[i],q[i+1]]=[q[i+1],q[i]];g.computeVertexNormals()}
  return addMesh(g,m,false);
}
class Path{constructor(p){this.p=p;this.c=[0];for(let i=1;i<p.length;i++)this.c.push(this.c[i-1]+hypot(p[i][0]-p[i-1][0],p[i][1]-p[i-1][1]));this.L=this.c.at(-1)}
  at(s,o=0){s=clamp(s,0,this.L-.001);let i=1;while(this.c[i]<s)i++;const a=this.p[i-1],b=this.p[i],l=this.c[i]-this.c[i-1],t=(s-this.c[i-1])/l,dx=(b[0]-a[0])/l,dz=(b[1]-a[1])/l;return[a[0]+dx*l*t-dz*o,a[1]+dz*l*t+dx*o,atan2(dx,dz)]}}
const clipPath=(p,r)=>{const o=[];p.forEach((q,i)=>{if(hypot(q[0],q[1])<r)o.push(q);else if((p[i+1]&&hypot(...p[i+1])<r)||(p[i-1]&&hypot(...p[i-1])<r))o.push(q)});return o};
let campusPaths=[],highway=[];
function buildRoads(){
  campusPaths=OSM.campus.map(p=>new Path(p));
  OSM.campus.forEach((p,i)=>{ribbon(p,9.4,.03,M.kerb);ribbon(p,7,.06+i*.004,M.asphalt)});
  for(const p of OSM.highway){const q=clipPath(p,1500);if(q.length<2)continue;ribbon(q,9.6,.07,M.asphalt);for(const o of[-4.2,4.2])ribbon(q,.16,.1,M.line,o);highway.push(new Path(q));
    const h=highway.at(-1);for(let s=0;s<h.L;s+=9){const a=h.at(s);new Fr(a[0],a[1],a[2]).box(M.line,0,.1,0,.16,.02,3)}}
  for(const p of OSM.service){const q=clipPath(p,1300);if(q.length>1)ribbon(q,6.5,.045,M.asphalt)}
}
const roadD=(x,z)=>{let d=1e9;for(const p of[...OSM.campus,...OSM.highwayNear])for(let i=1;i<p.length;i++)d=min(d,segD(x,z,p[i-1],p[i]));return d};
const free=(x,z,r)=>roadD(x,z)>4.4+r*.35&&!keepOut.some(k=>hypot(k[0]-x,k[1]-z)<k[2]+r*.4)
  &&!zones.some(([f,w,d])=>{const dx=x-f.x,dz=z-f.z;return abs(dx*f.rx+dz*f.rz)<w&&abs(dx*f.ox+dz*f.oz)<d})
  &&!solids.some(s=>inPoly(x,z,s.poly)||polyD(x,z,s.poly)<r+1);

/* ---------- plants ---------- */
function foliage(map,extra={}){
  const m=new THREE.MeshLambertMaterial({map,alphaTest:.4,alphaToCoverage:true,side:THREE.DoubleSide,vertexColors:true,...extra});m.customProgramCacheKey=()=>'leaf';
  m.onBeforeCompile=s=>{s.uniforms.uTime=U.time;s.uniforms.uSun=sunU;s.uniforms.uAmb=ambU;
    s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nuniform float uTime;').replace('#include <begin_vertex>',`#include <begin_vertex>
#ifdef USE_INSTANCING
float ph=instanceMatrix[3].x*.31+instanceMatrix[3].z*.17;transformed.xz+=vec2(sin(uTime*1.1+ph+position.y*.4),cos(uTime*.9+ph+position.x))*.012*position.y;
#endif`);
    s.fragmentShader=s.fragmentShader.replace('#include <common>','#include <common>\nuniform vec4 uSun;uniform vec3 uAmb;')
      .replace('#include <normal_fragment_begin>','#include <normal_fragment_begin>\nnormal=normalize(vNormal);')
      // light shining through leaves when you look toward the sun
      .replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\ntotalEmissiveRadiance+=diffuseColor.rgb*uAmb*(.7+.3*(viewMatrix*vec4(0.,1.,0.,0.)).y*normal.y);vec3 sv=normalize((viewMatrix*vec4(uSun.xyz,0.)).xyz);totalEmissiveRadiance+=diffuseColor.rgb*vec3(1.,.85,.45)*pow(clamp(dot(normalize(vViewPosition),-sv),0.,1.),3.)*uSun.w*.35;')};
  return m;
}
const sunU={value:new THREE.Vector4(0,1,0,1)},ambU={value:new THREE.Color()};
function cards(n,fn){ // leaf cards with rounded normals so a clump shades like one soft volume
  const P=[],N=[],T=[],C=[],I=[],a=new THREE.Vector3(),b=new THREE.Vector3(),q=new THREE.Quaternion();
  for(let i=0;i<n;i++){const{p,s,nrm,shade=1,h=1}=fn(i);q.setFromEuler(new THREE.Euler(rr(-1,1),R()*6.28,rr(-1,1)));a.set(s,0,0).applyQuaternion(q);b.set(0,s*h,0).applyQuaternion(q);const k=P.length/3;
    for(const[u,v]of[[-1,-1],[1,-1],[1,1],[-1,1]]){P.push(p[0]+a.x*u+b.x*v,p[1]+a.y*u+b.y*v,p[2]+a.z*u+b.z*v);N.push(...nrm);T.push(u/2+.5,v/2+.5);C.push(shade,shade,shade)}
    I.push(k,k+1,k+2,k,k+2,k+3)}
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(P,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(N,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(T,2));g.setAttribute('color',new THREE.Float32BufferAttribute(C,3));g.setIndex(I);return g;
}
const unit=(x,y,z)=>{const l=hypot(x,y,z)||1;return[x/l,y/l,z/l]};
function crown(n,blobs,size){return cards(n,i=>{const b=blobs[i%blobs.length],t=R()*6.28,u=rr(-.75,1),k=Math.sqrt(1-u*u),r=rr(.72,1),d=[cos(t)*k,u,sin(t)*k];
  return{p:[b[0]+d[0]*b[3]*r,b[1]+d[1]*b[3]*.75*r,b[2]+d[2]*b[3]*r],s:size*rr(.75,1.2),nrm:unit(d[0]+b[0]*.12,d[1]*1.1+.35,d[2]+b[2]*.12),shade:lerp(.42,1.08,smooth(-.7,.8,u))*lerp(.8,1,r)}})}
const cells=(l,pos,size=150)=>{const c=new Map();l.forEach(t=>{const[x,z]=pos(t),k=floor(x/size)+','+floor(z/size);(c.get(k)||c.set(k,[]).get(k)).push(t)});return[...c.values()]};
function instanced(g,m,list,fn,o={}){if(list.length<300)return batch(g,m,list,fn,o);cells(list,t=>t).forEach(l=>batch(g,m,l,fn,{...o,cull:true}))}
function batch(g,m,list,fn,{cast=true,tint,cull=false,order=0}={}){const o=new THREE.InstancedMesh(g,m,list.length),c=new THREE.Color();
  list.forEach((t,i)=>{fn(t,i);o.setMatrixAt(i,X);if(tint)o.setColorAt(i,tint(c,t,i))});o.castShadow=cast;o.receiveShadow=true;o.frustumCulled=cull;o.renderOrder=order;scene.add(o);return o}
const pose=(x,y,z,a,sx,sy=sx,sz=sx)=>X.compose(V.set(x,y,z),Q.setFromEuler(E.set(0,a,0)),S.set(sx,sy,sz));
function limb(a,b,r0,r1){const A=new THREE.Vector3(...a),B=new THREE.Vector3(...b),d=B.clone().sub(A),g=new THREE.CylinderGeometry(r1,r0,d.length(),7,1);g.translate(0,d.length()/2,0);g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),d.normalize()));g.translate(...a);return g}
function plantAll(){
  const add=(x,z,s)=>{if(free(x,z,3.6*s))trees.push([x,z,s])};
  // avenue rows on every campus road
  campusPaths.forEach((p,i)=>{for(let s=5;s<p.L;s+=i?10:8.5)for(const o of[-7.4,7.4]){const q=p.at(s+rr(-1,1),o);add(q[0],q[1],rr(.95,1.3))}});
  // the dense grove between the two avenues
  const grove=[[196,-58],[128,-96],[30,-150],[-14,-162],[-18,-82],[60,-70]];
  for(let i=0;i<1500;i++){const x=rr(-20,196),z=rr(-165,-55);if(inPoly(x,z,grove)&&!trees.some(t=>hypot(t[0]-x,t[1]-z)<5))add(x,z,rr(1,1.5))}
  for(let i=0;i<4500&&trees.length<1700;i++){const x=rr(-650,290),z=rr(-300,240);if(z>x*.0-0+225-max(0,x)*.55)continue;const d=sin(x*.021+1)+sin(z*.027)+sin((x+z)*.013);if(d<rr(-2,.7))continue;if(!trees.some(t=>hypot(t[0]-x,t[1]-z)<6.5))add(x,z,rr(.85,1.35))}
  const wood=mergeGeometries([limb([0,0,0],[.15,2.7,0],.3,.2),limb([.15,2.6,0],[1.7,4.6,.6],.17,.07),limb([.15,2.6,0],[-1.6,4.7,.4],.17,.07),limb([.15,2.6,0],[.2,5,-1.6],.17,.07)]);
  const leaf=crown(50,[[0,5.7,0,2.7],[1.9,4.9,.7,2],[-1.8,5,.6,2.1],[.3,5,-1.9,2.1],[-.2,4.6,1.9,1.8]],1.55),lm=foliage(leafTex),bark=surf(0x6d5a48,{vary:.6,bump:.08,scale:.5});
  const T=(t)=>pose(t[0],0,t[1],t[0]*7,t[2],t[2]*(1+.12*sin(t[0])),t[2]),green=(c,t)=>c.setHSL(.2+.05*sin(t[0]*3.1),.3+.1*sin(t[1]),.7+.12*sin(t[0]*1.7+t[1]));
  instanced(wood,bark,trees,T);instanced(leaf,lm,trees,T,{tint:green,order:2});
  instanced(new THREE.IcosahedronGeometry(1,1),surf(0x33491f,{rough:1}),trees,t=>pose(t[0],4.85*t[2],t[1],t[0],2.15*t[2],1.3*t[2],2.15*t[2]));
  // ashoka: narrow weeping columns
  const ash=cards(80,i=>{const y=1.2+i/80*9.8,a=R()*6.28,r=1.05*Math.pow(1-(y-1.2)/10.4,.55)*rr(.6,1)+.1;return{p:[cos(a)*r,y,sin(a)*r],s:.62,h:1.2,nrm:unit(cos(a),.25,sin(a)),shade:rr(.55,1)}});
  instanced(limb([0,0,0],[0,10,0],.14,.05),bark,ashoka,t=>pose(t[0],0,t[1],t[0],t[2]));instanced(ash,lm,ashoka,t=>pose(t[0],0,t[1],t[0]*3,t[2]),{tint:(c,t)=>c.setHSL(.25,.3,.6+.06*sin(t[0]))});
  // palms
  for(let i=0;i<70;i++){const x=rr(-380,240),z=rr(-190,120);if(free(x,z,2))palms.push([x,z,rr(.8,1.2)])}
  const fr=[];for(let i=0;i<15;i++){const g=new THREE.PlaneGeometry(1.5,3.9,2,7);g.translate(0,1.95,0);const p=g.attributes.position,a=i/15*6.28+rr(-.15,.15),el=i%3*.33+.12;
    for(let k=0;k<p.count;k++){const l=p.getY(k),x=p.getX(k),out=l*cos(el)*.95,y=l*sin(el)-l*l*.105-abs(x)*.35;p.setXYZ(k,cos(a)*out-sin(a)*x,7.6+y,sin(a)*out+cos(a)*x)}
    g.setAttribute('color',new THREE.Float32BufferAttribute(new Float32Array(p.count*3).fill(1),3));g.computeVertexNormals();const n=g.attributes.normal;for(let k=0;k<n.count;k++)n.setXYZ(k,...unit(p.getX(k)*.3,1,p.getZ(k)*.3));fr.push(g)}
  instanced(limb([0,0,0],[0,7.6,0],.24,.15),surf(0x9a8a76,{vary:.4,extra:'float pr=abs(fract(vWP.y*3.)-.5);diffuseColor.rgb*=.75+.5*pr;'}),palms,t=>pose(t[0],0,t[1],t[0],t[2]));
  const fm=foliage(frondTex);instanced(mergeGeometries(fr),fm,palms,t=>pose(t[0],0,t[1],t[0],t[2]));
  // shrubs and hedges at the foot of buildings
  solids.forEach((s,k)=>{if(k%3===2)return;const p=s.poly;p.forEach((a,i)=>{const b=p[(i+1)%p.length],L=hypot(b[0]-a[0],b[1]-a[1]);for(let q=1.5;q<L;q+=2.1){const t=q/L,nx=(b[1]-a[1])/L,nz=-(b[0]-a[0])/L,x=lerp(a[0],b[0],t)+nx*1.7,z=lerp(a[1],b[1],t)+nz*1.7;if(R()<.7&&!inPoly(x,z,p)&&!keepOut.some(k=>hypot(k[0]-x,k[1]-z)<k[2]-3)&&roadD(x,z)>4)shrubs.push([x,z,rr(.5,.95),0])}})});
  const sg=cards(16,()=>{const a=R()*6.28,u=rr(-.1,1),k=Math.sqrt(1-u*u);return{p:[cos(a)*k*.6,.45+u*.5,sin(a)*k*.6],s:.42,nrm:unit(cos(a)*k,u+.4,sin(a)*k),shade:.55+.5*u}});
  instanced(sg,lm,shrubs,t=>pose(t[0],t[3],t[1],t[0]*5,t[2]*1.25),{tint:(c,t)=>c.setHSL(.18+.05*sin(t[0]*9),.35,.7+.12*sin(t[1]*7))});
  const bl=new THREE.SphereGeometry(.085,6,5);bl.scale(1,.6,1);instanced(bl,new THREE.MeshStandardMaterial({roughness:.6}),blooms,t=>pose(t[0],t[2],t[1],0,1),{cast:false,tint:(c,t)=>c.set(sin(t[0]*40)>0?0xffffff:0xffcf2e)});
  // thorn scrub on the plains around the campus
  const scrub=[];for(let i=0;i<1500;i++){const a=R()*6.28,r=330+Math.pow(R(),1.4)*1900,x=cos(a)*r-140,z=sin(a)*r;if(x>-640&&x<270&&abs(z)<230)continue;if(roadD(x,z)>14&&free(x,z,4))scrub.push([x,z,rr(.7,1.5)])}
  instanced(crown(14,[[0,2.4,0,2.3]],1.7),lm,scrub,t=>pose(t[0],-.6,t[1],t[0],t[2]),{cast:false,tint:(c,t)=>c.setHSL(.2+.04*sin(t[0]),.32,.5)});
}

/* ---------- people, vehicles, flags, lamps ---------- */
let people,walkers=[],cars=[];const carMesh={};
function buildPeople(){
  const part=(g,id,sw=0)=>{g=g.index?g.toNonIndexed():g;const n=g.attributes.position.count;g.setAttribute('aPart',new THREE.Float32BufferAttribute(new Float32Array(n).fill(id),1));g.setAttribute('aSw',new THREE.Float32BufferAttribute(new Float32Array(n).fill(sw),1));return g};
  const cap=(r,l,x,y,z,sx=1,sz=1)=>{const g=new THREE.CapsuleGeometry(r,l,1,6);g.scale(sx,1,sz);g.translate(x,y,z);return g};
  const skirt=new THREE.CylinderGeometry(.17,.27,.62,7,1,true);skirt.translate(0,.74,0);const head=new THREE.SphereGeometry(.105,7,5);head.scale(.9,1.15,1);head.translate(0,1.57,0);
  const hair=new THREE.SphereGeometry(.118,7,4,0,6.3,0,1.75);hair.translate(0,1.59,-.015);const bag=new THREE.BoxGeometry(.28,.4,.15);bag.translate(0,1.2,-.2);
  const g=mergeGeometries([part(cap(.07,.68,-.09,.45,0),2,1),part(cap(.07,.68,.09,.45,0),2,-1),part(cap(.15,.34,0,1.15,0,1.2,.75),1),part(cap(.045,.46,-.24,1.1,0),1,-.7),part(cap(.045,.46,.24,1.1,0),1,.7),part(head,0),part(hair,3),part(bag,4),part(skirt,5)]);
  const n=300,A=(k,s)=>{const a=new THREE.InstancedBufferAttribute(new Float32Array(n*s),s);g.setAttribute(k,a);return a},sh=A('aShirt',3),pa=A('aPant',3),sk=A('aSkin',3),st=A('aSt',3),c=new THREE.Color();
  const shirts=[0xf4f4f0,0x8fb3dc,0xd8516a,0x3d6fb5,0xe9b23a,0x5b9a62,0xb77ac0,0xe7e0cf,0x2d8f98,0xe77f45,0x7b2f45],pants=[0x23283a,0x3d4252,0x4b3b30,0x1f3a5c,0x777a80];
  const mesh=new THREE.InstancedMesh(g,surf(0xffffff,{rough:.8,vary:.08,bump:.001,
    inst:'attribute float aPart,aSw;attribute vec3 aShirt,aPant,aSkin,aSt;varying vec3 vP;',
    vert:`vP=aPart<.5?aSkin:aPart<1.5?aShirt:aPart<2.5?aPant:aPart<3.5?vec3(.02,.015,.012):aPart<4.5?aPant.zxy*1.6:aShirt;
float piv=abs(aSw)>.9?.86:1.36;float sw=sin(uTime*6.*aSt.y+aSt.x)*aSw*step(.01,aSt.y);transformed.z+=sw*max(0.,piv-position.y)*.55;
if(aPart>4.5)transformed.xz*=aSt.z;if(aPart>3.5&&aPart<4.5)transformed*=step(.5,fract(aSt.x*3.7));`,
    extra:'diffuseColor.rgb*=vP;'}),n);
  for(let i=0;i<n;i++){c.set(pick(shirts)).toArray(sh.array,i*3);c.set(pick(pants)).toArray(pa.array,i*3);c.setHSL(.06,.42,rr(.2,.42)).toArray(sk.array,i*3);
    const w=i<200,k=R()<.45?1:0;let o;
    if(w){const p=campusPaths[floor(R()*campusPaths.length)];o={p,s:R()*p.L,d:R()<.5?1:-1,v:rr(1,1.55),off:rr(2.6,4.4)*(R()<.5?1:-1)}}
    else{const[x,z,r]=pick(hang);const a=R()*6.28,q=rr(.5,1)*r;o={x:x+cos(a)*q,z:z+sin(a)*q,a:R()*6.28}}
    o.h=rr(.9,1.08);o.w=rr(.9,1.12);walkers.push(o);st.setXYZ(i,R()*9,w?o.v/1.25:0,k)}
  mesh.frustumCulled=false;mesh.castShadow=true;mesh.receiveShadow=true;scene.add(mesh);people=mesh;movePeople(0);
}
const hang=[];
function movePeople(dt){walkers.forEach((o,i)=>{let x=o.x,z=o.z,a=o.a;if(o.p){o.s+=o.d*o.v*dt;if(o.s>o.p.L){o.s=o.p.L;o.d=-1}if(o.s<0){o.s=0;o.d=1}[x,z,a]=o.p.at(o.s,o.off);if(o.d<0)a+=PI}
  people.setMatrixAt(i,pose(x,.1,z,a,o.w*o.h,o.h,o.w*o.h))});people.instanceMatrix.needsUpdate=true}
function buildVehicles(){
  const col=(g,h)=>{g=g.index?g.toNonIndexed():g;const c=new THREE.Color(h),n=g.attributes.position.count,a=new Float32Array(n*3);for(let i=0;i<n;i++)c.toArray(a,i*3);g.setAttribute('color',new THREE.BufferAttribute(a,3));return g};
  const bx=(w,h,d,x,y,z,c)=>{const g=new THREE.BoxGeometry(w,h,d);g.translate(x,y,z);return col(g,c)},wh=(x,z,r)=>{const g=new THREE.CylinderGeometry(r,r,.24,14);g.rotateZ(PI/2);g.translate(x,r,z);return col(g,0x141414)};
  const cab=new THREE.CylinderGeometry(.82,1.18,.62,4);cab.rotateY(PI/4);cab.scale(.98,1,1.5);cab.translate(0,1.2,-.15);
  const G={car:mergeGeometries([bx(1.72,.55,4,0,.63,0,0xffffff),col(cab,0x1d242b),bx(1.15,.05,1.6,0,1.52,-.15,0xffffff),bx(1.4,.12,.05,0,.7,2,0xfff6da),bx(1.4,.1,.05,0,.75,-2,0xaa1111),...[[-.8,1.25],[.8,1.25],[-.8,-1.25],[.8,-1.25]].map(q=>wh(...q,.33))]),
    bus:mergeGeometries([bx(2.45,2.5,10,0,1.85,0,0xffffff),bx(2.5,.85,9.2,0,2.35,-.1,0x1a2026),bx(2.2,1.1,.06,0,2.2,5,0x1a2026),bx(2.5,.16,10.04,0,1.45,0,0x2a3f98),...[...Array(8)].map((_,i)=>bx(2.52,.9,.12,0,2.35,-4+i*1.15,0xffffff)),...[[-1.1,3.3],[1.1,3.3],[-1.1,-3],[1.1,-3]].map(q=>wh(...q,.5))]),
    truck:mergeGeometries([bx(2.4,2.3,6.4,0,2.1,-1.2,0xffffff),bx(2.3,2.1,1.9,0,1.7,3.3,0xd9d3c4),bx(2.1,.7,.06,0,2.2,4.27,0x1a2026),...[[-1.1,3],[1.1,3],[-1.1,-1.5],[1.1,-1.5],[-1.1,-3],[1.1,-3]].map(q=>wh(...q,.5))])};
  const paint=()=>surf(0xffffff,{rough:.32,metal:.25,vary:.05,bump:.001,vertexColors:true}),cc=[0xf2f2f0,0xa61f2a,0xb9bec4,0x2a4f8c,0x2b2d31,0xdedbd2],tc=[0xb5472c,0x2f6b9c,0xd89a2b,0x4d7a4a];
  highway.forEach((h,k)=>{for(let i=0;i<16;i++)cars.push({h,s:R()*h.L,v:rr(15,23),t:pick(['car','car','bus','truck']),lane:rr(0,1)<.6?-2:2})});
  const slow=campusPaths[0];cars.push({h:slow,s:60,v:6,t:'bus',lane:-1.8,c:0xf2b41b,campus:1});
  for(const t of['car','bus','truck']){const mv=cars.filter(c=>c.t===t),pk=parked.filter(p=>p[0]===t),m=new THREE.InstancedMesh(G[t],paint(),mv.length+pk.length),c=new THREE.Color();
    mv.forEach((v,i)=>m.setColorAt(i,c.set(v.c||pick(t==='truck'?tc:cc))));pk.forEach((p,i)=>{m.setMatrixAt(mv.length+i,pose(p[1],.1,p[2],p[3],1));m.setColorAt(mv.length+i,c.set(t==='bus'?0xf2b41b:pick(cc)))});
    m.castShadow=m.receiveShadow=true;m.frustumCulled=false;scene.add(m);carMesh[t]=[m,mv]}
}
function moveCars(dt){for(const t in carMesh){const[m,l]=carMesh[t];l.forEach((v,i)=>{v.s=(v.s+v.v*dt)%v.h.L;const[x,z,a]=v.h.at(v.s,v.lane);m.setMatrixAt(i,pose(x,.1,z,a,1))});m.instanceMatrix.needsUpdate=true}}
function buildFlags(){for(const[x,z,a,h,c,s]of flags){const f=new Fr(x,z,a);f.cyl(M.steel,0,h/2,0,.045,h);const g=new THREE.PlaneGeometry(1.3*s,.9*s,14,6);g.translate(.68*s,0,0);
  const m=surf(c,{rough:.8,vary:.05,bump:.001,side:THREE.DoubleSide,vert:`float fx=position.x;transformed.z+=sin(fx*4.5-uTime*4.+${rr(0,6).toFixed(2)})*.16*fx;transformed.y-=fx*fx*.16;`}),o=addMesh(g,m);o.position.set(x,h-.55*s,z);o.rotation.y=a+.5}}
let pools;const lampPts=[],bulbs=[];
function buildLamps(){
  campusPaths.forEach(p=>{for(let s=12,i=0;s<p.L;s+=26,i++){const o=i%2?4.6:-4.6,q=p.at(s,o);if(roadD(q[0],q[1])<4||zones.some(([f,w,d])=>{const x=q[0]-f.x,z=q[1]-f.z;return abs(x*f.rx+z*f.rz)<w&&abs(x*f.ox+z*f.oz)<d})||solids.some(b=>inPoly(q[0],q[1],b.poly)))continue;const f=new Fr(q[0],q[1],q[2]+(o>0?-PI/2:PI/2)*-1);
    f.cyl(M.steel,0,3,0,.06,6);const d=o>0?-1:1,c=p.at(s,o*.72);put(boxes,M.steel,(q[0]+c[0])/2,5.95,(q[1]+c[1])/2,q[2],0,0,abs(o)*.3,.06,.06);put(boxes,M.lamp,c[0],5.9,c[1],q[2],0,0,.75,.1,.3);void d;lampPts.push([c[0],c[1],5.6])}});
  for(const l of lightsAt)lampPts.push(l);
  const g=new THREE.PlaneGeometry(1,1);g.rotateX(-PI/2);
  pools=batch(g,new THREE.MeshBasicMaterial({map:glowTex,color:0xffa04a,transparent:true,blending:THREE.AdditiveBlending,depthWrite:false,opacity:0,fog:false}),lampPts,l=>pose(l[0],.16,l[1],0,l[2]*3.2+2),{cast:false});pools.receiveShadow=false;
  for(let i=0;i<4;i++){const l=new THREE.PointLight(0xffa552,0,34,1.6);scene.add(l);bulbs.push(l)}
}
// the four lamps nearest the viewer become real lights; the rest keep a painted pool
function moveLamps(c){if(fx.glow&&U.glow.value>.01){const s=lampPts.map(l=>[hypot(l[0]-c.x,l[1]-c.z,c.y*.5),l]).sort((a,b)=>a[0]-b[0]),far=s[4][0];bulbs.forEach((b,i)=>{const[d,l]=s[i];b.position.set(l[0],l[2]-.2,l[1]);b.intensity=46*U.glow.value*clamp((1-d/far)*3,0,1)})}else bulbs.forEach(b=>b.intensity=0)}   // never hidden: a changed lamp count would rebuild every material and freeze the page

/* ---------- land, town, hills ---------- */
function buildLand(){
  const g=new THREE.CircleGeometry(4200,96);g.rotateX(-PI/2);
  addMesh(g,surf(0xffffff,{rough:.97,vary:.35,bump:.06,scale:.2,extra:`
float a1=texture2D(uNoise,vWP.xz*.0021).r,a2=texture2D(uNoise,vWP.xz*.011+.3).g,a3=n1.g;
vec2 cp=(vWP.xz-vec2(-150.,-30.))/vec2(470.,250.);float inC=1.-smoothstep(.7,1.15,length(cp));
float gr=smoothstep(.38,.68,a1*.45+a2*.35+a3*.2+inC*.08);vec3 soil=mix(vec3(.46,.235,.125),vec3(.55,.36,.21),a2),grass=mix(vec3(.33,.32,.13),vec3(.16,.235,.07),inC*.8+a3*.2);
diffuseColor.rgb*=mix(soil,grass,gr);`}),false);
  // hills on the western skyline
  const n=160,P=[],I=[];for(let i=0;i<=n;i++){const a=PI*.62+i/n*PI*.95,h=60+70*abs(sin(i*.11+1))*abs(sin(i*.047))+18*sin(i*.6)*sin(i*.23);P.push(cos(a)*3500,-5,sin(a)*3500,cos(a)*3900,max(12,h*1.5),sin(a)*3900);if(i<n){const k=i*2;I.push(k,k+1,k+2,k+1,k+3,k+2,k,k+2,k+1,k+1,k+2,k+3)}}
  const hg=new THREE.BufferGeometry();hg.setAttribute('position',new THREE.Float32BufferAttribute(P,3));hg.setIndex(I);hg.computeVertexNormals();const hill=new THREE.Mesh(hg,new THREE.MeshBasicMaterial({color:0x5d5440,side:THREE.DoubleSide}));scene.add(hill);
  // houses of the town to the south-west
  const cols=[0xf1ede2,0x9fd6cf,0xf0c9bd,0xe9dba6,0xbcd2ea,0xffffff,0xd9b7a0],hs=[];
  for(let i=0;i<420;i++){const x=rr(-1150,-330),z=rr(330,1050);if(z<900+x*.45)hs.push([x,z])}
  const hm=surf(0xffffff,{vary:.2,extra:'if(abs(gN.y)<.5){vec2 c=vec2(w.x*.3,w.y*.3);vec2 k=abs(fract(c)-.5);float wn=step(k.x,.16)*step(k.y,.2);diffuseColor.rgb*=1.-.7*wn;float on=step(.55,texture2D(uNoise,floor(c)*.137).a);glow=vec3(1.,.66,.34)*wn*on*uGlow*1.2;}'});
  const bg=new THREE.BoxGeometry(1,1,1);bg.translate(0,.5,0);instanced(bg,hm,hs,(t,i)=>pose(t[0],0,t[1],.12+(i%7===0?.4:0),7+i%5*1.6,3.3*(1+i%3),8+i%4*1.8),{cast:false,tint:(c,t,i)=>c.set(cols[i%7])});
}

/* ---------- sky and time of day ---------- */
const skyU={uSun:{value:new THREE.Vector3()},uZen:{value:new THREE.Color()},uHor:{value:new THREE.Color()},uSunC:{value:new THREE.Color()},uNight:{value:0},uTime:U.time,uNoise:U.noise,uDisc:{value:1}};
const skyMat=new THREE.ShaderMaterial({side:THREE.BackSide,depthWrite:false,fog:false,uniforms:skyU,vertexShader:'varying vec3 d;void main(){d=position;vec4 p=projectionMatrix*mat4(mat3(modelViewMatrix))*vec4(position,1.);gl_Position=p.xyww;}',
fragmentShader:`varying vec3 d;uniform vec3 uSun,uZen,uHor,uSunC;uniform float uNight,uTime,uDisc;uniform sampler2D uNoise;
void main(){vec3 v=normalize(d);float h=v.y,s=max(dot(v,uSun),0.);vec3 c=mix(uHor,uZen,pow(smoothstep(-.02,.75,h),.55));
c+=uSunC*(pow(s,6.)*.22*(1.-smoothstep(0.,.7,h))+pow(s,60.)*.35);
if(h>.01){vec2 q=v.xz/(h+.12);float n=texture2D(uNoise,q*.035+uTime*.0004).r*.5+texture2D(uNoise,q*.03+.4+uTime*.0006).g*.32+texture2D(uNoise,q*.055).b*.18;
float k=smoothstep(.5,.78,n)*smoothstep(.02,.22,h);vec3 cl=mix(uHor*1.05,vec3(1.)*(1.-uNight)+.03,.45)+uSunC*pow(s,4.)*.4;c=mix(c,cl,k*.75*(1.-uNight*.7));
vec2 st=v.xz/(1.+h)*160.;float r=fract(sin(dot(floor(st),vec2(12.9,78.2)))*43758.5);c+=step(.994,r)*uNight*(1.-k)*smoothstep(.22,.02,length(fract(st)-.5))*vec3(.9,.95,1.1)*1.2;}
c+=uSunC*uDisc*smoothstep(.9994,.9998,dot(v,uSun))*14.;
c=mix(c,uHor*.45,smoothstep(0.,-.12,h));gl_FragColor=vec4(c,1.);}`});
const sky=new THREE.Mesh(new THREE.SphereGeometry(1,48,24),skyMat);sky.frustumCulled=false;sky.renderOrder=-1;
const skyScene=new THREE.Scene(),sky2=new THREE.Mesh(new THREE.SphereGeometry(50,32,16),new THREE.ShaderMaterial({...{side:THREE.BackSide,depthWrite:false},uniforms:skyU,vertexShader:'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:skyMat.fragmentShader}));skyScene.add(sky2);
const pmrem=new THREE.PMREMGenerator(renderer);let env;
const sun=new THREE.DirectionalLight(0xffffff,3);sun.castShadow=true;const smap=touch?1536:3072;sun.shadow.mapSize.set(smap,smap);sun.shadow.bias=-.0004;scene.add(sun,sun.target);
const hemi=new THREE.HemisphereLight(0xffffff,0x8a5a3c,.4);scene.add(hemi);
const C=h=>new THREE.Color(h),mix3=(o,a,b,c,e)=>e<.3?o.lerpColors(a,b,smooth(-.12,.12,e)):o.lerpColors(b,c,smooth(.16,.38,e));
const pal={z:[C(0x05091c),C(0x3f69a8),C(0x2467bd)],h:[C(0x141d3d),C(0xffb77c),C(0xbcd8ec)],s:[C(0xff7d45),C(0xffab5e),C(0xfff1dc)]};
let hour=17.4,sunDir=new THREE.Vector3(),envT=0;
function setTime(h,now){
  hour=h;const a=(h-6)/12*PI,e=sin(a);sunDir.set(cos(a),e*.95,.42).normalize();const el=sunDir.y;
  mix3(skyU.uZen.value,...pal.z,el);mix3(skyU.uHor.value,...pal.h,el);mix3(skyU.uSunC.value,...pal.s,el);
  const night=1-smooth(-.12,.1,el);skyU.uNight.value=night;skyU.uSun.value.copy(sunDir);skyU.uDisc.value=smooth(-.05,0,el);
  U.glow.value=fx.glow?1-smooth(-.02,.42,el):0;
  const day=smooth(-.03,.14,el),moon=el<-.03;sun.userData.dir=moon?new THREE.Vector3(.45,.75,.35).normalize():sunDir.clone().setY(max(.07,sunDir.y)).normalize();
  sun.color.copy(moon?C(0x8aa4e0):skyU.uSunC.value);sun.intensity=moon?.5*smooth(-.03,-.2,el):lerp(0,lerp(4.2,3.7,smooth(.2,.7,el)),day);
  hemi.color.copy(skyU.uZen.value).lerp(C(0xfff0e0),.62);hemi.intensity=lerp(.25,.55,day);
  sunU.value.set(sunDir.x,sunDir.y,sunDir.z,day);ambU.value.copy(skyU.uZen.value).lerp(skyU.uHor.value,.55).multiplyScalar(.42);
  scene.fog.color.copy(skyU.uHor.value).lerp(skyU.uZen.value,.18);scene.fog.density=lerp(.0006,.00034,smooth(0,.6,el));
  M.lamp.emissiveIntensity=U.glow.value*7;signMats.forEach(m=>m.emissiveIntensity=U.glow.value*.45);if(pools)pools.material.opacity=.42*U.glow.value;
  renderer.toneMappingExposure=lerp(1.2,.85,smooth(.1,.6,el));grade.uniforms.night.value=night;
  if(water){water.material.uniforms.sunDirection.value.copy(sunDir);water.material.uniforms.sunColor.value.copy(skyU.uSunC.value).multiplyScalar(day);water.material.uniforms.waterColor.value.copy(C(0x15505c)).multiplyScalar(lerp(.12,.8,day))}
  const H=floor(h),m=floor((h-H)*60/5)*5;$('clock').textContent=`${(H+11)%12+1}:${String(m).padStart(2,'0')} ${H<12?'am':'pm'}`;$('hour').value=h;
  shadowDirty=true;if(now)bakeSky();else envT=performance.now()+180;
}
function bakeSky(){envT=0;const d=skyU.uDisc.value;skyU.uDisc.value=0;const r=pmrem.fromScene(skyScene,.02);skyU.uDisc.value=d;env?.dispose();env=r;scene.environment=r.texture;scene.environmentIntensity=.75}

/* ---------- water and particles ---------- */
let water,still;const parts=[];
function buildWater(){
  const n=128,d=new Uint8Array(n*n*4),src=U.noise.value.image.data,H=(x,y)=>{x=(x%n+n)%n;y=(y%n+n)%n;const i=(y*8*1024+x*8)*4;return src[i+1]*.6+src[i+2]*.4};
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){const v=new THREE.Vector3((H(x-1,y)-H(x+1,y))/60,(H(x,y-1)-H(x,y+1))/60,1).normalize(),i=(y*n+x)*4;d[i]=v.x*127+128;d[i+1]=v.y*127+128;d[i+2]=v.z*127+128;d[i+3]=255}
  const t=new THREE.DataTexture(d,n,n);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.minFilter=THREE.LinearMipmapLinearFilter;t.magFilter=THREE.LinearFilter;t.generateMipmaps=true;t.needsUpdate=true;
  const g=new THREE.PlaneGeometry(12.6,3.9);water=new Water(g,{textureWidth:512,textureHeight:512,waterNormals:t,sunDirection:sunDir,sunColor:0xffffff,waterColor:0x15505c,distortionScale:.5,fog:true});
  water.material.uniforms.size.value=9;const p=gate.at(0,6);
  still=new THREE.Mesh(g,new THREE.MeshStandardMaterial({color:0x2f7f96,roughness:.9}));for(const w of[water,still]){w.rotation.set(-PI/2,0,gate.a);w.position.set(p[0],.56,p[1]);scene.add(w)}
}
function points(n,make,vs,{color=0xffffff,add=false,tex=glowTex,frag='gl_FragColor=vec4(uC*vC,texture2D(uT,gl_PointCoord).a*vA);'}={}){
  const g=new THREE.BufferGeometry(),a=new Float32Array(n*3),b=new Float32Array(n*4);for(let i=0;i<n;i++){const[p,q]=make(i);a.set(p,i*3);b.set(q,i*4)}g.setAttribute('position',new THREE.BufferAttribute(a,3));g.setAttribute('q',new THREE.BufferAttribute(b,4));
  const m=new THREE.ShaderMaterial({transparent:true,depthWrite:false,blending:add?THREE.AdditiveBlending:THREE.NormalBlending,uniforms:{uTime:U.time,uT:{value:tex},uC:{value:C(color)},uL:lightU,uCam:{value:camera.position},uPx:pxU},
    vertexShader:`attribute vec4 q;uniform float uTime,uPx;uniform vec3 uCam;varying float vA;varying vec3 vC;varying float vR;void main(){vec3 p=position;float sz=1.;vA=1.;vC=vec3(1.);vR=0.;${vs}
vec4 mv=viewMatrix*vec4(p,1.);gl_Position=projectionMatrix*mv;gl_PointSize=min(sz*uPx/-mv.z,220.);}`,
    fragmentShader:`uniform sampler2D uT;uniform vec3 uC;uniform float uL;varying float vA,vR;varying vec3 vC;void main(){${frag}\ngl_FragColor.rgb*=uL;}`});
  const o=new THREE.Points(g,m);o.frustumCulled=false;o.renderOrder=5;scene.add(o);parts.push(o);return o;
}
const lightU={value:1},pxU={value:900};
function buildParticles(){
  // petals and leaves drifting down around the viewer
  points(700,()=>[[rr(0,90),rr(0,15),rr(0,90)],[R(),R(),R(),R()]],`vec3 b=vec3(90.,15.,90.);p+=vec3(uTime*.55+sin(uTime*.8+q.x*20.)*.9,-uTime*(.35+q.y*.35),cos(uTime*.6+q.z*20.)*.8);p=mod(p-uCam+b*.5,b)-b*.5+uCam;p.y=mod(position.y-uTime*(.35+q.y*.35),15.);
sz=(.13+.09*q.w)*smoothstep(1.5,9.,distance(p,uCam));vC=q.z<.4?vec3(1.,.78,.16):q.z<.7?vec3(.95,.32,.16):vec3(.98,.72,.78);vR=uTime*(1.+q.x*2.)+q.y*6.;vA=smoothstep(46.,30.,distance(p.xz,uCam.xz))*step(uCam.y,60.);`,
  {frag:'vec2 c=gl_PointCoord-.5;c=mat2(cos(vR),-sin(vR),sin(vR),cos(vR))*c;c.y*=1.5+sin(vR*.7);if(length(c)>.42||vA<.05)discard;gl_FragColor=vec4(uC*vC*(1.-length(c)*.6),vA);'});
  // fountain jets
  const jets=[-4.5,-1.5,1.5,4.5].map(x=>gate.at(x,6.2));points(420,i=>{const j=jets[i%4];return[[j[0],.6,j[1]],[R(),R()*6.28,R(),R()]]},`float t=fract(uTime*.75+q.x);float a=1.35*t;p.xz+=vec2(cos(q.y),sin(q.y))*q.z*.38*a;p.y+=4.6*a-3.45*a*a;sz=.10+.10*t;vA=.75*(1.-t*.5);`,{color:0xe9f7ff});
  // Tech Park fountain: a tall centre jet and a ring falling into the pool
  points(300,i=>[[FOUNTAIN[0],1.95,FOUNTAIN[1]],[R(),R()*6.28,i%3?R()*.3+.7:R()*.12,R()]],`float t=fract(uTime*.7+q.x);float a=1.3*t;p.xz+=vec2(cos(q.y),sin(q.y))*q.z*1.15*a;p.y+=mix(4.2,2.7,step(.5,q.z))*a-3.3*a*a;p.y=max(p.y,.45);sz=.09+.09*t;vA=.75*(1.-t*.5);`,{color:0xe9f7ff});
  // mist at the foot of the cascade
  points(60,()=>{const p=gate.at(rr(-6,6),4.4);return[[p[0],.6,p[1]],[R(),R(),R(),R()]]},`float t=fract(uTime*.16+q.x);p+=vec3(sin(q.y*6.)*t,t*1.1,cos(q.y*6.)*t);sz=1.1+t*1.6;vA=.13*sin(t*3.14);`,{color:0xffffff});
  // steam from the hostel kitchen
  points(70,()=>[[steamAt[0],9,steamAt[1]],[R(),R(),R(),R()]],`float t=fract(uTime*.05+q.x);p+=vec3(t*9.+sin(uTime*.4+q.y*9.)*t*1.5,t*15.,cos(q.z*9.)*t*2.5);sz=1.6+t*6.;vA=.3*smoothstep(0.,.08,t)*(1.-t);`,{color:0xe8e4de});
}

/* ---------- picture finishing ---------- */
const target=new THREE.WebGLRenderTarget(4,4,{type:THREE.HalfFloatType,samples:touch?2:4});
const composer=new EffectComposer(renderer,target),bloom=new UnrealBloomPass(new THREE.Vector2(4,4),.42,.65,1.05);
const grade=new ShaderPass({uniforms:{tDiffuse:{value:null},amt:{value:1},night:{value:0}},vertexShader:'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}',
fragmentShader:`varying vec2 u;uniform sampler2D tDiffuse;uniform float amt,night;void main(){vec3 c=texture2D(tDiffuse,u).rgb,o=c;float l=dot(c,vec3(.299,.587,.114));
c=mix(vec3(l),c,1.12);c=mix(c,c*c*(3.-2.*c),.32);c+=vec3(-.006,.001,.02)*(1.-smoothstep(0.,.45,l));c*=mix(vec3(1.),vec3(1.05,1.005,.93),smoothstep(.35,.95,l)*(1.-night*.5));
c*=1.-.26*smoothstep(.45,.95,length((u-.5)*vec2(1.05,.95)*1.25));gl_FragColor=vec4(mix(o,c,amt),1.);}`});
composer.addPass(new RenderPass(scene,camera));composer.addPass(bloom);composer.addPass(new OutputPass());composer.addPass(grade);
const fxaa=new ShaderPass(FXAAShader);composer.addPass(fxaa);   // last touch on edges that are too bright for multisampling

/* ---------- eight switches ---------- */
const fx={detail:1,pbr:1,inst:1,shadow:1,water:1,glow:1,parts:1,bloom:1};let kit=[];
const FX=[['detail','Procedural modeling','Pillars, sunshades, windows and bands built by code.',v=>kit.forEach(o=>o.visible=!!v)],
['pbr','PBR materials','Rough plaster and stone, polished granite, shiny brass.',v=>U.pbr.value=v],
['inst','Instancing','300 students and the highway traffic, drawn in a few calls.',v=>{people.visible=!!v;for(const t in carMesh)carMesh[t][0].visible=!!v}],
['shadow','Shadow mapping','Soft shadows that follow the sun.',v=>{sun.shadow.intensity=v;shadowDirty=true}],
['water','Water shader','Moving, reflecting water in the entrance pool.',()=>{}],
['glow','Emissive lighting','Lamps and lit windows after sunset.',()=>setTime(hour,true)],
['parts','Particle systems','Falling petals, fountain spray and kitchen steam.',v=>parts.forEach(p=>p.visible=!!v)],
['bloom','Bloom and color grading','Soft glow, golden light and blue shadows.',v=>{bloom.enabled=!!v;grade.uniforms.amt.value=v}]];

/* ---------- camera: fly, walk, tour ---------- */
const orbit=new OrbitControls(camera,renderer.domElement);Object.assign(orbit,{enableDamping:true,dampingFactor:.07,minDistance:6,maxDistance:1100,maxPolarAngle:1.52,zoomToCursor:true});
let intro=true,mode='fly',fly=null,yaw=0,pitch=0,keys={},shadowDirty=true,tourI=0,tourT=0;
const viewOf=(p,s=1)=>{const k=clamp(1.25/camera.aspect,1,1.8)*s;return{t:new THREE.Vector3(p.p[0],p.t,p.p[2]),c:new THREE.Vector3(p.p[0]+sin(p.a+p.o)*cos(p.e)*p.d*k,p.t+sin(p.e)*p.d*k,p.p[2]+cos(p.a+p.o)*cos(p.e)*p.d*k)}};
function goTo(p){if(mode==='walk')setMode('fly');const v=viewOf(p),d=camera.position.distanceTo(v.c);fly={c0:camera.position.clone(),t0:orbit.target.clone(),...v,k:0,T:calm?.01:clamp(d/130,1.4,3.6),up:clamp(d*.16,0,60)}}
function setMode(m){if(m===mode&&m!=='tour')return;const old=mode;mode=m;fly=null;for(const[k,b]of[['fly','bFly'],['walk','bWalk'],['tour','bTour']])$(b).setAttribute('aria-pressed',k===m);
  orbit.enabled=m!=='walk';$('pad').style.display=m==='walk'&&touch?'grid':'none';document.body.classList.toggle('pad',m==='walk'&&touch);caption();
  if(m==='walk'){const p=new Fr(-32,-74,EAST).at(9,34);camera.position.set(p[0],1.7,p[1]);yaw=EAST;pitch=.09;camera.near=.1;caption('Walk',touch?'Hold the arrows to move, drag to look':'W A S D or arrow keys to move, drag to look, Shift to run');setTimeout(()=>mode==='walk'&&caption(),6000)}
  else{camera.near=.4;if(old==='walk'){const d=new THREE.Vector3();camera.getWorldDirection(d);orbit.target.copy(camera.position).addScaledVector(d,20);orbit.target.y=2;camera.position.y=6}}
  camera.updateProjectionMatrix();if(m==='tour'){tourI=0;tourT=0;tourStep()}}
const tourList=()=>['Entrance garden','Main block','Central Library','Auditorium','Mechanical Engineering','Civil Engineering','Autonomous Block','Admin Block','Basketball court','Information Technology','K.R. Innovation Centre','Tech Park fountain','Cafeteria','Computer Science (CSE)','Electrical and Electronics','AI and Data Science','Electronics and Communication','Library playground','Main playground','Practice ground','Volleyball court','Tennis court','Hockey field','Gents Hostel I','Ladies Hostel'].map(n=>places.find(p=>p.name===n));
function tourStep(){const l=tourList();if(tourI>=l.length){setMode('fly');return}const p=l[tourI++];goTo(p);tourT=0;caption(p.name,p.note)}
function caption(a='',b=''){const c=$('cap');if(a){c.children[0].textContent=a;c.children[1].textContent=b}c.style.opacity=a?1:0}
const blocked=(x,z)=>solids.some(s=>(inPoly(x,z,s.poly)&&!(s.hole&&inPoly(x,z,s.hole)))||polyD(x,z,s.poly)<.6);
function walk(dt){const f=(keys.KeyW||keys.ArrowUp?1:0)-(keys.KeyS||keys.ArrowDown?1:0),r=(keys.KeyD||keys.ArrowRight?1:0)-(keys.KeyA||keys.ArrowLeft?1:0),v=(keys.ShiftLeft||keys.ShiftRight?13:5)*dt,l=hypot(f,r)||1,p=camera.position;
  const dx=(-sin(yaw)*f+cos(yaw)*r)/l*v,dz=(-cos(yaw)*f-sin(yaw)*r)/l*v;if(!blocked(p.x+dx,p.z))p.x+=dx;if(!blocked(p.x,p.z+dz))p.z+=dz;
  p.x=clamp(p.x,-900,900);p.z=clamp(p.z,-900,900);p.y=1.7+(f||r?sin(U.time.value*9)*.03:0);camera.rotation.set(pitch,yaw,0,'YXZ')}
{let d=null;const c=renderer.domElement;c.addEventListener('pointerdown',e=>{d=[e.clientX,e.clientY];fly=null;if(mode==='tour')setMode('fly')});addEventListener('pointermove',e=>{if(d&&mode==='walk'){yaw+=(e.clientX-d[0])*.0035;pitch=clamp(pitch+(e.clientY-d[1])*.003,-1.2,1.3);d=[e.clientX,e.clientY]}});addEventListener('pointerup',()=>d=null);addEventListener('pointercancel',()=>d=null);
c.addEventListener('wheel',()=>{fly=null;if(mode==='tour')setMode('fly')},{passive:true})}
addEventListener('keydown',e=>{if(e.target.matches('input'))return;keys[e.code]=true;if(mode==='walk'&&e.code.startsWith('Arrow'))e.preventDefault()});addEventListener('keyup',e=>keys[e.code]=false);addEventListener('blur',()=>keys={});
document.querySelectorAll('#pad button').forEach(b=>{b.onpointerdown=()=>keys[b.dataset.k]=true;b.onpointerup=b.onpointerleave=b.onpointercancel=()=>keys[b.dataset.k]=false});

/* ---------- interface ---------- */
let tagsOn=true,tags=[];
function buildUI(){
  $('places').lastElementChild.append(...places.map(p=>{const b=document.createElement('button'),n=document.createElement('b'),s=document.createElement('small');n.textContent=p.name;s.textContent=p.note;b.append(n,s);b.onclick=()=>{if(mode==='tour')setMode('fly');goTo(p);if(innerWidth<701)panel()};return b}));
  $('fx').lastElementChild.append(...FX.map(([k,n,s,f])=>{const l=document.createElement('label'),i=document.createElement('input'),d=document.createElement('div'),b=document.createElement('b'),m=document.createElement('small');i.type='checkbox';i.checked=true;i.id='fx-'+k;b.textContent=n;m.textContent=s;d.append(b,m);l.append(i,d);i.onchange=()=>{fx[k]=i.checked?1:0;f(fx[k])};return l}));
  tags=places.map(p=>{const b=document.createElement('button');b.textContent=p.name;b.tabIndex=-1;b.onclick=()=>{if(mode==='tour')setMode('fly');goTo(p)};$('tags').append(b);return b});
  const panel=id=>{for(const[p,b]of[['places','bPlaces'],['fx','bFx']]){const on=p===id&&$(p).hidden;$(p).hidden=!on;$(b).setAttribute('aria-expanded',on)}};
  $('bPlaces').onclick=()=>panel('places');$('bFx').onclick=()=>panel('fx');$('bFly').onclick=()=>setMode('fly');$('bWalk').onclick=()=>setMode('walk');$('bTour').onclick=()=>setMode(mode==='tour'?'fly':'tour');
  $('bTags').onclick=()=>{tagsOn=!tagsOn;$('bTags').setAttribute('aria-pressed',tagsOn)};$('hour').oninput=e=>setTime(+e.target.value);
}
function drawTags(){const used=[],W=innerWidth,H=innerHeight;places.map((p,i)=>[camera.position.distanceTo(V.set(...p.p)),p,tags[i]]).sort((a,b)=>a[0]-b[0]).forEach(([d,p,t])=>{V.set(...p.p).project(camera);
  const x=(V.x*.5+.5)*W,y=(-V.y*.5+.5)*H-16,w=t.offsetWidth/2+4;let on=tagsOn&&mode!=='tour'&&V.z<1&&d<620&&d>(mode==='walk'?25:14)&&x>w&&x<W-w&&y>70&&y<H-100&&!used.some(u=>abs(u[0]-x)<u[2]+w&&abs(u[1]-y)<t.offsetHeight+4);
  if(on)used.push([x,y,w]);t.style.opacity=on?1:0;t.style.pointerEvents=on?'auto':'none';t.style.transform=`translate(${x}px,${y}px) translate(-50%,-100%)`})}

/* ---------- frame loop ---------- */
const dpr=devicePixelRatio||1,tiers=[[4,min(dpr,2)],[4,min(dpr,1.5)],[2,min(dpr,1.25)],[2,min(dpr,1.1)],[2,min(dpr,1)],[2,min(dpr,.9)]];let tier=1,best=0,ratio,base;
function quality(t){tier=t;base=tiers[t][1];for(const q of[composer.renderTarget1,composer.renderTarget2])if(q.samples!==tiers[t][0]){q.samples=tiers[t][0];q.dispose()}resize()}
{const b=bloom.setSize.bind(bloom);bloom.setSize=(w,h)=>b(w>>1,h>>1)}
function resize(){const w=innerWidth||800,h=innerHeight||600;ratio=min(base,Math.sqrt(5e6/(w*h)));/* 4K and larger: cap the pixels drawn */camera.aspect=w/h;camera.updateProjectionMatrix();renderer.setPixelRatio(ratio);renderer.setSize(w,h);composer.setPixelRatio(ratio);composer.setSize(w,h);fxaa.uniforms.resolution.value.set(1/(w*ratio),1/(h*ratio));pxU.value=h*ratio/(2*Math.tan(camera.fov*PI/360))}
const L1=new THREE.Vector3(),L2=new THREE.Vector3(),L3=new THREE.Vector3();
function aimShadow(){ // the shadow map follows the viewer: tight when walking, wide from the air
  let r,c=L1;if(mode==='walk'){camera.getWorldDirection(c);c.y=0;c.normalize().multiplyScalar(45).add(camera.position);r=80}else{c.copy(orbit.target);r=clamp(camera.position.distanceTo(c)*1.05,55,420)}
  r=Math.pow(1.25,Math.ceil(Math.log(r)/Math.log(1.25)));c.y=0;const d=sun.userData.dir,k=r*2/smap;
  L2.set(d.z,0,-d.x).normalize();L3.crossVectors(d,L2);const a=round(c.dot(L2)/k)*k,b=round(c.dot(L3)/k)*k,e=c.dot(d);c.set(0,0,0).addScaledVector(L2,a).addScaledVector(L3,b).addScaledVector(d,e);
  const s=sun.shadow.camera;s.left=s.bottom=-r;s.right=s.top=r;s.near=1;s.far=r*2+900;s.updateProjectionMatrix();sun.shadow.normalBias=clamp(r*.0016,.06,.5);
  sun.target.position.copy(c);sun.position.copy(c).addScaledVector(d,r+400);sun.target.updateMatrixWorld();renderer.shadowMap.needsUpdate=true}
let last=0,frame=0,slow=0,acc=0,rest=0,sharp=false;const P0=new THREE.Vector3(),Q0=new THREE.Quaternion();
function tick(now){
  requestAnimationFrame(tick);const raw=(now-last)/1000,dt=min(.1,raw);last=now;frame++;U.time.value+=dt;
  if(fly){fly.k=min(1,fly.k+dt/fly.T);const e=fly.k<.5?4*fly.k**3:1-(-2*fly.k+2)**3/2;camera.position.lerpVectors(fly.c0,fly.c,e);camera.position.y+=sin(e*PI)*fly.up;orbit.target.lerpVectors(fly.t0,fly.t,e);if(fly.k>=1)fly=null}
  if(mode==='walk')walk(dt);else{orbit.autoRotate=(intro||mode==='tour'&&!fly)&&!calm;orbit.autoRotateSpeed=intro?.35:.9;orbit.target.y=max(0,orbit.target.y);orbit.update();if(camera.position.y<1.2)camera.position.y=1.2}
  if(mode==='tour'&&!fly){tourT+=dt;if(tourT>6)tourStep()}
  if(fx.inst){movePeople(dt);moveCars(dt)}
  if(envT&&now>envT)bakeSky();if(frame%6===0)moveLamps(mode==='walk'?camera.position:orbit.target);
  if(shadowDirty||frame%(mode==='walk'||fly?3:9)===0){aimShadow();shadowDirty=false}
  const near=camera.position.distanceTo(water.position)<130;water.visible=!!fx.water&&near;still.visible=!water.visible;water.material.uniforms.time.value+=dt*.6;
  lightU.value=lerp(1,.22,skyU.uNight.value);sky.position.copy(camera.position);
  // resizing clears the canvas, so this must run before the frame is drawn
  if(camera.position.distanceToSquared(P0)+abs(camera.quaternion.dot(Q0)-1)*50>1e-5){P0.copy(camera.position);Q0.copy(camera.quaternion);rest=0;if(sharp){sharp=false;quality(tier);acc=slow=0}}else rest+=raw;
  if(!sharp&&rest>.45&&tier>1){const t=tier;quality(1);tier=t;sharp=true}
  // speed control: judged only on steady frames after the title page, so a single slow frame never lowers the picture
  if(!sharp&&!intro&&raw<.2&&!document.hidden){acc+=raw;if(++slow>=60||acc>3){const f=acc/slow;
    if(f>.040&&tier<5){best=tier+1;quality(min(5,tier+(f>.07?2:1)))}else if(f<.0178&&tier>best)quality(tier-1);acc=slow=0}}
  // near plane follows the view distance: keeps layers such as road paint from flickering through each other
  const nr=mode==='walk'?.15:clamp(min(camera.position.distanceTo(orbit.target)*.03,camera.position.y*.12),.4,8);if(abs(nr/camera.near-1)>.15){camera.near=nr;camera.updateProjectionMatrix()}
  composer.render(dt);if(frame%2===0)drawTags();
}

/* ---------- start ---------- */
await step('Laying roads and land');buildLand();buildRoads();
await step('Raising the buildings');buildCampus();
hang.push([-14,-73,6],[-88,-80,8],[-363,59,26],[-343,-112,22],[2.5,-137,7],[-270,23,13],[-197,-91,20],[34,-100,7],[62,-284,8],[-528,48,16],[-94,17,5],[-40,133,4]);
await step('Planting trees');plantAll();
await step('Bringing in students');buildPeople();buildVehicles();buildFlags();buildLamps();
{const bg=new THREE.BoxGeometry(1,1,1),cg=new THREE.CylinderGeometry(.5,.5,1,14);const make=(map,g)=>map.forEach((all,m)=>{const items=[];for(let i=0;i<all.length;i+=2)items.push([all[i],all[i+1]]);
  (items.length>900?cells(items,t=>[t[0][12],t[0][14]],170):[items]).forEach(l=>{const n=l.length,gg=m===M.glass?g.clone():g,o=new THREE.InstancedMesh(gg,m,n),a=new Float32Array(n);for(let i=0;i<n;i++){o.instanceMatrix.array.set(l[i][0],i*16);a[i]=l[i][1]}
  if(m===M.glass)gg.setAttribute('aLit',new THREE.InstancedBufferAttribute(a,1));o.castShadow=m!==M.glass&&m!==M.lamp&&m!==M.line;o.receiveShadow=true;scene.add(o);kit.push(o)})});make(boxes,bg);make(cyls,cg)}
await step('Filling the fountain');buildWater();buildParticles();scene.add(sky);buildUI();
quality(tier);addEventListener('resize',resize);
setTime(17.2,true);moveLamps(new THREE.Vector3());await step('Compiling materials');
{const m=places.find(p=>p.name==='Main block');orbit.target.set(-52,2,-88);camera.position.set(92,52,-22);if(camera.aspect<1)camera.position.set(150,100,50);void m;orbit.update()}
// Compile for the buffer the scene is really drawn into; compiling for the screen would build every shader twice.
{renderer.setRenderTarget(composer.renderTarget1);const ready=renderer.compileAsync(scene,camera);renderer.setRenderTarget(null);await ready}
// One full frame behind the title page with nothing culled: all shapes, shadows and effects reach the graphics card now, not on first use.
await step('Lighting the campus');
{const cut=[];scene.traverse(o=>{if(o.frustumCulled){o.frustumCulled=false;cut.push(o)}});aimShadow();composer.render(0);renderer.getContext().readPixels(0,0,1,1,6408,5121,new Uint8Array(4));cut.forEach(o=>o.frustumCulled=true);shadowDirty=true}
window.campus={get trace(){return[+(acc/max(1,slow)).toFixed(3),slow,frame,sharp,ratio]},camera,orbit,places,setTime,setMode,goTo,renderer,scene,composer,viewOf,trees,M,quality,get tier(){return tier},get ratio(){return ratio},get mode(){return mode},look(x,y,z,tx,ty,tz){fly=null;camera.position.set(x,y,z);orbit.target.set(tx,ty,tz)}};
tick(performance.now());
// the title page stays over the slowly turning campus until the visitor picks a way in
$('load').classList.add('ready');
document.querySelectorAll('#go button').forEach(b=>b.onclick=()=>{if(!intro)return;intro=false;document.body.classList.remove('intro');$('load').classList.add('gone');setTimeout(()=>$('load').remove(),800);if(b.dataset.go!=='fly')setMode(b.dataset.go)});
