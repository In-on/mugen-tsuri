// 魚データと3Dモデル読み込み
// モデル・テクスチャ: なちゃっと水族館 (https://cda-social.github.io/aquarium/) の CC0 素材
import * as THREE from 'three';
import * as KIT from './fish-kit.js';
import DATA from './fishdata.js';
import { loadSquids, createSquid } from './squid-kit.js';     // イカ・エビは Squid & Shrimp Kit（なちゃっと水族館, CC0）
import { createShrimp } from './shrimp-kit.js';
import { addWaterLight } from './scales.js';
import { floatCrown, wearCrown } from './crown.js';

export const RARITY = {
  N: { c: '#b4c0cb', w: 54.5, star: 1, name: 'ノーマル' },
  R: { c: '#3fa9ff', w: 32, star: 2, name: 'レア' },
  SR: { c: '#c47bff', w: 12.5, star: 3, name: 'スーパーレア' },
  UR: { c: '#ffc531', w: 1, star: 4, name: 'ウルトラレア' },
};
export const RANKS = ['N', 'R', 'SR', 'UR'];
const ALL_RANKS = [...RANKS, 'LR'];   // LR は v17 まであったレア度（前の記録の読み替えにだけ使う）
// いまのレア度（見た目の華やかさ・人気・めずらしさで決めた）。ここに無い魚は N
// （fishdata.js のレア度は前の番号の計算に使うので、書き換えずここで決める。変えると番号がずれるので SAVE_V を上げて OLD_KEYS に今の並びを足す）
const RANK_NOW = {
  UR: 'koi_ogon jinbei redbee aoriika asianarowana gamingchinanago tatsunootoshigo',
  SR: 'kuromaguro napoleon kobudai kue kinmedai nodoguro matoudai koi_showa koi_kohaku nishikigoi discus_turq discus_blue discus_red silverarowana gar kouika '
    + 'mandarin nanyouhagi kakurekumanomi tatejima mongara minokasago tsubameuo chinanago nishikianago ranchu oranda piranha kihada madai torafugu houbou shiira',
  R: 'shimaaji tenagaebi hiramasa hirame ayu ishigakidai ishidai amadai kanpachi katsuo mahata managatsuo akahata utsubo apisto unagi togecho '
    + 'seabass tachiuo sawara buri kurodai shibudai kijihata itoyori shirozake royalgramma amago nijimasu yamame iwana blackbass oscar kagokakidai kawahagi azumanishiki shubunkin ryukin '
    + 'kamuruchi youkihi miyuki germanram clownloach dwarfgourami pearlgourami angelfish akanehanagoi honsomewake somewake hatatate harisenbon fueyakko kiirohagi '
    + 'guppy abeny electricyellow congotetra neonrainbow pandacory sterbai glasscat rurisuzume oikawa_male2 oyanirami',
};
const RANK_OF = Object.fromEntries(Object.entries(RANK_NOW).flatMap(([r, ks]) => ks.split(' ').map(k => [k, r])));
const rNow = d => RANK_OF[d[0]] || 'N';
// v18 のレア度（UR は6種、ほかの UR・LR は SR）
const UR18 = new Set(['koi_ogon', 'jinbei', 'redbee', 'aoriika', 'asianarowana', 'gamingchinanago']);
const r18 = d => UR18.has(d[0]) ? 'UR' : d[2] === 'UR' || d[2] === 'LR' ? 'SR' : d[2];
// お休み中の魚（図鑑にも釣りにも出さない。番号は末尾にまとめるので、ほかの魚の番号は変わらない。釣った記録は消さずに残す）
// ここから外して戻すときは、番号がずれるので SAVE_V を上げて OLD_KEYS に今の並びを足す
const HIDDEN = new Set(['cosmoguppy', 'akebonogoi', 'nijihanekumanomi', 'sakuraerauo', 'shabonuo', 'aobianko']);

