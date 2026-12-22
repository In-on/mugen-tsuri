// 頭の上の王冠（ごく稀に釣れる「王冠つき」の魚用）。形・宝石・光はすべてここで作る
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

const TAU = Math.PI * 2, N = 8;                      // 山の数（大小を交互に）
const tall = i => i % 2 === 0;
// 半径1の王冠。高さ h のところの半径（上に向かって少し開く）
const flare = h => 1 + .2 * h * h + .03 * h;
// 角度 a での山の高さ
function edgeH(a) {
  const x = a / TAU * N, i = Math.round(x), d = Math.abs(x - i) * 2;   // d: 0=山の先 1=谷
  const top = tall(((i % N) + N) % N) ? 1.22 : .86;
  return .46 + (top - .46) * Math.pow(1 - d, 1.55);
}
const at = (a, h, r = flare(h)) => new THREE.Vector3(Math.sin(a) * r, h, Math.cos(a) * r);

function wall(off) {                                  // 山の並んだ壁（off: 厚みの分だけ内外にずらす）
  const U = 128, V = 8, p = [], ix = [];
  for (let j = 0; j <= V; j++) for (let i = 0; i <= U; i++) {
    const a = i / U * TAU, h = .2 + (edgeH(a) - .2) * j / V, q = at(a, h, flare(h) + off);
    p.push(q.x, q.y, q.z);
  }
  for (let j = 0; j < V; j++) for (let i = 0; i < U; i++) {
    const k = j * (U + 1) + i, l = k + U + 1;
    if (off > 0) ix.push(k, k + 1, l, l, k + 1, l + 1); else ix.push(k, l, k + 1, l, l + 1, k + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); g.computeVertexNormals();
  return g;
}
class Edge extends THREE.Curve { getPoint(t, o = new THREE.Vector3()) { const a = t * TAU; return o.copy(at(a, edgeH(a))); } }

function glowTex(rays) {                              // やわらかい光の玉／星の光条
  const S = 256, c = document.createElement('canvas'); c.width = c.height = S;
  const x = c.getContext('2d'), m = S / 2;
  const g = x.createRadialGradient(m, m, 0, m, m, m);
  if (!rays) { g.addColorStop(0, 'rgba(255,236,170,1)'); g.addColorStop(.1, 'rgba(255,200,80,.7)'); g.addColorStop(.4, 'rgba(255,160,25,.2)'); g.addColorStop(1, 'rgba(255,150,20,0)'); x.fillStyle = g; x.fillRect(0, 0, S, S); }
  else {
    g.addColorStop(0, 'rgba(255,244,200,1)'); g.addColorStop(.25, 'rgba(255,205,85,.6)'); g.addColorStop(1, 'rgba(255,170,40,0)');
    x.fillStyle = g; x.translate(m, m); x.globalCompositeOperation = 'lighter';
    for (let i = 0; i < rays; i++) {
      x.save(); x.rotate(i / rays * TAU); x.translate(-m, -m);
      const L = m * (i % 2 ? .62 : 1), w = i % 2 ? 3 : 5;
      x.beginPath(); x.moveTo(m - w, m); x.quadraticCurveTo(m, m - w, m, m - L); x.quadraticCurveTo(m, m - w, m + w, m); x.fill(); x.restore();
    }
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

let kit = null;                                       // 形と材質は使い回す
function parts() {
  if (kit) return kit;
  const gold = new THREE.MeshStandardMaterial({ color: 0xffb938, metalness: 1, roughness: .2, envMapIntensity: 1.5 });
  const trim = new THREE.MeshStandardMaterial({ color: 0xffd166, metalness: 1, roughness: .12, envMapIntensity: 1.8 });
  // 内側は中の光に照らされて、下ほど明るく金色に光る
  const inner = new THREE.MeshStandardMaterial({ color: 0xffb938, metalness: .7, roughness: .35, emissive: 0xff9408, emissiveIntensity: .55, side: THREE.DoubleSide });
  const gem = (color, e) => new THREE.MeshPhysicalMaterial({ color, metalness: 0, roughness: .04, clearcoat: 1, clearcoatRoughness: .02, emissive: color, emissiveIntensity: e, envMapIntensity: 1.1, flatShading: true });
  const G = new THREE.Group(), add = (g, m, p, s = 1) => { const o = new THREE.Mesh(g, m); if (p) o.position.copy(p); if (s.isVector3) o.scale.copy(s); else o.scale.setScalar(s); G.add(o); return o; };
  add(wall(.03), gold); add(wall(-.03), inner);
  add(new THREE.TubeGeometry(new Edge(), 144, .048, 6, true), trim);
  // 帯：上下に丸いふち、あいだは少しくぼむ
  const prof = [[.94, 0], [1.05, -.01], [1.1, .03], [1.1, .07], [1.06, .1], [1.055, .26], [1.09, .29], [1.09, .33], [1.05, .36], [.96, .35], [.94, 0]].map(q => new THREE.Vector2(...q));
  add(new THREE.LatheGeometry(prof, 64), gold);
  add(new THREE.CylinderGeometry(1, .97, .24, 64), inner, new THREE.Vector3(0, .15, 0));   // 底をふさぐ（背びれや頭が中に見えないように）
  add(new THREE.CircleGeometry(.98, 64).rotateX(Math.PI / 2), gold, new THREE.Vector3(0, .012, 0));   // 下から見える底は光らない金
  const ball = new THREE.SphereGeometry(1, 12, 9), cut = new THREE.IcosahedronGeometry(1, 1), ring = new THREE.TorusGeometry(1, .2, 6, 18);
  const red = gem(0xb00012, .12), blue = gem(0x0a2fd0, .12), clear = gem(0xf4fbff, .18);
  const beads = new THREE.InstancedMesh(new THREE.SphereGeometry(.026, 6, 4), trim, 96), M = new THREE.Matrix4();
  for (let i = 0; i < 48; i++) { const a = i / 48 * TAU; M.setPosition(at(a, .05, 1.105)); beads.setMatrixAt(i, M); M.setPosition(at(a, .31, 1.095)); beads.setMatrixAt(i + 48, M); }
  beads.frustumCulled = false; G.add(beads);
  const setGem = (a, h, r, w, t, m) => {              // 金の枠に入った宝石
    const p = at(a, h, r), b = add(ring, trim, p, new THREE.Vector3(w * 1.12, t * 1.12, w)); b.rotation.y = a;
    const g = add(cut, m, p, new THREE.Vector3(w, t, w * .6)); g.rotation.y = a;
  };
  for (let i = 0; i < N; i++) {
    const a = i / N * TAU, h = edgeH(a), T = tall(i);
    add(ball, trim, at(a, h + .07), T ? .105 : .08);
    setGem(a, .18, 1.07, T ? .12 : .085, T ? .088 : .085, T ? red : clear);
    if (T) setGem(a, .62, flare(.62) + .035, .085, .13, blue);
    else setGem(a, .52, flare(.52) + .035, .055, .055, red);
  }
  // 材質ごとに1つの形へまとめて、描く回数を減らす
  const by = new Map(), G1 = new THREE.Group();
  for (const o of G.children) {
    o.updateMatrix();
    const put = (geo, m) => { const g = geo.index ? geo.toNonIndexed() : geo.clone(); g.deleteAttribute('uv'); g.applyMatrix4(m); if (!by.has(o.material)) by.set(o.material, []); by.get(o.material).push(g); };
    if (o.isInstancedMesh) for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, M); put(o.geometry, M); } else put(o.geometry, o.matrix);
  }
  for (const [m, gs] of by) G1.add(new THREE.Mesh(mergeVertices(mergeGeometries(gs)), m));
  // 光
  const addM = o => ({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, ...o });
  const beamG = new THREE.CylinderGeometry(1.75, .8, 2.3, 48, 1, true); beamG.translate(0, 1.45, 0);
  return kit = { G: G1, addM, beamG, halo: glowTex(0), star: glowTex(12), floor: new THREE.CircleGeometry(.95, 40).rotateX(-Math.PI / 2) };
}

// 半径1・高さ約1.3 の王冠。update(dt) で光がゆらめき、金の粒が立ちのぼる
export function createCrown() {
  const K = parts(), o = new THREE.Group(), t = { value: Math.random() * 20 };
  const body = K.G.clone(); o.add(body);
  const beam = new THREE.Mesh(K.beamG, new THREE.ShaderMaterial(K.addM({
    side: THREE.DoubleSide, uniforms: { t },
    vertexShader: 'varying vec2 vUv;varying float vF;void main(){vUv=uv;vec4 p=modelViewMatrix*vec4(position,1.);vec3 n=normalize(normalMatrix*normal);vF=abs(dot(n,normalize(p.xyz)));gl_Position=projectionMatrix*p;}',
    fragmentShader: `uniform float t;varying vec2 vUv;varying float vF;
      void main(){float a=vUv.x*6.2831853;
        float r=.5+.5*sin(a*9.+t*.7);r*=.55+.45*sin(a*5.-t*1.1+1.);r+=.35*(.5+.5*sin(a*17.+t*.5));
        float s=pow(1.-vUv.y,2.2)*smoothstep(0.,.1,vUv.y)*pow(vF,1.6);
        gl_FragColor=vec4(mix(vec3(1.,.62,.12),vec3(1.,.9,.55),1.-vUv.y),s*(.16+.55*r));}`,
  })));
  beam.renderOrder = 6;
  const floor = new THREE.Mesh(K.floor, new THREE.MeshBasicMaterial(K.addM({ map: K.halo, color: 0xffa830 }))); floor.position.y = .3; floor.scale.setScalar(1.2);
  const spr = (map, s, op, front) => { const m = new THREE.Sprite(new THREE.SpriteMaterial(K.addM({ map, opacity: op, depthTest: !front }))); m.position.y = .72; m.scale.setScalar(s); m.renderOrder = front ? 8 : 7; return m; };
  const core = spr(K.halo, 1.9, .75), star = spr(K.star, 3, 1), bloom = spr(K.halo, 5.2, .34, true), star2 = spr(K.star, 2.3, .55, true);
  const n = 26, pos = new Float32Array(n * 3), sd = Array.from({ length: n }, () => [Math.random() * TAU, Math.random(), .25 + Math.random() * .6, .25 + Math.random() * .35]);
  const al = new Float32Array(n), pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); pg.setAttribute('al', new THREE.BufferAttribute(al, 1));
  const dust = new THREE.Points(pg, new THREE.ShaderMaterial(K.addM({
    uniforms: { map: { value: K.star }, px: { value: 1 } },
    vertexShader: 'attribute float al;uniform float px;varying float v;void main(){v=al;vec4 p=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*p;float s=length(modelMatrix[1].xyz);gl_PointSize=px*s*projectionMatrix[1][1]*(.12+.28*al)/-p.z;}',
    fragmentShader: 'uniform sampler2D map;varying float v;void main(){vec4 c=texture2D(map,gl_PointCoord);gl_FragColor=vec4(vec3(1.,.86,.45),c.a*v);}',
  })));
  dust.renderOrder = 8;
  dust.onBeforeRender = r => { dust.material.uniforms.px.value = r.domElement.height * .5; };
  o.add(floor, beam, core, star, bloom, star2, dust);
  o.traverse(m => { m.frustumCulled = false; });
  return {
    object: o,
    update(dt) {
      body.rotation.y += dt * .5;                     // ゆっくり回る（約12秒で1周）
      const T = t.value += dt, b = 1 + .1 * Math.sin(T * 2.6) + .06 * Math.sin(T * 5.3 + 1);
      core.scale.setScalar(1.9 * b); bloom.material.opacity = .32 * b;
      star.material.rotation = T * .25; star.scale.setScalar(3 * b); star2.material.rotation = -T * .16; star2.scale.setScalar(2.3 * (2 - b));
      for (let i = 0; i < n; i++) {
        const [a, p, r, sp] = sd[i], k = (p + T * sp * .5) % 1, R = r * (1 + k * .9), w = a + T * .5;
        pos[i * 3] = Math.sin(w) * R; pos[i * 3 + 1] = .4 + k * 2.1; pos[i * 3 + 2] = Math.cos(w) * R;
        al[i] = Math.sin(Math.PI * k) * (.6 + .4 * Math.sin(T * 7 + a * 9));
      }
      pg.attributes.position.needsUpdate = pg.attributes.al.needsUpdate = true;
    },
    dispose() { o.traverse(m => { if (m.isMesh && m !== beam && m !== floor) return; if (m.material) m.material.dispose(); }); pg.dispose(); },
  };
}

