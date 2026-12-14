import * as THREE from 'three';
import { Water } from 'three/addons/objects/Water.js';
import { Sky } from 'three/addons/objects/Sky.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { FISH, RARITY, RANKS, buildFish, rollFish } from './fish.js';
import { initAudio, SFX, setSound, soundOn } from './audio.js';

const $ = id => document.getElementById(id);
const rnd = (a, b) => a + Math.random() * (b - a);
const UNLOCK = 30;

// ---------------- save ----------------
const KEY = 'shiosai-fishing-v1';
let save = { c: {}, total: 0 };
try { const s = JSON.parse(localStorage.getItem(KEY)); if (s && s.c) save = s; } catch (e) { }
const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) { } };
const found = () => Object.keys(save.c).length;

// ---------------- renderer / scene ----------------
const renderer = new THREE.WebGLRenderer({ canvas: $('c'), antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = .5;
const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x9fbcd2, .00005);
const camera = new THREE.PerspectiveCamera(62, 1, .05, 30000);
camera.position.set(0, 3.0, .4);
camera.rotation.order = 'YXZ';
scene.add(camera);

const sun = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - 13), THREE.MathUtils.degToRad(166));
const sky = new Sky(); sky.scale.setScalar(20000);
const su = sky.material.uniforms;
su.turbidity.value = 2.6; su.rayleigh.value = 2.2; su.mieCoefficient.value = .004; su.mieDirectionalG.value = .86;
su.sunPosition.value.copy(sun);
const pm = new THREE.PMREMGenerator(renderer);
{ const es = new THREE.Scene(); es.add(sky); scene.environment = pm.fromScene(es).texture; }
scene.add(sky);

scene.add(new THREE.HemisphereLight(0xcfe3ff, 0x40504a, .9));
const sunL = new THREE.DirectionalLight(0xffe2c0, 3.2); sunL.position.copy(sun).multiplyScalar(100); scene.add(sunL);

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
const water = new Water(new THREE.PlaneGeometry(30000, 30000), {
  textureWidth: 512, textureHeight: 512, waterNormals: waterNormals(), sunDirection: sun.clone(),
  sunColor: 0xfff0d0, waterColor: 0x08324a, distortionScale: 3.4, fog: true,
});
water.rotation.x = -Math.PI / 2;
water.material.uniforms.size.value = 1.6;
scene.add(water);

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
    const m = new THREE.SpriteMaterial({ map: texs[i % 3], transparent: true, opacity: rnd(.45, .8), fog: false, depthWrite: false, color: new THREE.Color(1.9, 1.8, 1.7).multiplyScalar(rnd(.85, 1.05)) });
    const s = new THREE.Sprite(m);
    const a = rnd(-Math.PI * .9, Math.PI * .9), r = rnd(5000, 11000);
    s.position.set(Math.sin(a) * r, rnd(1400, 3400), -Math.cos(a) * r);
    const w = rnd(1800, 4200); s.scale.set(w, w * .4, 1);
    scene.add(s); clouds.push(s);
  }
}

