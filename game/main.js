import * as THREE from 'three';
import { scaleLook, waterLook, WATER_POWER } from './scales.js';
import { Water } from 'three/addons/objects/Water.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { fits } from './crown.js';
import { createAqua } from './aqua.js';
import { FISH, RARITY, RANKS, SAVE_V, buildFish, migrateIds, rollFish, thumbURL, updateFish, shrinkFish, dropFish } from './fish.js';
import { initAudio, SFX, setSound, soundOn, duckMusic } from './audio.js';

const $ = id => document.getElementById(id);
const rnd = (a, b) => a + Math.random() * (b - a);
const UNLOCK = 30;
// 確認用: ?force=SR などで最低レア度を指定できる
const FORCE = (/[?&]force=(N|R|SR|UR)/.exec(location.search) || [])[1] || 'N';

// ---------------- save ----------------
const KEY = 'mugen-tsuri-v2';
let save = { c: {}, total: 0, v: SAVE_V };
try { const s = JSON.parse(localStorage.getItem(KEY)); if (s && s.c) save = s; } catch (e) { }
const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) { } };
// 魚の番号が変わったら、前の番号の記録を読み替える（fish.js の migrateIds）
if (save.v !== SAVE_V) { save.c = migrateIds(save.c, save.v); if (save.k) save.k = migrateIds(save.k, save.v); save.v = SAVE_V; persist(); }
// 図鑑と王冠の一時的な全開放。見た目だけで、釣った記録（save）は変えない。true にすると全部開く
const DEX_ALL = true;
const hasFish = f => DEX_ALL || !!save.c[f.id], hasCrown = f => DEX_ALL || !!save.k?.[f.id];
const found = () => FISH.filter(f => save.c[f.id]).length; // 図鑑に出ている魚だけ数える

// ---------------- renderer / scene ----------------
const renderer = new THREE.WebGLRenderer({ canvas: $('c'), antialias: true, powerPreference: 'high-performance' });
// 解像度は控えめに。重い端末では自動でさらに下げる
const PR_MAX = Math.min(devicePixelRatio, 1.4);
let prK = PR_MAX;
renderer.setPixelRatio(prK);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
const EXPOSURE = 1.28; renderer.toneMappingExposure = EXPOSURE;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.shadowMap.autoUpdate = false;
const scene = new THREE.Scene();
const FOGC = 0xcfe0e2;
scene.fog = new THREE.FogExp2(FOGC, .0062);
const camera = new THREE.PerspectiveCamera(62, 1, .08, 3200);
// プレイヤー（rig）の子にカメラ。rig を動かすと釣り場を移動できる
const rig = new THREE.Group(); scene.add(rig); rig.add(camera);
const EYE = 1.6;
camera.layers.enable(1);
camera.position.set(0, EYE, .4);
camera.rotation.order = 'YXZ';

const sun = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - 47), THREE.MathUtils.degToRad(-128));
// 幻想的な青空（グラデーションのドーム）
const skyU = { top: { value: new THREE.Color(0x5f9fd8) }, mid: { value: new THREE.Color(0xa6cfe6) }, hor: { value: new THREE.Color(0xeef2dc) }, tint: { value: new THREE.Color(0x000000) }, tk: { value: 0 } };
const skyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false, uniforms: skyU,
  vertexShader: 'varying vec3 vP;void main(){vP=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_Position.z=gl_Position.w;}',
  fragmentShader: `uniform vec3 top,mid,hor,tint;uniform float tk;varying vec3 vP;
  void main(){float h=max(vP.y,0.);vec3 c=mix(hor,mid,smoothstep(0.,.22,h));c=mix(c,top,smoothstep(.22,.85,h));
  c=mix(c,tint*(.25+.5*h),tk);gl_FragColor=vec4(c,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  }`,
});
const sky = new THREE.Mesh(new THREE.SphereGeometry(2800, 32, 16), skyMat);
function skyEnv() { const es = new THREE.Scene(); es.add(sky.clone()); scene.environment = new THREE.PMREMGenerator(renderer).fromScene(es).texture; }
skyEnv();
scene.add(sky);

scene.add(new THREE.HemisphereLight(0xeaf6ff, 0x7c9a58, 2.1));
const sunL = new THREE.DirectionalLight(0xfff0d0, 3.1); scene.add(sunL); scene.add(sunL.target);
// 木の影（景色は動かないので、立ち位置が変わったときだけ影を描き直す）
sunL.castShadow = true; sunL.shadow.mapSize.set(1536, 1536);
{ const c = sunL.shadow.camera; c.left = c.bottom = -46; c.right = c.top = 46; c.near = 1; c.far = 300; }
sunL.shadow.bias = -.0005; sunL.shadow.normalBias = .05;
function aimSun() {
  sunL.target.position.copy(rig.position); sunL.position.copy(rig.position).addScaledVector(sun, 140);
  sunL.target.updateMatrixWorld(); renderer.shadowMap.needsUpdate = true;
}

// procedural tileable water normals
function waterNormals() {
  const N = 256, c = document.createElement('canvas'); c.width = c.height = N;
  const ctx = c.getContext('2d'), img = ctx.createImageData(N, N), d = img.data;
  const waves = [];
  for (let i = 0; i < 28; i++) {
    const kx = Math.round(rnd(-9, 9)), ky = Math.round(rnd(-9, 9)) || 1;
    waves.push([kx, ky, rnd(0, 6.28), 1 / Math.hypot(kx, ky) ** 1.1]);
  }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let dx = 0, dy = 0;
    for (const [kx, ky, ph, a] of waves) {
      const s = Math.cos(6.2832 * (kx * x + ky * y) / N + ph) * a;
      dx += s * kx; dy += s * ky;
    }
    const nx = -dx * .09, ny = -dy * .09, l = Math.hypot(nx, ny, 1), p = (y * N + x) * 4;
    d[p] = (nx / l * .5 + .5) * 255; d[p + 1] = (ny / l * .5 + .5) * 255; d[p + 2] = (1 / l * .5 + .5) * 255; d[p + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
const water = new Water(new THREE.PlaneGeometry(6000, 6000), {
  textureWidth: 512, textureHeight: 512, waterNormals: waterNormals(), sunDirection: sun.clone(),
  sunColor: 0xfff2d6, waterColor: 0x2696a6, distortionScale: .45, fog: true, alpha: 1,
});
water.rotation.x = -Math.PI / 2;
// 透き通った青緑の湖に見えるよう、反射を弱めて水の色を出す
water.material.fragmentShader = water.material.fragmentShader
  .replace('vec3 scatter = max( 0.0, dot( surfaceNormal, eyeDirection ) ) * waterColor;', 'vec3 scatter = ( 0.4 + 0.3 * max( 0.0, dot( surfaceNormal, eyeDirection ) ) ) * waterColor;')
  .replace('float rf0 = 0.3;', 'float rf0 = 0.04;')
  .replace('float reflectance = rf0 + ( 1.0 - rf0 ) * pow( ( 1.0 - theta ), 5.0 );', 'float reflectance = rf0 + ( 1.0 - rf0 ) * pow( ( 1.0 - theta ), 5.0 );')
  // 透き通った水：正面は湖底が見え、斜めになるほど森が映る
  .replace('gl_FragColor = vec4( outgoingLight, alpha );', 'gl_FragColor = vec4( outgoingLight, clamp( alpha * ( 0.32 + reflectance * 1.3 ) + length( specularLight ) * 0.3, 0.0, 1.0 ) );');
water.material.transparent = true;
water.material.uniforms.size.value = 2.6;
scene.add(water);
// 水面に映る景色は2コマに1回だけ描き直す（ゆれているので見分けがつかない）
{ const draw = water.onBeforeRender; let n = 0; water.onBeforeRender = function (...a) { if (n++ % 2 === 0) draw.apply(this, a); }; }

// clouds
function cloudTex() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 256;
  const x = c.getContext('2d');
  for (let i = 0; i < 70; i++) {
    const px = rnd(70, 442), py = rnd(90, 180) - Math.sin((px - 70) / 372 * Math.PI) * 50, r = rnd(25, 70);
    const g = x.createRadialGradient(px, py, 0, px, py, r);
    const sh = py > 150 ? 220 : 255;
    g.addColorStop(0, `rgba(${sh},${sh},${sh},.55)`); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.beginPath(); x.arc(px, py, r, 0, 7); x.fill();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const clouds = [];
{
  const texs = [cloudTex(), cloudTex(), cloudTex()];
  for (let i = 0; i < 30; i++) {
    const m = new THREE.SpriteMaterial({ map: texs[i % 3], transparent: true, opacity: rnd(.7, .95), fog: false, depthWrite: false, color: new THREE.Color(1.5, 1.5, 1.55).multiplyScalar(rnd(.9, 1.05)) });
    const s = new THREE.Sprite(m);
    const a = rnd(-Math.PI * .9, Math.PI * .9), r = rnd(1500, 2700);
    s.position.set(Math.sin(a) * r, rnd(350, 900), -Math.cos(a) * r);
    const w = rnd(600, 1400); s.scale.set(w, w * .4, 1);
    scene.add(s); clouds.push(s);
  }
}

// seagulls
const gulls = [];
{
  const wm = new THREE.MeshStandardMaterial({ color: 0xdfe6f0, roughness: .8, side: THREE.DoubleSide });
  const tipM = new THREE.MeshStandardMaterial({ color: 0x3a3e44, roughness: .8, side: THREE.DoubleSide });
  for (let i = 0; i < 0; i++) {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.SphereGeometry(.12, 8, 6), wm); body.scale.set(1, .8, 2.6); g.add(body);
    const wings = [];
    for (const s of [-1, 1]) {
      const piv = new THREE.Group(); g.add(piv);
      const shp = new THREE.Shape([new THREE.Vector2(0, .1), new THREE.Vector2(s * .55, .15), new THREE.Vector2(s * .95, -.05), new THREE.Vector2(s * .5, -.08), new THREE.Vector2(0, -.12)]);
      const w = new THREE.Mesh(new THREE.ShapeGeometry(shp), wm); w.rotation.x = -Math.PI / 2; piv.add(w);
      const tp = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape([new THREE.Vector2(s * .7, .12), new THREE.Vector2(s * .95, -.05), new THREE.Vector2(s * .72, -.06)])), tipM);
      tp.rotation.x = -Math.PI / 2; tp.position.y = .002; piv.add(tp);
      wings.push(piv);
    }
    g.scale.setScalar(1.2);
    scene.add(g);
    gulls.push({ g, wings, r: rnd(30, 80), h: rnd(18, 45), sp: rnd(.08, .16) * (Math.random() < .5 ? -1 : 1), ph: rnd(0, 6.28), cx: rnd(-50, 50), cz: rnd(-110, -50), f: rnd(5, 7) });
  }
}

// ---------------- materials helpers ----------------
function woodTex() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 128;
  const x = c.getContext('2d');
  x.fillStyle = '#8a7560'; x.fillRect(0, 0, 512, 128);
  for (let i = 0; i < 260; i++) {
    const y = rnd(0, 128), l = rnd(.15, .5);
    x.strokeStyle = `rgba(${Math.random() < .5 ? '40,28,18' : '190,175,155'},${l * .35})`;
    x.lineWidth = rnd(.5, 2.2); x.beginPath(); x.moveTo(0, y);
    for (let px = 0; px <= 512; px += 32) x.lineTo(px, y + Math.sin(px * .02 + i) * rnd(.5, 3));
    x.stroke();
  }
  for (let i = 0; i < 4; i++) { const kx = rnd(20, 490), ky = rnd(20, 108); x.fillStyle = 'rgba(40,25,15,.5)'; x.beginPath(); x.ellipse(kx, ky, rnd(4, 9), rnd(2, 4), 0, 0, 7); x.fill(); }
  const g = x.createLinearGradient(0, 0, 0, 128); g.addColorStop(0, 'rgba(160,160,150,.25)'); g.addColorStop(.5, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(160,160,150,.25)');
  x.fillStyle = g; x.fillRect(0, 0, 512, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t;
}
const WOOD = woodTex();
function boxUV(geo) {
  const p = geo.attributes.position, n = geo.attributes.normal, uv = [];
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    if (ay >= ax && ay >= az) uv.push(p.getX(i) * .35, p.getZ(i) * 1.6);
    else if (ax >= az) uv.push(p.getZ(i) * .35, p.getY(i) * 1.6);
    else uv.push(p.getX(i) * .35, p.getY(i) * 1.6);
  }
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
}