// 王冠の位置は頭の形から自動で決める。合わない魚だけここで直す
// （s: 口先からの割合、r: 体長に対する王冠の半径、lean: 頭の傾きにどれだけ合わせるか、gap: 頭から浮かせる高さ（王冠の半径に対する割合）、dy: さらに上げる量（体長に対する割合））
const FIT = { fueyakko: { s: .3, r: .065 }, sayori: { s: .22 }, gar: { s: .22 } };
export const fits = new Map();
function fitOf(a) {
  const id = a.info.id;
  if (fits.has(id)) return fits.get(id);
  const geo = a.mesh.root.children[0].levels[0].object.geometry, u = a.mesh.uniforms, L = u.uLen.value, snout = u.uSnout.value;
  const P = geo.attributes.position, F = geo.attributes._fin, Q = 60, top = new Float32Array(Q).fill(-9), low = new Float32Array(Q).fill(9), all = new Float32Array(Q).fill(-9);
  for (let i = 0; i < P.count; i++) {                 // 口先から順に、体のてっぺん・底・ヒレも含めたてっぺん（体長を1として）
    const k = Math.floor((snout - P.getX(i)) / L * 100), y = P.getY(i) / L;
    if (k < 0 || k >= Q) continue;
    all[k] = Math.max(all[k], y);
    if (Math.floor(F.getX(i) + .5) === 0) { top[k] = Math.max(top[k], y); low[k] = Math.min(low[k], y); }
  }
  const span = (t, p, q) => { let m = -9; for (let k = Math.max(0, Math.floor(p * 100)); k <= Math.min(Q - 1, Math.ceil(q * 100)); k++) m = Math.max(m, t[k]); return m; };
  const near = q => span(top, q - .012, q + .012);
  // 大きさは頭の高さ（目のあたり）に合わせる：頭の小さい魚には小さく、大きい魚には大きく
  let head = 0; for (let k = 10; k <= 16; k++) head += Math.max(0, top[k] - low[k]) / 7;
  const f = FIT[id] || {}, r = f.r ?? THREE.MathUtils.clamp(.02 + .33 * head, .04, .105);
  const sp = f.s ?? .08 + r, lean = f.lean ?? .6, d = r * .75;
  const slope = THREE.MathUtils.clamp(Math.atan2(near(sp - d) - near(sp + d), 2 * d), -.2, .75) * lean, body = near(sp);
  // 王冠の真下にあるヒレ（背びれなど）にも触れない高さにする
  let y = body + r * (f.gap ?? .85);
  for (let q = sp - r * 1.1; q <= sp + r * 1.1; q += .01) y = Math.max(y, span(all, q, q) + (sp - q) * -Math.tan(slope) + r * .3);
  y = Math.min(y, body + r * 2.6) + (f.dy || 0);
  const o = { head, s: sp, r, slope, body, up: y - body };
  fits.set(id, o);
  return o;
}