// seagulls
const gulls = [];
{
  const wm = new THREE.MeshStandardMaterial({ color: 0xf2f2ee, roughness: .8, side: THREE.DoubleSide });
  const tipM = new THREE.MeshStandardMaterial({ color: 0x3a3e44, roughness: .8, side: THREE.DoubleSide });
  for (let i = 0; i < 6; i++) {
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
    g.scale.setScalar(1.6);
    scene.add(g);
    gulls.push({ g, wings, r: rnd(25, 70), h: rnd(12, 30), sp: rnd(.08, .16) * (Math.random() < .5 ? -1 : 1), ph: rnd(0, 6.28), cx: rnd(-40, 40), cz: rnd(-120, -50), f: rnd(5, 7) });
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

// ---------------- load Blender scene ----------------
const rodPivot = new THREE.Group();
camera.add(rodPivot);
rodPivot.position.set(.36, -.6, -.42);
const ROD = { x: .62, y: .16, z: -.12 };
rodPivot.rotation.set(ROD.x, ROD.y, ROD.z);
let rodTip = null, lamp = null;
const loaded = new Promise((res, rej) => {
  const onLoad = g => {
    const root = g.scene;
    root.traverse(o => {
      if (!o.isMesh) return;
      const n = o.material.name;
      if (n.startsWith('Wood')) {
        if (!o.geometry.attributes.uv) boxUV(o.geometry);
        const m = o.material.clone();
        m.map = WOOD; m.roughness = .9; m.metalness = 0;
        m.color.setHSL(.07, rnd(.12, .25), n === 'WoodDark' ? rnd(.32, .4) : rnd(.62, .74));
        o.material = m;
      }
      if (n === 'Terrain') { const ga = o.geometry.attributes; if (ga.color_1) o.geometry.setAttribute('color', ga.color_1); o.material.vertexColors = true; o.material.roughness = 1; o.material.metalness = 0; o.material.needsUpdate = true; }
      if (n === 'LampGlass') { o.material.emissive = new THREE.Color(0xfff0b0); o.material.emissiveIntensity = 3; lamp = o.material; }
    });
    const rod = root.getObjectByName('Rod');
    rodTip = root.getObjectByName('RodTip');
    rodPivot.add(rod); rod.position.set(0, 0, 0);
    scene.add(root);
    res();
  };
  // Blender で書き出した GLB を base64 JSON として受け取り、復元して読み込む
  (async () => {
    const r = await fetch('assets/scene.json');
    if (!r.ok) throw new Error('scene ' + r.status);
    const total = +r.headers.get('content-length') || 4.6e6, rd = r.body.getReader(), chunks = [];
    let got = 0;
    for (;;) { const { done, value } = await rd.read(); if (done) break; chunks.push(value); got += value.length; $('load').textContent = `海を準備中… ${Math.min(99, Math.round(got / total * 100))}%`; }
    const all = new Uint8Array(got); let o = 0; for (const c of chunks) { all.set(c, o); o += c.length; }
    const txt = new TextDecoder().decode(all);
    const bin = Uint8Array.from(atob(JSON.parse(txt).data), c => c.charCodeAt(0));
    new GLTFLoader().parse(bin.buffer, '', onLoad, rej);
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
const bobbers = [];
function makeBobber() {
  const g = new THREE.Group();
  const red = new THREE.MeshStandardMaterial({ color: 0xe8261a, roughness: .35, emissive: 0x400000 });
  const wht = new THREE.MeshStandardMaterial({ color: 0xf5f5f0, roughness: .35 });
  g.add(new THREE.Mesh(new THREE.SphereGeometry(.16, 16, 8, 0, 6.29, 0, Math.PI / 2), red));
  g.add(new THREE.Mesh(new THREE.SphereGeometry(.16, 16, 8, 0, 6.29, Math.PI / 2, Math.PI / 2), wht));
  const st = new THREE.Mesh(new THREE.CylinderGeometry(.012, .012, .45, 6), new THREE.MeshStandardMaterial({ color: 0xffa41c, emissive: 0x803000 }));
  st.position.y = .28; g.add(st);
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
  for (let i = 0; i < n; i++) {
    const k = pIdx++ % PN;
    pPos[k * 3] = p.x + rnd(-.2, .2); pPos[k * 3 + 1] = p.y + .05; pPos[k * 3 + 2] = p.z + rnd(-.2, .2);
    pVel[k].set(rnd(-1, 1) * spd, rnd(.5, 1) * up, rnd(-1, 1) * spd);
    pCol[k * 3] = col.r; pCol[k * 3 + 1] = col.g; pCol[k * 3 + 2] = col.b; pLife[k] = rnd(.6, 1.3);
  }
}
// ripples
const ripples = [];
const ripM = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .5, depthWrite: false });
function ripple(p, big = 1) {
  const m = new THREE.Mesh(new THREE.RingGeometry(.9, 1, 48), ripM.clone());
  m.rotation.x = -Math.PI / 2; m.position.set(p.x, .03, p.z); scene.add(m);
  ripples.push({ m, t: 0, big });
}
// light pillar
const pillarMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  uniforms: { col: { value: new THREE.Color(1, 1, 1) }, t: { value: 0 }, a: { value: 0 }, rb: { value: 0 } },
  vertexShader: 'varying vec2 vUv;varying vec3 vN;varying vec3 vV;void main(){vUv=uv;vN=normalize(normalMatrix*normal);vec4 mv=modelViewMatrix*vec4(position,1.);vV=normalize(-mv.xyz);gl_Position=projectionMatrix*mv;}',
  fragmentShader: `uniform vec3 col;uniform float t,a,rb;varying vec2 vUv;varying vec3 vN;varying vec3 vV;
  vec3 hue(float h){return clamp(abs(mod(h*6.+vec3(0,4,2),6.)-3.)-1.,0.,1.);}
  void main(){float rim=pow(1.-abs(dot(vN,vV)),1.5);float f=(1.-vUv.y)*(0.55+.45*sin(vUv.y*30.-t*8.));
  vec3 c=mix(col,hue(vUv.y*.8-t*.4+vUv.x),rb);gl_FragColor=vec4(c*(1.4+rim),a*f*(.35+rim));}`,
});
const pillar = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 2.2, 80, 32, 1, true), pillarMat);
pillar.position.y = 40; pillar.visible = false; scene.add(pillar);

