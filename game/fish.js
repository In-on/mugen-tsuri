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
const sortKeys = rOf => DATA.map((d, i) => [d, i]).sort((a, b) => RANKS.indexOf(rOf(a[0])) - RANKS.indexOf(rOf(b[0])) || a[1] - b[1]).map(([d]) => d[0]);
// ぬいぐるみ風の魚は入れない
const DROP = new Set(['chibidai', 'kinkanryu', 'suishoukujira', 'kasumiuo']);
// 番号の移り変わり（前の番号で保存された記録は migrateIds で読み替える）
//  v1: はじめの並び / v2: ぬいぐるみ風の魚を抜いて詰め、コスモグッピーを末尾に追加
//  v3: LR をコスモグッピーだけにし、ほかの LR の魚は UR に移した（のちに LR を4種追加）
//  v4: LR のキンカンリュウを抜いて詰めた（のちに LR を4種追加）
//  v5: LR のスイショウクジラとカスミウオを抜いて詰めた（いまの並び）
const WAS_LR = new Set(['gamingchinanago', 'kuromaguro', 'asianarowana', 'napoleon', 'nishikigoi']);
const oldOrder = sortKeys(d => WAS_LR.has(d[0]) ? 'LR' : d[2]);
const OLD_KEYS = { 1: oldOrder.filter(k => k !== 'cosmoguppy'), 2: oldOrder.filter(k => !DROP.has(k)), 3: sortKeys(d => d[2]).filter(k => k !== 'chibidai'), 4: sortKeys(d => d[2]).filter(k => k !== 'chibidai' && k !== 'kinkanryu') };
const byKey = Object.fromEntries(DATA.map(d => [d[0], d]));
export const FISH = sortKeys(d => d[2]).filter(k => !DROP.has(k)).map((key, i) => ({ id: i + 1, key, name: byKey[key][1], r: byKey[key][2] }));
const NEW_ID = Object.fromEntries(FISH.map(f => [f.key, f.id]));
export const SAVE_V = 5;
export function migrateIds(c, v) {
  const keys = OLD_KEYS[v] || OLD_KEYS[1], o = {};
  for (const [id, n] of Object.entries(c)) { const k = keys[id - 1]; if (k && NEW_ID[k]) o[NEW_ID[k]] = n; }
  return o;
}
export const BY_ID = Object.fromEntries(FISH.map(f => [f.id, f]));
export const thumbURL = f => `thumbs/${f.key}.webp`;

// 魚の表示は Fish Kit（なちゃっと水族館, CC0）でする。
// 読み込み後にヒレのふち・口先・尾の付け根を整え、半透明のヒレを重ね、体とヒレを波のように動かす。
const cache = new Map();
const KEEP = 24; // 覚えておく魚の種類（多すぎると iPhone でメモリが足りなくなる）
async function loadOnce(f) {
  for (let i = 0; i < 3; i++) {
    await KIT.loadFish('fish/v2/', [f.key]);
    if (KIT.fishStats(f.key)) return;
    await new Promise(r => setTimeout(r, 300 + i * 700)); // 失敗したら少し待って読み直す
  }
  throw new Error('fish load failed: ' + f.key);
}
export function loadFish(f) {
  if (cache.has(f.key)) { const p = cache.get(f.key); cache.delete(f.key); cache.set(f.key, p); return p; }
  const p = loadOnce(f);
  p.catch(() => cache.delete(f.key));
  cache.set(f.key, p);
  trim();
  return p;
}
// 古い魚から捨てる（いま画面に出ている魚は残す）
function trim() {
  if (cache.size <= KEEP) return;
  const used = new Set([...live].map(a => a.info.id));
  for (const k of cache.keys()) {
    if (cache.size <= KEEP) break;
    if (used.has(k)) continue;
    cache.get(k).then(() => KIT.unloadFish(k), () => { });
    cache.delete(k);
  }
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
  if (!KIT.fishStats(f.key)) { cache.delete(f.key); await loadFish(f); }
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

// true の間は、釣れる魚がすべて LR（コスモグッピー）になる。元の確率に戻すときは false にする
const LR_ALWAYS = true;
export function rollRarity(min = 'N') {
  if (LR_ALWAYS) return 'LR';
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
