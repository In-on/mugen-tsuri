// なちゃっと水族館（CC0）の魚モデル（細かい作りの通常版 .glb）を取得する
import { writeFileSync, existsSync, statSync } from 'fs';
const BASE = 'https://cda-social.github.io/aquarium/';
const man = await (await fetch(BASE + 'kit/manifest.json')).json();
const list = [];
const items = Object.entries(man.items).filter(([k, v]) => v.kit === 'fish' && !k.startsWith('plush'));
let done = 0;
await Promise.all(Array.from({ length: 8 }, async () => {
  while (items.length) {
    const [k, v] = items.shift();
    const f = v.files.find(x => x.path.endsWith('.glb') && !x.path.endsWith('_lo.glb')) || v.files.find(x => x.path.endsWith('_lo.glb'));
    const out = `../game/fish/${k}.glb`;
    if (!existsSync(out) || statSync(out).size !== f.size) {
      const r = await fetch(BASE + f.url);
      if (!r.ok) throw new Error(k + ' ' + r.status);
      writeFileSync(out, Buffer.from(await r.arrayBuffer()));
    }
    list.push({ key: k, ja: v.name.ja, en: v.name.en });
    done++;
  }
}));
list.sort((a, b) => Object.keys(man.items).indexOf(a.key) - Object.keys(man.items).indexOf(b.key));
writeFileSync('../game/fish/list.json', JSON.stringify(list, null, 0));
console.log('fetched', done);