// ---------------- tween system ----------------
const tweens = new Set();
const tween = (dur, fn, ease = t => t) => new Promise(res => tweens.add({ t: 0, dur, fn, ease, res }));
const wait = s => tween(s, () => { });
const eo = t => 1 - (1 - t) ** 3, eio = t => t < .5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;

// ---------------- camera look ----------------
let yaw = 0, pitch = -.13, yawT = 0, pitchT = -.13, shake = 0;
{
  let drag = null;
  // タッチ / マウス両対応（古いiOSは Pointer Events がない）
  const pt = e => e.touches ? (e.touches[0] || e.changedTouches[0]) : e;
  const down = e => { const p = pt(e); drag = { x: p.clientX, y: p.clientY, yaw: yawT, pitch: pitchT }; };
  const move = ev => {
    if (!drag) return; const e = pt(ev);
    yawT = THREE.MathUtils.clamp(drag.yaw + (e.clientX - drag.x) * .004, -1.2, 1.2);
    pitchT = THREE.MathUtils.clamp(drag.pitch + (e.clientY - drag.y) * .003, -.6, .35);
  };
  const up = () => drag = null;
  $('c').addEventListener('touchstart', down, { passive: true }); $('c').addEventListener('mousedown', down);
  addEventListener('touchmove', move, { passive: true }); addEventListener('mousemove', move);
  addEventListener('touchend', up); addEventListener('touchcancel', up); addEventListener('mouseup', up);
}
function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false); camera.aspect = w / h;
  camera.fov = w < h ? 72 : 58; camera.updateProjectionMatrix();
  resizeRV();
}
addEventListener('resize', resize);

