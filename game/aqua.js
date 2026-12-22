// AQUA：釣った王魚をかざる小さな部屋。壁の水槽3つと、床に置ける水槽（3種類）
// 部屋の光は、水槽の明かり・天井の間接照明をシェーダーで計算して壁や床になじませる（影を焼きこんだような見え方になる）
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { addWaterLight, waterLook } from './scales.js';

const W = 6.4, D = 7.4, H = 3, X = W / 2, Z = D / 2;   // 部屋の広さ（m）
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const clamp = THREE.MathUtils.clamp, lerp = THREE.MathUtils.lerp, smooth = THREE.MathUtils.smoothstep;
let seed = 7;
const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };   // いつも同じ形になる乱数
const rr = (a, b) => a + rand() * (b - a);
const breathe = () => new Promise(r => setTimeout(r));

// 床に置ける水槽。w,h,d：水槽の大きさ、stand：台の高さ、cap：入れられる数、k：魚の大きさ
export const TANKS = {
  cube: { name: 'キューブ', note: '木の台つき・2匹', w: .62, h: .5, d: .5, stand: .82, cap: 2, k: .66 },
  wide: { name: 'ワイド', note: '黒い台つき・3匹', w: 1.2, h: .5, d: .44, stand: .72, cap: 3, k: .74 },
  tower: { name: 'タワー', note: '縦に長い・2匹', w: .52, h: 1.4, d: .52, stand: .3, cap: 2, k: .68 },
};
const AQ_ALL = true;   // 今だけ：釣っていなくても、全種の王魚を何匹でも入れられる（false で、釣った数だけに戻る）
const MAX_PUT = 3;
const FURN = [[X - .36, .75, .26, .76], [X - .34, -Z + .38, .2, .2], [-X + .36, Z - .5, .18, .18]];   // ベンチと鉢植え：[x, z, 横の半分, 奥行きの半分]
// 壁の水槽。at：開口の中心、ry：向き
const WALLS = [
  { name: '壁の大水槽', w: 4.2, h: 1.5, d: 1.7, at: V3(0, 1.5, -Z), ry: 0, cap: 6, k: 1.2 },
  { name: '左の水槽（奥）', w: .92, h: 1.42, d: .82, at: V3(-X, 1.45, -1.7), ry: Math.PI / 2, cap: 2, k: .96 },
  { name: '左の水槽（手前）', w: .92, h: 1.42, d: .82, at: V3(-X, 1.45, .3), ry: Math.PI / 2, cap: 2, k: .96 },
];

// 壁の水槽にしか入れられない大きな魚：[体の長さ(m), 泳ぐ速さ, 曲がる速さ]
const GIANT = { jinbei: [1.48, .16, .5] };

// ---------------- 質感の画像（その場で描く） ----------------
function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d', { willReadFrequently: true })]; }
function texOf(c, srgb, rx = 1, ry = 1) {
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t;
}
// 明暗を高さとみなして、凹凸の画像にする（上下左右がつながる）
function normalOf(c, k) {
  const w = c.width, h = c.height, s = c.getContext('2d').getImageData(0, 0, w, h).data, [o, x] = canvas(w, h), im = x.createImageData(w, h), d = im.data;
  const at = (i, j) => s[(((j + h) % h) * w + (i + w) % w) * 4];
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const nx = (at(i - 1, j) - at(i + 1, j)) * k / 255, ny = (at(i, j + 1) - at(i, j - 1)) * -k / 255, l = Math.hypot(nx, ny, 1), p = (j * w + i) * 4;
    d[p] = (nx / l * .5 + .5) * 255; d[p + 1] = (-ny / l * .5 + .5) * 255; d[p + 2] = (1 / l * .5 + .5) * 255; d[p + 3] = 255;
  }
  x.putImageData(im, 0, 0); return o;
}
// つなぎ目のない雲もよう（0〜1）
function cloud(n, oct, per) {
  const out = new Float32Array(n * n); let amp = .5, tot = 0;
  for (let o = 0; o < oct; o++, per *= 2, amp *= .55) {
    const g = Float32Array.from({ length: per * per }, rand); tot += amp;
    for (let j = 0; j < n; j++) {
      const v = j / n * per, j0 = v | 0, fy = v - j0, sy = fy * fy * (3 - 2 * fy), a = j0 % per * per, b = (j0 + 1) % per * per;
      for (let i = 0; i < n; i++) {
        const u = i / n * per, i0 = u | 0, fx = u - i0, sx = fx * fx * (3 - 2 * fx), p = i0 % per, q = (i0 + 1) % per;
        out[j * n + i] += amp * lerp(lerp(g[a + p], g[a + q], sx), lerp(g[b + p], g[b + q], sx), sy);
      }
    }
  }
  for (let i = 0; i < out.length; i++) out[i] /= tot;
  return out;
}
function paint(n, f) { const [c, x] = canvas(n, n), im = x.createImageData(n, n); for (let i = 0; i < n * n; i++) { const v = f(i % n, i / n | 0, i); im.data.set([v[0], v[1], v[2], 255], i * 4); } x.putImageData(im, 0, 0); return c; }
// 床：矢羽根（シェブロン）に組んだオーク材
function floorTex() {
  const S = 1024, cw = 256, ph = 64, [c, x] = canvas(S, S), [b, y] = canvas(S, S);
  y.fillStyle = '#000'; y.fillRect(0, 0, S, S); x.fillStyle = '#0d0805'; x.fillRect(0, 0, S, S);
  for (let col = 0; col < 4; col++) {
    const s = col % 2 ? -1 : 1, planks = Array.from({ length: S / ph }, () => ({
      l: rr(.72, 1.15), h: rr(-6, 6), g: Array.from({ length: 26 }, () => [rr(2, ph - 3), rr(-3, 3), rr(.4, 1.5), rand() < .6, rr(.08, .34), rr(0, 6)]),
    }));
    x.save(); x.beginPath(); x.rect(col * cw + 1, 0, cw - 2, S); x.clip(); y.save(); y.beginPath(); y.rect(col * cw + 1, 0, cw - 2, S); y.clip();
    for (let i = -5; i < S / ph + 5; i++) {
      const p = planks[(i + S / ph * 2) % (S / ph)], oy = i * ph + (s < 0 ? cw : 0);
      for (const q of [x, y]) q.setTransform(1, s, 0, 1, col * cw, oy);
      x.fillStyle = `hsl(${26 + p.h * .5} 38% ${30 * p.l}%)`; x.fillRect(0, 1, cw, ph - 2);
      y.fillStyle = '#b4b4b4'; y.fillRect(0, 2, cw, ph - 4);
      for (const [gy, gd, lw, dark, op, f] of p.g) {
        for (const q of [x, y]) { q.beginPath(); for (let k = 0; k <= cw; k += 16) q.lineTo(k, gy + gd * Math.sin(k * .012 + f)); q.lineWidth = lw; }
        x.strokeStyle = dark ? `rgba(28,13,5,${op})` : `rgba(214,164,112,${op * .55})`; x.stroke();
        y.strokeStyle = `rgba(40,40,40,${op * .8})`; y.stroke();
      }
    }
    for (const q of [x, y]) { q.setTransform(1, 0, 0, 1, 0, 0); q.restore(); }
  }
  return [c, normalOf(b, 1.1)];
}
// 木目（たて方向）
function walnutTex() {
  const [c, x] = canvas(256, 512); x.fillStyle = '#5a3820'; x.fillRect(0, 0, 256, 512);
  for (let i = 0; i < 420; i++) {
    const px = rr(0, 256), a = rr(1, 5), f = Math.round(rr(1, 2)), ph = rr(0, 6);
    x.strokeStyle = rand() < .6 ? `rgba(30,14,6,${rr(.08, .4)})` : `rgba(178,122,76,${rr(.05, .22)})`; x.lineWidth = rr(.4, 2);
    x.beginPath(); for (let y = 0; y <= 512; y += 16) x.lineTo(px + a * Math.sin(y / 512 * Math.PI * 2 * f + ph), y); x.stroke();
  }
  return c;
}
function neonTex() {
  const [c, x] = canvas(1024, 320); x.font = '300 210px "M PLUS Rounded 1c","Hiragino Maru Gothic ProN",sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round';
  const word = (lw, col, blur) => { x.lineWidth = lw; x.strokeStyle = col; x.shadowColor = '#2fd6ff'; x.shadowBlur = blur; [...'AQUA'].forEach((s, i) => x.strokeText(s, 170 + i * 228, 168)); };
  word(14, 'rgba(10,120,230,.4)', 80); word(9, 'rgba(20,170,255,.75)', 36); word(3.5, '#c8f6ff', 6);
  return c;
}
function softTex() {   // 家具の下のやわらかい影
  const [c, x] = canvas(128, 128), im = x.createImageData(128, 128);
  for (let j = 0; j < 128; j++) for (let i = 0; i < 128; i++) {
    const f = v => smooth(1 - Math.abs(v / 63.5 - 1), 0, .36); im.data[(j * 128 + i) * 4 + 3] = 255 * f(i) * f(j) * .85;
  }
  x.putImageData(im, 0, 0); return new THREE.CanvasTexture(c);
}

