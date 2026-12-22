// AQUA の水槽の中での、魚の大きさ・泳ぎ方・居場所
// Fish Kit の actor に「進む速さ」と「曲がる速さ」を渡して体を動かし、返ってきた速さでそのまま前へ進める（尾の振りと進み方がずれない）
import * as THREE from 'three';
const clamp = THREE.MathUtils.clamp, lerp = THREE.MathUtils.lerp, rr = (a, b) => a + Math.random() * (b - a);
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), set = s => new Set(s.split(' '));

// 実物の大きさ(cm)。ここに無い魚は Fish Kit の値
const CM = {
  aoriika: 40, kouika: 24, tenagaebi: 9, redbee: 3, kuromaguro: 220, kihada: 160, napoleon: 150, shiira: 120, buri: 90, hiramasa: 100, kanpachi: 110, sawara: 90, kue: 100, katsuo: 65,
  tachiuo: 110, gar: 100, silverarowana: 85, asianarowana: 65, kobudai: 80, mahata: 75, utsubo: 75, madai: 65, seabass: 75, madara: 80, hirame: 65, chinanago: 55, nishikianago: 55, gamingchinanago: 55,
};
// 居場所。FLAT：砂に平たく寝る（値は上になる側）、REST：底で休む、LOW：底の近く、HIGH：水面の近く、CALM：ゆっくり泳ぐ
const EEL = set('chinanago nishikianago gamingchinanago'), FLAT = { hirame: -1, makogarei: -1 };
const REST = set('kasago magochi mahaze kamatsuka shimadojou dojou donko yoshinobori otocinclus ainame utsubo unagi maanago mandarin houbou hatahata togecho');
const LOW = set('kijihata akahata kue mahata mebaru amadai minokasago tatsunootoshigo clownloach pandacory sterbai gonzui garra oyanirami kakurekumanomi shirogisu apisto kyusen torafugu kusafugu');
const HIGH = set('sayori hatchet medaka silverarowana asianarowana gar guppy sanma tachiuo katakuchi kibinago');
const CALM = set('ranchu oranda ryukin azumanishiki discus_turq discus_blue discus_red angelfish harisenbon torafugu kusafugu minokasago tsubameuo napoleon kue mahata matoudai managatsuo pearlgourami dwarfgourami');
const CRUISE = set('kuromaguro kihada katsuo buri hiramasa kanpachi sawara shiira saba aji maiwashi urumeiwashi shimaaji');   // 休まず泳ぎつづける

export const cmOf = (key, info) => key === 'jinbei' ? 900 : CM[key] || (info && info.typicalCm) || 25;
// 体の長さ(m)。大きい魚は大きく、小さい魚は小さく。水槽に入りきらない大きさだけ、なだらかに縮める
export function lengthOf(t, key, cm, tall) {
  if (key === 'jinbei') return Math.min(2, t.w * .74, t.d * .86);
  const want = .055 * cm ** .6 * t.k, most = Math.min(t.w * .55, t.d * .95, t.h * .72 / tall);
  return want / (1 + (want / most) ** 4) ** .25;
}
// 体の上下・厚み（体の長さを1として）
function shape(a) {
  if (!a.mesh.root) return { low: -.13, top: .13, thick: .1 };
  const g = a.mesh.root.children[0].levels[0].object.geometry, L = a.mesh.uniforms.uLen.value; if (!g.boundingBox) g.computeBoundingBox();
  return { low: g.boundingBox.min.y / L, top: g.boundingBox.max.y / L, thick: Math.max(-g.boundingBox.min.z, g.boundingBox.max.z) / L };
}
const rockAt = (t, x, z, pad) => t.rocks.find(r => Math.hypot(x - r.x, z - r.z) < r.r + pad);
const ground = (t, x, z) => { let y = t.sandY(x, z); for (const r of t.rocks) { const k = 1 - Math.hypot(x - r.x, z - r.z) / (r.r * 1.25); if (k > 0) y = Math.max(y, t.sandY(r.x, r.z) + r.h * Math.min(1, k * 3)); } return y; };
// 砂の上のあいている場所。ほかの生き物からなるべく離す
function spot(t, f, pad, z0 = -.4) {
  let best = null, bd = -9;
  for (let i = 0; i < 24; i++) {
    const x = rr(-.5, .5) * Math.max(0, t.w - pad * 2), z = rr(z0, .5) * Math.max(0, t.d - pad * 2); let d = Math.min(1, ...t.fish.filter(o => o !== f && (o.kind !== 'swim')).map(o => Math.hypot(x - o.p.x, z - o.p.z) / ((o.l + f.l) * .5)));
    if (rockAt(t, x, z, Math.min(pad, .12))) d -= 3; if (d > bd) { bd = d; best = [x, z]; }
  }
  return best;
}