// 滝の流れる水（縦すじのテクスチャをスクロール）
function fallTex() {
  const c = document.createElement('canvas'); c.width = 128; c.height = 512; const x = c.getContext('2d');
  x.fillStyle = 'rgba(200,232,255,.55)'; x.fillRect(0, 0, 128, 512);
  for (let i = 0; i < 260; i++) {
    const px = rnd(0, 128), py = rnd(-100, 512), l = rnd(40, 200), w = rnd(1, 4);
    const g = x.createLinearGradient(0, py, 0, py + l); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(.5, `rgba(255,255,255,${rnd(.4, .95)})`); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(px, py, w, l); x.fillRect(px, py + 512, w, l); x.fillRect(px, py - 512, w, l);
  }
  x.globalCompositeOperation = 'destination-in'; const e = x.createLinearGradient(0, 0, 128, 0);
  e.addColorStop(0, 'rgba(0,0,0,0)'); e.addColorStop(.2, 'rgba(0,0,0,1)'); e.addColorStop(.8, 'rgba(0,0,0,1)'); e.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = e; x.fillRect(0, 0, 128, 512);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
const FALL = new THREE.MeshBasicMaterial({ map: fallTex(), transparent: true, opacity: .95, depthWrite: false, side: THREE.DoubleSide, color: 0xf2fbff });
// 湖の上をただよう光の粒
const MN = 220, mPos = new Float32Array(MN * 3), mCol = new Float32Array(MN * 3), mSeed = [];
for (let i = 0; i < MN; i++) {
  mPos[i * 3] = rnd(-34, 34); mPos[i * 3 + 1] = rnd(.3, 7); mPos[i * 3 + 2] = rnd(-44, 10);
  const c = new THREE.Color().setHSL(Math.random() < .75 ? rnd(.11, .17) : rnd(.22, .3), .75, .8); mCol.set([c.r, c.g, c.b], i * 3); mSeed.push(rnd(0, 6.28));
}
const mGeo = new THREE.BufferGeometry(); mGeo.setAttribute('position', new THREE.BufferAttribute(mPos, 3)); mGeo.setAttribute('color', new THREE.BufferAttribute(mCol, 3));
const motes = new THREE.Points(mGeo, new THREE.PointsMaterial({ size: .09, map: radialTex0(), vertexColors: true, transparent: true, opacity: .35, depthWrite: false, blending: THREE.AdditiveBlending }));
scene.add(motes);
// 木漏れ日：太陽の方向にのびる、やわらかい光の柱
const beamMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false, uniforms: { t: { value: 0 } },
  vertexShader: 'varying vec2 vUv;varying float vF;void main(){vUv=uv;vec3 n=normalize(normalMatrix*normal);vec4 mv=modelViewMatrix*vec4(position,1.);vF=abs(dot(n,normalize(-mv.xyz)));gl_Position=projectionMatrix*mv;}',
  fragmentShader: 'uniform float t;varying vec2 vUv;varying float vF;void main(){float s=pow(vF,3.)*smoothstep(0.,.12,vUv.y)*smoothstep(1.,.45,vUv.y);s*=.7+.3*sin(t*.5+vUv.y*9.);gl_FragColor=vec4(vec3(1.,.94,.74)*s*.15,1.);}',
});
for (let i = 0; i < 8; i++) {
  const r = rnd(.9, 2.2), L = 80;
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 1.5, L, 18, 1, true), beamMat);
  m.position.set(rnd(-30, 30), 0, rnd(-42, 6)).addScaledVector(sun, L / 2 - 6);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), sun);
  m.layers.set(1); scene.add(m);   // 水面の映り込みには入れない
}
// 風でゆれる草木（頂点シェーダーに少しだけゆれを足す）
const windU = { value: 0 };
function addWind(m, amp, leafy = false) {
  m.onBeforeCompile = sh => {
    sh.uniforms.uTime = windU;
    if (leafy) {
      sh.vertexShader = 'varying vec3 vWP;\n' + sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
        #ifdef USE_INSTANCING
          vWP = (modelMatrix * instanceMatrix * vec4(transformed, 1.)).xyz;
        #else
          vWP = (modelMatrix * vec4(transformed, 1.)).xyz;
        #endif`);
      sh.fragmentShader = 'varying vec3 vWP;\nfloat h3(vec3 p){p=fract(p*.3183+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}\nfloat n3(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z);}\n'
        + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
        float lf = n3(vWP * 4.5) * .6 + n3(vWP * 11.) * .4;
        diffuseColor.rgb *= .72 + .55 * lf;`);
    }
    sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vec3 ip = instanceMatrix[3].xyz;
      #else
        vec3 ip = vec3(0.);
      #endif
      float hh = max(position.y, 0.); hh *= hh;
      transformed.x += sin(uTime * 1.3 + ip.x * .31 + ip.z * .23) * ${amp} * hh;
      transformed.z += cos(uTime * 1.05 + ip.x * .17) * ${amp * .6} * hh;`);
  };
  m.customProgramCacheKey = () => 'wind' + amp + leafy;
}
function radialTex0() {
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.3, 'rgba(255,255,255,.5)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

// ---------------- 写真の質感（Poly Haven, CC0）----------------
// 地面・岩・木の皮・桟橋の板は、写真のテクスチャを世界座標で3方向から貼る（UV なしでも継ぎ目なく貼れる）
// 写真は必ず読めるまで何度でも取り直す（読めないまま始めると、葉が消えて地面や木が黒くなるため）
const photos = [], sleepMs = ms => new Promise(r => setTimeout(r, ms));
async function fillPhoto(t) {
  for (let k = 0; ; k++) {
    try {
      if (!t.userData.url) {
        const r = await fetch('assets/tex/' + t.userData.file + '.webp', k ? { cache: 'reload' } : undefined);
        if (!r.ok) throw new Error('tex ' + r.status);
        t.userData.url = URL.createObjectURL(await r.blob());
      }
      const img = new Image(); img.src = t.userData.url; await img.decode();
      t.image = img; t.needsUpdate = true; renderer.shadowMap.needsUpdate = true;
      return;
    } catch (e) { if (k > 1) t.userData.url = null; await sleepMs(Math.min(5000, 300 * (k + 1))); }
  }
}
function photo(file) { const t = new THREE.Texture(); t.userData.file = file; t.ready = fillPhoto(t); photos.push(t); return t; }
const TEX = {};
function tex(k, srgb) {
  const key = k + (srgb ? 's' : '');
  if (TEX[key]) return TEX[key];
  const t = photo(k);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return TEX[key] = t;
}
const LEAVES = (() => { const t = photo('leaves'); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; })();
// layers: [[名前, 1m あたりの繰り返し], ...]（最大3枚）。mode: 0=1枚, 1=地形（草・土・崖を色と傾きで選ぶ）
function photoMat(m, layers, mode, shade, wind = 0) {
  const U = { uShade: { value: shade } };
  layers.forEach(([k, sc], i) => { U['tD' + i] = { value: tex(k + '_d', true) }; U['tN' + i] = { value: tex(k + '_n', false) }; U['tS' + i] = { value: sc }; });
  m.vertexColors = true; m.roughness = 1; m.metalness = 0; m.map = null; m.flatShading = false;
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U);
    if (wind) sh.uniforms.uTime = windU;
    sh.vertexShader = 'varying vec3 vTP;varying vec3 vTN;\n' + (wind ? 'uniform float uTime;\n' : '') + sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
      #ifdef USE_INSTANCING
        mat4 tM = modelMatrix * instanceMatrix;
      #else
        mat4 tM = modelMatrix;
      #endif
      vTP = (tM * vec4(transformed, 1.)).xyz; vTN = normalize(mat3(tM) * objectNormal);`);
    let decl = 'varying vec3 vTP;varying vec3 vTN;uniform float uShade;\n';
    layers.forEach((_, i) => { decl += `uniform sampler2D tD${i};uniform sampler2D tN${i};uniform float tS${i};\n`; });
    decl += `vec4 triC(sampler2D t,vec3 p,vec3 w){return texture2D(t,p.zy)*w.x+texture2D(t,p.xz)*w.y+texture2D(t,p.xy)*w.z;}
      vec3 triN(sampler2D t,vec3 p,vec3 n,vec3 w){
        vec3 a=texture2D(t,p.zy).xyz*2.-1.,b=texture2D(t,p.xz).xyz*2.-1.,c=texture2D(t,p.xy).xyz*2.-1.;
        a=vec3(a.xy+n.zy,abs(a.z)*n.x);b=vec3(b.xy+n.xz,abs(b.z)*n.y);c=vec3(c.xy+n.xy,abs(c.z)*n.z);
        return normalize(a.zyx*w.x+b.xzy*w.y+c.xyz*w.z);}
      float lum3(vec3 c){return dot(c,vec3(.2126,.7152,.0722));}\n`;
    let body;
    if (mode === 1) body = `
      vec3 vc = diffuseColor.rgb; float gsum = vc.r + vc.g + vc.b + 1e-4;
      float slope = 1. - abs(vTN.y);
      float wC = smoothstep(.24, .46, slope);
      float wG = smoothstep(.355, .40, vc.g / gsum) * (1. - wC);
      float wD = max(0., 1. - wC - wG);
      vec3 pw = pow(abs(vTN), vec3(4.)); pw /= pw.x + pw.y + pw.z;
      vec3 c0 = triC(tD0, vTP * tS0, pw).rgb, c1 = triC(tD1, vTP * tS1, pw).rgb, c2 = triC(tD2, vTP * tS2, pw).rgb;
      vec3 tc = c0 * vec3(.92, 1.25, .72) * wG + c1 * wD + c2 * wC * vec3(.95, 1.1, .9);
      diffuseColor.rgb = tc * clamp(lum3(vc) * uShade, .35, 1.35);
      diffuseColor.rgb *= mix(vec3(.5, .86, .95), vec3(1.), smoothstep(-2.5, .05, vTP.y));   // 水の中の湖底は透き通った青緑に
      vec3 tnW = normalize(triN(tN0, vTP * tS0, vTN, pw) * wG + triN(tN1, vTP * tS1, vTN, pw) * wD + triN(tN2, vTP * tS2, vTN, pw) * wC);`;
    else body = `
      vec3 vc = diffuseColor.rgb;
      vec3 pw = pow(abs(vTN), vec3(4.)); pw /= pw.x + pw.y + pw.z;
      diffuseColor.rgb = triC(tD0, vTP * tS0, pw).rgb * clamp(vc * uShade, .3, 1.5);
      vec3 tnW = triN(tN0, vTP * tS0, vTN, pw);`;
    sh.fragmentShader = decl + sh.fragmentShader
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + body)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n normal = normalize((viewMatrix * vec4(tnW, 0.)).xyz) * (gl_FrontFacing ? 1. : -1.);');
    if (wind) sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vec3 ip = instanceMatrix[3].xyz;
      #else
        vec3 ip = vec3(0.);
      #endif
      float hh = max(position.y, 0.); hh *= hh;
      transformed.x += sin(uTime * 1.3 + ip.x * .31 + ip.z * .23) * ${wind} * hh;
      transformed.z += cos(uTime * 1.05 + ip.x * .17) * ${wind * .6} * hh;`);
  };
  m.customProgramCacheKey = () => 'photo' + layers.map(l => l[0]).join() + mode + wind;
  m.needsUpdate = true;
  return m;
}

// ---------------- 釣り竿（本物のカーボン竿：魚が掛かるとしなる）----------------
let rodBendT = 0, rodBendC = 0;
const rodJoints = [];
function corkTex() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64; const x = c.getContext('2d');
  x.fillStyle = '#b48a5c'; x.fillRect(0, 0, 256, 64);
  for (let i = 0; i < 900; i++) { const l = rnd(0, 1); x.fillStyle = `rgba(${l < .5 ? '90,60,35' : '215,180,135'},${rnd(.2, .6)})`; x.beginPath(); x.ellipse(rnd(0, 256), rnd(0, 64), rnd(.6, 2.6), rnd(.5, 1.8), rnd(0, 3), 0, 7); x.fill(); }
  for (let i = 0; i < 9; i++) { x.fillStyle = 'rgba(80,55,30,.35)'; x.fillRect(i * 28 + rnd(0, 6), 0, 1.5, 64); }   // コルクのリングの継ぎ目
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
function buildRod(rod) {
  // Blender の竿（まっすぐな棒）のうち、ブランクとガイドは作り直す。グリップとリールは質感だけ本物らしく
  rod.traverse(o => {
    if (!o.isMesh) return;
    if (/^(RodBlank|Guide)/.test(o.name)) { o.visible = false; return; }
    const n = o.material.name;
    if (n === 'Cork') { o.material = new THREE.MeshStandardMaterial({ map: corkTex(), roughness: .95 }); }
    else if (n === 'Reel') o.material = new THREE.MeshStandardMaterial({ color: 0xc9ccd2, metalness: 1, roughness: .22 });
    else if (n === 'Iron') o.material = new THREE.MeshPhysicalMaterial({ color: 0x23262c, metalness: .6, roughness: .35, clearcoat: 1, clearcoatRoughness: .15 });
    else if (n === 'Gold') o.material = new THREE.MeshStandardMaterial({ color: 0xc8963c, metalness: 1, roughness: .3 });
    else if (n === 'RodBlank') o.material = new THREE.MeshPhysicalMaterial({ color: 0x15171c, metalness: .2, roughness: .3, clearcoat: 1, clearcoatRoughness: .08 });
  });
  const L = 2.3, N = 12, sl = L / N, r0 = .012, r1 = .0022;
  const blankM = new THREE.MeshPhysicalMaterial({ color: 0x14161b, metalness: .25, roughness: .28, clearcoat: 1, clearcoatRoughness: .06 });
  const chrome = new THREE.MeshStandardMaterial({ color: 0xdfe3ea, metalness: 1, roughness: .14 });
  const ringM = new THREE.MeshStandardMaterial({ color: 0x3a3d44, metalness: .9, roughness: .2 });   // SiC リング
  const wrapM = new THREE.MeshPhysicalMaterial({ color: 0x5a0e14, roughness: .3, clearcoat: 1, clearcoatRoughness: .05 });
  const GUIDES = [.2, .36, .5, .62, .72, .81, .89, .955];
  let parent = new THREE.Group(); parent.position.set(0, 0, -.15); rod.add(parent);
  for (let i = 0; i < N; i++) {
    const j = new THREE.Group(); j.position.z = i ? -sl : 0; parent.add(j); rodJoints.push(j);
    const a = i / N, b = (i + 1) / N, ra = r0 + (r1 - r0) * a, rb = r0 + (r1 - r0) * b;
    const m = new THREE.Mesh(new THREE.CylinderGeometry(rb, ra, sl + .002, 12), blankM); m.rotation.x = -Math.PI / 2; m.position.z = -sl / 2; j.add(m);
    for (const t of GUIDES) if (t >= a && t < b) {
      const z = -(t - a) * L, rr = .026 * (1 - t) + .0055, rt = ra + (rb - ra) * ((t - a) / (b - a));
      const ring = new THREE.Mesh(new THREE.TorusGeometry(rr, rr * .22, 8, 20), ringM); ring.position.set(0, -rt - .006 - rr, z); j.add(ring);
      const frame = new THREE.Mesh(new THREE.TorusGeometry(rr * 1.22, .0011, 5, 20), chrome); frame.position.copy(ring.position); j.add(frame);
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(.0011, .0014, .006 + rr * .6, 5), chrome); leg.position.set(0, -rt - .003 - rr * .3, z); j.add(leg);
      const wrap = new THREE.Mesh(new THREE.CylinderGeometry(rt * 1.18, rt * 1.18, .018, 10), wrapM); wrap.rotation.x = -Math.PI / 2; wrap.position.z = z; j.add(wrap);
    }
    parent = j;
  }
  const tipTop = new THREE.Mesh(new THREE.TorusGeometry(.004, .0012, 6, 12), chrome); tipTop.position.set(0, -.002, -sl); parent.add(tipTop);
  parent.add(rodTip); rodTip.position.set(0, 0, -sl);
}
function bendRod(dt) {
  rodBendC += (rodBendT - rodBendC) * Math.min(1, dt * 8);
  for (let i = 0; i < rodJoints.length; i++) { const k = i / rodJoints.length; rodJoints[i].rotation.x = -rodBendC * (.015 + .2 * k * k); }
}

