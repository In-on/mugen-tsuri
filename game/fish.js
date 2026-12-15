// 魚データと3Dモデル読み込み
// モデル・テクスチャ: なちゃっと水族館 (https://cda-social.github.io/aquarium/) の CC0 素材
import * as THREE from 'three';
import * as KIT from './fish-kit.js';
import DATA from './fishdata.js';

export const RARITY = {
  N: { c: '#b4c0cb', w: 52, star: 1, name: 'ノーマル' },
  R: { c: '#3fa9ff', w: 30, star: 2, name: 'レア' },
  SR: { c: '#c47bff', w: 13, star: 3, name: 'スーパーレア' },
  UR: { c: '#ffc531', w: 4.2, star: 4, name: 'ウルトラレア' },
  LR: { c: '#ff5ad0', w: 0.8, star: 5, name: 'レジェンドレア' },
};
export const RANKS = ['N', 'R', 'SR', 'UR', 'LR'];

// 図鑑の並び: レアリティ順 → 元の並び
const order = DATA.map((d, i) => [d, i]).sort((a, b) => RANKS.indexOf(a[0][2]) - RANKS.indexOf(b[0][2]) || a[1] - b[1]);
export const FISH = order.map(([[key, name, r]], i) => ({ id: i + 1, key, name, r }));
export const BY_ID = Object.fromEntries(FISH.map(f => [f.id, f]));
export const thumbURL = f => `thumbs/${f.key}.webp`;

// 魚の表示は Fish Kit（なちゃっと水族館, CC0）でする。
// 読み込み後にヒレのふち・口先・尾の付け根を整え、半透明のヒレを重ね、体とヒレを波のように動かす。
const cache = new Map();
export function loadFish(f) {
  if (cache.has(f.key)) return cache.get(f.key);
  const p = KIT.loadFish('fish/v2/', [f.key]).then(() => {
    if (!KIT.FISH.some(x => x.id === f.key)) throw new Error('no fish ' + f.key);
  });
  p.catch(() => cache.delete(f.key));
  cache.set(f.key, p);
  return p;
}
// 動いている魚（シーンに入っている間だけ毎フレーム動かす）
const live = new Set();
const inScene = o => { while (o.parent) o = o.parent; return o.isScene; };
export function updateFish(dt) {
  for (const a of live) {
    if (inScene(a.object)) { a.seen = true; a.update(dt); }
    else if (a.seen) { live.delete(a); a.dispose(); }
  }
}
// 長さ1・中心原点・頭が+X の魚を返す。fish.userData.actor.setMotion('air') などで動きを変えられる
export async function buildFish(f, motion = 'swim') {
  await loadFish(f);
  const a = KIT.createFish(f.key, 100);
  a.setMotion(motion);
  a.object.rotation.y = Math.PI / 2;
  a.update(1 / 60);
  live.add(a);
  const c = new THREE.Group();
  c.add(a.object);
  c.traverse(o => { o.frustumCulled = false; });
  c.userData = { fish: f, actor: a };
  return c;
}

export function rollRarity(min = 'N') {
  const from = RANKS.indexOf(min), pool = RANKS.slice(from);
  const tot = pool.reduce((a, r) => a + RARITY[r].w, 0);
  let x = Math.random() * tot;
  for (const r of pool) { x -= RARITY[r].w; if (x <= 0) return r; }
  return pool[0];
}
export function rollFish(min = 'N') {
  const r = rollRarity(min), list = FISH.filter(f => f.r === r);
  return list[Math.floor(Math.random() * list.length)];
}