// ---------------- 部屋の光 ----------------
const NE = WALLS.length + MAX_PUT + 1;   // 光る面：壁の水槽、置いた水槽、ネオン
const L = {
  eP: { value: Array.from({ length: NE }, () => new THREE.Vector4()) },   // 中心・横の半分
  eU: { value: Array.from({ length: NE }, () => new THREE.Vector4()) },   // 横の向き・縦の半分
  eN: { value: Array.from({ length: NE }, () => new THREE.Vector4()) },   // 面の向き（0 なら全方向）・強さ
  eC: { value: Array.from({ length: NE }, () => new THREE.Color()) },
  uT: { value: 0 }, tR: { value: null }, uRM: { value: new THREE.Matrix4() },
};
const GLOW = `
varying vec3 vWp; varying vec3 vWn;
uniform vec4 eP[${NE}]; uniform vec4 eU[${NE}]; uniform vec4 eN[${NE}]; uniform vec3 eC[${NE}]; uniform float uT;
float aqNet(vec2 p){ p += .55*vec2(sin(p.y*1.3+uT*.8), cos(p.x*1.1-uT*.6)); p += .3*vec2(sin(p.y*2.7-uT), cos(p.x*2.3+uT*.7));
  float a = abs(sin(p.x+uT*.3)+sin(p.x*.5+p.y*.87-uT*.27)+sin(p.x*.5-p.y*.87+uT*.22)); return pow(1.-a/3.,4.); }
vec3 aqGlow(vec3 p, vec3 n){
  vec3 s = vec3(0.);
  for (int i=0;i<${NE};i++){
    if (eN[i].w <= 0.) continue;
    vec3 q = p - eP[i].xyz; vec3 c = eU[i].xyz*clamp(dot(q,eU[i].xyz),-eP[i].w,eP[i].w) + vec3(0.,clamp(q.y,-eU[i].w,eU[i].w),0.);
    vec3 l = c - q; float d2 = dot(l,l); l /= sqrt(d2)+1e-4;
    float f = dot(eN[i].xyz,eN[i].xyz) > .5 ? smoothstep(-.12,.75,-dot(l,eN[i].xyz)) : 1.;
    s += eC[i]*eN[i].w*f*(.12+.88*max(dot(n,l),0.))/(1.+d2*2.4);
  }
  vec2 cp = abs(n.y) > .5 ? p.xz*4.2 : vec2(p.x+p.z,p.y)*4.2;
  s *= n.y < -.5 ? .85 : .72 + 1.5*aqNet(cp)*(n.y > .5 ? 1. : .35);   // 水のゆらぎが床と壁に映る（天井には映さない）
  float ex = ${X.toFixed(2)}-abs(p.x), ez = ${Z.toFixed(2)}-abs(p.z), top = ${H.toFixed(2)}-p.y;
  vec3 warm = vec3(1.,.6,.3);
  if (n.y < -.5) s += warm*(exp(-min(ex,ez)*3.2)*2.6+.42)+vec3(.05,.12,.16);      // 天井のふちの間接照明
  else if (n.y < .5) s += warm*(exp(-top*1.9)*3.4+.3)+vec3(.05,.09,.12);
  else s += warm*.12;
  float ao = 1.;                                           // 部屋のすみのやわらかい影
  if (abs(n.x) < .5) ao *= 1.-.5*exp(-max(ex,0.)*6.);
  if (abs(n.z) < .5) ao *= 1.-.5*exp(-max(ez,0.)*6.);
  if (abs(n.y) < .5) ao *= 1.-.55*exp(-max(p.y,0.)*7.);
  return s*ao;
}
`;
// 部屋の材質に、上の光を足す。floor：床（映りこみつき）
function lit(m, floor = false) {
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, L);
    sh.vertexShader = 'varying vec3 vWp; varying vec3 vWn;\n' + sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
      { mat4 wm = modelMatrix;
      #ifdef USE_INSTANCING
        wm = modelMatrix*instanceMatrix;
      #endif
      vWp = (wm*vec4(transformed,1.)).xyz; vWn = normalize(mat3(wm)*objectNormal); }`);
    sh.fragmentShader = GLOW + (floor ? 'uniform sampler2D tR; uniform mat4 uRM;\n' : '') + sh.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      vec3 aN = normalize((vec4(normal,0.)*viewMatrix).xyz); vec3 aG = aqGlow(vWp, normalize(mix(normalize(vWn),aN,.7)));
      reflectedLight.indirectDiffuse += aG*diffuseColor.rgb*(1.-metalnessFactor*.6);
      ` + (floor ? `
      vec4 rp = uRM*vec4(vWp,1.); vec2 ruv = rp.xy/rp.w + aN.xz*.03;
      vec3 rc = texture2D(tR,ruv,1.2).rgb*.45 + texture2D(tR,ruv,3.6).rgb*.55;
      float nv = clamp(dot(normalize(vViewPosition),normal),0.,1.);
      reflectedLight.indirectSpecular += rc*(.09+.75*pow(1.-nv,3.))*(.55+1.6*dot(diffuseColor.rgb,vec3(.33)));` : ''));
  };
  m.customProgramCacheKey = () => 'aqlit' + floor;
  return m;
}