// ---------------- main loop ----------------
const clock = new THREE.Clock();
const tipW = new THREE.Vector3(), tmp = new THREE.Vector3();
let T = 0;
const waveH = (x, z, t) => .07 * Math.sin(t * 1.3 + x * .35) + .05 * Math.sin(t * .9 + z * .45 + 1.7);
function loop() {
  const dt = Math.min(clock.getDelta(), .05); T += dt;
  for (const tw of [...tweens]) { tw.t += dt; const k = Math.min(tw.t / tw.dur, 1); tw.fn(tw.ease(k), k); if (k >= 1) { tweens.delete(tw); tw.res(); } }
  water.material.uniforms.time.value += dt * .55;
  yaw += (yawT - yaw) * .12; pitch += (pitchT - pitch) * .12;
  shake *= .9;
  camera.rotation.set(pitch + Math.sin(T * .7) * .006 + rnd(-1, 1) * shake * .02, yaw + Math.sin(T * .5) * .008 + rnd(-1, 1) * shake * .02, Math.sin(T * .6) * .004);
  camera.position.y = 3.0 + Math.sin(T * .8) * .012;
  for (const c of clouds) c.position.x += dt * 4;
  for (const b of gulls) {
    const a = b.ph + T * b.sp;
    b.g.position.set(b.cx + Math.cos(a) * b.r, b.h + Math.sin(T * .3 + b.ph) * 2, b.cz + Math.sin(a) * b.r);
    b.g.rotation.set(0, -a + (b.sp > 0 ? 0 : Math.PI), b.sp > 0 ? -.25 : .25);
    const fl = Math.sin(T * b.f + b.ph) * (Math.sin(T * .4 + b.ph) > .2 ? .55 : .08);
    b.wings[0].rotation.z = -fl; b.wings[1].rotation.z = fl;
  }
  if (lamp) lamp.emissiveIntensity = 1.5 + 2.5 * Math.max(0, Math.sin(T * 1.4)) ** 6;
  // bobbers & lines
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
  // particles
  for (let i = 0; i < PN; i++) {
    if (pLife[i] <= 0) continue;
    pLife[i] -= dt; const v = pVel[i]; v.y -= 9.8 * dt;
    pPos[i * 3] += v.x * dt; pPos[i * 3 + 1] += v.y * dt; pPos[i * 3 + 2] += v.z * dt;
    if (pLife[i] <= 0 || pPos[i * 3 + 1] < -.2) { pPos[i * 3 + 1] = -999; pLife[i] = 0; }
  }
  pGeo.attributes.position.needsUpdate = true; pGeo.attributes.color.needsUpdate = true;
  for (const r of [...ripples]) {
    r.t += dt; const s = .3 + r.t * 1.5 * r.big; r.m.scale.setScalar(s); r.m.material.opacity = .4 * (1 - r.t / 1.6);
    if (r.t > 1.6) { scene.remove(r.m); r.m.geometry.dispose(); ripples.splice(ripples.indexOf(r), 1); }
  }
  pillarMat.uniforms.t.value = T;
  if (jumpFish && jumpFish.userData.tail) jumpFish.userData.tail.rotation.y = Math.sin(T * 22) * .5;
  renderer.render(scene, camera);
  if ($('rv').classList.contains('on')) renderRV(dt);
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
  const e = $('edge'); e.style.setProperty('--rc', col); e.style.opacity = on ? 1 : 0; e.classList.toggle('lr', lr);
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
  $('cnt').textContent = n;
  const b = $('b10');
  if (n >= UNLOCK) { b.classList.remove('lock'); $('b10s').textContent = '10匹まとめて'; }
  else { b.classList.add('lock'); $('b10s').textContent = `解放まであと${UNLOCK - n}種`; }
}
let busy = false;
const showCtl = v => $('ctl').classList.toggle('off', !v);