export function makeFish(t, key, m) {
  const a = m.userData.actor, s = shape(a), cm = cmOf(key, a.info), flat = FLAT[key], eel = EEL.has(key), l = lengthOf(t, key, cm, eel || flat ? .3 : s.top - s.low + .12);
  const g = new THREE.Group(); g.add(m); m.rotation.set(0, 0, 0); g.rotation.order = 'YZX';
  const f = { key, g, m, a, l, cm, s, kind: 'swim', p: new THREE.Vector3(), to: new THREE.Vector3(), yaw: rr(0, 6.3), om: 0, vy: 0, pitch: 0, show: 0, wait: 0, rest: 0, T: rr(0, 50), bl: .3, hold: 0 };
  if (key === 'aoriika' || key === 'kouika') { f.kind = 'squid'; f.v = 0; [f.p.x, f.p.z] = spot(t, f, l * .5, -.1); f.to.copy(f.p); f.p.y = squidY(t, f); return f; }
  if (key === 'tenagaebi' || key === 'redbee') return shrimp(t, f);
  if (eel) return gardenEel(t, f);
  // 尾を振る速さ：小さい魚ほど速く、大きい魚ほどゆっくり
  const giant = key === 'jinbei', len = cm / 100; a.rate = giant ? .3 : clamp(1.8 * cm ** -.25, .45, 1.35);
  f.bl = giant ? .13 : clamp(.5 * Math.sqrt(a.p.cruise / len), .2, .85);
  if (CRUISE.has(key)) f.bl = Math.max(f.bl, .5); if (CALM.has(key)) f.bl = Math.min(f.bl, .2); if (key === 'tatsunootoshigo') f.bl = .1;
  f.bl *= rr(.9, 1.12); f.pause = CRUISE.has(key) || giant ? 0 : .45;
  if (giant || CRUISE.has(key)) a.p.glide *= giant ? 0 : .3;
  f.giant = giant; f.floor = REST.has(key) || !!flat; if (f.floor) { f.pause = 1; f.bl = Math.min(f.bl, .4); }
  if (flat) { m.rotation.x = -flat * Math.PI / 2; s.low = -s.thick; s.top = s.thick; a.crownPose = (c, o) => { c.position.set(o.snout - .13 * o.L, 0, flat * (s.thick + o.r * .9) * o.L + o.off(.13)); c.rotation.set(flat * Math.PI / 2, 0, 0); }; }
  f.band = f.floor ? [0, 0] : giant ? [.3, .46] : LOW.has(key) ? [.06, .34] : HIGH.has(key) ? [.66, .96] : [.2, .88];
  if (giant || l > Math.min(t.d * .3, t.w * .3) && t.w > 2) {   // 大きな魚は、水槽をゆったり回遊する
    const R = Math.max(.06, (t.d / 2 - l * .2 - .08) * (giant ? 1 : rr(.7, 1))), mate = t.fish.find(o => o.loop && o.key === key);
    f.loop = { R, S: Math.max(.02, t.w / 2 - R - l * .36), dir: mate ? mate.loop.dir : Math.random() < .5 ? 1 : -1 }; f.p.set(rr(-1, 1) * f.loop.S, 0, (Math.random() < .5 ? 1 : -1) * R); f.yaw = f.p.z * f.loop.dir > 0 ? 0 : Math.PI;
  } else { pick(t, f); f.p.copy(f.to); }
  pick(t, f); f.p.y = f.floor ? t.sandY(f.p.x, f.p.z) - s.low * l : f.to.y; if (f.floor) f.rest = rr(1, 8);
  a.drive = { speed: 0, turnRate: 0 }; return f;
}

