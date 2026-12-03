import{r as p,M as y}from"./_openfilm-page-copy_react-427Y1tjI.js";import{i as B,j as O,m as j}from"./base-DHiFDVDy.js";import{$ as D,a0 as G}from"./index-Bsgdoqg2.js";import{j as E}from"./jsx-runtime-DsgDx4DN.js";const N=e=>e.replace(/([a-z0-9])([A-Z])/g,"$1-$2").toLowerCase(),T=(...e)=>e.filter((t,r,s)=>!!t&&t.trim()!==""&&s.indexOf(t)===r).join(" ").trim();var V={xmlns:"http://www.w3.org/2000/svg",width:24,height:24,viewBox:"0 0 24 24",fill:"none",stroke:"currentColor",strokeWidth:2,strokeLinecap:"round",strokeLinejoin:"round"};const I=p.forwardRef(({color:e="currentColor",size:t=24,strokeWidth:r=2,absoluteStrokeWidth:s,className:c="",children:n,iconNode:o,...h},i)=>p.createElement("svg",{ref:i,...V,width:t,height:t,stroke:e,strokeWidth:s?Number(r)*24/Number(t):r,className:T("lucide",c),...h},[...o.map(([a,w])=>p.createElement(a,w)),...Array.isArray(n)?n:[n]]));const d=(e,t)=>{const r=p.forwardRef(({className:s,...c},n)=>p.createElement(I,{ref:n,iconNode:t,className:T(`lucide-${N(e)}`,s),...c}));return r.displayName=`${e}`,r};const ie=d("AudioWaveform",[["path",{d:"M2 13a2 2 0 0 0 2-2V7a2 2 0 0 1 4 0v13a2 2 0 0 0 4 0V4a2 2 0 0 1 4 0v13a2 2 0 0 0 4 0v-4a2 2 0 0 1 2-2",key:"57tc96"}]]);const ue=d("Cpu",[["rect",{width:"16",height:"16",x:"4",y:"4",rx:"2",key:"14l7u7"}],["rect",{width:"6",height:"6",x:"9",y:"9",rx:"1",key:"5aljv4"}],["path",{d:"M15 2v2",key:"13l42r"}],["path",{d:"M15 20v2",key:"15mkzm"}],["path",{d:"M2 15h2",key:"1gxd5l"}],["path",{d:"M2 9h2",key:"1bbxkp"}],["path",{d:"M20 15h2",key:"19e6y8"}],["path",{d:"M20 9h2",key:"19tzq7"}],["path",{d:"M9 2v2",key:"165o2o"}],["path",{d:"M9 20v2",key:"i2bqo8"}]]);const de=d("Download",[["path",{d:"M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4",key:"ih7n3h"}],["polyline",{points:"7 10 12 15 17 10",key:"2ggqvy"}],["line",{x1:"12",x2:"12",y1:"15",y2:"3",key:"1vk2je"}]]);const he=d("LoaderCircle",[["path",{d:"M21 12a9 9 0 1 1-6.219-8.56",key:"13zald"}]]);const fe=d("MousePointerClick",[["path",{d:"M14 4.1 12 6",key:"ita8i4"}],["path",{d:"m5.1 8-2.9-.8",key:"1go3kf"}],["path",{d:"m6 12-1.9 2",key:"mnht97"}],["path",{d:"M7.2 2.2 8 5.1",key:"1cfko1"}],["path",{d:"M9.037 9.69a.498.498 0 0 1 .653-.653l11 4.5a.5.5 0 0 1-.074.949l-4.349 1.041a1 1 0 0 0-.74.739l-1.04 4.35a.5.5 0 0 1-.95.074z",key:"s0h3yz"}]]);const me=d("Pause",[["rect",{x:"14",y:"4",width:"4",height:"16",rx:"1",key:"zuxfzm"}],["rect",{x:"6",y:"4",width:"4",height:"16",rx:"1",key:"1okwgv"}]]);const le=d("Play",[["polygon",{points:"6 3 20 12 6 21 6 3",key:"1oa8hb"}]]);const pe=d("Plus",[["path",{d:"M5 12h14",key:"1ays0h"}],["path",{d:"M12 5v14",key:"s699le"}]]);const ve=d("RotateCw",[["path",{d:"M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8",key:"1p45f6"}],["path",{d:"M21 3v5h-5",key:"1q7to0"}]]);const ge=d("Square",[["rect",{width:"18",height:"18",x:"3",y:"3",rx:"2",key:"afitv7"}]]);const ye=d("TriangleAlert",[["path",{d:"m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3",key:"wmoenq"}],["path",{d:"M12 9v4",key:"juzpu7"}],["path",{d:"M12 17h.01",key:"p32p05"}]]);const xe=d("X",[["path",{d:"M18 6 6 18",key:"1bl5f8"}],["path",{d:"m6 6 12 12",key:"d8bk6v"}]]);const be=d("Zap",[["path",{d:"M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z",key:"1xq2db"}]]),W=e=>{const t=e.tab||e.extends?.length&&!e.view&&!e.blocks?{}:{workbench:e.uid,...e.blocks?{blocks:e.blocks}:{},...e.start?{start:!0}:{},...e.view?{view:e.view}:{},...e.kept?{kept:!0}:{},...e.web?{web:!0}:{},...e.fixedLayout?{fixedLayout:!0}:{},...e.history?{history:!0}:{}};return{id:e.uid,title:e.shown?.title??{en:e.name},summary:e.shown?.summary??{en:e.description},...e.icon?{icon:e.icon}:{},...e.appIcon?{appIcon:e.appIcon}:{},skills:[e.name],on:!e.off,skill:e.uid,...e.commands?.length?{commands:e.commands}:{},...e.tab?{tab:e.tab}:{},...e.surface?{...t,page:e.surface}:{},...e.files?{files:e.files}:{},...e.program?{...t,program:!0,runs:!!e.runs}:{},...e.inApp?{...t,inApp:!0,runs:!!e.runs,...e.element?{element:e.element}:{}}:{},...e.extends?.length?{extends:e.extends}:{}}},$=e=>!!(e.surface||e.page||e.inApp||e.program&&!e.service),U=e=>e.filter(t=>$(t)&&t.installed!==!1).map(W);function we(e){const t=B(),r=O(),[s,c]=p.useState(()=>D(e)??[]);return p.useEffect(()=>{let n=!0;const o=G(e,h=>{n&&c(h)});return()=>{n=!1,o()}},[e]),p.useMemo(()=>j([...t,...U(s)],r),[t,s,r])}const Z="_surface_1voh3_1",H="_content_1voh3_12",X="_art_1voh3_21",K="_sound_1voh3_39",Y="_orb_1voh3_43",J="_orbCanvas_1voh3_49",Q="_fallback_1voh3_61",ee={surface:Z,content:H,art:X,sound:K,orb:Y,orbCanvas:J,fallback:Q},te=`
attribute vec2 point;
void main() { gl_Position = vec4(point, 0., 1.); }
`,re=`
precision highp float;
uniform vec2 size;
uniform float time;
uniform float energy;
uniform vec3 base;
uniform vec3 spotColor[4];
uniform vec3 spotGeometry[4];

float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * .1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f*f*(3.-2.*f);
  return mix(mix(hash(i), hash(i+vec2(1.,0.)), f.x),
             mix(hash(i+vec2(0.,1.)), hash(i+1.), f.x), f.y);
}

float fog(vec2 p) {
  mat2 turn = mat2(.81, .59, -.59, .81);
  float v = .54*noise(p);
  p = turn*p*2.06+12.3;
  v += .25*noise(p);
  p = turn*p*2.03+5.2;
  v += .13*noise(p);
  p = turn*p*2.01+8.4;
  return v + .065*noise(p);
}

// The CSS avatar uses a circle with the farthest-corner radius for each gradient.
vec3 avatar(vec2 uv) {
  vec3 color = base;
  for (int i = 3; i >= 0; i--) {
    vec3 spot = spotGeometry[i];
    vec2 farCorner = max(spot.xy, 1.-spot.xy);
    float spread = length(farCorner)*spot.z;
    float alpha = 1.-clamp(distance(uv, spot.xy)/spread, 0., 1.);
    color = mix(color, spotColor[i], alpha);
  }
  return color;
}

void main() {
  vec2 p = (2.*gl_FragCoord.xy-size)/min(size.x,size.y);
  float dist = length(p);
  float r = .824+.067*energy;
  float aa = 1.5/min(size.x,size.y);
  float shell = 1.-smoothstep(r-aa,r+aa,dist);
  float halo = .075*exp(-max(0.,dist-r)*24.);
  if (dist > r+.16) { gl_FragColor = vec4(0.); return; }

  vec2 q = p/r;
  vec2 uv = .5+.5*vec2(q.x,-q.y);
  vec3 color = avatar(uv);
  if (energy > .001) {
    vec2 light = spotGeometry[3].xy;
    vec2 seed = spotGeometry[1].xy*17.;
    float t = time*.44;
    vec2 pos = (uv-light)*3.2;
    vec2 wind = vec2(fog(pos+seed+vec2(-t,.45*t)), fog(pos-seed+vec2(.35*t,-.72*t)))-.5;
    vec2 flow = uv+energy*wind*.4;
    float cloud = fog(pos+seed+wind+vec2(-t*.64,t*.13));
    float edge = distance(flow,light)-spotGeometry[3].z*.72+(cloud-.5)*.35;
    float haze = 1.-smoothstep(-.12,.32,edge);
    vec3 bright = mix(spotColor[3], vec3(.99,.98,1.), .7);
    color = mix(avatar(flow), bright, energy*haze*.55);
  }
  gl_FragColor = vec4(mix(spotColor[1],color,shell), mix(halo,1.,shell));
}
`;function F(e){const t=e.match(/-?\d+(?:\.\d+)?/g)?.map(Number)??[],r=t[0]??0,s=(t[1]??0)/100,c=(t[2]??0)/100,n=s*Math.min(c,1-c),o=h=>{const i=(h+r/30)%12;return c-n*Math.max(-1,Math.min(i-3,9-i,1))};return[o(0),o(8),o(4)]}function oe(e){const t=e.getContext("webgl",{alpha:!0,premultipliedAlpha:!1,antialias:!1});if(!t)return null;const r=t.createProgram(),s=t.createBuffer(),c=t.createShader(t.VERTEX_SHADER),n=t.createShader(t.FRAGMENT_SHADER),o=()=>{t.deleteShader(c),t.deleteShader(n),t.deleteBuffer(s),t.deleteProgram(r)};if(!r||!s||!c||!n||(t.shaderSource(c,te),t.shaderSource(n,re),t.compileShader(c),t.compileShader(n),t.attachShader(r,c),t.attachShader(r,n),t.linkProgram(r),!t.getProgramParameter(r,t.LINK_STATUS)))return o(),null;t.useProgram(r),t.bindBuffer(t.ARRAY_BUFFER,s),t.bufferData(t.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),t.STATIC_DRAW);const h=t.getAttribLocation(r,"point");t.enableVertexAttribArray(h),t.vertexAttribPointer(h,2,t.FLOAT,!1,0,0);const i=f=>t.getUniformLocation(r,f),a=i("size"),w=i("time"),v=i("energy"),x=i("base"),C=i("spotColor[0]"),u=i("spotGeometry[0]");return{destroy:o,setPalette:f=>{t.uniform3fv(x,F(f.base)),t.uniform3fv(C,f.spots.flatMap(({color:m})=>F(m))),t.uniform3fv(u,f.spots.flatMap(({x:m,y:_,radius:l})=>[m/100,_/100,l/100]))},draw:(f,m)=>{t.viewport(0,0,e.width,e.height),t.uniform2f(a,e.width,e.height),t.uniform1f(w,f),t.uniform1f(v,m),t.drawArrays(t.TRIANGLES,0,3)}}}const Me=y.memo(function({palette:t,playing:r,readLevel:s,children:c}){const n=y.useRef(null),o=y.useRef(null),h=y.useRef(null),i=y.useRef({palette:t,playing:r,readLevel:s});return y.useLayoutEffect(()=>{i.current={palette:t,playing:r,readLevel:s},o.current?.setPalette(t),h.current?.()},[t,r,s]),y.useLayoutEffect(()=>{const a=n.current;if(!a)return;const w=a.nextElementSibling;let v=0,x=0,C=0,u=0,f=-1;const m=window.matchMedia("(prefers-reduced-motion: reduce)"),_=g=>{v=0;const{playing:S,readLevel:P}=i.current,M=x?Math.min(50,Math.max(0,g-x)):16.7;x=g;const b=S&&!m.matches&&!document.hidden,A=b?Math.min(1,Math.sqrt((P?.()??0)*3.2)):0;u+=(A-u)*(1-Math.exp(-M/(A>u?42:145))),u<.006&&A===0&&(u=0),b&&(C+=M*.001*(.67+.8*u)),m.matches&&(u=0),o.current?.draw(C,u);const R=Math.round(u*100);R!==f&&(a.dataset.energy=String(R),f=R),o.current||w?.style.setProperty("--voice-level",String(u)),!document.hidden&&(b||u>0)?v=requestAnimationFrame(_):x=0},l=()=>{cancelAnimationFrame(v),_(performance.now())},z=()=>{const{width:g,height:S}=a.getBoundingClientRect();if(!g||!S)return;const P=A=>Math.max(1,Math.min(400,Math.round(A*Math.min(devicePixelRatio,2)))),M=P(g),b=P(S);(M!==a.width||b!==a.height)&&(a.width=M,a.height=b),l()},k=()=>{try{o.current=oe(a)}catch{o.current=null}o.current&&(o.current.setPalette(i.current.palette),a.dataset.ready=""),z()},L=g=>{g.preventDefault(),cancelAnimationFrame(v),o.current=null,delete a.dataset.ready,l()};k(),h.current=l;const q=new ResizeObserver(z);return q.observe(a),m.addEventListener("change",l),document.addEventListener("visibilitychange",l),a.addEventListener("webglcontextlost",L),a.addEventListener("webglcontextrestored",k),()=>{cancelAnimationFrame(v),q.disconnect(),m.removeEventListener("change",l),document.removeEventListener("visibilitychange",l),a.removeEventListener("webglcontextlost",L),a.removeEventListener("webglcontextrestored",k),o.current?.destroy(),o.current=null,h.current=null,delete a.dataset.ready,delete a.dataset.energy}},[]),E.jsxs(E.Fragment,{children:[E.jsx("canvas",{ref:n,"data-voice-orb":"",className:ee.orbCanvas,"aria-hidden":"true"}),c]})});export{ie as A,ue as C,de as D,he as L,fe as M,me as P,ve as R,ge as S,ye as T,Me as V,xe as X,be as Z,le as a,ee as b,d as c,pe as d,$ as i,W as p,we as u};
