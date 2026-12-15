// 宇宙グッピー（cosmoguppy）を作る。
// なちゃっと水族館（CC0）のグッピーのモデルを土台に、Fish Kit がそのまま読める形のまま
//  - 尾びれ・背びれ・胸びれを大きく広げ、目を少し大きくする
//  - 体・ヒレの絵を cosmo_paint.py で塗った宇宙柄に差し替える
// 実行: node make-cosmo.mjs <塗った絵のフォルダ（atlas.webp / head.webp / cover.webp）>
import { readFileSync, writeFileSync, copyFileSync } from 'fs';
const KEY = 'cosmoguppy', NAME = 'コスモグッピー';
const paint = process.argv[2];
const SRC = '../game/fish/v2/guppy.glb', OUT = '../game/fish/v2/';

const glb = readFileSync(SRC);
const jl = glb.readUInt32LE(12);
const j = JSON.parse(glb.subarray(20, 20 + jl).toString());
const bin = Buffer.from(glb.subarray(20 + jl + 8));
const f32 = i => { const a = j.accessors[i], v = j.bufferViews[a.bufferView]; return new Float32Array(bin.buffer, bin.byteOffset + (v.byteOffset || 0) + (a.byteOffset || 0), a.count * 3); };
const prim = j.meshes[0].primitives[0].attributes;
const FIN = f32(prim._FIN), PIV = f32(prim._PIV), POS = f32(prim.POSITION);
const N = POS.length / 3;
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// 左右の目それぞれの中心
const side = i => POS[i * 3 + 2] >= 0 ? 1 : 0;
const ecs = [[0, 0, 0], [0, 0, 0]], ens = [0, 0];
for (let i = 0; i < N; i++) if (Math.round(FIN[i * 3]) === 6) { const s = side(i); for (let c = 0; c < 3; c++) ecs[s][c] += POS[i * 3 + c]; ens[s]++; }
ecs.forEach((e, s) => e.forEach((v, c) => e[c] = v / ens[s]));
const ec = ecs[1];

const TAIL_X = -.0086, TOP = .003;
for (let i = 0; i < N; i++) {
  const part = Math.round(FIN[i * 3]);
  const p = POS.subarray(i * 3, i * 3 + 3);
  if (part === 1 && p[0] < TAIL_X) {
    // 尾びれ：付け根はそのまま、先ほど大きく（縦にも広げて扇形に）
    const dx = p[0] - TAIL_X, dy = p[1], d = Math.hypot(dx, dy);
    const k = ss(0, .006, d);
    p[0] = TAIL_X + dx * (1 + .55 * k);
    p[1] = dy * (1 + .75 * k);
  } else if (part === 1 && p[1] > TOP) {
    // 背びれ：高く、後ろへなびくように
    const h = p[1] - TOP, k = ss(0, .0015, h);
    p[1] = TOP + h * (1 + .9 * k);
    p[0] -= h * .7 * k;
  } else if (part === 4) {
    // 胸びれ：付け根（_PIV）を中心に大きく
    for (let c = 0; c < 3; c++) p[c] = PIV[i * 3 + c] + (p[c] - PIV[i * 3 + c]) * 1.45;
  } else if (part === 6) {
    const e = ecs[side(i)];
    for (let c = 0; c < 3; c++) p[c] = e[c] + (p[c] - e[c]) * 1.3;
  }
}
const pa = j.accessors[prim.POSITION];
pa.min = [0, 1, 2].map(c => { let m = Infinity; for (let i = 0; i < N; i++) m = Math.min(m, POS[i * 3 + c]); return m; });
pa.max = [0, 1, 2].map(c => { let m = -Infinity; for (let i = 0; i < N; i++) m = Math.max(m, POS[i * 3 + c]); return m; });

// 絵を差し替える（絵の bufferView は最後にあるので、そこだけ入れ替えて詰め直す）
const img = j.images[0], iv = j.bufferViews[img.bufferView];
if (img.bufferView !== j.bufferViews.length - 1) throw new Error('image is not the last bufferView');
const atlas = readFileSync(paint + '/atlas.webp');
let body = Buffer.concat([bin.subarray(0, iv.byteOffset), atlas]);
iv.byteLength = atlas.length;
while (body.length % 4) body = Buffer.concat([body, Buffer.from([0])]);
j.buffers[0].byteLength = body.length;
img.name = KEY + '_atlas';
j.materials[0].name = KEY;
j.meshes[0].name = KEY + '_body';
j.nodes[0].name = KEY;
j.nodes[0].extras.swim.name = NAME;

let js = Buffer.from(JSON.stringify(j));
while (js.length % 4) js = Buffer.concat([js, Buffer.from(' ')]);
const head = Buffer.alloc(12), jh = Buffer.alloc(8), bh = Buffer.alloc(8);
head.writeUInt32LE(0x46546C67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + 8 + js.length + 8 + body.length, 8);
jh.writeUInt32LE(js.length, 0); jh.writeUInt32LE(0x4E4F534A, 4);
bh.writeUInt32LE(body.length, 0); bh.writeUInt32LE(0x004E4942, 4);
writeFileSync(OUT + KEY + '.glb', Buffer.concat([head, jh, js, bh, body]));
copyFileSync(paint + '/head.webp', OUT + KEY + '_head.webp');
copyFileSync(paint + '/cover.webp', OUT + KEY + '_cover.webp');
console.log('made', KEY, 'eye', ec.map(v => v.toFixed(4)).join(','), 'bounds', pa.min.map(v => v.toFixed(4)), pa.max.map(v => v.toFixed(4)));