// ---- 泳ぐ魚 ----
const yLim = (t, f) => [ground(t, f.p.x, f.p.z) - f.s.low * f.l + .015, t.h - .05 - (f.s.top + .1) * f.l];
function pick(t, f) {   // 次に向かう所
  const up = f.loop && !f.giant && t.keys.includes('jinbei'), lo = .07 - f.s.low * f.l, hi = Math.max(lo + .02, t.h - .05 - (f.s.top + .1) * f.l), mate = f.cm < 40 && !f.floor && t.fish.find(o => o !== f && o.key === f.key && !o.loop && o.kind === 'swim');
  f.wait = rr(6, 14);
  if (f.floor) { const [x, z] = spot(t, f, f.l * .45); f.to.set(x, t.sandY(x, z), z); return; }
  let bd = -1; const q = new THREE.Vector3();
  for (let i = 0; i < 6; i++) {
    q.set(rr(-.5, .5) * Math.max(0, t.w - f.l), lerp(lo, hi, rr(...(up ? [.85, 1] : f.band))), rr(-.5, .5) * Math.max(0, t.d - f.l * .8));
    const d = Math.min(9, q.distanceTo(f.p) * .7, ...t.fish.filter(o => o !== f && o !== mate).map(o => q.distanceTo(o.to))); if (d > bd) { bd = d; f.to.copy(q); }
  }
  if (mate && Math.random() < .75) { f.to.copy(mate.to); f.to.x += rr(-.6, .6) * f.l; f.to.y = clamp(f.to.y + rr(-.6, .6) * f.l, lo, hi); f.to.z += rr(-.6, .6) * f.l; }   // 同じ種類は、ゆるく群れる
}
function loopAt(f, look) {   // 回遊の道（角の丸い長円）で、少し先の場所
  const { R, S, dir } = f.loop, x = f.p.x * dir, z = f.p.z, C = Math.PI * R, P = 4 * S + 2 * C;
  let u = x > S ? 2 * S + Math.atan2(x - S, z) * R : x < -S ? 4 * S + C + (Math.atan2(-S - x, -z)) * R : z > 0 ? x + S : 2 * S + C + S - x;
  u = ((u + look) % P + P) % P; let ox, oz;
  if (u < 2 * S) { ox = u - S; oz = R; } else if (u < 2 * S + C) { const k = (u - 2 * S) / R; ox = S + Math.sin(k) * R; oz = Math.cos(k) * R; }
  else if (u < 4 * S + C) { ox = S - (u - 2 * S - C); oz = -R; } else { const k = (u - 4 * S - C) / R; ox = -S - Math.sin(k) * R; oz = -Math.cos(k) * R; }
  return [ox * dir, oz];
}
function swimmer(t, f, dt) {
  const { a, l } = f, k = a.rate; f.wait -= dt;
  let tx = f.to.x, tz = f.to.z, go = 1;
  if (f.loop) [tx, tz] = loopAt(f, l * .45);
  let dx = tx - f.p.x, dz = tz - f.p.z; const far = Math.hypot(dx, dz);
  if (f.rest > 0) { f.rest -= dt; go = f.floor ? 0 : .12; if (f.rest <= 0) pick(t, f); }
  else if (f.loop) { if (f.wait < 0) pick(t, f); }
  else if (far < l * (f.floor ? .3 : .55) || f.wait < 0) { if (Math.random() < f.pause) f.rest = f.floor ? rr(5, 15) : rr(1, 4); else pick(t, f); }
  const still = f.floor && f.rest > 0, hx = Math.cos(f.yaw), hz = -Math.sin(f.yaw);
  dx /= far || 1; dz /= far || 1; if (f.rest > 0) { dx = hx; dz = hz; }
  // ガラスが近づいたら、早めに向きを変える
  const A = l * (.5 + f.bl * .9), X = t.w / 2 - .05, Z = t.d / 2 - .05, qx = f.p.x + hx * A, qz = f.p.z + hz * A; let near = 0;
  if (!f.loop && !still) {
    const ox = Math.max(0, Math.abs(qx) - X) / A, oz = Math.max(0, Math.abs(qz) - Z) / A; near = Math.min(1, (ox + oz) * 1.4);
    dx -= Math.sign(qx) * ox * 3; dz -= Math.sign(qz) * oz * 3;
  }
  // ほかの魚をよける
  let py = 0, flee = 0, sx = 0, sz = 0; if (!still && !f.giant) for (const o of t.fish) if (o !== f) {
    if (o.kind === 'swim' && !o.giant && f.l > o.l * 1.6) continue;   // 大きい魚は、小さい魚に道をゆずらない
    // 相手の体を線として、いちばん近い所からの向き
    const ux = Math.cos(o.yaw), uz = -Math.sin(o.yaw), e = o.kind === 'swim' ? clamp((f.p.x - o.p.x) * ux + (f.p.z - o.p.z) * uz, -o.l * .4, o.l * .4) : 0;
    const ax = f.p.x - o.p.x - ux * e, ay = f.p.y - o.p.y, az = f.p.z - o.p.z - uz * e, d = Math.hypot(ax, ay * 1.2, az), rc = (f.l + o.l) * .12 + .04, r = f.l * .5 + (o.giant ? .5 : o.l * .28) + .04;
    if (d < r) { const w = (1 - d / r) * (o.giant ? 2.5 : 1), h = Math.hypot(ax, az) || 1; if (d < rc) { const q = Math.min(1, (1 - d / rc) * 2.5) * (.12 + f.l * .3); sx += ax / h * q; sz += az / h * q; f.p.y += Math.sign(ay || 1) * q * .8 * dt; } if (o.giant) flee = Math.max(flee, w); if (!f.loop) { dx += ax / h * w * 1.6; dz += az / h * w * 1.6; } py += (o.giant && f.loop ? 1 : Math.sign(ay) || (f.T % 2 > 1 ? 1 : -1)) * w; }
  }
  const err = still ? 0 : wrap(Math.atan2(-dz, dx) - f.yaw), most = f.loop ? f.bl / (f.loop.R / l) * 1.7 : .5 + f.bl * 2.2;
  f.om += (clamp(err * (f.loop ? 1.6 : 1.4), -most, most) - f.om) * Math.min(1, dt * (f.loop ? 1.5 : 3)); f.yaw += f.om * dt;
  if (!f.loop) go *= 1 - .5 * Math.min(1, Math.abs(err) / 1.8) - .35 * near; go *= 1 + .5 * Math.min(1, flee);
  a.drive.speed = f.bl * go / k; a.drive.turnRate = f.om / k;
  const v = still ? 0 : a.speed * k * l; f.p.x += (Math.cos(f.yaw) * v + sx) * dt; f.p.z += (sz - Math.sin(f.yaw) * v) * dt;   // sx, sz：触れそうなときに横へ逃げる分
  // 上下：頭を少し上げ下げして、ゆっくり登る・潜る
  const [lo, hi] = yLim(t, f), ty = f.floor ? lo + (still ? -.012 : l * .12) : f.to.y + (f.rest > 0 ? Math.sin(f.T * .9) * .02 * l : 0);
  const vm = Math.max(v * .45, l * .05); f.vy += (clamp((ty - f.p.y) * .8 + py * l * .5, -vm, vm) - f.vy) * Math.min(1, dt * 2); f.p.y += f.vy * dt;
  f.pitch += (clamp(Math.atan2(f.vy, Math.max(v, l * .16)) * .8, -.42, .42) * (still ? 0 : 1) - f.pitch) * Math.min(1, dt * 3);
  // 最後の守り：ガラス・砂・水面から出ない
  const c = Math.abs(Math.cos(f.yaw)), n = Math.abs(Math.sin(f.yaw)), mx = Math.max(0, t.w / 2 - .02 - (c * .5 + n * .1) * l), mz = Math.max(0, t.d / 2 - .02 - (n * .5 + c * .1) * l), e = Math.min(1, dt * 5);
  f.p.x += (clamp(f.p.x, -mx, mx) - f.p.x) * e; f.p.z += (clamp(f.p.z, -mz, mz) - f.p.z) * e; f.p.x = clamp(f.p.x, -mx - .01, mx + .01); f.p.z = clamp(f.p.z, -mz - .01, mz + .01); if (!f.floor) f.p.y += (clamp(f.p.y, lo, Math.max(lo, hi)) - f.p.y) * e; else f.p.y = clamp(f.p.y, lo - .015, lo + l * .4);
  f.g.position.copy(f.p); f.g.rotation.set(0, f.yaw, f.pitch);
}