// ---------------- load Blender scene ----------------
const rodPivot = new THREE.Group();
camera.add(rodPivot);
rodPivot.position.set(.36, -.6, -.42);
const ROD = { x: .62, y: .16, z: -.12 };
rodPivot.rotation.set(ROD.x, ROD.y, ROD.z);
let crystBoost = 0;
let rodTip = null, lamp = null, lampGlow = null, lampLight = null;
const falls = [], crystGlows = [], floaters = [], fallMists = [];
let crystalMat = null;
// ---------------- 釣りスポット（湖のまわりを歩いて移動） ----------------
const SPOTS = [], SPOT_NAMES = ['桟橋の先', '西の岩場', '東の草地', '北の大樹の下'], groundMeshes = [];
let spotI = 0, bobY = 0;
const SP = () => SPOTS[spotI];
const spotYaw = s => Math.atan2(-(s.look.x - s.pos.x), -(s.look.z - s.pos.z));
const W = (x, z) => rig.localToWorld(new THREE.Vector3(x, 0, z)).setY(0);   // 立ち位置から見た前後左右 → 水面上の点
function setSpot(i) {
  spotI = i; const s = SPOTS[i];
  rig.position.copy(s.pos); rig.rotation.set(0, spotYaw(s), 0); rig.updateMatrixWorld(true);
  aimSun(); $('mv').textContent = '📍 ' + SPOT_NAMES[i];
}
// 湖のまわりの小道（Blender で作った湖の形と同じ式）
const wob = a => 1 + .07 * Math.sin(3 * a + .5) + .05 * Math.sin(5 * a + 2) + .03 * Math.sin(9 * a);
const ringAng = p => Math.atan2((-p.z - 17) / 23, p.x / 27);
const ringPt = a => { const k = 1.16 * wob(a); return new THREE.Vector3(27 * k * Math.cos(a), 0, -(17 + 23 * k * Math.sin(a))); };
const PIER_IN = new THREE.Vector3(0, 0, 10.2);
const ray = new THREE.Raycaster();
function groundY(p) {
  ray.set(new THREE.Vector3(p.x, 60, p.z), new THREE.Vector3(0, -1, 0));
  const h = ray.intersectObjects(groundMeshes, true)[0]; return h ? Math.max(h.point.y, 0) : 0;
}
let walking = false;
async function walkTo(j) {
  if (busy || walking || !SPOTS[j]) return;
  walking = busy = true; showCtl(false); clearMsg(); SFX.click();
  const A = SPOTS[spotI], B = SPOTS[j];
  const pts = [A.pos.clone()];
  if (spotI === 0) pts.push(PIER_IN.clone());
  const a0 = ringAng(spotI === 0 ? PIER_IN : A.pos), a1 = ringAng(j === 0 ? PIER_IN : B.pos);
  let d = a1 - a0; d = Math.atan2(Math.sin(d), Math.cos(d));
  const n = Math.max(2, Math.ceil(Math.abs(d) / .07));
  for (let k = 0; k <= n; k++) pts.push(ringPt(a0 + d * k / n));
  if (j === 0) pts.push(PIER_IN.clone());
  pts.push(B.pos.clone());
  for (let k = 1; k < pts.length - 1; k++) pts[k].y = groundY(pts[k]);
  const acc = [0]; for (let k = 1; k < pts.length; k++) acc.push(acc[k - 1] + pts[k].distanceTo(pts[k - 1]));
  const len = acc[acc.length - 1], dur = THREE.MathUtils.clamp(len / 10, 2.2, 7);
  const y0 = rig.rotation.y, yB = spotYaw(B);
  yaw = Math.atan2(Math.sin(yaw), Math.cos(yaw)); yawT = 0; pitchT = -.08;
  const pos = new THREE.Vector3(); let ry = y0, lastSh = 0;
  msg(SPOT_NAMES[j] + 'へ移動中…', '#fff', true, 0);
  await tween(dur, (k, raw) => {
    const dist = eio(k) * len; let i = 1; while (i < acc.length - 1 && acc[i] < dist) i++;
    const t = (dist - acc[i - 1]) / Math.max(1e-4, acc[i] - acc[i - 1]);
    pos.lerpVectors(pts[i - 1], pts[i], t); rig.position.copy(pos);
    const dir = pts[i].clone().sub(pts[i - 1]);
    let want = dir.lengthSq() > 1e-4 ? Math.atan2(-dir.x, -dir.z) : ry;
    const endK = THREE.MathUtils.smoothstep(k, .82, 1);
    let dw = want - ry; dw = Math.atan2(Math.sin(dw), Math.cos(dw)); ry += dw * .12;
    let de = yB - ry; de = Math.atan2(Math.sin(de), Math.cos(de));
    rig.rotation.y = ry + de * endK;
    bobY = Math.sin(dist * 2.4) * .045 * (1 - endK);
    if (raw * dur - lastSh > .5) { lastSh = raw * dur; aimSun(); }
  });
  bobY = 0; clearMsg(); setSpot(j);
  walking = busy = false; showCtl(true);
}
async function faceFront() {
  yaw = Math.atan2(Math.sin(yaw), Math.cos(yaw)); yawT = 0; pitchT = -.13;
  if (Math.abs(yaw) > .08) await tween(.45, () => { });
}
const loaded = new Promise((res, rej) => {
  const onLoad = g => {
    const root = g.scene;
    root.traverse(o => {
      if (!o.isMesh) return;
      const n = o.material.name;
      if (n.startsWith('Wood')) {
        // 桟橋の板：写真の古い板。1枚ずつ少し色を変える
        const m = o.material.clone();
        photoMat(m, [['plank', .55]], 0, n === 'WoodDark' ? .62 : 1.05);
        m.color.setRGB(1, rnd(.78, .86), rnd(.6, .7)).multiplyScalar(rnd(.85, 1));
        o.material = m;
      }
      const ga = o.geometry.attributes; if (ga.color_1) o.geometry.setAttribute('color', ga.color_1);
      if (n === 'Terrain' && !o.material.userData.done) { o.material.userData.done = true; photoMat(o.material, [['grass', .32], ['ground', .3], ['rock', .2]], 1, 2.6); }
      if (n === 'Rock' && !o.material.userData.done) { o.material.userData.done = true; photoMat(o.material, [['rock', .35]], 0, 1.7); }
      if (n === 'Bark' && !o.material.userData.done) { o.material.userData.done = true; photoMat(o.material, [['bark', .55]], 0, .72); }
      if (n === 'Leaf' && !o.material.userData.done) {
        const m = o.material; m.userData.done = true;
        m.map = LEAVES; m.vertexColors = true; m.alphaTest = .5; m.side = THREE.DoubleSide; m.roughness = .75; m.metalness = 0;
        m.color.setRGB(1.12, 1.4, .95); addWind(m, .00035);   // 葉は明るい若葉色に m.needsUpdate = true;
        o.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: LEAVES, alphaTest: .5 });
      }
      if (['Veg', 'VegDS'].includes(n) && !o.material.userData.done) {
        const m = o.material; m.userData.done = true;
        m.vertexColors = true; m.roughness = 1; m.metalness = 0; m.flatShading = false;
        if (n === 'VegDS') { m.side = THREE.DoubleSide; addWind(m, .09); }
        if (n === 'Veg') addWind(m, .00035, true);
        m.needsUpdate = true;
      }
      o.receiveShadow = true; o.castShadow = !['Terrain', 'VegDS', 'Waterfall'].includes(n);
      if (/^(Grass|Ferns|Flowers|Lilies|Reeds|Bushes|Rocks|TreesFar|Crystals)/.test(o.name)) o.layers.set(1);   // 水面には岸の大木・地形・桟橋・滝だけ映す（軽くするため）
      if (n === 'LampGlass') { o.material.emissive = new THREE.Color(0xffb85a); o.material.emissiveIntensity = 3; lamp = o.material; }
      if (n === 'Crystal') {
        o.material = crystalMat = new THREE.MeshStandardMaterial({ color: 0x5f7dff, emissive: 0x4a2fd8, emissiveIntensity: .8, roughness: .1, metalness: .3, transparent: true, opacity: .88, flatShading: true });
        o.visible = false;   // 本物らしい森にするため、光るクリスタルは出さない
      }
      if (n === 'Waterfall') { o.material = FALL; o.renderOrder = 2; falls.push(o); }
    });
    root.updateMatrixWorld(true);
    const wp = o => o.getWorldPosition(new THREE.Vector3());
    root.traverse(o => {
      if (o.name.startsWith('CGlow')) {
        const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, color: 0x9d86ff, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: .6 }));
        const k = (o.userData && o.userData.s) || 1; s.position.copy(wp(o)); s.scale.setScalar(5 * k); s.userData.base = 5 * k; s.visible = false; scene.add(s); crystGlows.push(s);
      }
      if (/^Spot\d$/.test(o.name)) { const i = +o.name[4]; SPOTS[i] = Object.assign(SPOTS[i] || {}, { pos: wp(o), dmax: o.userData.dmax || 30 }); }
      if (/^Look\d$/.test(o.name)) { const i = +o.name[4]; SPOTS[i] = Object.assign(SPOTS[i] || {}, { look: wp(o) }); }
      if (o.name.startsWith('FallBase') && !o.name.endsWith('2')) {
        const big = o.name.endsWith('0');
        for (let i = 0; i < 3; i++) {
          const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, color: 0xeef8ff, transparent: true, depthWrite: false, opacity: .55 }));
          s.position.copy(wp(o)).add(new THREE.Vector3(rnd(-1.5, 1.5), rnd(0, 1.2), rnd(-1, 1))); s.scale.setScalar(big ? rnd(5, 8) : rnd(2.5, 4)); s.userData.ph = rnd(0, 6); scene.add(s); fallMists.push(s);
        }
      }
      if (o.name.startsWith('Floater')) floaters.push({ o, y: o.position.y, ph: rnd(0, 6) });
      if (o.name === 'LampPos') {
        const p = wp(o);
        const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, color: 0xffb35a, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: .8 }));
        s.position.copy(p); s.scale.setScalar(1.6); scene.add(s); lampGlow = s;
        const pl = new THREE.PointLight(0xffa850, 6, 9, 1.6); pl.position.copy(p); scene.add(pl); lampLight = pl;
      }
    });
    const rod = root.getObjectByName('Rod');
    rodTip = root.getObjectByName('RodTip');
    rodPivot.add(rod); rod.position.set(0, 0, 0);
    buildRod(rod);
    scene.add(root);
    for (const nm of ['Terrain', 'Pier', 'SpotRock']) { const g = root.getObjectByName(nm); if (g) groundMeshes.push(g); }
    root.updateMatrixWorld(true); root.traverse(o => { if (o.isInstancedMesh && o.visible) addPlants(o); });
    setSpot(0);
    res();
  };
  // Blender で書き出した GLB を読み込む（進み具合を表示）
  (async () => {
    const r = await fetch('assets/scene.glb');
    if (!r.ok) throw new Error('scene ' + r.status);
    const total = +r.headers.get('content-length') || 4.8e6, rd = r.body.getReader(), chunks = [];
    let got = 0;
    for (;;) { const { done, value } = await rd.read(); if (done) break; chunks.push(value); got += value.length; $('load').textContent = `釣り場を準備中… ${Math.min(99, Math.round(got / total * 100))}%`; }
    const all = new Uint8Array(got); let o = 0; for (const c of chunks) { all.set(c, o); o += c.length; }
    new GLTFLoader().parse(all.buffer, '', onLoad, rej);
  })().catch(rej);
});

// ---------------- bobbers, lines, fx ----------------
function radialTex(inner = 'rgba(255,255,255,1)') {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, inner); g.addColorStop(.25, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}
const GLOW = radialTex();
const FLOAT_GEO = (() => {
  const P = [[0, -.3], [.035, -.285], [.07, -.24], [.1, -.17], [.118, -.08], [.122, -.01], [.116, .05], [.098, .11], [.07, .16], [.04, .19], [.016, .205], [0, .21]];
  const g = new THREE.LatheGeometry(P.map(([r, y]) => new THREE.Vector2(r, y)), 28);
  const pos = g.attributes.position, col = [], c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    c.set(y > .012 ? 0xe5221a : y > -.03 ? 0x111111 : 0xf3f1ea).convertSRGBToLinear();
    col.push(c.r, c.g, c.b);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeVertexNormals();
  return g;
})();
const FLOAT_M = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: .32, clearcoat: 1, clearcoatRoughness: .05 });
const FLOAT_TOP = new THREE.MeshStandardMaterial({ color: 0xff6a00, emissive: 0xff4a00, emissiveIntensity: .35, roughness: .4 });
const bobbers = [];
function makeBobber() {
  const g = new THREE.Group();
  // 本物の玉ウキ：つやのある塗装（上が赤、黒い帯、下が白）と、蛍光オレンジのトップ
  g.add(new THREE.Mesh(FLOAT_GEO, FLOAT_M));
  const st = new THREE.Mesh(new THREE.CylinderGeometry(.009, .012, .34, 8), FLOAT_TOP); st.position.y = .36; g.add(st);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(.0095, 8, 6), FLOAT_TOP); cap.position.y = .53; g.add(cap);
  const eye = new THREE.Mesh(new THREE.TorusGeometry(.014, .003, 5, 10), new THREE.MeshStandardMaterial({ color: 0xc9ccd2, metalness: 1, roughness: .25 })); eye.position.y = -.305; eye.rotation.y = Math.PI / 2; g.add(eye);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0, fog: false }));
  glow.scale.setScalar(4); glow.position.y = .3; g.add(glow);
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(26 * 3), 3));
  const line = new THREE.Line(lg, new THREE.LineBasicMaterial({ color: 0xf4f8ff, transparent: true, opacity: .6, fog: false }));
  line.frustumCulled = false;
  scene.add(g, line);
  g.visible = line.visible = false;
  return { g, glow, line, state: 'off', sink: 0, ph: rnd(0, 6), taut: 0, pos: g.position };
}
for (let i = 0; i < 10; i++) bobbers.push(makeBobber());