// 魚（Fish Kit の actor）の頭の少し上に王冠を浮かべる。体はシェーダーで曲がるので、同じ式で頭の位置と向きを計算して付いていく
export function wearCrown(a) {
  const lod = a.mesh.root.children[0], u = a.mesh.uniforms, L = u.uLen.value, snout = u.uSnout.value;
  const { s, r, slope, body, up: lift } = fitOf(a);
  const c = createCrown(), g = new THREE.Group(), tip = new THREE.Group();
  g.add(tip); tip.add(c.object); lod.add(g);
  tip.rotation.z = slope; c.object.scale.setScalar(r * L); c.object.rotation.y = Math.PI / 8;
  const E = u.uEnv.value, sm = (x, p, q) => { x = THREE.MathUtils.clamp((x - p) / (q - p), 0, 1); return x * x * (3 - 2 * x); };
  const off = q => {                                  // fish-kit.js の SWIM_BODY と同じ横ゆれ
    const w = u.uSwim.value, nk = u.uNeck.value, amp = w.y * u.uSwimAmp.value, W = nk.z - nk.y;
    const S = q <= nk.y ? 0 : q >= nk.z ? .5 * W + q - nk.z : (v => W * (v * v * v - .5 * v * v * v * v))((q - nk.y) / W);
    const A0 = E.x * u.uHead.value + E.y * q + E.z * q * q, A1 = (E.x + E.y + E.z) * (.25 + .75 * Math.pow(Math.max(q, 0), 1.6));
    const A = THREE.MathUtils.lerp(A0, A1, THREE.MathUtils.clamp(u.uPower.value, 0, 1)), bx = (q - .35) * L, sx = .35 * L;
    return -L * nk.x * S + L * amp * A * Math.sin(TAU * (q / u.uLam.value - w.x)) + .5 * w.z * bx * bx + .5 * nk.w * (bx * bx - sx * sx);
  };
  const up = a.update.bind(a), end = a.dispose.bind(a);
  let T = 0;
  const pose = () => {
    if (a.crownPose) { tip.rotation.z = 0; a.crownPose(g, { s, r, L, snout, off }); return; }   // 立っている・寝ている魚
    g.position.set(snout - s * L, (body + lift + .07 * r * Math.sin(T * 1.6)) * L, off(s));   // ゆっくり上下に漂う
    g.rotation.y = Math.atan2(off(s + .02) - off(s - .02), .04 * L); };
  a.update = dt => { up(dt * (a.rate || 1)); T += dt; pose(); c.update(dt); };   // rate：体の動きの速さ（水槽の魚だけ）
  a.dispose = () => { c.dispose(); lod.remove(g); end(); };
  pose(); c.update(0);
  return c;
}

// イカ・エビ用：体が動いても真ん中にいるので、決まった場所に浮かべる（x, y, r は体長に対する割合）
// body：体の骨。泳いだり向きを変えたりしても、いつも頭の上に来るように、体といっしょに動かす
const relTo = (o, top, m) => { m.identity(); for (; o !== top; o = o.parent) { o.updateMatrix(); m.premultiply(o.matrix); } return m; };
export function floatCrown(a, parent, body, x, y, r, lean = 0) {
  const c = createCrown(), o = c.object, up = a.update, end = a.dispose;
  let T = 0;
  const m = new THREE.Matrix4(), at = new THREE.Vector3(x, y, 0).applyMatrix4(relTo(body, parent, m).invert());
  const pose = () => { o.position.copy(at).applyMatrix4(relTo(body, parent, m)); o.position.y += .07 * r * Math.sin(T * 1.6); };
  parent.add(o); o.scale.setScalar(r); o.rotation.set(0, Math.PI / 8, lean, 'ZYX');
  a.update = dt => { up(dt); T += dt; pose(); c.update(dt); };
  a.dispose = () => { c.dispose(); parent.remove(o); end(); };
  pose(); c.update(0);
}