// ---- イカ：砂のすぐ上を、ひれを波打たせてゆっくりすべる ----
const squidY = (t, f) => ground(t, f.p.x, f.p.z) + f.l * (f.key === 'kouika' ? .17 : .26);
function squid(t, f, dt) {
  f.wait -= dt; let dx = f.to.x - f.p.x, dz = f.to.z - f.p.z; const far = Math.hypot(dx, dz);
  if (f.rest > 0) { f.rest -= dt; if (f.rest <= 0) { const [x, z] = spot(t, f, f.l * .55, -.3); f.to.set(x, 0, z); f.wait = 25; f.back = Math.random() < .3; } }
  else if (far < f.l * .15 || f.wait < 0) f.rest = rr(4, 11);
  const on = f.rest > 0 ? 0 : 1, err = on ? wrap(Math.atan2(-dz, dx) + (f.back ? Math.PI : 0) - f.yaw) : 0;   // ときどき、胴の先のほうへ下がる
  f.om += (clamp(err, -.5, .5) - f.om) * Math.min(1, dt * 2); f.yaw += f.om * dt;
  f.v += (on * f.l * .16 * Math.max(0, Math.cos(err)) * (f.back ? -1 : 1) - f.v) * Math.min(1, dt * 1.2);
  f.p.x = clamp(f.p.x + Math.cos(f.yaw) * f.v * dt, -t.w / 2 + f.l * .3, t.w / 2 - f.l * .3); f.p.z = clamp(f.p.z - Math.sin(f.yaw) * f.v * dt, -t.d / 2 + f.l * .3, t.d / 2 - f.l * .3);
  f.p.y += (squidY(t, f) + Math.sin(f.T * .8) * f.l * .025 - f.p.y) * Math.min(1, dt * 1.5);
  f.g.position.copy(f.p); f.g.rotation.set(0, f.yaw, 0);
}