// splash particles
const PN = 600, pPos = new Float32Array(PN * 3), pCol = new Float32Array(PN * 3), pVel = [], pLife = new Float32Array(PN);
const pGeo = new THREE.BufferGeometry();
pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
pGeo.setAttribute('color', new THREE.BufferAttribute(pCol, 3));
for (let i = 0; i < PN; i++) { pVel.push(new THREE.Vector3()); pPos[i * 3 + 1] = -999; }
const parts = new THREE.Points(pGeo, new THREE.PointsMaterial({ size: .22, map: GLOW, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
parts.frustumCulled = false; scene.add(parts);
let pIdx = 0;
function spray(p, n, col = new THREE.Color(1, 1, 1), spd = 3, up = 4) {
  const white = col.r > .95 && col.g > .95 && col.b > .95;
  splashWater(p, white ? n * 2 : n, spd * .8, up);
  if (white) return;
  n = Math.ceil(n * .6);   // 色つき（レア度の光）は少なめに重ねる
  for (let i = 0; i < n; i++) {
    const k = pIdx++ % PN;
    pPos[k * 3] = p.x + rnd(-.2, .2); pPos[k * 3 + 1] = p.y + .05; pPos[k * 3 + 2] = p.z + rnd(-.2, .2);
    pVel[k].set(rnd(-1, 1) * spd, rnd(.5, 1) * up, rnd(-1, 1) * spd);
    pCol[k * 3] = col.r; pCol[k * 3 + 1] = col.g; pCol[k * 3 + 2] = col.b; pLife[k] = rnd(.6, 1.3);
  }
}
// 本物の水しぶき：光らない水滴（重力で落ちる）と、水面に広がって消える白い泡
function dropTex() {
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
  const g = x.createRadialGradient(28, 26, 0, 32, 32, 30);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.35, 'rgba(235,245,250,.85)'); g.addColorStop(.75, 'rgba(200,220,230,.35)'); g.addColorStop(1, 'rgba(200,220,230,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c);
}
function foamTex() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
  for (let i = 0; i < 160; i++) {
    const a = rnd(0, 6.28), d = Math.pow(rnd(0, 1), .7) * 50, r = rnd(2, 9);
    const g = x.createRadialGradient(64 + Math.cos(a) * d, 64 + Math.sin(a) * d, 0, 64 + Math.cos(a) * d, 64 + Math.sin(a) * d, r);
    g.addColorStop(0, `rgba(255,255,255,${rnd(.25, .7)})`); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.beginPath(); x.arc(64 + Math.cos(a) * d, 64 + Math.sin(a) * d, r, 0, 7); x.fill();
  }
  return new THREE.CanvasTexture(c);
}
const DN = 700, dPos = new Float32Array(DN * 3), dVel = [], dLife = new Float32Array(DN);
for (let i = 0; i < DN; i++) { dVel.push(new THREE.Vector3()); dPos[i * 3 + 1] = -999; }
const dGeo = new THREE.BufferGeometry(); dGeo.setAttribute('position', new THREE.BufferAttribute(dPos, 3));
const drops = new THREE.Points(dGeo, new THREE.PointsMaterial({ size: .06, map: dropTex(), color: 0xeef6fa, transparent: true, opacity: .85, depthWrite: false }));
drops.frustumCulled = false; scene.add(drops);
// 泡は水面にぺたりと浮かぶ板（広がりながら消える）
const FOAM_T = foamTex(), FOAM_G = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), foams = [];
let dIdx = 0;
function splashWater(p, n, spd, up) {
  for (let i = 0; i < n; i++) {
    const k = dIdx++ % DN, a = rnd(0, 6.28), h = Math.pow(rnd(0, 1), .6);
    dPos[k * 3] = p.x + Math.cos(a) * rnd(0, .12); dPos[k * 3 + 1] = p.y + .03; dPos[k * 3 + 2] = p.z + Math.sin(a) * rnd(0, .12);
    dVel[k].set(Math.cos(a) * spd * (1.1 - h * .7) * rnd(.3, 1), up * (.35 + h * .9), Math.sin(a) * spd * (1.1 - h * .7) * rnd(.3, 1));
    dLife[k] = 2.5;
  }
  if (foams.length < 24 && n >= 8) {
    const m = new THREE.Mesh(FOAM_G, new THREE.MeshBasicMaterial({ map: FOAM_T, transparent: true, opacity: .7, depthWrite: false }));
    m.position.set(p.x, .035, p.z); m.rotation.y = rnd(0, 6.28); scene.add(m);
    foams.push({ m, t: 0, s: .5 + Math.min(2.2, n / 40) * (.5 + spd * .2) });
  }
}
function updateSplash(dt) {
  for (let i = 0; i < DN; i++) {
    if (dLife[i] <= 0) continue;
    dLife[i] -= dt; const v = dVel[i]; v.y -= 9.8 * dt; v.multiplyScalar(1 - dt * .4);
    dPos[i * 3] += v.x * dt; dPos[i * 3 + 1] += v.y * dt; dPos[i * 3 + 2] += v.z * dt;
    if (dPos[i * 3 + 1] < 0) {   // 水面に落ちたら、ときどき小さな波紋
      if (Math.random() < .05) ripple(new THREE.Vector3(dPos[i * 3], 0, dPos[i * 3 + 2]), .25);
      dPos[i * 3 + 1] = -999; dLife[i] = 0;
    }
  }
  dGeo.attributes.position.needsUpdate = true;
  for (const f of [...foams]) {
    f.t += dt; f.m.scale.setScalar(f.s * (1 + f.t * .5)); f.m.material.opacity = .7 * Math.max(0, 1 - f.t / 2.4);
    if (f.t > 2.4) { scene.remove(f.m); f.m.material.dispose(); foams.splice(foams.indexOf(f), 1); }
  }
}
// ripples（やわらかい輪の波紋）
function ringTex() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
  const g = x.createRadialGradient(64, 64, 40, 64, 64, 63);
  g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(.55, 'rgba(255,255,255,.55)'); g.addColorStop(.7, 'rgba(255,255,255,.15)'); g.addColorStop(.85, 'rgba(255,255,255,.4)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c);
}
const ripples = [];
const ripM = new THREE.MeshBasicMaterial({ map: ringTex(), color: 0xffffff, transparent: true, opacity: .5, depthWrite: false });
const RIPG = new THREE.PlaneGeometry(2.2, 2.2);
function ripple(p, big = 1) {
  if (ripples.length > 40) return;
  const m = new THREE.Mesh(RIPG, ripM.clone());
  m.rotation.x = -Math.PI / 2; m.position.set(p.x, .03, p.z); scene.add(m);
  ripples.push({ m, t: 0, big });
}
// 大物の光の柱：ねじれながら昇る竜巻。くっきりした縞や管は使わず、雲のようなぼやけた光の流れを重ねる
// （外側のもや・外側の渦・内側の渦・芯の光・巻き上がる光の粒・水面の渦）
// pillarMat.uniforms を全部の部品で共有するので、色や明るさは今までどおり pillarMat.uniforms で変えられる
const TW_H = 80;
const twU = { col: { value: new THREE.Color(1, 1, 1) }, t: { value: 0 }, a: { value: 0 }, rb: { value: 0 } };
const TW_VERT = `uniform float t,spin,twist,sway;varying vec2 vUv;varying vec3 vN;varying vec3 vV;varying float vH;
mat2 rot(float a){float c=cos(a),s=sin(a);return mat2(c,-s,s,c);}
vec3 bendAt(float h){return vec3(sin(t*1.1+h*3.)*h*h*sway,0.,cos(t*.9+h*2.5)*h*h*sway);}
void main(){vUv=uv;vec3 p=position;float h=clamp(p.y/${TW_H}.,0.,1.);vH=h;
float an=spin*t+twist*h;p.xz=rot(an)*p.xz;p+=bendAt(h);
vec3 n=normal;n.xz=rot(an)*n.xz;vN=normalize(normalMatrix*n);
vec4 mv=modelViewMatrix*vec4(p,1.);vV=normalize(-mv.xyz);gl_Position=projectionMatrix*mv;}`;
// 周回方向につながる雲模様（なめらかな値ノイズを3段重ね）
const TW_NOISE = `float hsh(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float pn(vec2 p,float per){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
float a=hsh(vec2(mod(i.x,per),i.y)),b=hsh(vec2(mod(i.x+1.,per),i.y)),c=hsh(vec2(mod(i.x,per),i.y+1.)),d=hsh(vec2(mod(i.x+1.,per),i.y+1.));
return mix(mix(a,b,f.x),mix(c,d,f.x),f.y);}
float fbm(vec2 p,float per){return pn(p,per)*.55+pn(p*2.+3.1,per*2.)*.3+pn(p*4.+7.7,per*4.)*.15;}`;
const TW_HEAD = `uniform vec3 col;uniform float t,a,rb,per,stretch,rise,bright,seedo;varying vec2 vUv;varying vec3 vN;varying vec3 vV;varying float vH;
vec3 hue(float h){return clamp(abs(mod(h*6.+vec3(0,4,2),6.)-3.)-1.,0.,1.);}
vec3 tint(float k){return mix(mix(col,vec3(1.),.25),hue(k-t*.3)*.8+.2,rb);}
float fadeH(){return smoothstep(0.,.015,vH)*(1.-smoothstep(.4,1.,vH));}
${TW_NOISE}`;
const twMat = (frag, extra) => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
  uniforms: { ...twU, spin: { value: 0 }, twist: { value: 0 }, sway: { value: 2 }, per: { value: 6 }, stretch: { value: 5 }, rise: { value: 1 }, bright: { value: 1 }, seedo: { value: 0 }, ...extra },
  vertexShader: TW_VERT, fragmentShader: TW_HEAD + frag,
});
// 渦の壁：雲のような光のすじが回りながら上へ流れる。輪郭は面の向きでぼかす
const FUNNEL = `void main(){float face=abs(dot(vN,vV));float soft=smoothstep(.0,.55,face);
vec2 q=vec2(vUv.x*per+seedo,vH*stretch-t*rise);
float n=fbm(q,per);float n2=fbm(q*vec2(1.,.5)+vec2(0.,-t*rise*.6),per);
float m=smoothstep(.5,.85,n*.65+n2*.45);
gl_FragColor=vec4(tint(vH*.8+vUv.x)*(.8+m*1.2),a*bright*fadeH()*soft*(.03+m*.97));}`;
// 芯の光：やわらかく脈打ちながら昇る
const CORE = `void main(){float face=abs(dot(vN,vV));float n=fbm(vec2(vUv.x*per,vH*stretch-t*rise),per);
gl_FragColor=vec4(tint(vH)*1.6,a*bright*fadeH()*pow(face,1.5)*(.35+.65*n));}`;
const pillar = new THREE.Group();
const pillarMat = { uniforms: twU };
{
  const cone = (r0, r1, segs) => { const g = new THREE.CylinderGeometry(r1, r0, TW_H, segs, 90, true); g.translate(0, TW_H / 2, 0); return g; };
  // spin と twist の向きを逆にすると、ねじれ模様が上へ昇って見える
  pillar.add(new THREE.Mesh(cone(3.2, 11, 40), twMat(FUNNEL, { spin: { value: -1 }, twist: { value: 16 }, per: { value: 5 }, stretch: { value: 4 }, rise: { value: .9 }, bright: { value: .22 }, seedo: { value: 11 } })));
  pillar.add(new THREE.Mesh(cone(1.8, 7, 48), twMat(FUNNEL, { spin: { value: -1.8 }, twist: { value: 30 }, per: { value: 7 }, stretch: { value: 7 }, rise: { value: 1.5 }, bright: { value: .5 } })));
  pillar.add(new THREE.Mesh(cone(.8, 3.4, 40), twMat(FUNNEL, { spin: { value: 2.6 }, twist: { value: -34 }, per: { value: 6 }, stretch: { value: 9 }, rise: { value: 2.2 }, bright: { value: .45 }, seedo: { value: 37 } })));
  pillar.add(new THREE.Mesh(cone(.5, 1.2, 24), twMat(CORE, { per: { value: 4 }, stretch: { value: 10 }, rise: { value: 3 }, bright: { value: .22 } })));
  // 巻き上がる光の粒（位置はシェーダーで計算：回りながら昇り、上ほど広がる）。大きくて淡い、ぼけた光
  const PNum = 220, seed = new Float32Array(PNum * 4);
  for (let i = 0; i < PNum; i++) seed.set([Math.random() * 6.283, Math.random(), .5 + Math.random() * .7, .12 + Math.random() * .25], i * 4);
  const pg = new THREE.BufferGeometry();
  pg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(PNum * 3), 3));
  pg.setAttribute('seed', new THREE.BufferAttribute(seed, 4));
  const pm = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    uniforms: { ...twU, map: { value: GLOW } },
    vertexShader: `uniform float t;attribute vec4 seed;varying float vH;varying float vK;
      void main(){float h=fract(seed.y+t*seed.w);vH=h;vK=seed.x;float an=seed.x-t*1.8+h*40.;float r=(1.4+6.*pow(h,1.2))*seed.z;
      vec3 p=vec3(cos(an)*r,h*${TW_H}.,sin(an)*r);p.x+=sin(t*1.1+h*3.)*h*h*2.;p.z+=cos(t*.9+h*2.5)*h*h*2.;
      vec4 mv=modelViewMatrix*vec4(p,1.);gl_PointSize=clamp(900./-mv.z,3.,60.);gl_Position=projectionMatrix*mv;}`,
    fragmentShader: `uniform vec3 col;uniform float t,a,rb;uniform sampler2D map;varying float vH;varying float vK;
      vec3 hue(float h){return clamp(abs(mod(h*6.+vec3(0,4,2),6.)-3.)-1.,0.,1.);}
      void main(){float g=texture2D(map,gl_PointCoord).a;g*=g;vec3 c=mix(mix(col,vec3(1.),.4),hue(vK+t*.3)*.8+.2,rb);
      gl_FragColor=vec4(c*1.3,.32*g*a*smoothstep(0.,.03,vH)*(1.-smoothstep(.5,1.,vH)));}`,
  });
  const pts = new THREE.Points(pg, pm); pts.frustumCulled = false; pillar.add(pts);
  // 水面の渦巻き：ぼやけた雲模様が中心へ巻き込む
  const swirl = new THREE.Mesh(new THREE.CircleGeometry(7, 64), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    uniforms: twU,
    vertexShader: 'varying vec2 vP;void main(){vP=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `uniform vec3 col;uniform float t,a,rb;varying vec2 vP;
      vec3 hue(float h){return clamp(abs(mod(h*6.+vec3(0,4,2),6.)-3.)-1.,0.,1.);}
      ${TW_NOISE}
      void main(){float r=length(vP)/7.,an=atan(vP.y,vP.x)/6.2832+.5;
      float n=fbm(vec2(an*6.+r*3.-t*.5,r*4.+t*.9),6.);float arm=smoothstep(.4,.85,n);
      float f=smoothstep(1.,.35,r)*smoothstep(.0,.15,r);gl_FragColor=vec4(mix(mix(col,vec3(1.),.3),hue(r-t*.3)*.8+.2,rb)*(1.+arm),a*f*(.05+arm*.3));}`,
  }));
  swirl.rotation.x = -Math.PI / 2; swirl.position.y = .08; pillar.add(swirl);
  pillar.traverse(o => { o.frustumCulled = false; });
}
pillar.visible = false; scene.add(pillar);
// 衝撃波リング
function shockwave(p, col, size = 25, dur = .9) {
  const m = new THREE.Mesh(new THREE.RingGeometry(.85, 1, 64), new THREE.MeshBasicMaterial({ color: col, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  m.rotation.x = -Math.PI / 2; m.position.set(p.x, .15, p.z); scene.add(m);
  return tween(dur, k => { m.scale.setScalar(1 + size * eo(k)); m.material.opacity = 1 - k; }).then(() => { scene.remove(m); m.geometry.dispose(); });
}
// 放射状の光（後光）
const RAYS = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d');
  x.translate(128, 128);
  for (let i = 0; i < 24; i++) {
    x.rotate(Math.PI * 2 / 24); const g = x.createLinearGradient(0, 0, 128, 0);
    g.addColorStop(0, 'rgba(255,255,255,.9)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g;
    x.beginPath(); x.moveTo(0, 0); x.lineTo(128, i % 2 ? -6 : -12); x.lineTo(128, i % 2 ? 6 : 12); x.fill();
  }
  return new THREE.CanvasTexture(c);
})();
function rays(p, col, size = 30, dur = 1.6) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: RAYS, color: col, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false }));
  s.position.copy(p); s.position.y += 2; scene.add(s);
  return tween(dur, k => { s.scale.setScalar(size * (.3 + .7 * eo(Math.min(1, k * 2)))); s.material.rotation = k * 1.5; s.material.opacity = k < .7 ? 1 : (1 - k) / .3; }, t => t, true).then(() => scene.remove(s));
}
// 稲妻のような連続フラッシュ
// 大物の雷：音と揺れだけ（画面全体をチカチカ光らせるのはやめた）
async function lightning(col, n = 3) {
  for (let i = 0; i < n; i++) { SFX.thunder(.6); shake = Math.max(shake, 1); await wait(rnd(.12, .3)); }
}
const yawTo = p => { const l = rig.worldToLocal(p.clone()); return Math.atan2(-l.x, -l.z); };
// レア度が高いときの「前ぶれ」演出：鼓動・ズーム・空の色・水面のざわめき
async function omen(b, r) {
  const ri = RANKS.indexOf(r), col = colOf(r), dur = 1.5 + (ri - 2) * .8;
  skyU.tint.value.copy(col).multiplyScalar(.5);
  msg(ri >= 3 ? '湖全体がざわめいている…!!' : '何かが近づいてくる…', rc(r), true, 0);
  duckMusic(true);
  SFX.heartbeat(dur, ri); vib([40, 300, 40, 250, 40, 200, 40]);
  edge(rc(r), true, ri >= 3);
  const y0 = yawT;
  let next = 0;
  await tween(dur, (k, raw) => {
    fovMul = 1 - .28 * eio(k); skyTint = (ri >= 3 ? .75 : .4) * k; crystBoost = k * (ri - 1);
    yawT = y0 + (yawTo(b.pos) - y0) * eio(k); pitchT = -.13 - .06 * k;
    if (raw * dur > next) { next += Math.max(.12, .4 - k * .3); ripple(b.pos, .8 + k * 1.5); spray(b.pos, 4 + ri * 2, col, .5, 2 + k * 3); }
    b.sink = Math.sin(T * 25) * .05 * k;
    shake = Math.max(shake, k * .18 * (ri - 1));
  });
  clearMsg();
}
function calmDown() {
  duckMusic(false);
  const f0 = fovMul, s0 = skyTint, c0 = crystBoost;
  timeScale = 1;
  yawT = 0; pitchT = -.13;
  return tween(.8, k => { fovMul = f0 + (1 - f0) * k; skyTint = s0 * (1 - k); crystBoost = c0 * (1 - k); }, t => t, true);
}

// ---------------- tween system ----------------
const tweens = new Set();
const tween = (dur, fn, ease = t => t, real = false) => new Promise(res => tweens.add({ t: 0, dur, fn, ease, res, real }));
const wait = s => tween(s, () => { });
const eo = t => 1 - (1 - t) ** 3, eio = t => t < .5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;

// ---------------- camera look ----------------
let yaw = 0, pitch = -.13, yawT = 0, pitchT = -.13, shake = 0;
// 演出用: 体の前後・上下の傾き・ズーム・スローモーション・空の色
let camLean = 0, camTilt = 0, fovMul = 1, timeScale = 1, skyTint = 0, baseFov = 62;
{
  let drag = null;
  // タッチ / マウス両対応（古いiOSは Pointer Events がない）
  const pt = e => e.touches ? (e.touches[0] || e.changedTouches[0]) : e;
  const down = e => { const p = pt(e); drag = { x: p.clientX, y: p.clientY, yaw: yawT, pitch: pitchT }; };
  const move = ev => {
    if (!drag) return; const e = pt(ev);
    // 待っているあいだは360°見回せる。釣りの最中は前方だけ
    yawT = busy ? THREE.MathUtils.clamp(drag.yaw + (e.clientX - drag.x) * .004, -1.2, 1.2) : drag.yaw + (e.clientX - drag.x) * .004;
    pitchT = THREE.MathUtils.clamp(drag.pitch + (e.clientY - drag.y) * .003, -.6, .75);
  };
  const up = () => drag = null;
  $('c').addEventListener('touchstart', down, { passive: true }); $('c').addEventListener('mousedown', down);
  addEventListener('touchmove', move, { passive: true }); addEventListener('mousemove', move);
  addEventListener('touchend', up); addEventListener('touchcancel', up); addEventListener('mouseup', up);
}
function resize() {
  const w = innerWidth, h = innerHeight;
  document.documentElement.style.setProperty('--vh', h / 100 + 'px');   // iPhone のツールバーを除いた本当の高さ
  renderer.setSize(w, h, false); camera.aspect = w / h;
  baseFov = camera.fov = w < h ? 72 : 58; camera.updateProjectionMatrix();
  resizeRV(); if (aqua) aqua.size();
}
addEventListener('resize', resize);

// ---------------- main loop ----------------
const clock = new THREE.Clock();
const tipW = new THREE.Vector3(), tmp = new THREE.Vector3();
let T = 0;
const waveH = (x, z, t) => .07 * Math.sin(t * 1.3 + x * .35) + .05 * Math.sin(t * .9 + z * .45 + 1.7);
let perfT = 0, perfN = 0, perfWarm = 0;
function autoQuality(raw) {
  // 画面が見えていて、読み込みから少し経ってから。2秒の平均が 40fps を下回ったら解像度を下げる
  if (document.visibilityState !== 'visible' || raw > .25 || document.body.classList.contains('rvon') || (aqua && aqua.on)) return;
  if ((perfWarm += raw) < 4) return;
  perfT += raw; perfN++;
  if (perfT < 2) return;
  const avg = perfT / perfN; perfT = perfN = 0;
  if (avg > 1 / 40 && prK > .7) { prK = Math.max(.7, prK - .2); renderer.setPixelRatio(prK); resize(); }
}
function loop() {
  const raw = clock.getDelta(); autoQuality(raw);
  const rdt = Math.min(raw, .05), dt = rdt * timeScale; T += dt;
  for (const tw of [...tweens]) { tw.t += tw.real ? rdt : dt; const k = Math.min(tw.t / tw.dur, 1); tw.fn(tw.ease(k), k); if (k >= 1) { tweens.delete(tw); tw.res(); } }
  if (aqua && aqua.on) { if (aqua.ok) aqua.frame(rdt, raw); return; }   // AQUA の部屋にいる間は、釣り場は止めておく
  water.material.uniforms.time.value += dt * .55;
  yaw += (yawT - yaw) * .12; pitch += (pitchT - pitch) * .12;
  shake *= .9;
  const fv = baseFov * fovMul; if (Math.abs(camera.fov - fv) > .01) { camera.fov = fv; camera.updateProjectionMatrix(); }
  skyU.tk.value = skyTint; scene.fog.color.setHex(FOGC).lerp(skyU.tint.value, skyTint * .6);
  camera.position.z = .4 - camLean;
  camera.rotation.set(pitch + camTilt + Math.sin(T * .7) * .006 + rnd(-1, 1) * shake * .02, yaw + Math.sin(T * .5) * .008 + rnd(-1, 1) * shake * .02, Math.sin(T * .6) * .004);
  camera.position.y = EYE + bobY + Math.sin(T * .8) * .012;
  beamMat.uniforms.t.value = T; windU.value = T;
  for (const c of clouds) c.position.x += dt * 4;
  for (const b of gulls) {
    const a = b.ph + T * b.sp;
    b.g.position.set(b.cx + Math.cos(a) * b.r, b.h + Math.sin(T * .3 + b.ph) * 2, b.cz + Math.sin(a) * b.r);
    b.g.rotation.set(0, -a + (b.sp > 0 ? 0 : Math.PI), b.sp > 0 ? -.25 : .25);
    const fl = Math.sin(T * b.f + b.ph) * (Math.sin(T * .4 + b.ph) > .2 ? .55 : .08);
    b.wings[0].rotation.z = -fl; b.wings[1].rotation.z = fl;
  }
  if (lamp) { const fl = .85 + .15 * Math.sin(T * 13) * Math.sin(T * 7.3); lamp.emissiveIntensity = 3 * fl; if (lampGlow) lampGlow.material.opacity = .75 * fl; if (lampLight) lampLight.intensity = 6 * fl; }
  FALL.map.offset.y += dt * .9;
  for (const m of fallMists) { m.material.opacity = .4 + .15 * Math.sin(T * 1.3 + m.userData.ph); }
  const cg = 1 + crystBoost;
  for (const s of crystGlows) { const k = .85 + .15 * Math.sin(T * 1.7 + s.position.x); s.scale.setScalar(s.userData.base * k * (1 + crystBoost * .8)); s.material.opacity = Math.min(1, .55 * k * cg); }
  if (crystalMat) crystalMat.emissiveIntensity = .55 + .2 * Math.sin(T * 1.7) + crystBoost * 1.5;
  for (const f of floaters) { f.o.position.y = f.y + Math.sin(T * .35 + f.ph) * 2.2; f.o.rotation.y += dt * .01; }
  for (let i = 0; i < MN; i++) { const s = mSeed[i]; mPos[i * 3] += Math.sin(T * .3 + s) * dt * .4; mPos[i * 3 + 1] += Math.cos(T * .4 + s * 2) * dt * .25; }
  mGeo.attributes.position.needsUpdate = true; motes.material.opacity = .6 + .25 * Math.sin(T * 2);
  // bobbers & lines
  bendRod(dt);
  camera.updateMatrixWorld(true);
  if (rodTip) rodTip.getWorldPosition(tipW);
  for (const b of bobbers) {
    if (!b.g.visible) { b.line.visible = false; continue; }
    if (b.state === 'float') {
      b.pos.y = waveH(b.pos.x, b.pos.z, T + b.ph) - b.sink;
      b.g.rotation.z = Math.sin(T * 1.1 + b.ph) * .12; b.g.rotation.x = Math.cos(T * .9 + b.ph) * .1;
    }
    const arr = b.line.geometry.attributes.position.array;
    const dist = tipW.distanceTo(b.pos), sag = (1 - b.taut) * Math.min(3, dist * .12);
    for (let i = 0; i <= 25; i++) {
      const t = i / 25;
      tmp.lerpVectors(tipW, b.pos, t); tmp.y -= Math.sin(Math.PI * t) * sag * (b.state === 'fly' ? .2 : 1);
      arr[i * 3] = tmp.x; arr[i * 3 + 1] = tmp.y + (i === 25 ? .5 : 0); arr[i * 3 + 2] = tmp.z;
    }
    b.line.geometry.attributes.position.needsUpdate = true; b.line.visible = true;
  }
  updateSplash(dt);
  // particles
  for (let i = 0; i < PN; i++) {
    if (pLife[i] <= 0) continue;
    pLife[i] -= dt; const v = pVel[i]; v.y -= 9.8 * dt;
    pPos[i * 3] += v.x * dt; pPos[i * 3 + 1] += v.y * dt; pPos[i * 3 + 2] += v.z * dt;
    if (pLife[i] <= 0 || pPos[i * 3 + 1] < -.2) { pPos[i * 3 + 1] = -999; pLife[i] = 0; }
  }
  pGeo.attributes.position.needsUpdate = true; pGeo.attributes.color.needsUpdate = true;
  for (const r of [...ripples]) {
    r.t += dt; const s = .3 + r.t * 1.5 * r.big; r.m.scale.setScalar(s); r.m.material.opacity = .32 * (1 - r.t / 1.6) * Math.min(1, r.big);
    if (r.t > 1.6) { scene.remove(r.m); r.m.material.dispose(); ripples.splice(ripples.indexOf(r), 1); }
  }
  twU.t.value = T;
  updateFish(dt);
  const rv = rvOn();
  if (!rv && ($('dx').classList.contains('on') || $('rs').classList.contains('on')) && !warmQ.length) return;   // 図鑑や10連の結果で隠れている間は描かない
  if (warmQ.length) warmQ.shift()();
  if (rv) renderRV(dt); else { cullPlants(); renderer.render(scene, camera); }
}
// 前もって描いておく順番待ち（1コマに1つずつ）
const warmQ = [];
// ---------------- 見えない草木を描かない ----------------
// 草木は種類ごとに1つにまとめてあり、そのままだと後ろ側まで全部描いてしまう。向きが変わるたびに、見えるもの（水に映るものも）だけを選び直す
const plants = [], cullF = new THREE.Frustum(), cullM = new THREE.Matrix4(), cullS = new THREE.Sphere(), camP = new THREE.Vector3(), camQ = new THREE.Quaternion();
const cullAt = { p: new THREE.Vector3(1e9, 0, 0), q: new THREE.Quaternion(), fov: 0, asp: 0, full: false };
function addPlants(im) {
  const g = im.geometry; if (!g.boundingSphere) g.computeBoundingSphere();
  const n = im.count, m = new THREE.Matrix4(), ball = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) { im.getMatrixAt(i, m); cullS.copy(g.boundingSphere).applyMatrix4(m.premultiply(im.matrixWorld)); ball.set([...cullS.center.toArray(), cullS.radius], i * 4); }
  im.frustumCulled = false;
  plants.push({ im, n, ball, mats: im.instanceMatrix.array.slice(), cols: im.instanceColor && im.instanceColor.array.slice() });
}
function cullPlants() {
  const full = renderer.shadowMap.needsUpdate;   // 影を描き直すコマだけは全部いる
  camera.getWorldPosition(camP); camera.getWorldQuaternion(camQ);
  if (full === cullAt.full && (full || (cullAt.p.distanceTo(camP) < .4 && cullAt.q.angleTo(camQ) < .05 && Math.abs(cullAt.fov - camera.fov) < 1.5 && cullAt.asp === camera.aspect))) return;
  cullAt.p.copy(camP); cullAt.q.copy(camQ); cullAt.fov = camera.fov; cullAt.asp = camera.aspect; cullAt.full = full;
  cullF.setFromProjectionMatrix(cullM.multiplyMatrices(camera.projectionMatrix, cullM.copy(camera.matrixWorld).invert()));
  const c = cullS.center;
  for (const { im, n, ball, mats, cols } of plants) {
    const to = im.instanceMatrix.array; let k = 0;
    for (let i = 0; i < n; i++) {
      const j = i * 4;
      if (!full) {
        c.set(ball[j], ball[j + 1], ball[j + 2]); cullS.radius = ball[j + 3] + .6 + c.distanceTo(camP) * .07;   // 少し広めに残す（端で急に消えないように）
        if (!cullF.intersectsSphere(cullS)) { c.y = -c.y; if (!cullF.intersectsSphere(cullS)) continue; }
      }
      if (k !== i || to[k * 16 + 12] !== mats[i * 16 + 12] || to[k * 16 + 14] !== mats[i * 16 + 14]) to.set(mats.subarray(i * 16, i * 16 + 16), k * 16);
      if (cols) im.instanceColor.array.set(cols.subarray(i * 3, i * 3 + 3), k * 3);
      k++;
    }
    im.count = k; im.visible = k > 0;
    im.instanceMatrix.needsUpdate = true; if (cols) im.instanceColor.needsUpdate = true;
  }
}

// ---------------- UI helpers ----------------
function msg(text, col = '#fff', small = false, hold = 1.2) {
  const m = $('msg');
  m.textContent = text; m.className = small ? 'small' : ''; m.style.setProperty('--mc', col); m.style.color = small ? '#fff' : col;
  void m.offsetWidth; m.classList.add('show');
  clearTimeout(msg.t);
  if (hold) msg.t = setTimeout(() => { m.className = ''; m.style.opacity = 0; requestAnimationFrame(() => m.style.opacity = ''); }, hold * 1000);
}
const clearMsg = () => { clearTimeout(msg.t); $('msg').className = ''; };
function flash(col = '#fff', peak = 1, dur = .5) {
  const f = $('flash'); f.style.background = col;
  return tween(dur, (k) => f.style.opacity = peak * (k < .2 ? k / .2 : 1 - (k - .2) / .8));
}
function edge(col, on, lr = false) {
  const e = $('edge'); e.style.setProperty('--rc', col); e.style.opacity = on ? 1 : 0; e.classList.toggle('top', lr);
}
const vib = p => { try { navigator.vibrate && navigator.vibrate(p); } catch (e) { } };
const rc = r => RARITY[r].c;
// color-mix() の代わり（古いSafari用）: 混ぜた色をCSS変数で渡す
const hx = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const mixc = (a, b, t) => { const x = hx(a), y = hx(b); return '#' + x.map((v, i) => Math.round(v * t + y[i] * (1 - t)).toString(16).padStart(2, '0')).join(''); };
const cvars = (c, n = 'c') => `--${n}:${c};--${n}a:${c}73;--${n}l:${mixc(c, '#ffffff', .7)};--${n}d:${mixc(c, '#000000', .55)};--${n}f:${mixc(c, '#10243a', .4)};--${n}g:${mixc(c, '#0f2638', .22)}`;
const colOf = r => new THREE.Color(rc(r));

function updateHUD() {
  const n = found();
  $('cnt').textContent = FISH.filter(hasFish).length;   // 図鑑の表示と同じ数
  const b = $('b10');
  if (n >= UNLOCK) { b.classList.remove('lock'); $('b10s').textContent = '10匹まとめて'; }
  else { b.classList.add('lock'); $('b10s').textContent = `解放まであと${UNLOCK - n}種`; }
}
let busy = false;
const showCtl = v => { $('ctl').classList.toggle('off', !v); $('mv').style.opacity = v ? 1 : .35; };

// ---------------- fishing sequences ----------------
async function cast(bs, targets) {
  // ① 大きく振りかぶる：竿を肩の後ろまで倒し、体も少しのけぞる
  SFX.windup();
  await tween(.42, k => {
    const e = eio(k);
    rodPivot.rotation.x = ROD.x + 1.7 * e; rodPivot.rotation.z = ROD.z - .45 * e; rodPivot.rotation.y = ROD.y + .25 * e;
    rodPivot.position.x = .36 + .14 * e; rodPivot.position.y = -.6 + .18 * e;
    camLean = -.12 * e; camTilt = .12 * e;
  });
  await wait(.07);
  // ② 一気に振り抜く
  SFX.whoosh();
  await tween(.14, k => {
    const e = k * k;
    rodPivot.rotation.x = ROD.x + 1.7 - 2.5 * e; rodPivot.rotation.z = ROD.z - .45 + .6 * e; rodPivot.rotation.y = ROD.y + .25 - .35 * e;
    rodPivot.position.x = .5 - .2 * e; rodPivot.position.y = -.42 - .12 * e;
    camLean = -.12 + .4 * e; camTilt = .12 - .26 * e;
  });
  shake = .7; vib(35);
  camera.updateMatrixWorld(true); rodTip.getWorldPosition(tipW);
  const start = tipW.clone();
  bs.forEach((b, i) => { b.g.visible = true; b.state = 'fly'; b.taut = 0; b.sink = 0; b.glow.material.opacity = 0; b.pos.copy(start); });
  // ③ 振り抜いた後、竿がビヨンとしなって戻る
  tween(1.1, k => {
    const w = Math.sin(k * 30) * .14 * (1 - k) ** 1.5;
    rodPivot.rotation.x = ROD.x - .8 * (1 - eo(k)) + w; rodPivot.rotation.z = ROD.z + .15 * (1 - eo(k)); rodPivot.rotation.y = ROD.y - .1 * (1 - eo(k));
    rodPivot.position.x = .3 + .06 * eo(k); rodPivot.position.y = -.54 - .06 * (1 - eo(k));
    camLean = .28 * (1 - eo(k)); camTilt = -.14 * (1 - eo(k));
  });
  SFX.lineOut(1.1);
  await Promise.all(bs.map((b, i) => wait(i * .06).then(() => tween(1.15 + rnd(0, .2), k => {
    b.pos.lerpVectors(start, targets[i], k); b.pos.y = THREE.MathUtils.lerp(start.y, 0, k) + Math.sin(Math.PI * k) * (9 + targets[i].distanceTo(start) * .22);
    if (Math.random() < .5) spray(b.pos, 1, new THREE.Color(.8, .9, 1), .2, .3);
  }, t => t).then(() => {
    b.state = 'float'; ripple(b.pos, 1.3); spray(b.pos, 40, new THREE.Color(1, 1, 1), 1.6, 3.5); SFX.splash(.45);
  }))));
  rodPivot.rotation.set(ROD.x, ROD.y, ROD.z); rodPivot.position.set(.36, -.6, -.42); camLean = 0; camTilt = 0;
}
async function bite(b, col, big = 0) {
  for (let i = 0; i < 2; i++) { await tween(.12, k => b.sink = Math.sin(Math.PI * k) * .12); await wait(rnd(.2, .45)); }
  SFX.plop(); ripple(b.pos, 1.3); spray(b.pos, 30, col || new THREE.Color(1, 1, 1), 1.5, 3);
  await tween(.15, k => b.sink = .3 * k);
  if (big) {
    // 大物：竿が強く引き込まれ、ドラグが鳴る
    SFX.drag(.9 + big * .3, 1); SFX.splash(.9 + big * .3); shake = 1.3 + big * .3; vib([80, 30, 200]);
    spray(b.pos, 60 + big * 30, col, 2.5, 5); ripple(b.pos, 2.5); shockwave(b.pos, col, 10 + big * 6);
    await tween(.35, k => { rodPivot.rotation.x = ROD.x - .55 * Math.sin(Math.PI * k) + Math.sin(k * 50) * .04; camLean = .25 * Math.sin(Math.PI * k); rodBendT = .9 * Math.sin(Math.PI * k); });
  }
}
function glowTo(b, col, op = 1) {
  b.glow.material.color.copy(col);
  const o0 = b.glow.material.opacity;
  return tween(.5, k => b.glow.material.opacity = o0 + (op - o0) * k);
}
function hintFor(r) {
  const i = RANKS.indexOf(r);
  if (i >= 2 && Math.random() < .45) return RANKS[Math.max(1, i - 1 - (Math.random() < .35 ? 1 : 0))];
  return r;
}
let jumpFish = null;
async function reelAndJump(b, f, first, many = false, fmP = prepFish(f, 'air')) {
  const r = f.r, ri = RANKS.indexOf(r);
  const long = ri >= 3 ? 1.2 : 0;
  b.taut = 1;
  const p0 = b.pos.clone(), l0 = rig.worldToLocal(p0.clone()), p1 = W(l0.x * .45, Math.max(l0.z * .45, -12));
  const fi = RANKS.indexOf(first);
  if (fi >= 2 || (many && ri >= 2)) {
    pillar.visible = true; pillarMat.uniforms.col.value.copy(colOf(first)); pillarMat.uniforms.rb.value = 0;
    pillar.position.x = p0.x; pillar.position.z = p0.z; pillar.scale.set(1, .01, 1);
    tween(.5, k => { pillar.scale.y = eo(k); pillarMat.uniforms.a.value = k; });
    SFX.rise(1.4 + long);
  }
  edge(rc(first), ri >= 1);
  SFX.reel(1.6 + long, ri); SFX.roll(1.6 + long);
  if (ri >= 2) { SFX.drag(.6, .8); setTimeout(() => SFX.drag(.5, .7), 900); }
  if (ri >= 3) lightning(rc(r), 4);
  const tot = 1.7 + long;
  let upgraded = first === r;
  await tween(tot, (k, raw) => {
    rodPivot.rotation.x = ROD.x - .25 + Math.sin(T * 30) * .03 * (1 + ri * .4);
    rodPivot.rotation.z = ROD.z + Math.sin(T * 7) * .06;
    rodBendT = .75 + ri * .12 + Math.sin(T * 11) * .12;   // 魚に引かれて竿がしなる
    b.pos.x = THREE.MathUtils.lerp(p0.x, p1.x, k) + Math.sin(T * 9) * .3; b.pos.z = THREE.MathUtils.lerp(p0.z, p1.z, k);
    b.pos.y = -.1 + Math.sin(T * 14) * .05;
    if (Math.random() < .5) spray(b.pos, 1, colOf(first), 1, 2);
    pillar.position.x = b.pos.x; pillar.position.z = b.pos.z;
    shake = Math.max(shake, .3 + ri * .25);
    if (ri >= 2) { yawT += (yawTo(b.pos) - yawT) * .05; }
    if (!upgraded && raw > .55) {
      upgraded = true;
      flash('#fff', .85, .5); vib([60, 40, 120]); SFX.hit(); SFX.boom(.8); shockwave(b.pos, colOf(r), 30); rays(b.pos, colOf(r), 40);
      msg(r === 'UR' ? '伝説の気配…!!' : '!?', rc(r), false, 1);
      pillarMat.uniforms.col.value.copy(colOf(r)); pillarMat.uniforms.rb.value = r === 'UR' ? 1 : 0;
      pillar.visible = true; pillarMat.uniforms.a.value = 1; pillar.scale.y = 1.3;
      edge(rc(r), true, r === 'UR');
    }
  }, t => t);
  if (r === 'UR' && first === r) { pillarMat.uniforms.rb.value = 1; edge(rc(r), true, true); }
  rodPivot.rotation.z = ROD.z; rodBendT = 0;
  // fish jump!
  b.g.visible = false; b.state = 'off';
  jumpFish = new THREE.Group();
  const fm = await fmP; fm.rotation.y = -Math.PI / 2; jumpFish.add(fm);
  const size = ri >= 3 ? 3 : ri === 2 ? 1.6 : 1;
  jumpFish.scale.setScalar(size); scene.add(jumpFish);
  const lb = rig.worldToLocal(b.pos.clone());
  const a = b.pos.clone().setY(-.6), top = W(lb.x * .6, lb.z * .75).setY(rig.position.y + 1.8 + size * .7), end = rig.localToWorld(new THREE.Vector3(0, EYE + .1, -1.2));
  SFX.splash(1.2 + ri * .25); spray(b.pos, 90 + ri * 40, colOf(r), 2.5 + ri * .5, 7 + ri * 2); spray(b.pos, 60 + ri * 40, new THREE.Color(1, 1, 1), 2, 6 + ri * 2); ripple(b.pos, 2 + ri);
  if (ri >= 2) { SFX.boom(.5 + ri * .2); shockwave(b.pos, colOf(r), 20 + ri * 10); rays(b.pos, colOf(r), 30 + ri * 15, 2); }
  if (ri >= 3) { spray(b.pos, 160, new THREE.Color(1, 1, 1), 1.2, 16); }
  vib(80);
  const prev = new THREE.Vector3();
  let flashed = false;
  const slow = ri >= 3, trail = colOf(r);
  await tween(1.25 + (slow ? .2 : 0), k => {
    timeScale = slow && k > .42 && k < .62 ? .22 : 1;
    if (ri >= 2) { fovMul += ((ri >= 3 ? .7 : .82) - fovMul) * .08; yawT += (yawTo(jumpFish.position) - yawT) * .1; spray(jumpFish.position, ri, trail, .4, .6); }
    prev.copy(jumpFish.position);
    if (k < .6) { const t = k / .6; jumpFish.position.lerpVectors(a, top, eo(t)); jumpFish.position.y = a.y + (top.y - a.y) * Math.sin(t * Math.PI / 2); }
    else { const t = (k - .6) / .4; jumpFish.position.lerpVectors(top, end, t * t); }
    if (k > .02) { tmp.copy(jumpFish.position).add(jumpFish.position).sub(prev); jumpFish.lookAt(tmp); }
    jumpFish.rotateZ(Math.sin(T * 10) * .1);
    if (k > .85 && !flashed) { flashed = true; flash(r === 'UR' ? '#ffe9ff' : '#fff', 1, .7); }
  });
  timeScale = 1;
  scene.remove(jumpFish); jumpFish = null;
  pillar.visible = false; edge('#fff', false);
  rodPivot.rotation.x = ROD.x;
  return fm;
}
function record(f) {
  const isNew = !save.c[f.id];
  save.c[f.id] = (save.c[f.id] || 0) + 1; save.total++;
  if (f.crown) { save.k = save.k || {}; save.k[f.id] = (save.k[f.id] || 0) + 1; }   // 王冠つきで釣った数
  persist();
  return isNew;
}

async function fishOnce() {
  if (busy) return; busy = true; showCtl(false); clearMsg();
  const before = found();
  const f = rollFish(FORCE), r = f.r, first = hintFor(r);
  const b = bobbers[0];
  await faceFront();
  await cast([b], [W(rnd(-2.2, 2.5), -rnd(SP().dmax * .65, SP().dmax * .85))]);
  // 魚の読み込みは重いので、竿を振っている間ではなく浮が落ち着いてから始める
  const fmP = prepFish(f, 'air');
  msg('アタリを待っています…', '#fff', true, 0);
  await wait(rnd(1.2, 2.2));
  if (RANKS.indexOf(first) >= 1) { glowTo(b, colOf(first), .9); SFX.newbie(); }
  await wait(.7);
  clearMsg();
  if (RANKS.indexOf(first) >= 2) await omen(b, first);
  await bite(b, colOf(first), Math.max(0, RANKS.indexOf(first) - 1));
  SFX.hit(); vib([100, 50, 100]); shake = 1;
  msg(first === 'UR' ? '超大物 HIT!!!' : RANKS.indexOf(first) >= 2 ? '大物 HIT!!' : 'HIT!', RANKS.indexOf(first) >= 1 ? rc(first) : '#fff', false, 1);
  await wait(.4);
  const fm = await reelAndJump(b, f, first, false, fmP);
  calmDown(); edge('#fff', false);
  const isNew = record(f);
  await reveal(f, isNew, true, 0, fm);
  afterCatch(before);
  busy = false; showCtl(true);
}

async function fishTen() {
  if (busy) return;
  if (found() < UNLOCK) { msg(`図鑑${UNLOCK}種で解放（あと${UNLOCK - found()}種）`, '#fff', true, 1.6); SFX.click(); return; }
  busy = true; showCtl(false); clearMsg();
  const before = found();
  const list = Array.from({ length: 9 }, () => rollFish());
  list.push(list.some(f => RANKS.indexOf(f.r) >= 2) ? rollFish() : rollFish('SR'));
  const best = list.reduce((a, f) => RANKS.indexOf(f.r) > RANKS.indexOf(a.r) ? f : a);
  await faceFront();
  const tg = list.map((_, i) => W(-6.5 + i * 1.45 + rnd(-.4, .4), -rnd(SP().dmax * .5, SP().dmax * .94)));
  await cast(bobbers, tg);
  msg('10本の仕掛けを投げた！', '#fff', true, 0);
  const fmP = prepFish(best, 'air'); // ほかの魚は結果画面で押したときに読む
  await wait(rnd(1.2, 1.8));
  clearMsg();
  // sequential bites with colour hints
  for (let i = 0; i < 10; i++) {
    const b = bobbers[i], r = list[i].r;
    if (RANKS.indexOf(r) >= 1) glowTo(b, colOf(r), RANKS.indexOf(r) >= 2 ? 1 : .7);
    b.sink = .25; SFX.plop(); ripple(b.pos); spray(b.pos, 14, colOf(r), 1.3, 2.4); vib(20);
    await wait(.17);
  }
  if (RANKS.indexOf(best.r) >= 2) await omen(bobbers[list.indexOf(best)], hintFor(best.r));
  SFX.hit(); shake = 1.2; vib([100, 50, 200]);
  msg('大漁!!', rc(best.r), false, 1.2);
  await wait(.8);
  // reel everything in; the best one jumps
  const bi = list.indexOf(best), bb = bobbers[bi];
  for (const b of bobbers) if (b !== bb) { b.taut = 1; const dv = rig.position.clone().sub(b.pos).setY(0).normalize().multiplyScalar(.25); tween(1.2, k => { b.pos.add(dv); b.pos.y = -.2; }).then(() => { b.g.visible = false; b.state = 'off'; }); }
  await reelAndJump(bb, best, hintFor(best.r), true, fmP);
  calmDown(); edge('#fff', false);
  const flags = list.map(f => record(f)); // NEW only on the first copy in this batch
  await results(list, flags);
  afterCatch(before);
  busy = false; showCtl(true);
}

function afterCatch(before) {
  updateHUD();
  if (before < UNLOCK && found() >= UNLOCK) {
    const bn = $('banner'); bn.innerHTML = '10連釣り 解放!<br><small style="font-size:14px">10匹まとめて釣れるようになった</small>';
    bn.classList.remove('on'); void bn.offsetWidth; bn.classList.add('on'); SFX.fanfare('SR');
    setTimeout(() => bn.classList.remove('on'), 3200);
  }
  if (found() === FISH.length && before < FISH.length) msg('図鑑コンプリート!!', '#ffc531', false, 3);
}

// ---------------- reveal (3D fish card) ----------------
// 釣り場と同じ描画装置（renderer）で描く。画像やシェーダーを2回用意しなくて済むので、表示の瞬間に引っかからない
const RV_PR = Math.min(devicePixelRatio, 2);
const rvS = new THREE.Scene();
const roomEnv = () => { rvS.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), .04).texture; };
roomEnv();
const rvL = new THREE.DirectionalLight(0xffffff, 2.2); rvL.position.set(2, 3, 4); rvS.add(rvL);
const rvRim = new THREE.DirectionalLight(0xffffff, 3); rvRim.position.set(-3, 1, -3); rvS.add(rvRim);
const rvC = new THREE.PerspectiveCamera(32, 1, .1, 50); rvC.position.set(0, .1, 2.6);
let rvFish = null, rvT = 0;
// 釣れた画面の背景：水面から差しこむ光の筋、魚の後ろのにじむ光、漂う粒（ぼけた粒と小さな粒）。色はレア度の色、UR は虹色にゆらぐ
// 半分の細かさで描いてから画面いっぱいに広げる（ぼけた光なので見た目は変わらず、軽い）
const bgRT = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false });
const bgU = { uRes: { value: new THREE.Vector2(1, 1) }, uT: { value: 0 }, uCol: { value: new THREE.Color() }, uLR: { value: 0 }, uIn: { value: 0 }, uC: { value: new THREE.Vector2(.5, .63) } };
const bgS = new THREE.Scene(), bgC = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), blitS = new THREE.Scene();
blitS.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
  uniforms: { t: { value: bgRT.texture } }, depthTest: false, depthWrite: false,
  vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}',
  fragmentShader: 'uniform sampler2D t;varying vec2 vUv;void main(){gl_FragColor=vec4(texture2D(t,vUv).rgb,1.);}',
})));
bgS.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
  uniforms: bgU, depthTest: false, depthWrite: false,
  vertexShader: 'void main(){gl_Position=vec4(position.xy,0.,1.);}',
  fragmentShader: `precision highp float;
uniform vec2 uRes,uC;uniform float uT,uLR,uIn;uniform vec3 uCol;
float h1(float n){return fract(sin(n)*43758.5453);}
vec2 h2(vec2 p){return fract(sin(vec2(dot(p,vec2(127.1,311.7)),dot(p,vec2(269.5,183.3))))*43758.5453);}
float n1(float x){float i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(h1(i),h1(i+1.),f);}
float n2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);float a=h2(i).x,b=h2(i+vec2(1,0)).x,c=h2(i+vec2(0,1)).x,d=h2(i+1.).x;return mix(mix(a,b,f.x),mix(c,d,f.x),f.y);}
vec3 hue(float h){return clamp(abs(mod(h*6.+vec3(0,4,2),6.)-3.)-1.,0.,1.);}
float motes(vec2 p,float sc,float sp,float sz,float seed){
  vec2 q=p*sc+vec2(sin(uT*.2+seed)*.3,uT*sp);vec2 c=floor(q),f=fract(q);float o=0.;
  for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){vec2 g=vec2(i,j),r=h2(c+g+seed);
    if(r.x<.55)continue;
    vec2 off=g+.5+.35*vec2(sin(uT*.5+r.y*6.28),cos(uT*.4+r.x*6.28))-f;
    float d=length(off);o+=smoothstep(sz,sz*.15,d)*(.55+.45*sin(uT*(1.+r.y*2.)+r.x*20.));}
  return o;}