// ---------------- 水槽の中 ----------------
const uT = L.uT;
const shader = (frag, o = {}) => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, fog: false, ...o, uniforms: { uT, ...(o.uniforms || {}) },
  vertexShader: 'varying vec2 vUv;varying vec3 vN,vV,vP;void main(){vUv=uv;vP=(modelMatrix*vec4(position,1.)).xyz;vec4 p=modelViewMatrix*vec4(position,1.);vN=normalize(normalMatrix*normal);vV=normalize(-p.xyz);gl_Position=projectionMatrix*p;}',
  fragmentShader: `uniform float uT;varying vec2 vUv;varying vec3 vN,vV,vP;
float net(vec2 p){p+=.55*vec2(sin(p.y*1.3+uT*.8),cos(p.x*1.1-uT*.6));p+=.3*vec2(sin(p.y*2.7-uT),cos(p.x*2.3+uT*.7));float a=abs(sin(p.x+uT*.3)+sin(p.x*.5+p.y*.87-uT*.27)+sin(p.x*.5-p.y*.87+uT*.22));return pow(1.-a/3.,4.);}
${frag}`,
});
const OUT = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n';
let M = null;   // 材質は使い回す
function mats() {
  if (M) return M;
  const sand = cloud(512, 3, 64);
  const cem = cloud(512, 6, 4), cemF = cloud(512, 3, 48);
  const cement = paint(512, (i, j, k) => { const v = 205 + 34 * (cem[k] - .5) + 22 * (cemF[k] - .5) + (rand() - .5) * 5; return [v, v, v * .985]; });
  const cemH = paint(512, (i, j, k) => { const v = 128 + 90 * (cem[k] - .5) + 80 * (cemF[k] - .5) + (rand() - .5) * 14; return [v, v, v]; });
  const [fc, fn] = floorTex(), wal = walnutTex();
  const std = o => new THREE.MeshStandardMaterial(o);
  M = {
    floor: lit(std({ map: texOf(fc, true, W / 1.15, D / 1.15), normalMap: texOf(fn, false, W / 1.15, D / 1.15), normalScale: new THREE.Vector2(.55, .55), roughness: .42, envMapIntensity: .25 }), true),
    wall: lit(std({ map: texOf(cement, true, .5, .5), normalMap: texOf(normalOf(cemH, 2.2), false, .5, .5), normalScale: new THREE.Vector2(.5, .5), color: 0x6d757b, roughness: .86, envMapIntensity: .3 })),
    felt: lit(std({ color: 0x15171a, roughness: 1, envMapIntensity: .1 })),
    ceil: lit(std({ color: 0x4a4f54, roughness: .95, envMapIntensity: .2 })),
    walnut: lit(std({ map: texOf(wal, true), color: 0xb09a8c, roughness: .5, envMapIntensity: .5 })),
    black: lit(std({ color: 0x1a1d21, roughness: .38, metalness: .55, envMapIntensity: 1 })),
    leather: lit(std({ color: 0x7a4526, roughness: .46, envMapIntensity: .7, normalMap: texOf(normalOf(paint(256, (i, j) => { const v = 128 + 90 * (sand[(j * 2) * 512 + i * 2] - .5); return [v, v, v]; }), 1.6), false, 3, 1) })),
    pot: lit(std({ color: 0x23282c, roughness: .6, envMapIntensity: .6 })),
    leaf: lit(std({ vertexColors: true, roughness: .55, side: THREE.DoubleSide, envMapIntensity: .5 })),
    sand: std({ roughness: 1, envMapIntensity: .3 }),
    led: new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 2.1, 1.15) }),
    lamp: new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 3.1, 3.4) }),
    neon: new THREE.MeshBasicMaterial({ map: texOf(neonTex(), true), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: new THREE.Color(1.35, 1.6, 1.8) }),
    shadow: new THREE.MeshBasicMaterial({ map: softTex(), color: 0, transparent: true, depthWrite: false }),
    // 水槽の奥の板：上ほど明るい青
    back: shader(`void main(){float h=vUv.y;vec3 c=mix(vec3(.006,.045,.10),vec3(.012,.19,.33),h);c=mix(c,vec3(.10,.55,.72),pow(h,4.5));
      vec2 e=vUv-vec2(.5,.75);c*=1.12-.7*dot(e,e);c+=vec3(.1,.35,.4)*net(vP.xy*4.+vP.z*4.)*.35*h;gl_FragColor=vec4(c,1.);${OUT}}`, { transparent: false, depthWrite: true }),
    // 水面
    top: shader(`void main(){float n=net((vP.xz)*7.);vec3 c=vec3(.25,.75,.86)+vec3(.9,1.,1.)*n*1.6;gl_FragColor=vec4(c,.72);${OUT}}`, { side: THREE.DoubleSide }),
    // さしこむ光のすじ
    ray: shader(`void main(){float s=.5+.5*sin(vUv.x*19.+uT*.35+vP.z*3.);s*=.5+.5*sin(vUv.x*8.3-uT*.22+1.);float e=smoothstep(0.,.2,vUv.x)*smoothstep(1.,.8,vUv.x);
      gl_FragColor=vec4(vec3(.45,.9,1.)*s*e*pow(vUv.y,1.4)*.22,1.);}`, { blending: THREE.AdditiveBlending, side: THREE.DoubleSide }),
    haze: new THREE.MeshBasicMaterial({ color: 0x1c8fb4, transparent: true, opacity: .085, depthWrite: false, side: THREE.DoubleSide }),
    // ガラス：ふちほど白く、ななめに窓の光が映る
    glass: shader(`void main(){float f=pow(1.-abs(dot(normalize(vN),vV)),3.);float a=vP.x*.8+vP.z*.8+vP.y*.9;
      float w=smoothstep(.0,.02,sin(a*2.1+.6)-.80)*.5+smoothstep(.0,.02,sin(a*2.1+.25)-.965)*.5;
      gl_FragColor=vec4(vec3(.55,.85,.95)*f*.42+vec3(.75,.95,1.)*w*.035*(.4+vUv.y),1.);}`, { blending: THREE.AdditiveBlending }),
    tint: new THREE.MeshBasicMaterial({ color: 0x2aa3c8, transparent: true, opacity: .2, depthWrite: false, side: THREE.BackSide }),
    edge: new THREE.MeshBasicMaterial({ color: 0xa8f0ea, transparent: true, opacity: .42, depthWrite: false }),
    bubble: new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uT, px: { value: 800 } },
      vertexShader: `uniform float uT,px;attribute vec4 sd;varying float vA;void main(){float k=fract(sd.x+uT*sd.y);vec3 p=position;p.y+=k*sd.w;p.x+=sin(uT*2.+sd.x*30.)*.012;p.z+=cos(uT*1.7+sd.x*40.)*.012;
        vA=smoothstep(0.,.05,k)*smoothstep(1.,.93,k);vec4 q=modelViewMatrix*vec4(p,1.);gl_PointSize=max(1.5,px*sd.z*(.6+.6*k)/-q.z);gl_Position=projectionMatrix*q;}`,
      fragmentShader: 'varying float vA;void main(){vec2 p=gl_PointCoord*2.-1.;float r=length(p);if(r>1.)discard;float e=smoothstep(.55,.95,r)*smoothstep(1.,.92,r);float h=smoothstep(.35,.0,length(p-vec2(-.35,-.35)));gl_FragColor=vec4(vec3(.7,.95,1.)*(e*.6+h*.9+.06)*vA,1.);}',
    }),
  };
  return M;
}
// フィッシュキットの「オブジェクト」（石・流木・水草・砂。CC0）。blender/aqua_objects.py で軽くしたもの
let KIT = null;
async function loadKit() {
  if (KIT) return;
  let g; for (let k = 0; !g; k++) try { const q = await fetch('assets/aqua.glb', k ? { cache: 'reload' } : {}); if (!q.ok) throw 0; g = await new GLTFLoader().parseAsync(await q.arrayBuffer(), ''); } catch (e) { await new Promise(o => setTimeout(o, Math.min(5000, 400 * (k + 1)))); }
  const K = {};
  g.scene.updateMatrixWorld(true);
  g.scene.traverse(o => {
    if (!o.isMesh) return; const n = o.name.split('__')[0], m = o.material; (K[n] = K[n] || []).push(o); m.envMapIntensity = .5; m.vertexColors = !!o.geometry.attributes.color;
    if (/anubias|fern|crypt|hair/.test(n)) {   // 水草は、先のほうだけ小さくゆらす
      m.side = THREE.DoubleSide; m.transparent = false; m.depthWrite = true; if (m.map) m.alphaTest = .5;
      m.onBeforeCompile = sh => { sh.uniforms.uT = L.uT; sh.vertexShader = 'uniform float uT;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        { float s = modelMatrix[3].x*5.+modelMatrix[3].z*7.+position.x*9.; float b = max(position.y,0.)*max(position.y,0.)*.75; transformed.x += sin(uT*1.1+s)*b; transformed.z += cos(uT*.9+s*1.3)*b*.7; }`); };
      m.customProgramCacheKey = () => 'aqkit';
    }
  });
  const S = K.river_sand[0].material; for (const k of ['map', 'normalMap']) { const t = S[k]; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; M.sand[k] = t; } M.sand.color.setRGB(.84, .85, .83);
  KIT = K;
}
function bladeGeo(w, bend, seg = 5) {   // 高さ1の葉
  const g = new THREE.PlaneGeometry(1, 1, 2, seg), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const t = p.getY(i) + .5, s = p.getX(i) * 2; p.setXYZ(i, s * w * .5 * (.55 + 1.2 * t) * Math.pow(1 - t, .45) * (t > .98 ? 0 : 1), t, bend * t * t + Math.abs(s) * w * .18); }
  g.computeVertexNormals(); return g;
}
// box：[幅, 奥行き]。葉がガラスの外へ出ないように、ふちに近いほどまっすぐ立てる
function grass(n, geo, place, mat, box) {
  const im = new THREE.InstancedMesh(geo, mat, n), o = new THREE.Object3D(), c = new THREE.Color();
  for (let i = 0; i < n; i++) { const [x, y, z, h, col] = place(i); const e = box ? clamp((Math.min(box[0] / 2 - Math.abs(x), box[1] / 2 - Math.abs(z)) - .008) / (h * .75), .06, 1) : 1;
    o.position.set(x, y, z); o.rotation.set(rr(-.22, .22) * e, rr(0, 6.3), rr(-.22, .22) * e); o.scale.set(h * .9 * Math.max(e, .3), h, h * .9 * e); o.updateMatrix(); im.setMatrixAt(i, o.matrix); im.setColorAt(i, c.set(col).multiplyScalar(rr(.7, 1.25))); }
  im.frustumCulled = false; return im;
}
function shade(g) {   // 葉の根元を暗く
  const p = g.attributes.position, c = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { const v = .35 + .75 * p.getY(i); c.set([v, v, v], i * 3); }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g;
}
// [もの, 横（-.5〜.5）, 奥行き（-.5〜.5）, 大きさ, 向き, 高さ]
const LAYOUT = {
  big: [
    ['k2', -.23, -.2, 1.15, .5], ['k3', -.125, -.1, .72, 2.2], ['k5', -.305, .0, .8, 1.1],
    ['fern', -.165, -.27, 1.5, .4], ['fern', -.33, -.24, 1.2, 3], ['anubias', -.185, .04, 1.6, 2.4], ['crypt', -.36, -.13, 1.2, 1.2], ['anubias', -.075, -.07, 1.1, 4],
    ['hair', -.25, .07, 1.1, .3], ['hair', -.225, .1, .9, 1.1], ['hair', -.275, .13, .8, 2.3], ['hair', -.1, .04, .8, 1.4], ['hair', -.125, .06, .65, 2.2], ['hair', -.345, .07, .7, 4],
    ['k5', .27, -.14, .85, 3.4], ['k5', .335, -.05, .45, 1], ['w1', .23, -.24, 1.25, .25], ['anubias', .225, -.04, 1.4, .8], ['fern', .33, -.22, 1.1, 5],
    ['hair', .275, .03, .9, 5], ['hair', .3, .05, .75, 5.8], ['hair', .25, .05, .6, 1],
  ],
  left1: [['k3', -.17, -.15, .74, .6], ['k5', .12, -.06, .5, 2.6], ['fern', .0, -.26, 1.15, 1.8], ['anubias', -.04, .06, 1.15, .5], ['hair', .14, .11, .7, 1], ['hair', .2, .07, .55, 1.8], ['hair', -.22, .17, .7, 3], ['hair', -.14, .2, .5, 3.7]],
  left2: [['w1', .02, -.2, 1.05, .2], ['k5', .2, -.07, .62, 1.2], ['crypt', -.2, -.2, .95, .4], ['anubias', .04, .06, 1.15, 2], ['hair', .22, .13, .7, 2], ['hair', .14, .15, .5, 2.8], ['hair', -.17, .06, .6, 5]],
  cube: [['k5', -.14, -.1, .72, .7], ['k5', .17, -.02, .3, 2.6], ['anubias', .07, .08, .9, 2.2], ['fern', .02, -.26, .7, 1], ['hair', -.17, .17, .6, .4], ['hair', -.09, .2, .42, 1.2]],
  wide: [['k3', -.2, -.05, .62, 1.9], ['k5', -.05, .02, .44, .4], ['fern', -.29, -.2, .85, 2], ['anubias', -.1, .2, .95, 1], ['hair', -.04, .24, .6, 2], ['hair', -.2, .28, .6, .5], ['hair', -.24, .24, .45, 1.3], ['k5', .3, -.1, .36, 4], ['anubias', .25, .02, .7, 3]],
  tower: [['k5', -.12, -.1, .8, 2.2], ['k5', .17, -.04, .34, 1], ['anubias', .1, .1, .95, .3], ['fern', .06, -.22, .8, 2.6], ['hair', -.14, .18, .6, 1], ['hair', -.05, .22, .42, 1.8]],
};
// 水槽の中身。原点は水の底の中心、+Z が手前。open：四方がガラス（床に置く水槽）
function interior(w, h, d, open, style) {
  const G = new THREE.Group(), add = (g, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); G.add(o); return o; };
  const sandY = (x, z) => .045 + (open ? .03 : .07) * (.5 - z / d) + .006 * Math.sin(x * 7 + style) * Math.cos(z * 9) + (open ? 0 : .016 * Math.sin(x * 2.1 + style * 2));
  { // 砂
    const g = new THREE.BoxGeometry(w, 1, d, Math.round(w * 22), 1, Math.round(d * 22)), p = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), t = p.getY(i) > 0; p.setY(i, t ? sandY(x, z) : 0); uv.setXY(i, x * 3.1, (z + (t ? 0 : .1)) * 3.1); }
    g.computeVertexNormals(); add(g, M.sand);
  }
  // 石や草は低く少なめに、三分の一の位置へまとめる。上と中央はあけて、魚の泳ぐ場所にする
  const small = [], put = (n, x, z, s, ry = 0, up = 0) => { for (const k of KIT[n]) { const o = add(k.geometry, k.material, x * w, sandY(x * w, z * d) + up, z * d); o.scale.setScalar(s * (w > 2 ? 1.22 : 1)); o.rotation.y = ry; if (/hair|fern|crypt|anubias/.test(n)) small.push(o); } };
  for (const a of LAYOUT[open ? (h > 1 ? 'tower' : w > 1 ? 'wide' : 'cube') : ['big', 'left1', 'left2'][style]]) put(...a);
  // 水面・光・泡
  const top = add(new THREE.PlaneGeometry(w, d), M.top, 0, h - .03, 0); top.rotation.x = -Math.PI / 2; top.renderOrder = 1;
  if (!open) {
    add(new THREE.PlaneGeometry(w, h), M.back, 0, h / 2, -d / 2);
    for (const s of [-1, 1]) add(new THREE.PlaneGeometry(d, h), M.back, s * w / 2, h / 2, 0).rotation.y = -s * Math.PI / 2;
    for (const z of [-.2, .22]) add(new THREE.PlaneGeometry(w, h), M.haze, 0, h / 2, z * d).renderOrder = 3;
  }
  for (let i = 0; i < (w > 2 ? 3 : 2); i++) { const o = add(new THREE.PlaneGeometry(w * .96, h * .95), M.ray, 0, h * .5, d * (-.25 + i * .22)); o.renderOrder = 4; }
  const nb = w > 2 ? 46 : 18, bp = new Float32Array(nb * 3), sd = new Float32Array(nb * 4);
  for (let i = 0; i < nb; i++) { const c = w > 2 && i % 2 ? .46 : -.45; bp.set([c * w + rr(-.02, .02), sandY(c * w, 0), -d * .3 + rr(-.03, .03)], i * 3); sd.set([rand(), rr(.12, .2) / h, rr(.004, .012), h - .1], i * 4); }
  const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.BufferAttribute(bp, 3)); bg.setAttribute('sd', new THREE.BufferAttribute(sd, 4));
  const b = new THREE.Points(bg, M.bubble); b.frustumCulled = false; b.renderOrder = 5; G.add(b);
  if (open) {
    add(new THREE.BoxGeometry(w - .004, h - .03, d - .004), M.tint, 0, h / 2, 0).renderOrder = 0;   // 水の色
    const gl = add(new THREE.BoxGeometry(w, h, d), M.glass, 0, h / 2, 0); gl.renderOrder = 9;
    const e = .007, bar = (a, b2, c, x, y, z) => { add(new THREE.BoxGeometry(a, b2, c), M.edge, x, y, z).renderOrder = 9; };
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) bar(e, h, e, sx * w / 2, h / 2, sz * d / 2);
    for (const s of [-1, 1]) for (const y of [0, h]) { bar(w, e, e, 0, y, s * d / 2); bar(e, e, d, s * w / 2, y, 0); }
  } else add(new THREE.PlaneGeometry(w, h), M.glass, 0, h / 2, d / 2 - .002).renderOrder = 9;
  G.userData.small = small;   // 床の映りこみでは省く小さな草
  return { G, sandY };
}