// ---- エビ：砂の上を自分の脚で歩き、餌をつまむ（歩く動きはキットのもの） ----
function shrimp(t, f) {
  const s = f.a.free(), b = s.body, k = f.l / s.length, X = t.w / 2 - f.l * .55, Z = t.d / 2 - f.l * .55, [x, z] = spot(t, f, f.l * .7, -.1);
  f.kind = 'shrimp'; f.body = b; f.k = k; f.X = X; f.Z = Z; f.show = 1;
  b.groundAt = (x, z) => t.sandY(x * k, z * k) / k; b.blocked = (x, z) => Math.abs(x * k) > X || Math.abs(z * k) > Z || !!rockAt(t, x * k, z * k, f.l * .25);
  b.home.set(x / k * .6, z / k * .6); b.range = b.floorRange = Math.min(1.2, Math.max(X, Z) * .9) / k; b.object.position.set(x / k, b.groundAt(x / k, z / k), z / k); b.baseY = b.object.position.y; b.heading = rr(0, 6.3);
  s.setMotion('auto'); f.p.set(x, t.sandY(x, z) + f.l * .15, z); return f;
}
function crawl(t, f) {
  const o = f.body.object.position, k = f.k; o.x = clamp(o.x, -f.X / k, f.X / k); o.z = clamp(o.z, -f.Z / k, f.Z / k);
  f.p.set(o.x * k, o.y * k + f.l * .15, o.z * k); f.yaw = f.body.heading; f.g.scale.setScalar(f.l);
}