// 図鑑の並び: レアリティ順 → 元の並び
const sortKeys = rOf => DATA.map((d, i) => [d, i]).sort((a, b) => ALL_RANKS.indexOf(rOf(a[0])) - ALL_RANKS.indexOf(rOf(b[0])) || a[1] - b[1]).map(([d]) => d[0]);
// ぬいぐるみ風の魚は入れない
const DROP0 = new Set(['chibidai', 'kinkanryu', 'suishoukujira', 'kasumiuo', 'betta_pink', 'betta_blue', 'dorado', 'hohojiro', 'betta_rose']);   // v15 までに抜いた魚
const DROPPED16 = new Set(['coelacanth', 'nogoi', 'kahaikinryu', 'chouzame']);   // v16 で抜いた魚（作った魚はジンベエザメだけ残す）
const DROP = new Set([...DROP0, ...DROPPED16]);
const DROPPED8 = new Set(['betta_pink', 'betta_blue']);   // v8 で抜いた魚（v7 の並びにはいる）
// 番号の移り変わり（前の番号で保存された記録は migrateIds で読み替える）
//  v1: はじめの並び / v2: ぬいぐるみ風の魚を抜いて詰め、コスモグッピーを末尾に追加
//  v3: LR をコスモグッピーだけにし、ほかの LR の魚は UR に移した（のちに LR を4種追加）
//  v4: LR のキンカンリュウを抜いて詰めた（のちに LR を4種追加）
//  v5: LR のスイショウクジラとカスミウオを抜いて詰めた
//  v6: UR にシーラカンスを足した（UR の末尾に入り、うしろの LR の番号が1つずれる。いまの並び）
//      のちにシーラカンスを LR にした（お休み中の魚を末尾に回すので、番号は v6 のまま）
//  v7: LR にベタ2種を足した（シーラカンスのうしろに入り、お休み中の魚の番号が2つずれる）
//  v8: ベタ2種を抜いた（番号は v6 と同じに戻る）
//  v9: LR にジンベエザメを足した（シーラカンスのうしろに入り、お休み中の魚の番号が1つずれる）
//  v10: LR にノゴイ・ゴールデンドラド・過背金龍を足した（ジンベエザメのうしろに入り、お休み中の魚の番号が3つずれる）
//  v11: ゴールデンドラドを抜いた（過背金龍とお休み中の魚の番号が1つ詰まる）
//  v12: LR にチョウザメを足した（過背金龍のうしろに入り、お休み中の魚の番号が1つずれる）
//  v13: LR にホホジロザメを足した（チョウザメのうしろに入り、お休み中の魚の番号が1つずれる）
//  v14: LR にハーフムーンベタ（ローズピンク）を足した（ホホジロザメのうしろに入り、お休み中の魚の番号が1つずれる）
//  v15: ホホジロザメとハーフムーンベタを抜いた（お休み中の魚の番号が2つ詰まる）
//  v16: シーラカンス・ノゴイ・過背金龍・チョウザメを抜いた（作った魚はジンベエザメだけ）
//  v17: LR にアオリイカ・テナガエビ・コウイカ・レッドビーシュリンプを足した（ジンベエザメのうしろに入り、お休み中の魚の番号が4つずれる）
//  v18: LR をなくし、UR を6種だけにした（ほかの UR・LR は SR へ）
//  v19: UR にタツノオトシゴを足し、N・R・SR を振り分け直した（いまの並び）
const WAS_LR = new Set(['gamingchinanago', 'kuromaguro', 'asianarowana', 'napoleon', 'nishikigoi']);
const ADDED6 = new Set(['coelacanth', 'betta_pink', 'betta_blue', 'jinbei', 'nogoi', 'dorado', 'kahaikinryu', 'chouzame', 'hohojiro', 'betta_rose', 'aoriika', 'tenagaebi', 'kouika', 'redbee']);   // v6 から後に足した魚（v5 までの並びには無い）
const ADDED17 = new Set(['aoriika', 'tenagaebi', 'kouika', 'redbee']);
const ADDED14 = new Set(['betta_rose', ...ADDED17]);
const ADDED13 = new Set(['hohojiro', ...ADDED14]);
const ADDED12 = new Set(['chouzame', ...ADDED13]);
const ADDED10 = new Set(['nogoi', 'dorado', 'kahaikinryu', ...ADDED12]);
const ADDED7 = new Set(['betta_pink', 'betta_blue', 'jinbei', ...ADDED10]);
const ADDED9 = new Set(['jinbei', ...ADDED10]);
const oldOrder = sortKeys(d => WAS_LR.has(d[0]) ? 'LR' : d[2]).filter(k => !ADDED6.has(k));
const before6 = sortKeys(d => d[2]).filter(k => !ADDED6.has(k));
const OLD_KEYS = { 1: oldOrder.filter(k => k !== 'cosmoguppy'), 2: oldOrder.filter(k => !DROP.has(k)), 3: before6.filter(k => k !== 'chibidai'), 4: before6.filter(k => k !== 'chibidai' && k !== 'kinkanryu'), 5: before6.filter(k => !DROP.has(k)) };
const byKey = Object.fromEntries(DATA.map(d => [d[0], d]));
const order = sortKeys(d => d[2]).filter(k => !DROP.has(k));
const order15 = sortKeys(d => d[2]).filter(k => !DROP0.has(k));   // v15 の並び（v16 で抜いた魚がいる）
const order7 = sortKeys(d => d[2]).filter(k => (!DROP0.has(k) || DROPPED8.has(k)) && !ADDED9.has(k));
const DROPPED15 = new Set(['hohojiro', 'betta_rose']);
const order14 = sortKeys(d => d[2]).filter(k => !DROP0.has(k) || DROPPED15.has(k));   // v12〜v14 の並び（ホホジロザメ・ベタがいる）
const order10 = sortKeys(d => d[2]).filter(k => (!DROP0.has(k) || k === 'dorado') && !ADDED12.has(k));   // v10 の並び（ドラドがいる）
const withHiddenLast = ks => [...ks.filter(k => !HIDDEN.has(k)), ...ks.filter(k => HIDDEN.has(k))];
OLD_KEYS[6] = withHiddenLast(order15.filter(k => !ADDED7.has(k)));
OLD_KEYS[7] = withHiddenLast(order7);
OLD_KEYS[8] = withHiddenLast(order15.filter(k => !ADDED9.has(k)));
OLD_KEYS[9] = withHiddenLast(order10.filter(k => !ADDED10.has(k)));
OLD_KEYS[10] = withHiddenLast(order10);
OLD_KEYS[11] = withHiddenLast(order15.filter(k => !ADDED12.has(k)));
OLD_KEYS[12] = withHiddenLast(order14.filter(k => !ADDED13.has(k)));
OLD_KEYS[13] = withHiddenLast(order14.filter(k => !ADDED14.has(k)));
OLD_KEYS[14] = withHiddenLast(order14.filter(k => !ADDED17.has(k)));
OLD_KEYS[15] = withHiddenLast(order15.filter(k => !ADDED17.has(k)));
OLD_KEYS[16] = withHiddenLast(order.filter(k => !ADDED17.has(k)));
OLD_KEYS[17] = withHiddenLast(order);
OLD_KEYS[18] = withHiddenLast(sortKeys(r18).filter(k => !DROP.has(k)));
const ALL = withHiddenLast(sortKeys(rNow).filter(k => !DROP.has(k))).map((key, i) => ({ id: i + 1, key, name: byKey[key][1], r: rNow(byKey[key]) }));
export const FISH = ALL.filter(f => !HIDDEN.has(f.key));
const NEW_ID = Object.fromEntries(ALL.map(f => [f.key, f.id]));
export const SAVE_V = 19;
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
const KEEP = 10; // 覚えておく魚の種類（多すぎると iPhone でメモリが足りなくなる）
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
// 水槽用：画像を縮めておく。部屋を出たら dropFish で捨てて、次は元の細かさで読み直す
export async function shrinkFish(f, max) { if (OTHER[f.key] || f === FISH[0]) return; await loadFish(f); await KIT.shrinkFish(f.key, max); }
export function dropFish(key) { if (cache.has(key) && key !== FISH[0].key) { cache.delete(key); KIT.unloadFish(key); } }
// 古い魚から捨てる（いま画面に出ている魚は残す）
function trim() {
  if (cache.size <= KEEP) return;
  const used = new Set([...live].map(a => a.info.id));
  for (const k of [...cache.keys()].slice(0, -3)) {   // 読んだばかりの魚は残す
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
// イカ・エビ（魚と同じく、長さ1・中心原点・頭が+X にそろえる。動きはキットのまま）
const OTHER = { aoriika: ['squid', 'aori'], kouika: ['squid', 'kouika'], tenagaebi: ['shrimp', 'tenaga'], redbee: ['shrimp', 'redbee'] };
const CROWN_AT = { aoriika: [.22, .15, .065], kouika: [.22, .15, .065], tenagaebi: [.27, .16, .07], redbee: [.3, .155, .075] };   // 王冠の場所（x, y, 大きさ）
let squidLoad = null;
async function buildOther(f) {
  const c = new THREE.Group(), turn = new THREE.Group(), mid = new THREE.Group();
  c.add(turn); turn.add(mid);
  const v = new THREE.Vector3();
  let a, body;
  const [kind, id] = OTHER[f.key];
  if (kind === 'squid') {
    if (!squidLoad) { squidLoad = loadSquids('fish/other/', ['aori', 'kouika']); squidLoad.catch(() => { squidLoad = null; }); }
    await squidLoad;
    const s = createSquid(id, { home: new THREE.Vector3(0, 0, 0), floorY: -50 });
    s.setMotion('hover');
    mid.add(s.object);
    turn.rotation.y = Math.PI / 2;                   // 腕の先（+Z）を頭として +X へ
    turn.scale.setScalar(1 / (s.mantleLength * 1.8));
    const keep = () => {                             // ふわふわ漂っても画面の真ん中にいるように
      s.egi.obj.visible = false; s.line.visible = false;
      s.squid.root.updateMatrix();
      v.set(0, 0, -s.mantleLength * .2).applyMatrix4(s.squid.root.matrix);
      mid.position.copy(v).multiplyScalar(-1);
    };
    a = { object: c, info: { id: f.key }, update(dt) { s.update(dt); keep(); }, setMotion() { }, dispose() { s.object.removeFromParent(); }, mesh: { mouth() { }, mouthMax: 0 } };
    s.update(1 / 60); keep(); body = s.squid.root;
  } else {
    let free = false;
    const s = await createShrimp(id, { folder: 'fish/other/', range: .0005 });
    s.setMotion('graze');                            // その場で底の餌をつまむ（歩き回らない）
    mid.add(s.object);
    turn.scale.setScalar(1 / s.length);
    const keep = () => {
      if (free) return;
      s.object.updateMatrix();
      v.set(-.15 * s.length * 1e3, s.h0 + s.body.lift, 0).applyMatrix4(s.object.matrix);
      mid.position.copy(v).multiplyScalar(-1);
    };
    a = { object: c, info: { id: f.key }, update(dt) { s.update(dt); keep(); }, setMotion() { }, dispose() { s.dispose(); }, free() { free = true; mid.position.set(0, 0, 0); return s; }, mesh: { mouth() { }, mouthMax: 0 } };
    s.update(1 / 60); keep(); body = s.body.B;
  }
  addWaterLight(c, .7);
  if (f.crown) floatCrown(a, c, body, ...CROWN_AT[f.key]);
  live.add(a);
  const g = new THREE.Group();
  g.add(c);
  g.traverse(o => { o.frustumCulled = false; });
  g.userData = { fish: f, actor: a };
  if (kind === 'squid') g.userData.tilt = .55;     // 釣った後の画面で斜め上から見せる
  else g.userData.big = 1;                         // エビは少し小さめに見せる
  return g;
}
export async function buildFish(f, motion = 'swim') {
  if (OTHER[f.key]) return buildOther(f);
  await loadFish(f);
  if (!KIT.fishStats(f.key)) { cache.delete(f.key); await loadFish(f); }
  const a = KIT.createFish(f.key, 100);
  if (f.crown) wearCrown(a);                       // 王冠つきの魚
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

// min を付けると、それより下のレア度は出ない（10連の SR 以上確定など）。UR の確率は min を付けても上がらない
export function rollRarity(min = 'N') {
  const pool = RANKS.slice(Math.max(0, RANKS.indexOf(min)), -1);
  if (!pool.length || Math.random() * 100 < RARITY.UR.w) return 'UR';
  let x = Math.random() * pool.reduce((a, r) => a + RARITY[r].w, 0);
  for (const r of pool) { x -= RARITY[r].w; if (x <= 0) return r; }
  return pool[0];
}
// 王冠つきになる確率。1 にしている間は必ず付く（試しの間だけ。ごく稀にするときは .001 などにする）
const CROWN_RATE = 1;
export function rollFish(min = 'N') {
  const r = rollRarity(min), list = FISH.filter(f => f.r === r);
  return { ...list[Math.floor(Math.random() * list.length)], crown: Math.random() < CROWN_RATE };
}
