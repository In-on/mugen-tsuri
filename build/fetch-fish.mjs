// なちゃっと水族館（CC0）の魚モデルを取得する。
// Fish Kit（game/fish-kit.js）が読む形のまま game/fish/v2/ に置く:
// <file>.glb（通常版）, <file>_head.webp / _cover.webp（口・エラ蓋）, <file>_blind.webp（カレイなどの裏側）
// 軽量版 _lo.glb は遠くの魚用なので取らない。
import { writeFileSync, existsSync, statSync, mkdirSync } from 'fs';
const BASE = 'https://cda-social.github.io/aquarium/';
const OUT = '../game/fish/v2/';
mkdirSync(OUT, { recursive: true });
const man = await (await fetch(BASE + 'kit/manifest.json')).json();
const keys = Object.keys(man.items);
const items = Object.entries(man.items).filter(([k, v]) => v.kit === 'fish' && !k.startsWith('plush') && k !== 'jinmengyo' && k !== 'chibidai');
const files = items.flatMap(([, v]) => v.files.filter(f => !f.path.endsWith('_lo.glb')));
const list = items.map(([k, v]) => ({ key: k, ja: v.name.ja, en: v.name.en }))
  .sort((a, b) => keys.indexOf(a.key) - keys.indexOf(b.key));
let done = 0;
await Promise.all(Array.from({ length: 8 }, async () => {
  while (files.length) {
    const f = files.shift();
    const out = OUT + f.path.split('/').pop();
    if (!existsSync(out) || statSync(out).size !== f.size) {
      const r = await fetch(BASE + f.url);
      if (!r.ok) throw new Error(f.url + ' ' + r.status);
      writeFileSync(out, Buffer.from(await r.arrayBuffer()));
    }
    done++;
  }
}));
writeFileSync('../game/fish/list.json', JSON.stringify(list, null, 0));
console.log('fish', list.length, 'files', done);