// ---- チンアナゴ：砂の穴から体をのばし、頭を前へ曲げてゆらゆらする ----
function gardenEel(t, f) {
  const { a, m } = f, u = a.mesh.uniforms.uHook.value, bend = rr(1.15, 1.45); f.kind = 'eel'; a.rate = .3; a.drive = { speed: 0, turnRate: 0 };
  m.rotation.z = Math.PI / 2; u.set(bend, .15, .1, 0);   // 頭を曲げる角度、曲げはじめ（口先から）、曲げる長さ
  a.crownPose = (c, o) => { const s = .035, w = u.z, q = Math.min(u.y - s, w), p = u.x * q / w, r = u.y - s - q, R = w / u.x; c.position.set(o.snout + (-u.y + R * Math.sin(p) + r * Math.cos(p) + .022 + o.r * .9) * o.L, (-R * (1 - Math.cos(p)) - r * Math.sin(p)) * o.L, o.off(s)); c.rotation.set(0, 0, -Math.PI / 2); };
  [f.p.x, f.p.z] = spot(t, f, Math.min(f.l * .28, t.w * .2), 0); f.side = Math.random() < .5 ? 0 : 1; f.out = 0; f.vis = rr(.58, .78); f.wait = rr(4, 12); return f;
}
function eel(t, f, dt) {
  f.wait -= dt; if (f.wait < 0) { f.wait = rr(5, 14); f.vis = rr(.5, .8); }
  let want = f.vis; for (const o of t.fish) if (o.kind === 'swim' && o.l > f.l * .8 && Math.hypot(o.p.x - f.p.x, o.p.z - f.p.z) < o.l * .5 + .1 && o.p.y < f.l + o.l * .4) want = .22;   // 大きな魚が近づくと、少し引っこむ
  f.out += clamp(want - f.out, -dt * .35, dt * .16);
  const T = f.T, y = t.sandY(f.p.x, f.p.z), h = Math.max(.02, f.out) * f.l; f.yaw = -(f.side ? Math.PI - .5 : .5) + .5 * Math.sin(T * .13) + .15 * Math.sin(T * .37);
  const lean = .07 * Math.sin(T * .55) + .04 * Math.sin(T * 1.1 + 1), roll = .06 * Math.sin(T * .43 + 2);
  // 砂の穴を支点にして、水の流れにゆれる
  f.g.rotation.set(roll, f.yaw, lean); f.g.position.set(0, h - f.l * .5, 0).applyEuler(f.g.rotation); f.g.position.x += f.p.x; f.g.position.y += y; f.g.position.z += f.p.z; f.p.y = y + h * .6;
}

export function swimFish(t, f, dt) {
  f.T += dt; if (f.kind !== 'shrimp') { f.show = Math.min(1, f.show + dt * 1.6); f.g.scale.setScalar(Math.max(.001, f.l * (1 - (1 - f.show) ** 3))); }
  (f.kind === 'swim' ? swimmer : f.kind === 'squid' ? squid : f.kind === 'eel' ? eel : crawl)(t, f, dt);
}