// ---------------- 部屋 ----------------
const HTML = `
<div class="aqtop"><b>AQUA</b><span id="aqname"></span><button class="pill" id="aqout">釣り場へ</button></div>
<p id="aqtip"></p>
<div id="aqstick" aria-label="移動スティック"><i></i></div>
<div class="aqbar" id="aqbar"></div>
<div id="aqsheet"><div class="aqcard"><div class="aqhd"><b id="aqst"></b><button class="pill" id="aqsc">閉じる</button></div><div id="aqin"></div><div class="dgrid" id="aqgrid"></div></div></div>
<div id="aqveil"><b>AQUA</b><i>水槽に明かりを入れています…</i><i class="aqhint">スマホを横にして見てください</i></div>`;

// ctx：main.js から借りるもの（描画装置、保存、魚、音など）
export function createAqua(ctx) {
  const { renderer, save, persist, FISH, buildFish, shrinkFish, keepCanvas, thumb, SFX, cardVars, CK } = ctx;
  const el = document.getElementById('aq'); el.innerHTML = HTML;
  const $ = id => document.getElementById(id);
  const byKey = Object.fromEntries(FISH.map(f => [f.key, f]));
  const st = save.aqua = Object.assign({ w: [], t: [] }, save.aqua);   // w：壁の水槽の魚、t：置いた水槽。魚は名前（key）で覚える
  WALLS.forEach((_, i) => { st.w[i] = (st.w[i] || []).filter(k => byKey[k]); });
  st.t = st.t.filter(t => TANKS[t.type]).slice(0, MAX_PUT); st.t.forEach(t => { t.f = (t.f || []).filter(k => byKey[k] && !GIANT[k]); });

  const room = new THREE.Scene(), wet = new THREE.Scene();   // 部屋と、水槽の中（明かりが違うので分ける）
  const cam = new THREE.PerspectiveCamera(66, 1, .05, 30), cam2 = cam.clone();
  cam.rotation.order = cam2.rotation.order = 'YXZ';
  const mir = new THREE.WebGLRenderTarget(512, 512, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  const eye = { p: V3(0, 1.5, Z - .95), yaw: 0, pitch: -.1 }, to = { p: eye.p.clone(), yaw: 0, pitch: -.04 };
  const tanks = [];   // { name, w,h,d, cap, k, G（中身）, body（台）, fish:[], keys:配列（保存データ）, put, pick }
  let on = false, built = null, focus = null, placing = null, sheet = null, floorM, n = 0, pr = Math.min(devicePixelRatio, 1.6), pT = 0, pN = 0;

  function env() {   // 映りこみ用の、ごく簡単な部屋
    const s = new THREE.Scene(), box = (w, h, d, x, y, z, c, k) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide })); m.position.set(x, y, z); s.add(m); };
    box(8, 5, 8, 0, 0, 0, 0x26313a, .55); box(4, 1.8, .1, 0, .1, -3.6, 0x6fd8ff, 3); box(.1, 1.8, 3, -3.6, 0, 0, 0x6fd8ff, 2);
    box(5, .1, .5, 0, 2.3, 1.5, 0xffd2a0, 7); box(5, .1, .5, 0, 2.3, -1.5, 0xf4fbff, 8); box(.1, 3, .4, 3.6, .3, 1, 0xffb070, 3);
    const t = new THREE.PMREMGenerator(renderer).fromScene(s, .03).texture; room.environment = wet.environment = t;
  }
  const mesh = (g, m, x, y, z, sc = room) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); sc.add(o); return o; };
  const shadow = (w, d, x, z, p = room) => { const o = mesh(new THREE.PlaneGeometry(w * 1.5, d * 1.5), M.shadow, x, .003, z, p); o.rotation.x = -Math.PI / 2; o.renderOrder = 1; return o; };
  function wallWith(w, holes, x, z, ry) {   // 水槽の窓が開いた壁
    const s = new THREE.Shape([[-w / 2, 0], [w / 2, 0], [w / 2, H], [-w / 2, H]].map(p => new THREE.Vector2(...p)));
    for (const h of holes) s.holes.push(new THREE.Path([[h.u - h.w / 2, h.y - h.h / 2], [h.u - h.w / 2, h.y + h.h / 2], [h.u + h.w / 2, h.y + h.h / 2], [h.u + h.w / 2, h.y - h.h / 2]].map(p => new THREE.Vector2(...p))));
    const o = mesh(new THREE.ShapeGeometry(s), M.wall, x, 0, z); o.rotation.y = ry; return o;
  }
  function frame(t) {   // 窓わく（黒い金属）
    const g = new THREE.Group(), b = .028, dp = .07, add = (w, h, x, y) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, dp), M.black); o.position.set(x, y, .012); g.add(o); };
    add(t.w + b * 2, b, 0, t.h / 2 + b / 2); add(t.w + b * 2, b, 0, -t.h / 2 - b / 2); add(b, t.h, -t.w / 2 - b / 2, 0); add(b, t.h, t.w / 2 + b / 2, 0);
    g.position.copy(t.at); g.rotation.y = t.ry; room.add(g);
  }
  function light(i, c, u, w, h, nrm, k, col = 0x3fc4ea) { L.eP.value[i].set(c.x, c.y, c.z, w / 2); L.eU.value[i].set(u.x, u.y, u.z, h / 2); L.eN.value[i].set(nrm.x, nrm.y, nrm.z, k); L.eC.value[i].set(col); }
  const picks = [];
  function pickBox(t, w, h, d, p, ry) { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d)); o.position.copy(p); o.rotation.y = ry; o.updateMatrixWorld(true); o.userData.t = t; return o; }

  async function build() {
    seed = 7;
    if (document.fonts && document.fonts.load) await Promise.race([document.fonts.load('300 40px "M PLUS Rounded 1c"').catch(() => { }), new Promise(r => setTimeout(r, 1500))]);
    mats(); await loadKit(); env(); await breathe();
    // 床・天井・壁
    floorM = mesh(new THREE.PlaneGeometry(W, D), M.floor, 0, 0, 0); floorM.rotation.x = -Math.PI / 2;
    mesh(new THREE.PlaneGeometry(W, D), M.ceil, 0, H, 0).rotation.x = Math.PI / 2;
    wallWith(W, [{ u: 0, y: WALLS[0].at.y, w: WALLS[0].w, h: WALLS[0].h }], 0, -Z, 0);
    wallWith(D, [1, 2].map(i => ({ u: -WALLS[i].at.z, y: WALLS[i].at.y, w: WALLS[i].w, h: WALLS[i].h })), -X, 0, Math.PI / 2);
    wallWith(W, [], 0, Z, Math.PI); { const o = wallWith(D, [], X, 0, -Math.PI / 2); o.material = M.felt; }
    // 天井のふち：1段下がった板の裏から光がもれる
    { const m = .24, y = H - .13; mesh(new THREE.BoxGeometry(W - m * 2, .05, D - m * 2), M.ceil, 0, y, 0);
      for (const s of [-1, 1]) { mesh(new THREE.BoxGeometry(W - m * 2 - .06, .014, .014), M.led, 0, y + .034, s * (Z - m - .02)); mesh(new THREE.BoxGeometry(.014, .014, D - m * 2 - .06), M.led, s * (X - m - .02), y + .034, 0); } }
    for (const s of [-1, 1]) { mesh(new THREE.BoxGeometry(W, .045, .012), M.black, 0, .0225, s * (Z - .007)); mesh(new THREE.BoxGeometry(.012, .045, D), M.black, s * (X - .007), .0225, 0); }   // はば木
    // 右の壁：たて格子
    { const step = .078, k = Math.floor((D - .1) / step), im = new THREE.InstancedMesh(new THREE.BoxGeometry(.045, H - .2, .036), M.walnut, k), m4 = new THREE.Matrix4(), c = new THREE.Color();
      for (let i = 0; i < k; i++) { im.setMatrixAt(i, m4.setPosition(X - .024, (H - .2) / 2 + .07, -Z + .08 + i * step)); im.setColorAt(i, c.setScalar(rr(.62, 1.1))); } room.add(im); }
    // ライティングレールとスポットライト
    for (const x of [-1.15, 1.15]) {
      mesh(new THREE.BoxGeometry(.03, .025, 5), M.black, x, H - .168, -.1);
      for (const z of [-2, -.6, .8, 2]) { const g = new THREE.Group(); g.position.set(x, H - .24, z); g.rotation.set(-.35, 0, x > 0 ? .5 : -.2);
        g.add(new THREE.Mesh(new THREE.CylinderGeometry(.034, .034, .13, 20), M.black)); const c = new THREE.Mesh(new THREE.CircleGeometry(.027, 20), M.led); c.rotation.x = Math.PI / 2; c.position.y = -.066; g.add(c); room.add(g); }
    }
    const spot = (x, z, tx, ty, tz, k, a) => { const s = new THREE.SpotLight(0xffd9ae, k, 7, a, .85, 1.7); s.position.set(x, H - .25, z); s.target.position.set(tx, ty, tz); room.add(s, s.target); };
    spot(1.15, .1, X, 1, .7, 30, .66); spot(0, 1, 0, 0, .3, 16, .8);
    // ベンチ
    { const g = new THREE.Group(); g.position.set(X - .36, 0, .75);
      const c = new THREE.Mesh(new RoundedBoxGeometry(.5, .11, 1.5, 5, .045), M.leather); c.position.y = .43; g.add(c);
      const b = new THREE.Mesh(new THREE.BoxGeometry(.46, .035, 1.46), M.walnut); b.position.y = .358; g.add(b);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const l = new THREE.Mesh(new THREE.BoxGeometry(.022, .345, .022), M.black); l.position.set(sx * .2, .172, sz * .66); g.add(l); }
      for (const sz of [-1, 1]) { const l = new THREE.Mesh(new THREE.BoxGeometry(.4, .022, .022), M.black); l.position.set(0, .011, sz * .66); g.add(l); }
      shadow(.5, 1.5, 0, 0, g); room.add(g); }
    // 鉢植え
    for (const [x, z, s] of [[X - .34, -Z + .38, 1.15], [-X + .36, Z - .5, 1]]) {
      const g = new THREE.Group(); g.position.set(x, 0, z); g.scale.setScalar(s);
      g.add(new THREE.Mesh(new THREE.LatheGeometry([[0, 0], [.12, 0], [.135, .02], [.17, .3], [.172, .32], [.155, .32], [.15, .27], [0, .27]].map(p => new THREE.Vector2(...p)), 40), M.pot));
      const geo = shade(bladeGeo(.065, .14, 8)), im = grass(30, geo, () => { const a = rr(0, 6.3), r = rr(0, .09); return [Math.cos(a) * r, .26, Math.sin(a) * r, rr(.4, .95), rand() < .5 ? '#3f7a45' : '#5c9150']; }, M.leaf);
      g.add(im); shadow(.36, .36, 0, 0, g); room.add(g);
    }
    // ネオン
    { const o = mesh(new THREE.PlaneGeometry(1.7, .53), M.neon, 0, 1.62, Z - .04); o.rotation.y = Math.PI; light(NE - 1, V3(0, 1.62, Z - .05), V3(1, 0, 0), 1.4, .25, V3(0, 0, -1), .55, 0x35c8ff); }
    // 水槽の中の明かり
    wet.add(new THREE.HemisphereLight(0xd8f6ff, 0x2a5a58, 1.5));
    const sun = new THREE.DirectionalLight(0xf2fdff, 2.7); sun.position.set(.6, 3, 1.6); wet.add(sun);
    await breathe();
    for (let i = 0; i < WALLS.length; i++) {
      const w = WALLS[i], t = { ...w, i, keys: st.w[i], fish: [], ry: w.ry }; seed = 100 + i * 31;
      const { G, sandY } = interior(w.w + .06, w.h + .06, w.d, false, i); t.sandY = sandY;
      G.rotation.y = w.ry; const nrm = V3(Math.sin(w.ry), 0, Math.cos(w.ry));
      G.position.copy(w.at).addScaledVector(nrm, -w.d / 2 - .012); G.position.y -= w.h / 2 + .03; t.G = G; t.nrm = nrm; wet.add(G); frame(w);
      light(i, w.at, V3(Math.cos(w.ry), 0, -Math.sin(w.ry)), w.w, w.h, nrm, i ? 1.15 : 1.5);
      t.pick = pickBox(t, w.w, w.h, .1, w.at, w.ry); picks.push(t.pick); tanks.push(t); await breathe();
    }
    for (const d of st.t) { addTank(d); await breathe(); }
    addWaterLight(wet, .5);
    [room, wet].forEach(keepCanvas);
  }

  // ---- 床に置く水槽 ----
  function addTank(d) {
    const T = TANKS[d.type], t = { ...T, put: d, keys: d.f, fish: [] }; seed = 300 + T.cap * 7 + Math.round(T.h * 40) + st.t.indexOf(d) * 13;
    const { G, sandY } = interior(T.w, T.h, T.d, true, st.t.indexOf(d) + T.cap); t.G = G; t.sandY = sandY; addWaterLight(G, .5); wet.add(G);
    const b = t.body = new THREE.Group(), box = (w, h, dd, m, y, r = 0) => { const o = new THREE.Mesh(r ? new RoundedBoxGeometry(w, h, dd, 3, r) : new THREE.BoxGeometry(w, h, dd), m); o.position.y = y; b.add(o); return o; };
    const m = d.type === 'cube' ? M.walnut : M.black, s = T.stand;
    box(T.w + .02, s - .06, T.d + .02, m, .05 + (s - .06) / 2, .008); box(T.w - .05, .05, T.d - .05, M.black, .025); box(T.w + .03, .014, T.d + .03, M.black, s - .005);
    if (d.type !== 'tower') { const n = d.type === 'wide' ? 3 : 2; for (let i = 1; i < n; i++) { const o = box(.004, s - .1, .004, M.black, .05 + (s - .06) / 2); o.position.x = -T.w / 2 + T.w * i / n; o.position.z = T.d / 2 + .011; } }
    box(T.w + .012, .03, T.d + .012, M.black, s + T.h + .015, .006); const lamp = new THREE.Mesh(new THREE.BoxGeometry(T.w * .86, .006, T.d * .5), M.lamp); lamp.position.y = T.h - .004; G.add(lamp);
    shadow(T.w + .1, T.d + .1, 0, 0, b); room.add(b);
    t.mark = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0x4fe3ff, transparent: true, opacity: .75, depthWrite: false })); t.mark.renderOrder = 2; t.mark.rotation.x = -Math.PI / 2; t.mark.position.y = .006; t.mark.scale.set(T.w + .3, T.d + .3, 1); t.mark.visible = false; b.add(t.mark);
    tanks.push(t); t.pick = pickBox(t, T.w, T.h + s, T.d, V3(), 0); picks.push(t.pick); moveTank(t); return t;
  }
  function moveTank(t) {
    const d = t.put, r = d.r * Math.PI / 2; t.ry = r; t.nrm = V3(Math.sin(r), 0, Math.cos(r)); t.at = V3(d.x, t.stand + t.h / 2, d.z);
    t.body.position.set(d.x, 0, d.z); t.body.rotation.y = r; t.G.position.set(d.x, t.stand + .004, d.z); t.G.rotation.y = r;
    t.pick.position.set(d.x, (t.stand + t.h) / 2, d.z); t.pick.rotation.y = r; t.pick.updateMatrixWorld(true);
    relight();
  }
  function relight() { for (let i = 0; i < MAX_PUT; i++) { const t = tanks[WALLS.length + i]; if (t) light(WALLS.length + i, t.at, V3(Math.cos(t.ry), 0, -Math.sin(t.ry)), t.w, t.h, V3(), .42); else L.eN.value[WALLS.length + i].w = 0; } }
  const half = t => { const r = t.put.r % 2, a = (r ? t.d : t.w) / 2, b = (r ? t.w : t.d) / 2; return [a, b]; };
  function okAt(t) {
    const [a, b] = half(t), { x, z } = t.put, m = .06;
    if (Math.abs(x) + a > X - .05 || Math.abs(z) + b > Z - .05) return false;
    const hit = (cx, cz, ca, cb) => Math.abs(x - cx) < a + ca + m && Math.abs(z - cz) < b + cb + m;
    if (FURN.some(f => hit(...f))) return false;
    return !tanks.some(o => o !== t && o.put && hit(o.put.x, o.put.z, ...half(o)));
  }
  function removeTank(t) {
    t.fish.forEach(offFish); wet.remove(t.G); room.remove(t.body); tanks.splice(tanks.indexOf(t), 1); picks.splice(picks.indexOf(t.pick), 1);
    for (const g of [t.G, t.body]) g.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.isInstancedMesh) o.dispose(); }); t.mark.material.dispose(); relight();
  }

  // ---- 魚 ----
  const CM = { aoriika: 35, kouika: 20, tenagaebi: 9, redbee: 3 }, LOW = new Set(['tenagaebi', 'redbee', 'hirame', 'makogarei', 'chinanago', 'nishikianago', 'gamingchinanago']);
  let line = Promise.resolve();
  const addFish = (t, key) => line = line.then(() => loadFish(t, key)).catch(e => console.warn('aqua fish', key, e));   // 1匹ずつ順番に用意する
  async function loadFish(t, key) {
    if (!on || !tanks.includes(t) || t.fish.filter(f => f.key === key).length >= t.keys.filter(k => k === key).length) return;
    const big = GIANT[key]; await shrinkFish(byKey[key], big ? 2048 : 1024);
    const m = await buildFish({ ...byKey[key], crown: true }), g = new THREE.Group(), cm = m.userData.actor.info.typicalCm || CM[key] || 25;
    if (!on || !tanks.includes(t)) { m.userData.actor.seen = true; return; }
    m.rotation.set(0, 0, 0); g.add(m);
    const l = big ? Math.min(big[0], t.w * .74, t.d * .88) : Math.min(clamp(.1 * cm ** .38, .17, .6) * t.k, t.w * .4, t.d * .86); g.scale.setScalar(l);
    const f = { key, g, m, l, v: big ? big[1] : 0, turn: big ? big[2] : 1.1, low: LOW.has(key), yaw: rand() * 6.3, sp: rr(.75, 1.25), p: V3(), to: V3(), wait: 0, show: 0 };
    await ctx.ready(m, cam, wet);
    if (!on || !tanks.includes(t)) { m.userData.actor.seen = true; return; }
    aim(t, f); f.p.copy(f.to); aim(t, f);
    t.fish.push(f); t.G.add(g);
  }
  function offFish(f) { f.g.removeFromParent(); f.m.userData.actor.seen = true; wet.updateMatrixWorld(); }
  function aim(t, f) {
    const lo = .12 + f.l * .22, hi = t.h - .1 - f.l * .42;
    let bd = -1; const q = V3();   // ほかの魚が向かう所から、なるべく離れた場所をえらぶ
    for (let i = 0; i < 6; i++) {
      q.set(rr(-.5, .5) * Math.max(0, t.w - f.l * .7), f.low ? lo : lerp(lo, Math.max(lo, hi), rand()), rr(-.42, .42) * Math.max(0, t.d - f.l * .5));
      const dd = Math.min(9, ...t.fish.filter(o => o !== f).map(o => Math.min(q.distanceTo(o.to), q.distanceTo(o.p)))); if (dd > bd) { bd = dd; f.to.copy(q); }
    }
    f.wait = rr(5, 11);
  }
  function swim(t, f, dt) {
    f.show = Math.min(1, f.show + dt * 1.6); f.g.scale.setScalar(f.l * (1 - (1 - f.show) ** 3));
    const dx = f.to.x - f.p.x, dz = f.to.z - f.p.z, far = Math.hypot(dx, dz); f.wait -= dt;
    if (far < f.l * .5 || f.wait < 0) aim(t, f);
    let want = Math.atan2(-dz, dx);
    for (const o of t.fish) if (o !== f) { const ax = f.p.x - o.p.x, az = f.p.z - o.p.z, dd = Math.hypot(ax, az, (f.p.y - o.p.y) * 1.5), r = (f.l + o.l) * .5; if (dd < r && !(f.v && !o.v)) { const h = o.v && !f.v ? 7 : 1; f.p.y += Math.sign(f.p.y - o.p.y || .5) * (1 - dd / r) * .06 * h * dt; f.p.z += Math.sign(az || .5) * (1 - dd / r) * .05 * h * dt; } }
    let df = Math.atan2(Math.sin(want - f.yaw), Math.cos(want - f.yaw)); f.yaw += clamp(df, -1, 1) * dt * f.turn;
    const v = f.l * (f.v || (f.low ? .12 : .34)) * f.sp * (.35 + .65 * Math.max(0, Math.cos(df)));
    f.p.x += Math.cos(f.yaw) * v * dt; f.p.z -= Math.sin(f.yaw) * v * dt;
    const vy = clamp(f.to.y - f.p.y, -1, 1) * .22; f.p.y += vy * dt;
    // ガラスにぶつからないように
    const mx = Math.max(0, t.w / 2 - .03 - (Math.abs(Math.cos(f.yaw)) * .5 + .1) * f.l), mz = Math.max(0, t.d / 2 - .03 - (Math.abs(Math.sin(f.yaw)) * .5 + .1) * f.l);
    if (Math.abs(f.p.x) > mx || Math.abs(f.p.z) > mz) f.wait -= dt * 3;
    f.p.x += (clamp(f.p.x, -mx, mx) - f.p.x) * Math.min(1, dt * 6); f.p.z += (clamp(f.p.z, -mz, mz) - f.p.z) * Math.min(1, dt * 6);
    f.p.y = clamp(f.p.y, t.sandY(f.p.x, f.p.z) + f.l * .2, t.h - .06 - f.l * .3);
    f.g.position.copy(f.p); f.g.rotation.set(0, f.yaw, clamp(vy * 1.6, -.3, .3), 'YXZ');
  }

  // ---- 王魚の数 ----
  const own = f => AQ_ALL ? Infinity : (save.k && save.k[f.id]) || 0, used = k => tanks.reduce((n, t) => n + t.keys.filter(x => x === k).length, 0);
  const saveNow = () => { st.t = tanks.filter(t => t.put && !t.ghost).map(t => t.put); persist(); };

  // ---- 画面のボタン ----
  const btn = (id, label, cls = '') => `<button class="btn ${cls}" data-a="${id}">${label}</button>`;
  const tip = s => { $('aqtip').textContent = s; };
  function ui() {
    el.classList.toggle('put', !!placing); if (placing) stickOff();
    $('aqname').textContent = placing ? '水槽を置く' : focus ? `${focus.name}　${focus.keys.length}/${focus.cap}匹` : '';
    $('aqout').textContent = focus && !placing ? '部屋にもどる' : '釣り場へ'; $('aqout').style.visibility = placing ? 'hidden' : '';
    $('aqbar').innerHTML = placing ? btn('no', 'やめる', 'sub') + btn('turn', '回す', 'sub') + btn('ok', 'ここに置く')
      : focus ? (focus.put ? btn('move', '動かす', 'sub') + btn('del', 'しまう', 'sub') : '') + btn('fish', '王魚を入れる') : btn('put', '＋ 水槽を置く');
    tip(placing ? '床をなぞって場所を決めてください' : focus ? '' : 'スティック：歩く　なぞる：見回す　水槽をタップ：近づく');
  }
  function openSheet(kind) {
    stickOff();
    sheet = kind; $('aqsheet').classList.add('on'); const g = $('aqgrid'); g.scrollTop = 0;
    if (kind === 'put') {
      $('aqst').textContent = `置く水槽をえらぶ（あと${MAX_PUT - tanks.filter(t => t.put).length}つ）`; $('aqin').innerHTML = '';
      g.innerHTML = Object.entries(TANKS).map(([k, t]) => { const s = 50 / 1.75, w = t.w * s, h = t.h * s, b = t.stand * s; return `<button class="dc got" style="--c:#4fd8ff;--cg:#4fd8ff33" data-t="${k}"><svg viewBox="0 0 60 56" width="100%"><defs><linearGradient id="g${k}" x2="0" y2="1"><stop stop-color="#9ff4ff"/><stop offset="1" stop-color="#1478a8"/></linearGradient></defs><rect x="${30 - w / 2}" y="${53 - b}" width="${w}" height="${b}" fill="${k === 'cube' ? '#7a4c2c' : '#23292f'}"/><rect x="${30 - w / 2}" y="${53 - b - h}" width="${w}" height="${h}" fill="url(#g${k})"/></svg><b>${t.name}</b><span class="ct">${t.note}</span></button>`; }).join('');
    } else fishSheet();
  }
  function fishSheet() {
    const t = focus; $('aqst').textContent = `${t.name}　${t.keys.length}/${t.cap}匹`;
    $('aqin').innerHTML = t.keys.map((k, i) => `<button data-o="${i}" aria-label="${byKey[k].name}を出す"><img src="${thumb(byKey[k])}" alt=""><i>×</i></button>`).join('') || '<span>まだ魚がいません</span>';
    const list = FISH.filter(f => own(f) > 0).sort((a, b) => b.id - a.id);
    $('aqgrid').innerHTML = list.map(f => { const left = own(f) - used(f.key), no = t.put && GIANT[f.key]; return `<button class="dc got" ${no || left < 1 || t.keys.length >= t.cap ? 'disabled' : ''} style="${cardVars(f)}" data-k="${f.key}">${CK(true)}<img loading="lazy" src="${thumb(f)}" alt=""><em>${f.r}</em><b>${f.name}</b><span class="ct">${no ? '壁の水槽だけ' : AQ_ALL ? '入れられます' : left > 0 ? `あと${left}匹` : '水槽の中'}</span></button>`; }).join('')
      || '<p class="aqno">王魚がまだいません。釣り場で王冠つきの魚を釣ると、ここに出てきます。</p>';
  }
  const closeSheet = () => { sheet = null; $('aqsheet').classList.remove('on'); };
  $('aqsc').onclick = () => { SFX.click(); closeSheet(); };
  $('aqsheet').onclick = e => {
    if (e.target.id === 'aqsheet') return closeSheet();
    const b = e.target.closest('button'); if (!b || b.disabled) return;
    if (b.dataset.t) { closeSheet(); startPut(b.dataset.t); SFX.click(); }
    else if (b.dataset.k) {
      const f = byKey[b.dataset.k]; if (focus.keys.length >= focus.cap || own(f) <= used(f.key) || (focus.put && GIANT[f.key])) return;
      focus.keys.push(f.key); saveNow(); SFX.plop(); addFish(focus, f.key); fishSheet(); ui();
      if (focus.keys.length >= focus.cap) closeSheet();
    } else if (b.dataset.o) {
      const [k] = focus.keys.splice(+b.dataset.o, 1), i = focus.fish.findIndex(f => f.key === k); if (i >= 0) offFish(focus.fish.splice(i, 1)[0]);
      saveNow(); SFX.click(); fishSheet(); ui();
    }
  };
  function startPut(type) {
    const d = { type, x: 0, z: .3, r: 0, f: [] }, t = addTank(d); t.ghost = true;
    out: for (const z of [.3, -.6, 1, -1.4]) for (const x of [0, .8, -.9, -1.5, 1.3]) { d.x = x; d.z = z; if (okAt(t)) break out; }
    moveTank(t); beginMove(t);
  }
  function beginMove(t) { placing = { t, old: { ...t.put } }; focus = null; t.mark.visible = true; to.p.set(t.put.x * .85, 2.4, Z - .3); to.yaw = nearest(0); to.pitch = -.5; mark(); ui(); }
  function mark() { const ok = okAt(placing.t); placing.t.mark.material.color.set(ok ? 0x4fe3ff : 0xff4a55); const b = $('aqbar').querySelector('[data-a=ok]'); if (b) b.disabled = !ok; }
  function endMove(ok) {
    const { t, old } = placing; if (ok && !okAt(t)) return; placing = null; t.mark.visible = false;
    if (ok) { t.ghost = false; saveNow(); SFX.plop(); look(t); }
    else { if (t.ghost) removeTank(t); else { Object.assign(t.put, old); moveTank(t); } home(); }
    ui();
  }
  $('aqbar').onclick = e => {
    const b = e.target.closest('button'); if (!b || b.disabled) return; const a = b.dataset.a; if (a !== 'ok') SFX.click();
    if (a === 'put') { if (tanks.filter(t => t.put).length >= MAX_PUT) return tip(`置ける水槽は${MAX_PUT}つまでです。水槽をタップして「しまう」と、置きかえられます`); openSheet('put'); }
    if (a === 'fish') openSheet('fish'); if (a === 'move') beginMove(focus);
    if (a === 'del') { const t = focus; removeTank(t); saveNow(); home(); ui(); }
    if (a === 'ok') endMove(true); if (a === 'no') endMove(false);
    if (a === 'turn') { placing.t.put.r = (placing.t.put.r + 1) % 4; moveTank(placing.t); mark(); }
  };
  $('aqout').onclick = () => { SFX.click(); if (focus) { home(); ui(); } else ctx.leave(); };

  // ---- 横向きの画面 ----
  // iPhone の Safari はページから画面の向きを変えられないので、縦持ちの間は部屋とボタンを丸ごと90度回して描く。
  // 本体が横向きになったら（画面の回転がオンのとき）、回さずにそのまま描く。
  const touch = navigator.maxTouchPoints > 0; let rot = false, vw = innerWidth, vh = innerHeight;
  const at = e => rot ? [e.clientY, innerWidth - e.clientX] : [e.clientX, e.clientY];   // 指の位置を、回した画面の中の位置に直す
  function turn() {
    rot = on && touch && innerWidth < innerHeight; vw = rot ? innerHeight : innerWidth; vh = rot ? innerWidth : innerHeight;
    const c = document.body.classList; c.toggle('aqrot', rot); c.toggle('aqwide', on && vw > vh);
    document.body.style.setProperty('--aw', vw + 'px'); document.body.style.setProperty('--ah', vh + 'px');
  }

  // ---- 見る・歩く ----
  const LIM = .35;
  // 移動スティック：倒した向きへ、見ている方向を基準に歩く
  const stick = { x: 0, y: 0, id: null }, pad = $('aqstick'), R = 38;
  function stickOff() { stick.x = stick.y = 0; stick.id = null; pad.classList.remove('on'); pad.firstElementChild.style.transform = ''; }
  function stickTo(e) {
    const b = pad.getBoundingClientRect(); const sx = (e.clientX - b.left - b.width / 2) / R, sy = (e.clientY - b.top - b.height / 2) / R; let x = rot ? sy : sx, y = rot ? -sx : sy; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; }
    pad.firstElementChild.style.transform = `translate(${x * R}px,${y * R}px)`; const m = Math.min(1, l), k = m < .14 ? 0 : (m - .14) / .86 / (m || 1); stick.x = x * k; stick.y = y * k;
  }
  pad.addEventListener('pointerdown', e => { e.stopPropagation(); if (stick.id !== null) return; stick.id = e.pointerId; try { pad.setPointerCapture(e.pointerId); } catch (_) { } pad.classList.add('on'); stickTo(e); });
  pad.addEventListener('pointermove', e => { e.stopPropagation(); if (e.pointerId === stick.id) stickTo(e); });
  for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) pad.addEventListener(n, e => { e.stopPropagation(); if (e.pointerId === stick.id) stickOff(); });
  function walk(dt) {
    if (placing || sheet || (!stick.x && !stick.y)) return;
    if (focus) { focus = null; to.p.copy(eye.p); to.pitch = clamp(to.pitch, -.2, .1); ui(); }
    const s = Math.sin(eye.yaw), c = Math.cos(eye.yaw), v = 2 * dt; to.p.x += (stick.x * c + stick.y * s) * v; to.p.z += (stick.y * c - stick.x * s) * v; to.p.y = 1.5; inRoom(to.p);
  }
  function inRoom(p) {   // 壁や置いた水槽の中に入らないように
    const solid = [...FURN, ...tanks.filter(t => t.put && t !== focus).map(t => [t.put.x, t.put.z, ...half(t)])];
    for (const [cx, cz, ha, hb] of solid) {
      const a = ha + .3, b = hb + .3, dx = p.x - cx, dz = p.z - cz; if (Math.abs(dx) >= a || Math.abs(dz) >= b) continue;
      const out = [[a - Math.abs(dx), 'x', cx + (Math.sign(dx) || 1) * a, X], [b - Math.abs(dz), 'z', cz + (Math.sign(dz) || 1) * b, Z], [a + Math.abs(dx), 'x', cx - (Math.sign(dx) || 1) * a, X], [b + Math.abs(dz), 'z', cz - (Math.sign(dz) || 1) * b, Z]].filter(o => Math.abs(o[2]) <= o[3] - LIM).sort((m, n) => m[0] - n[0])[0];
      if (out) p[out[1]] = out[2];
    }
    p.x = clamp(p.x, -X + LIM, X - LIM); p.z = clamp(p.z, -Z + LIM, Z - LIM); return p;
  }
  function home() { focus = null; inRoom(to.p.set(0, 1.5, Z - .95)); to.yaw = nearest(0); to.pitch = -.1; }
  const nearest = a => eye.yaw + Math.atan2(Math.sin(a - eye.yaw), Math.cos(a - eye.yaw));
  function look(t) {
    focus = t; const vf = cam.fov * Math.PI / 360, hf = Math.atan(Math.tan(vf) * cam.aspect);
    const dist = clamp(Math.max(t.w / 2 / Math.tan(hf), t.h / 2 / Math.tan(vf)) * 1.12, .7, 3) + (t.put ? t.d / 2 : 0);
    const n = t.nrm.clone(); let best = n, bd = -1;   // 置いた水槽は、いちばん離れて見られる向きから
    for (const s of t.put ? [n, n.clone().negate()] : [n]) { const q = inRoom(t.at.clone().addScaledVector(s, dist)), l = q.distanceTo(t.at); if (l > bd + .05) { bd = l; best = s; } }
    to.p.copy(inRoom(t.at.clone().addScaledVector(best, dist))); to.p.y = clamp(t.at.y + .04, .8, 1.7);
    to.yaw = nearest(Math.atan2(to.p.x - t.at.x, to.p.z - t.at.z)); to.pitch = Math.atan2(t.at.y - to.p.y - .04, dist);
  }
  const ray = new THREE.Raycaster(), ptr = new THREE.Vector2(), plane = new THREE.Plane(V3(0, 1, 0), 0), hitP = V3();
  const cast = e => { const [x, y] = at(e); ptr.set(x / vw * 2 - 1, 1 - y / vh * 2); cam.updateMatrixWorld(true); ray.setFromCamera(ptr, cam); };
  let drag = null;
  function dragTank(e) {
    cast(e); if (!ray.ray.intersectPlane(plane, hitP)) return; const t = placing.t, [a, b] = half(t), g = v => Math.round(v / .05) * .05;
    t.put.x = clamp(g(hitP.x), -X + a + .06, X - a - .06); t.put.z = clamp(g(hitP.z), -Z + b + .06, Z - b - .06); moveTank(t); mark(); to.p.x = t.put.x * .85;   // 部屋のはしまで置けるように、横へついていく
  }
  el.addEventListener('pointerdown', e => { if (e.target !== el || drag) return; const [x, y] = at(e); drag = { x, y, yaw: to.yaw, pitch: to.pitch, m: 0, id: e.pointerId }; el.setPointerCapture(e.pointerId); if (placing) dragTank(e); });
  el.addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.id) return; const [x, y] = at(e), dx = x - drag.x, dy = y - drag.y; drag.m = Math.max(drag.m, Math.hypot(dx, dy));
    if (placing) return dragTank(e); if (drag.m < 8) return;
    to.yaw = drag.yaw + dx * .0042; to.pitch = clamp(drag.pitch + dy * .0032, -.9, .7);
  });
  el.addEventListener('pointercancel', e => { if (drag && e.pointerId === drag.id) drag = null; });
  el.addEventListener('pointerup', e => {
    if (!drag || e.pointerId !== drag.id) return; const tap = drag.m < 8; drag = null; if (!tap || placing) return; cast(e);
    const h = ray.intersectObjects(picks, false)[0];
    if (h) { const t = h.object.userData.t; SFX.click(); if (focus === t) openSheet('fish'); else look(t); ui(); return; }
    if (ray.ray.intersectPlane(plane, hitP) && Math.abs(hitP.x) < X && Math.abs(hitP.z) < Z) { focus = null; to.p.copy(inRoom(hitP.setY(1.5))); to.pitch = -.06; ui(); }
  });

  // ---- 毎コマ ----
  function size() { stickOff(); drag = null; turn(); if (on) renderer.setSize(vw, vh, false); cam.aspect = vw / vh; cam.fov = cam.aspect < 1 ? 68 : 50; cam.updateProjectionMatrix(); if (on && focus) look(focus); }
  const fr = new THREE.Frustum(), fm = new THREE.Matrix4(), sph = new THREE.Sphere(), bias = new THREE.Matrix4().set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1);
  function draw(c) { renderer.autoClear = true; renderer.render(room, c); renderer.autoClear = false; renderer.render(wet, c); renderer.autoClear = true; }
  function frameStep(dt, raw) {
    walk(dt); uT.value += dt; const k = 1 - Math.exp(-dt * 5);
    eye.p.lerp(to.p, k); eye.yaw += (to.yaw - eye.yaw) * k; eye.pitch += (to.pitch - eye.pitch) * k;
    cam.position.copy(eye.p); cam.position.y += Math.sin(uT.value * .9) * .004; cam.rotation.set(eye.pitch, eye.yaw, 0); cam.updateMatrixWorld(true);
    fr.setFromProjectionMatrix(fm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse.copy(cam.matrixWorld).invert()));
    for (const t of tanks) { t.fish.forEach(f => swim(t, f, dt)); sph.center.copy(t.at).addScaledVector(t.nrm, t.put ? 0 : -t.d / 2); sph.radius = Math.hypot(t.w, t.h, t.d) / 2; t.see = fr.intersectsSphere(sph); }
    ctx.tick(dt);
    M.bubble.uniforms.px.value = renderer.domElement.height * .9;
    waterLook.value.x = uT.value; waterLook.value.y = .75; renderer.toneMappingExposure = 1.12;
    if (n++ % 2 === 0) {   // 床の映りこみ（魚は省いて、2コマに1回）
      cam2.fov = cam.fov; cam2.aspect = cam.aspect; cam2.updateProjectionMatrix(); cam2.position.set(cam.position.x, -cam.position.y, cam.position.z); cam2.rotation.set(-eye.pitch, eye.yaw, 0); cam2.updateMatrixWorld(true);
      L.uRM.value.copy(bias).multiply(cam2.projectionMatrix).multiply(fm.copy(cam2.matrixWorld).invert());
      floorM.visible = false; for (const t of tanks) { t.G.visible = true; t.G.userData.small.forEach(o => { o.visible = false; }); t.fish.forEach(f => { f.g.visible = false; }); }
      L.tR.value = null; renderer.setRenderTarget(mir); draw(cam2); renderer.setRenderTarget(null); L.tR.value = mir.texture; floorM.visible = true;
    }
    for (const t of tanks) { t.G.visible = t.see; t.G.userData.small.forEach(o => { o.visible = true; }); t.fish.forEach(f => { f.g.visible = true; }); }
    draw(cam); waterLook.value.y = 0; renderer.toneMappingExposure = ctx.exposure;
    // 重い端末では、細かさを少し下げる
    if (raw < .25 && document.visibilityState === 'visible') { pT += raw; if (++pN && pT > 2) { if (pT / pN > 1 / 38 && pr > .9 && !busyLine) { pr = Math.max(.9, pr - .2); renderer.setPixelRatio(pr); } pT = pN = 0; } }
  }
  let busyLine = true;

  return {
    get on() { return on; }, tanks, eye, to, look, home, ui, cam, room, wet, frame: frameStep, size,
    async open() {
      on = true; busyLine = true; el.classList.add('on'); $('aqveil').classList.remove('off'); closeSheet(); placing = null; size(); home(); Object.assign(eye, { yaw: 0, pitch: -.1 }); eye.p.copy(to.p); eye.p.z += .1;
      ui(); await breathe();
      if (!built) built = build(); await built;
      renderer.setPixelRatio(pr);
      const load = [renderer.compileAsync(room, cam), renderer.compileAsync(wet, cam)]; renderer.setRenderTarget(mir); load.push(renderer.compileAsync(room, cam), renderer.compileAsync(wet, cam)); renderer.setRenderTarget(null);
      await Promise.all(load).catch(e => console.warn('aqua compile', e));
      if (!on) return; this.ok = true; $('aqveil').classList.add('off');
      for (const t of tanks) t.keys.forEach(k => addFish(t, k));
      line = line.then(() => { busyLine = false; pT = pN = 0; });
    },
    close() {
      if (placing) endMove(false); stickOff(); drag = null; closeSheet(); on = this.ok = false; turn(); el.classList.remove('on'); const ks = new Set();
      for (const t of tanks) { t.fish.forEach(f => { ks.add(f.key); offFish(f); }); t.fish.length = 0; }
      return ks;
    },
    restored() { if (M) env(); },
  };
}