void main(){
  vec2 uv=gl_FragCoord.xy/uRes;float asp=uRes.x/uRes.y;
  vec2 p=(uv-uC)*vec2(asp,1.);float r=length(p);
  vec3 tint=uCol;
  if(uLR>.5)tint=mix(vec3(.55,.62,.75),hue(fract(.22*p.x/(r+.25)+.15*p.y+uT*.04)),.42)*.85;
  vec3 col=mix(vec3(.004,.016,.035),vec3(.02,.06,.1),uv.y);
  col+=tint*.16*smoothstep(1.3,0.,r);
  vec2 S=vec2(.12*sin(uT*.11),1.05+.05*sin(uT*.07));vec2 d=p-S;
  float a=atan(d.x,-d.y),dl=length(d);
  float sh=smoothstep(.45,.95,n1(a*11.+uT*.18))*.8+smoothstep(.5,1.,n1(a*27.-uT*.25+7.))*.5+smoothstep(.6,1.,n1(a*61.+uT*.4+3.))*.3;
  sh*=smoothstep(.95,0.,abs(a))*smoothstep(0.,.35,dl)*smoothstep(2.6,.5,dl);
  sh*=.75+.25*n2(vec2(a*8.,dl*2.-uT*.3));
  col+=(tint*.55+vec3(.35,.5,.6))*sh*.32;
  float cs=n2(vec2(uv.x*asp*7.,uv.y*3.+uT*.25))*n2(vec2(uv.x*asp*11.-uT*.2,uv.y*5.));
  col+=tint*smoothstep(.25,.6,cs)*.08*smoothstep(.55,1.,uv.y);
  float g=exp(-r*r*4.)*.32+exp(-r*r*18.)*.14;
  col+=tint*g*(.8+.2*sin(uT*1.3));
  col+=vec3(1.)*exp(-r*r*40.)*uIn*.8;
  float aa=atan(p.y,p.x);
  float br=pow(n1(aa*5.+uT*.08)*n1(aa*13.-uT*.12+4.),1.5);
  col+=tint*br*exp(-r*2.)*.28*(1.+uIn);
  vec3 mc=mix(vec3(.75,.88,1.),tint,.35);
  col+=mc*motes(p,3.,.05,.11,1.)*.07;
  col+=mc*motes(p,7.,.08,.06,7.)*.12;
  col+=mc*motes(p,16.,.12,.05,13.)*.22*smoothstep(1.4,.2,r);
  col*=smoothstep(1.9,.35,length((uv-.5)*vec2(asp,1.)*1.2));
  col+=(h2(gl_FragCoord.xy).x-.5)/255.;
  gl_FragColor=vec4(col,1.);
}`
})));
const rvBox = new THREE.Vector4(), rvOn = () => $('rv').classList.contains('on');
function resizeRV() {
  const rr = $('rv').getBoundingClientRect(); if (!rr.height) return;
  const fr = $('fc').getBoundingClientRect();
  rvC.aspect = fr.width / fr.height; rvC.updateProjectionMatrix();
  rvBox.set(fr.left, innerHeight - fr.bottom, fr.width, fr.height);
  bgRT.setSize(Math.round(innerWidth * RV_PR * .5), Math.round(innerHeight * RV_PR * .5)); bgU.uRes.value.set(bgRT.width, bgRT.height);
  bgU.uC.value.set(.5, 1 - (fr.top + fr.height / 2 - rr.top) / rr.height);   // 光の中心は魚の真ん中
}
// 魚を指（マウス）でなぞって360度回す：横は何周でも、縦は上下から見えるまで
const RV_TURN = .005;   // 指を動かした量に対する回る速さ
let rvYaw = 0, rvPitch = 0, rvVel = 0, rvDrag = null, rvMoved = false, rvTouched = false;
{
  const fc = $('fc');
  fc.addEventListener('pointerdown', e => { rvDrag = { x: e.clientX, y: e.clientY, t: performance.now(), d: 0 }; rvMoved = false; rvVel = 0; fc.setPointerCapture(e.pointerId); });
  fc.addEventListener('pointermove', e => {
    if (!rvDrag) return;
    const dx = e.clientX - rvDrag.x, dy = e.clientY - rvDrag.y, now = performance.now(), dt = Math.max(1, now - rvDrag.t) / 1000;
    rvDrag.d += Math.abs(dx) + Math.abs(dy); if (rvDrag.d > 8) { rvMoved = true; rvTouched = true; }
    rvYaw += dx * RV_TURN;   // 横向きのまま、左右にだけ回す（上や下からは見せない）
    rvVel = rvVel * .5 + (dx * RV_TURN / dt) * .5;
    rvDrag.x = e.clientX; rvDrag.y = e.clientY; rvDrag.t = now;
  });
  const up = () => { if (rvDrag && performance.now() - rvDrag.t > 80) rvVel = 0; rvDrag = null; };
  fc.addEventListener('pointerup', up); fc.addEventListener('pointercancel', up);
}
// 画面の fc の場所に、魚だけを重ねて描く
function drawRV() {
  renderer.autoClear = false; renderer.toneMappingExposure = 1.05; renderer.setViewport(rvBox);
  renderer.clearDepth(); renderer.render(rvS, rvC);
  renderer.setViewport(0, 0, innerWidth, innerHeight); renderer.toneMappingExposure = EXPOSURE; renderer.autoClear = true;
}
function openRV() { document.body.classList.add('rvon'); renderer.setPixelRatio(RV_PR); resizeRV(); }
function closeRV() { document.body.classList.remove('rvon'); renderer.setPixelRatio(prK); renderer.render(scene, camera); }
function renderRV(dt) {
  rvT += dt;
  bgU.uT.value = rvT + 20; bgU.uIn.value = Math.max(0, 1 - rvT / .9);
  renderer.setRenderTarget(bgRT); renderer.render(bgS, bgC); renderer.setRenderTarget(null);
  renderer.render(blitS, bgC);
  if (rvFish) {
    const k = Math.min(rvT / .7, 1), s = eo(k);
    const fit = Math.min(1, rvC.aspect * .8) * 1.15;
    rvFish.scale.setScalar(s * fit * (rvFish.userData.big || 1));
    if (!rvDrag) { rvYaw += rvVel * dt; rvVel *= Math.exp(-2.5 * dt); }   // 指を離した後も少し回り続けて止まる
    const sway = rvTouched ? 0 : 1;                                    // 回したら、ひとりでに揺れるのはやめる
    rvFish.rotation.y = (1 - s) * 6.3 + (Math.sin(rvT * .7) * .45 - .2) * sway + rvYaw;
    rvFish.rotation.x = rvFish.userData.tilt || 0;   // イカは斜め上から見せる（回しても傾きはそのまま）
    rvFish.position.y = Math.sin(rvT * 1.3) * .04;
  }
  waterLook.value.x = rvT; waterLook.value.y = WATER_POWER;   // 釣った後の画面だけ、水中の光を当てる
  drawRV();
  waterLook.value.y = 0;
}
function sparkles(n, col) {
  const rv = $('rv');
  for (let i = 0; i < n; i++) {
    const s = document.createElement('i'); s.className = 'sp';
    const a = Math.random() * 6.28, d = rnd(120, 420);
    s.style.left = '50%'; s.style.top = '42%'; s.style.setProperty('--dx', Math.cos(a) * d + 'px'); s.style.setProperty('--dy', Math.sin(a) * d + 'px');
    s.style.animationDelay = rnd(0, .4) + 's';
    if (col === 'UR') s.style.boxShadow = `0 0 10px 3px hsl(${rnd(0, 360)} 100% 60%)`;
    rv.appendChild(s); setTimeout(() => s.remove(), 2200);
  }
}
// ready：もう準備のできている魚（跳ねた魚をそのまま見せる）。無ければここで用意する
function reveal(f, isNew, fanfare = true, count = 0, ready3D = null) {
  return new Promise(res => {
    const rv = $('rv');
    rv.setAttribute('style', cvars(rc(f.r), 'rc'));
    rv.classList.toggle('top', f.r === 'UR');
    bgU.uCol.value.setRGB(...hx(rc(f.r)).map(v => v / 255)); bgU.uLR.value = f.r === 'UR' ? 1 : 0;
    rv.classList.add('on'); rv.classList.remove('rv-in'); void rv.offsetWidth; rv.classList.add('rv-in');
    if (rvFish) rvS.remove(rvFish);
    const grp = rvFish = new THREE.Group(); rvS.add(grp); rvT = 0;
    grp.userData.big = ['jinbei', 'aoriika', 'kouika'].includes(f.key) ? 1.35 : 1;   // ジンベエザメとイカは釣った後の画面で大きめに見せる
    rvYaw = rvPitch = rvVel = 0; rvDrag = null; rvMoved = rvTouched = false;
    const put = m => {
      if (rvFish !== grp) { m.userData.actor.seen = true; return; }   // もう閉じていたら片づける
      m.rotation.set(0, 0, 0); m.position.set(0, 0, 0); m.userData.actor.setMotion('swim'); grp.add(m);
      if (m.userData.big) grp.userData.big = m.userData.big; if (m.userData.tilt) grp.userData.tilt = m.userData.tilt;   // イカ・エビは見せ方を変える
      rvT = Math.min(rvT, .05);
    };
    if (ready3D) put(ready3D); else prepFish(f, 'swim', false).then(put).catch(() => { });
    openRV(); renderRV(0);
    rv.querySelector('.stars').innerHTML = Array.from({ length: RARITY[f.r].star }, (_, i) => `<i style="animation-delay:${.15 + i * .12}s">★</i>`).join('');
    rv.querySelector('.rk').textContent = f.r;
    rv.querySelector('.nm').textContent = f.name;
    rv.querySelector('.no').textContent = `No.${String(f.id).padStart(3, '0')}　${RARITY[f.r].name}` + (count ? `　釣った数 ${count}` : '');
    rv.querySelector('.cw').classList.toggle('on', !!f.crown);
    rv.querySelector('.newb').classList.toggle('on', !!isNew);
    if (fanfare) { SFX.fanfare(f.r); sparkles(f.r === 'N' ? 8 : 12 + RANKS.indexOf(f.r) * 7, f.r); if (isNew) setTimeout(SFX.newbie, 1000); }
    let ready = false; setTimeout(() => ready = true, 600);
    const close = () => { if (rvMoved) { rvMoved = false; return; } if (!ready) return; rv.removeEventListener('click', close); rv.classList.remove('on'); rvS.remove(rvFish); rvFish = null; closeRV(); res(); };
    rv.addEventListener('click', close);
  });
}

// ---------------- thumbnails (Blenderで事前に描画した画像) ----------------
const thumb = f => thumbURL(f);

// ---------------- 10-pull results ----------------
// 10枚のカードを画面いっぱいに並べる：列×行の組み合わせを試して、いちばん大きく並ぶものを選ぶ
function layoutRS() {
  const rs = $('rs'), g = $('rgrid');
  if (!rs.classList.contains('on')) return;
  const cs = getComputedStyle(rs), gap = 8;
  const W = rs.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  const H = rs.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom) - rs.querySelector('h2').offsetHeight - $('rsOk').offsetHeight - 20 - 4;
  let best = null;
  for (const [c, r] of [[5, 2], [4, 3], [3, 4], [2, 5]]) {
    let w = (W - gap * (c - 1)) / c, h = (H - gap * (r - 1)) / r;
    if (h > w * 1.45) h = w * 1.45;   // 縦長になりすぎない
    if (w > h / 1.05) w = h / 1.05;   // 横長になりすぎない
    if (!best || w * h > best.w * best.h) best = { c, r, w: Math.floor(w), h: Math.floor(h) };
  }
  g.style.gridTemplateColumns = `repeat(${best.c},${best.w}px)`;
  g.style.gridAutoRows = best.h + 'px';
  g.style.gap = gap + 'px';
  g.style.fontSize = Math.max(11, Math.min(22, best.w * .12)) + 'px';
  // 最後の段があまったら真ん中に寄せる
  const rem = 10 % best.c, start = Math.floor((best.c - rem) / 2) + 1;
  [...g.children].forEach((el, i) => el.style.gridColumn = rem && i >= 10 - rem ? String(start + i - (10 - rem)) : '');
}
addEventListener('resize', () => setTimeout(layoutRS, 50));
// 王冠の印（on: 王冠つきで釣った＝金色、まだ＝黒い影）
const CK = on => `<svg class="ck ${on ? 'on' : ''}" viewBox="0 0 28 22" aria-label="${on ? '王冠つきで釣った' : '王冠つきはまだ'}"><path d="M4.6 16.4 2.9 7.6a2 2 0 1 1 1.9-.5l4.6 3.4 3.5-6.2a2.1 2.1 0 1 1 2.2 0l3.5 6.2 4.6-3.4a2 2 0 1 1 1.9.5l-1.7 8.8zM4.8 17.8h18.4v2.6H4.8z"/></svg>`;
function results(list, flags) {
  return new Promise(res => {
    const g = $('rgrid');
    g.innerHTML = list.map((f, i) => `<div class="cx" style="${cvars(rc(f.r))}" data-i="${i}"><div class="in"><div class="bk"></div><div class="fr">${flags[i] ? '<span class="nw">NEW</span>' : ''}${f.crown ? CK(true) : ''}<img alt=""><em>${f.r}</em><b>${f.name}</b></div></div></div>`).join('');
    const cards = [...g.children];
    cards.forEach((c, i) => c.querySelector('img').src = thumb(list[i]));
    $('rs').classList.add('on'); $('rsOk').style.visibility = 'hidden'; layoutRS();
    (async () => {
      await wait(.4);
      for (let i = 0; i < 10; i++) {
        const r = list[i].r, ri = RANKS.indexOf(r);
        if (ri >= 2) await wait(.25);
        cards[i].classList.add('open'); SFX.flip(i);
        if (ri >= 2) { SFX.fanfare(r === 'SR' ? 'R' : r); vib(40); }
        await wait(ri >= 2 ? .45 : .16);
      }
      $('rsOk').style.visibility = 'visible';
    })();
    g.onclick = async e => {
      const c = e.target.closest('.cx'); if (!c || !c.classList.contains('open')) return;
      const i = +c.dataset.i; await reveal(list[i], flags[i], true);
    };
    // カード以外の空いているところを押すと戻る（全部めくれた後）
    $('rs').onclick = e => {
      if (e.target.closest('.cx') || $('rsOk').style.visibility !== 'visible') return;
      $('rs').onclick = null; SFX.click(); $('rs').classList.remove('on'); res();
    };
  });
}

// ---------------- dex ----------------
let tab = 'ALL';
$('tabs').innerHTML = ['ALL', ...RANKS].map(r => `<button data-r="${r}" aria-pressed="${r === 'ALL'}">${r === 'ALL' ? 'すべて' : r}</button>`).join('');
$('tabs').onclick = e => { const b = e.target.closest('button'); if (!b) return; tab = b.dataset.r; SFX.click(); renderDex(); };
let dexJob = 0;
function renderDex() {
  for (const b of $('tabs').children) b.setAttribute('aria-pressed', b.dataset.r === tab);
  const n = FISH.filter(hasFish).length;
  const pc = Math.floor(n / FISH.length * 100);
  $('dxc').textContent = `${n}/${FISH.length}種　${pc}%`;
  $('dxb').style.width = pc + '%';
  // レア度ごとの、王冠つきで釣った種類の数
  $('dxk').innerHTML = CK(true) + RANKS.map(r => {
    const all = FISH.filter(f => f.r === r), k = all.filter(hasCrown).length;
    return `<span class="${k === all.length ? 'full' : ''}" style="${cvars(rc(r))}"><em>${r}</em>${k}/${all.length}</span>`;
  }).join('');
  const list = FISH.filter(f => tab === 'ALL' || f.r === tab);
  const g = $('dgrid');
  g.innerHTML = list.map(f => {
    const got = hasFish(f), n = save.c[f.id];
    return `<button class="dc ${got ? 'got' : ''}" style="${cvars(rc(f.r))}" data-id="${f.id}">${CK(got && hasCrown(f))}<img alt=""><span class="n">No.${String(f.id).padStart(3, '0')}</span><em>${f.r}</em><b>${got ? f.name : '？？？'}</b><span class="ct">${n ? '×' + n : got ? '開放中' : '未発見'}</span></button>`;
  }).join('');
  const job = ++dexJob, imgs = [...g.querySelectorAll('img')];
  let i = 0;
  const step = () => {
    if (job !== dexJob || !$('dx').classList.contains('on')) return;
    const t0 = performance.now();
    while (i < list.length && performance.now() - t0 < 24) { imgs[i].src = thumb(list[i]); i++; }
    if (i < list.length) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
$('dgrid').onclick = e => {
  const c = e.target.closest('.dc'); if (!c) return;
  const f = FISH[c.dataset.id - 1];
  if (!hasFish(f)) { SFX.click(); return; }
  reveal({ ...f, crown: hasCrown(f) }, false, false, save.c[f.id] || 0);   // 王冠つきで釣ったことがあれば王冠を見せる
};
$('dexBtn').onclick = () => { if (busy) return; SFX.click(); $('dx').classList.add('on'); renderDex(); };
$('dxClose').onclick = () => { SFX.click(); $('dx').classList.remove('on'); };

// ---------------- かくつき対策 ----------------
// 景色に透過する素材があるため、three.js は画面とは別に「裏の画用紙」にも描く。そちら用のシェーダーも先に作る
const passRT = new THREE.WebGLRenderTarget(1, 1);
function compileAll(obj) {
  const a = renderer.compileAsync(obj, camera, scene);
  const prev = renderer.getRenderTarget(); renderer.setRenderTarget(passRT);
  const b = renderer.compileAsync(obj, camera, scene);
  renderer.setRenderTarget(prev);
  return Promise.all([a, b]).catch(() => { });
}
// 魚を出す前に描画の準備（シェーダーと画像の転送）を済ませておく
// 一度にやると動きが止まるので、少しずつ分けて進める。jump：釣り場で跳ねる魚の分も用意する
const breathe = () => new Promise(r => setTimeout(r));
async function prepFish(f, motion, jump = true) {
  const m = await buildFish(f, motion);
  await breathe();
  if (jump) await compileAll(m);
  await renderer.compileAsync(m, rvC, rvS);
  await sendTex(m);
  await warmDraw(m);
  return m;
}
// 画像を1枚ずつ送る
async function sendTex(m) {
  const tx = new Set(), add = t => { if (t && t.isTexture && t.image) tx.add(t); };
  m.traverse(o => { for (const mt of [].concat(o.material || [])) {
    for (const k in mt) add(mt[k]);
    const u = renderer.properties.get(mt).uniforms; for (const k in u || {}) add(u[k].value);
  } });
  for (const t of tx) { await breathe(); renderer.initTexture(t); }
}
// 画面のすみの1点に一度描いて、形のデータも送っておく（すぐあとに画面全体を描くので見えない）
const warmDraw = m => new Promise(res => warmQ.push(() => {
  const now = rvFish; if (now) now.visible = false;
  rvS.add(m);
  renderer.autoClear = false; renderer.setViewport(0, 0, 1, 1); renderer.setScissor(0, 0, 1, 1); renderer.setScissorTest(true);
  try { renderer.render(rvS, rvC); } catch (e) { console.warn('warm draw', e); }
  renderer.setScissorTest(false); renderer.setViewport(0, 0, innerWidth, innerHeight); renderer.autoClear = true;
  rvS.remove(m); if (now) now.visible = true;
  res();
}));
// 起動時に、あとで初めて出てくるもの（浮・光の柱・波紋・後光・魚）の描画準備をまとめて済ませる。
// 魚は1匹ずっと持っておく：魚が全部消えると three.js が魚用の描画プログラムを捨て、次に釣った瞬間に作り直して止まるため
let keepFish = null;
async function warmUp() {
  const shown = [];
  const show = o => { if (!o.visible) { o.visible = true; shown.push(o); } };
  bobbers.forEach(b => { show(b.g); show(b.line); }); show(pillar);
  const g = new THREE.Group(); g.position.copy(rig.position); scene.add(g);
  g.add(new THREE.Mesh(new THREE.RingGeometry(.9, 1, 8), ripM.clone()));
  g.add(new THREE.Mesh(new THREE.RingGeometry(.85, 1, 8), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })));
  g.add(new THREE.Sprite(new THREE.SpriteMaterial({ map: RAYS, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false })));
  try {
    keepFish = await buildFish({ ...FISH[0], crown: true }, 'air'); // シーンには入れない（入れると消したときに捨てられる）
    await compileAll(keepFish);
    await renderer.compileAsync(keepFish, rvC, rvS);
    await warmDraw(keepFish);
  } catch (e) { console.warn('warm fish', e); }
  await compileAll(scene);
  renderer.render(scene, camera);
  scene.remove(g); g.traverse(o => { if (o.geometry) o.geometry.dispose(); });
  shown.forEach(o => o.visible = false);
}

// ---------------- 描画が止められたとき ----------------
// iPhone はメモリが足りなくなると描画をいったん止めて、画像を全部捨てることがある。戻ったら写真・まわりの光・影を作り直す
$('c').addEventListener('webglcontextrestored', () => { skyEnv(); roomEnv(); aimSun(); if (aqua) aqua.restored(); photos.forEach(t => { if (t.image) fillPhoto(t); }); });
// 絵を描いた canvas も一緒に消えることがあるので、中身を普通のメモリに写しておく
function keepCanvas(root) {
  const keep = t => { if (t && t.isTexture && t.image instanceof HTMLCanvasElement) { const c = t.image; t.image = c.getContext('2d').getImageData(0, 0, c.width, c.height); } };
  root.traverse(o => { for (const m of [].concat(o.material || [])) { for (const k in m) keep(m[k]); for (const k in m.uniforms || {}) keep(m.uniforms[k].value); } });
}

// ---------------- AQUA（王魚をかざる部屋） ----------------
let aqua = null;
async function openAqua() {
  if (busy || walking) return; SFX.click(); clearMsg(); document.body.classList.add('aqon');
  if (!aqua) aqua = createAqua({
    renderer, save, persist, FISH, buildFish, shrinkFish, thumb, SFX, CK, keepCanvas, exposure: EXPOSURE, tick: updateFish, leave: closeAqua,
    photo: (k, s) => tex(k, s), cardVars: f => cvars(rc(f.r)),
    ready: async (m, cam, sc) => { await renderer.compileAsync(m, cam, sc); await sendTex(m); },
  });
  await aqua.open();
}
function closeAqua() {
  const ks = aqua.close(); document.body.classList.remove('aqon');
  updateFish(0); ks.forEach(dropFish);   // 水槽用に縮めた魚は片づける
  renderer.setPixelRatio(prK); resize(); cullPlants(); renderer.render(scene, camera);
}
$('aqBtn').onclick = openAqua;

// ---------------- buttons ----------------
$('b1').onclick = () => { SFX.click(); fishOnce(); };
$('b10').onclick = () => fishTen();
$('mv').onclick = () => { if (SPOTS.length) walkTo((spotI + 1) % SPOTS.length); };
$('snd').onclick = () => { setSound(!soundOn()); $('snd').textContent = soundOn() ? '音 ON' : '音 OFF'; };
$('go').onclick = () => {
  initAudio();
  $('start').classList.remove('on'); showCtl(true);
  msg('ボタンを押して釣りをはじめよう', '#fff', true, 2.5);
  // 王冠つきの魚の見本（?crown を付けて開いたときだけ。釣った記録には入らない）
  if (/[?&]crown/.test(location.search)) { const f = FISH.find(f => f.key === 'nanyouhagi'); reveal({ ...f, crown: true }, false); }
};

resize(); updateHUD();
renderer.setAnimationLoop(loop);
loaded.then(() => { $('load').textContent = '釣り場を準備中… 99%'; return Promise.race([Promise.all(photos.map(t => t.ready)), sleepMs(20000)]); }).then(warmUp).then(() => keepCanvas(scene)).then(() => { $('load').style.display = 'none'; $('go').style.display = ''; })
  .catch(e => { $('load').textContent = '読み込みに失敗しました: ' + e.message; });
// 確認用（?debug のときだけ中身を見られるようにする）
if (/[?&]debug/.test(location.search)) window.__g = { THREE, scene, camera, rig, clock, step: n => { const g = clock.getDelta; clock.getDelta = () => .05; for (let i = 0; i < n; i++) loop(); clock.getDelta = g; }, renderer, beamMat, water, setSpot, walkTo, SPOTS, sunL, aimSun, FISH, buildFish, scaleLook, waterLook, fits, plants, prepFish, EXPOSURE, rvS, rvC, reveal, photos, openAqua, get aqua() { return aqua; }, bobbers, spray, ripple, setBend: v => { rodBendT = v; } };