// ---------------- fishing sequences ----------------
async function cast(bs, targets) {
  SFX.whoosh();
  // rod swing back then forward
  await tween(.25, k => rodPivot.rotation.x = ROD.x + .7 * eo(k));
  await tween(.16, k => rodPivot.rotation.x = ROD.x + .7 - 1.1 * k);
  camera.updateMatrixWorld(true); rodTip.getWorldPosition(tipW);
  const start = tipW.clone();
  bs.forEach((b, i) => { b.g.visible = true; b.state = 'fly'; b.taut = 0; b.sink = 0; b.glow.material.opacity = 0; b.pos.copy(start); });
  tween(.4, k => rodPivot.rotation.x = ROD.x - .4 + .4 * eo(k));
  await Promise.all(bs.map((b, i) => wait(i * .07).then(() => tween(.9 + rnd(0, .2), k => {
    b.pos.lerpVectors(start, targets[i], k); b.pos.y = THREE.MathUtils.lerp(start.y, 0, k) + Math.sin(Math.PI * k) * (6 + targets[i].distanceTo(start) * .15);
  }, t => t).then(() => {
    b.state = 'float'; ripple(b.pos); spray(b.pos, 18, new THREE.Color(1, 1, 1), 1.2, 2.5); SFX.splash(.5);
  }))));
}
async function bite(b, col) {
  for (let i = 0; i < 2; i++) { await tween(.12, k => b.sink = Math.sin(Math.PI * k) * .12); await wait(rnd(.2, .45)); }
  SFX.plop(); ripple(b.pos, 1.3); spray(b.pos, 30, col || new THREE.Color(1, 1, 1), 1.5, 3);
  await tween(.15, k => b.sink = .3 * k);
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
async function reelAndJump(b, f, first, many = false) {
  const r = f.r, ri = RANKS.indexOf(r);
  const long = ri >= 3 ? 1.2 : 0;
  b.taut = 1;
  const p0 = b.pos.clone(), p1 = new THREE.Vector3(p0.x * .45, 0, Math.max(p0.z * .45, -12));
  const fi = RANKS.indexOf(first);
  if (fi >= 2 || (many && ri >= 2)) {
    pillar.visible = true; pillarMat.uniforms.col.value.copy(colOf(first)); pillarMat.uniforms.rb.value = 0;
    pillar.position.x = p0.x; pillar.position.z = p0.z; pillar.scale.set(1, .01, 1);
    tween(.5, k => { pillar.scale.y = eo(k); pillarMat.uniforms.a.value = k; });
    SFX.rise(1.4 + long);
  }
  edge(rc(first), ri >= 1);
  SFX.reel(1.6 + long); SFX.roll(1.6 + long);
  const tot = 1.7 + long;
  let upgraded = first === r;
  await tween(tot, (k, raw) => {
    rodPivot.rotation.x = ROD.x - .25 + Math.sin(T * 30) * .03 * (1 + ri * .4);
    rodPivot.rotation.z = ROD.z + Math.sin(T * 7) * .06;
    b.pos.x = THREE.MathUtils.lerp(p0.x, p1.x, k) + Math.sin(T * 9) * .3; b.pos.z = THREE.MathUtils.lerp(p0.z, p1.z, k);
    b.pos.y = -.1 + Math.sin(T * 14) * .05;
    if (Math.random() < .5) spray(b.pos, 1, colOf(first), 1, 2);
    pillar.position.x = b.pos.x; pillar.position.z = b.pos.z;
    shake = Math.max(shake, .3 + ri * .25);
    if (!upgraded && raw > .55) {
      upgraded = true;
      flash('#fff', .85, .5); vib([60, 40, 120]); SFX.hit();
      msg(r === 'LR' ? '伝説の気配…!!' : '!?', rc(r), false, 1);
      pillarMat.uniforms.col.value.copy(colOf(r)); pillarMat.uniforms.rb.value = r === 'LR' ? 1 : 0;
      pillar.visible = true; pillarMat.uniforms.a.value = 1; pillar.scale.y = 1.3;
      edge(rc(r), true, r === 'LR');
    }
  }, t => t);
  if (r === 'LR' && first === r) { pillarMat.uniforms.rb.value = 1; edge(rc(r), true, true); }
  rodPivot.rotation.z = ROD.z;
  // fish jump!
  b.g.visible = false; b.state = 'off';
  jumpFish = new THREE.Group();
  const fm = buildFish(f); fm.rotation.y = -Math.PI / 2; jumpFish.add(fm);
  const size = ri >= 3 ? 3 : ri === 2 ? 1.6 : 1;
  jumpFish.scale.setScalar(size); scene.add(jumpFish);
  const a = b.pos.clone().setY(-.6), top = new THREE.Vector3(b.pos.x * .6, 3.2 + size * .7, b.pos.z * .75), end = new THREE.Vector3(0, 3.1, -1.2);
  SFX.splash(1.2); spray(b.pos, 90, colOf(r), 2.5, 7); spray(b.pos, 60, new THREE.Color(1, 1, 1), 2, 6); ripple(b.pos, 2);
  vib(80);
  const prev = new THREE.Vector3();
  let flashed = false;
  await tween(1.25, k => {
    prev.copy(jumpFish.position);
    if (k < .6) { const t = k / .6; jumpFish.position.lerpVectors(a, top, eo(t)); jumpFish.position.y = a.y + (top.y - a.y) * Math.sin(t * Math.PI / 2); }
    else { const t = (k - .6) / .4; jumpFish.position.lerpVectors(top, end, t * t); }
    if (k > .02) { tmp.copy(jumpFish.position).add(jumpFish.position).sub(prev); jumpFish.lookAt(tmp); }
    jumpFish.rotateZ(Math.sin(T * 10) * .1);
    if (k > .85 && !flashed) { flashed = true; flash(r === 'LR' ? '#ffe9ff' : '#fff', 1, .7); }
  });
  scene.remove(jumpFish); jumpFish = null;
  pillar.visible = false; edge('#fff', false);
  rodPivot.rotation.x = ROD.x;
}
function record(f) {
  const isNew = !save.c[f.id];
  save.c[f.id] = (save.c[f.id] || 0) + 1; save.total++;
  persist();
  return isNew;
}

async function fishOnce() {
  if (busy) return; busy = true; showCtl(false); clearMsg();
  const before = found();
  const f = rollFish(), r = f.r, first = hintFor(r);
  const b = bobbers[0];
  await cast([b], [new THREE.Vector3(rnd(-4, 4), 0, rnd(-28, -21))]);
  msg('アタリを待っています…', '#fff', true, 0);
  await wait(rnd(1.2, 2.2));
  if (RANKS.indexOf(first) >= 1) { glowTo(b, colOf(first), .9); SFX.newbie(); }
  await wait(.7);
  clearMsg();
  await bite(b, colOf(first));
  SFX.hit(); vib([100, 50, 100]); shake = 1;
  msg('HIT!', RANKS.indexOf(first) >= 1 ? rc(first) : '#fff', false, 1);
  await wait(.4);
  await reelAndJump(b, f, first);
  const isNew = record(f);
  await reveal(f, isNew, true);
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
  const tg = list.map((_, i) => new THREE.Vector3(-6.5 + i * 1.45 + rnd(-.4, .4), 0, rnd(-32, -17)));
  await cast(bobbers, tg);
  msg('10本の仕掛けを投げた！', '#fff', true, 0);
  await wait(rnd(1.2, 1.8));
  clearMsg();
  // sequential bites with colour hints
  for (let i = 0; i < 10; i++) {
    const b = bobbers[i], r = list[i].r;
    if (RANKS.indexOf(r) >= 1) glowTo(b, colOf(r), RANKS.indexOf(r) >= 2 ? 1 : .7);
    b.sink = .25; SFX.plop(); ripple(b.pos); spray(b.pos, 14, colOf(r), 1.3, 2.4); vib(20);
    await wait(.17);
  }
  const best = list.reduce((a, f) => RANKS.indexOf(f.r) > RANKS.indexOf(a.r) ? f : a);
  SFX.hit(); shake = 1.2; vib([100, 50, 200]);
  msg('大漁!!', rc(best.r), false, 1.2);
  await wait(.8);
  // reel everything in; the best one jumps
  const bi = list.indexOf(best), bb = bobbers[bi];
  for (const b of bobbers) if (b !== bb) { b.taut = 1; tween(1.2, k => { b.pos.z += .25; b.pos.y = -.2; }).then(() => { b.g.visible = false; b.state = 'off'; }); }
  await reelAndJump(bb, best, hintFor(best.r), true);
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
  if (found() === 100) msg('図鑑コンプリート!!', '#ffc531', false, 3);
}

// ---------------- reveal (3D fish card) ----------------
const rvR = new THREE.WebGLRenderer({ canvas: $('fc'), alpha: true, antialias: true });
rvR.setPixelRatio(Math.min(devicePixelRatio, 2));
rvR.toneMapping = THREE.ACESFilmicToneMapping; rvR.toneMappingExposure = 1.05;
const rvS = new THREE.Scene();
rvS.environment = new THREE.PMREMGenerator(rvR).fromScene(new RoomEnvironment(), .04).texture;
const rvL = new THREE.DirectionalLight(0xffffff, 2.2); rvL.position.set(2, 3, 4); rvS.add(rvL);
const rvRim = new THREE.DirectionalLight(0xffffff, 3); rvRim.position.set(-3, 1, -3); rvS.add(rvRim);
const rvC = new THREE.PerspectiveCamera(32, 1, .1, 50); rvC.position.set(0, .1, 2.6);
let rvFish = null, rvT = 0;
function resizeRV() { const c = $('fc'); rvR.setSize(c.clientWidth || 1, c.clientHeight || 1, false); rvC.aspect = (c.clientWidth || 1) / (c.clientHeight || 1); rvC.updateProjectionMatrix(); }
function renderRV(dt) {
  rvT += dt;
  if (rvFish) {
    const k = Math.min(rvT / .7, 1), s = eo(k);
    const fit = Math.min(1, rvC.aspect * .8) * 1.15;
    rvFish.scale.setScalar(s * fit);
    rvFish.rotation.y = (1 - s) * 6.3 + Math.sin(rvT * .7) * .45 - .2;
    rvFish.rotation.x = Math.sin(rvT * .5) * .08;
    rvFish.position.y = Math.sin(rvT * 1.3) * .04;
    const tl = rvFish.children[0].userData.tail; if (tl) tl.rotation.y = Math.sin(rvT * 6) * .3;
  }
  rvR.render(rvS, rvC);
}
function sparkles(n, col) {
  const rv = $('rv');
  for (let i = 0; i < n; i++) {
    const s = document.createElement('i'); s.className = 'sp';
    const a = Math.random() * 6.28, d = rnd(120, 420);
    s.style.left = '50%'; s.style.top = '42%'; s.style.setProperty('--dx', Math.cos(a) * d + 'px'); s.style.setProperty('--dy', Math.sin(a) * d + 'px');
    s.style.animationDelay = rnd(0, .4) + 's';
    if (col === 'LR') s.style.boxShadow = `0 0 10px 3px hsl(${rnd(0, 360)} 100% 60%)`;
    rv.appendChild(s); setTimeout(() => s.remove(), 2200);
  }
}
function reveal(f, isNew, fanfare = true, count = 0) {
  return new Promise(res => {
    const rv = $('rv');
    rv.setAttribute('style', cvars(rc(f.r), 'rc'));
    rv.classList.toggle('lr', f.r === 'LR');
    rv.classList.add('on'); rv.classList.remove('rv-in'); void rv.offsetWidth; rv.classList.add('rv-in');
    resizeRV();
    if (rvFish) rvS.remove(rvFish);
    rvFish = new THREE.Group(); rvFish.add(buildFish(f)); rvS.add(rvFish); rvT = 0;
    rv.querySelector('.stars').innerHTML = Array.from({ length: RARITY[f.r].star }, (_, i) => `<i style="animation-delay:${.15 + i * .12}s">★</i>`).join('');
    rv.querySelector('.rk').textContent = f.r;
    rv.querySelector('.nm').textContent = f.name;
    rv.querySelector('.no').textContent = `No.${String(f.id).padStart(3, '0')}　${RARITY[f.r].name}` + (count ? `　釣った数 ${count}` : '');
    rv.querySelector('.newb').classList.toggle('on', !!isNew);
    if (fanfare) { SFX.fanfare(f.r); sparkles(f.r === 'N' ? 12 : 20 + RANKS.indexOf(f.r) * 14, f.r); if (isNew) setTimeout(SFX.newbie, 1000); }
    let ready = false; setTimeout(() => ready = true, 600);
    const close = () => { if (!ready) return; rv.removeEventListener('click', close); rv.classList.remove('on'); rvS.remove(rvFish); rvFish = null; res(); };
    rv.addEventListener('click', close);
  });
}

// ---------------- thumbnails ----------------
const thR = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
thR.setSize(240, 160); thR.toneMapping = THREE.ACESFilmicToneMapping;
const thS = new THREE.Scene();
thS.environment = rvS.environment ? new THREE.PMREMGenerator(thR).fromScene(new RoomEnvironment(), .04).texture : null;
const thL = new THREE.DirectionalLight(0xffffff, 2); thL.position.set(1, 2, 3); thS.add(thL);
const thC = new THREE.PerspectiveCamera(30, 1.5, .1, 20); thC.position.set(0, .05, 2.2);
const SIL = new THREE.MeshBasicMaterial({ color: 0x1d3446, side: THREE.DoubleSide });
const thumbs = new Map();
function thumb(f, sil = false) {
  const key = f.id + (sil ? 's' : '');
  if (thumbs.has(key)) return thumbs.get(key);
  const m = buildFish(f, sil ? SIL : null); m.rotation.y = -.25; m.scale.multiplyScalar(1.05);
  thS.add(m); thR.render(thS, thC); thS.remove(m);
  m.traverse(o => { if (o.isMesh) { o.geometry.dispose(); if (!sil) [].concat(o.material).forEach(x => { x.map && x.map.dispose(); x.dispose(); }); } });
  const url = thR.domElement.toDataURL('image/png');
  thumbs.set(key, url); return url;
}

// ---------------- 10-pull results ----------------
function results(list, flags) {
  return new Promise(res => {
    const g = $('rgrid');
    g.innerHTML = list.map((f, i) => `<div class="cx" style="${cvars(rc(f.r))}" data-i="${i}"><div class="in"><div class="bk"></div><div class="fr">${flags[i] ? '<span class="nw">NEW</span>' : ''}<img alt=""><em>${f.r}</em><b>${f.name}</b></div></div></div>`).join('');
    const cards = [...g.children];
    cards.forEach((c, i) => c.querySelector('img').src = thumb(list[i]));
    $('rs').classList.add('on'); $('rsOk').style.visibility = 'hidden';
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
    $('rsOk').onclick = () => { SFX.click(); $('rs').classList.remove('on'); res(); };
  });
}

// ---------------- dex ----------------
let tab = 'ALL';
$('tabs').innerHTML = ['ALL', ...RANKS].map(r => `<button data-r="${r}" aria-pressed="${r === 'ALL'}">${r === 'ALL' ? 'すべて' : r}</button>`).join('');
$('tabs').onclick = e => { const b = e.target.closest('button'); if (!b) return; tab = b.dataset.r; SFX.click(); renderDex(); };
let dexJob = 0;
function renderDex() {
  for (const b of $('tabs').children) b.setAttribute('aria-pressed', b.dataset.r === tab);
  const n = found();
  $('dxc').textContent = `${n}/100種　${n}%`;
  $('dxb').style.width = n + '%';
  const list = FISH.filter(f => tab === 'ALL' || f.r === tab);
  const g = $('dgrid');
  g.innerHTML = list.map(f => {
    const got = !!save.c[f.id];
    return `<button class="dc ${got ? 'got' : ''}" style="${cvars(rc(f.r))}" data-id="${f.id}"><img alt=""><span class="n">No.${String(f.id).padStart(3, '0')}</span><em>${f.r}</em><b>${got ? f.name : '？？？'}</b><span class="ct">${got ? '×' + save.c[f.id] : '未発見'}</span></button>`;
  }).join('');
  const job = ++dexJob, imgs = [...g.querySelectorAll('img')];
  let i = 0;
  const step = () => {
    if (job !== dexJob || !$('dx').classList.contains('on')) return;
    const t0 = performance.now();
    while (i < list.length && performance.now() - t0 < 24) { imgs[i].src = thumb(list[i], !save.c[list[i].id]); i++; }
    if (i < list.length) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
$('dgrid').onclick = e => {
  const c = e.target.closest('.dc'); if (!c) return;
  const f = FISH[c.dataset.id - 1];
  if (!save.c[f.id]) { SFX.click(); return; }
  reveal(f, false, false, save.c[f.id]);
};
$('dexBtn').onclick = () => { if (busy) return; SFX.click(); $('dx').classList.add('on'); renderDex(); };
$('dxClose').onclick = () => { SFX.click(); $('dx').classList.remove('on'); };

// ---------------- buttons ----------------
$('b1').onclick = () => { SFX.click(); fishOnce(); };
$('b10').onclick = () => fishTen();
$('snd').onclick = () => { setSound(!soundOn()); $('snd').textContent = soundOn() ? '音 ON' : '音 OFF'; };
$('go').onclick = () => {
  initAudio();
  $('start').classList.remove('on'); showCtl(true);
  msg('ボタンを押して釣りをはじめよう', '#fff', true, 2.5);
};

resize(); updateHUD();
renderer.setAnimationLoop(loop);
loaded.then(() => { $('load').style.display = 'none'; $('go').style.display = ''; })
  .catch(e => { $('load').textContent = '読み込みに失敗しました: ' + e.message; });
