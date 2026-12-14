// 魚データと3Dモデル読み込み
// モデル・テクスチャ: なちゃっと水族館 (https://cda-social.github.io/aquarium/) の CC0 素材
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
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

const loader = new GLTFLoader();
const cache = new Map();
// 魚のGLBを読み込み、長さ1・中心原点・頭が+X に正規化したテンプレートを返す
export function loadFish(f) {
  if (cache.has(f.key)) return cache.get(f.key);
  const p = loader.loadAsync(`fish/${f.key}.glb`).then(g => {
    const inner = g.scene;
    inner.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(inner), sz = new THREE.Vector3(), ctr = new THREE.Vector3();
    box.getSize(sz); box.getCenter(ctr);
    const s = 1 / Math.max(sz.x, sz.y * 1.35, sz.z);
    inner.position.sub(ctr);
    inner.traverse(o => {
      if (!o.isMesh) return;
      o.frustumCulled = false;
      for (const m of [].concat(o.material)) { m.depthWrite = true; m.alphaTest = .04; }
    });
    const root = new THREE.Group(); root.add(inner); root.scale.setScalar(s);
    return root;
  });
  p.catch(() => cache.delete(f.key));
  cache.set(f.key, p);
  return p;
}
// テンプレートの複製（ジオメトリ・マテリアルは共有）
export async function buildFish(f) {
  const c = (await loadFish(f)).clone(true);
  c.userData = { fish: f };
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
