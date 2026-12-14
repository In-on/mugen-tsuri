// 魚データ（100種）と、パラメトリック3D魚モデル生成
import * as THREE from 'three';

// name|rarity|kind|top|belly|accent|pattern|flags
const RAW = `マアジ|N|fish|6b8a8f|e8eef0|d9c56a|line|
マイワシ|N|slim|2f5f86|eef3f6|1a2a3a|dots|
カタクチイワシ|N|slim|3d6f8c|dfe8ec|8fb8c8|line|
ウルメイワシ|N|slim|30628a|e6eef2|6a9ab8|none|
コノシロ|N|deep|5f7f9a|e9eef0|33485a|dots|
サッパ|N|deep|7c97a8|eef2f4|a0b8c8|none|
マサバ|N|fish|2d6b6b|f0f2ee|17393a|wave|
ゴマサバ|N|fish|336b77|e8ecec|28434a|spots|
サンマ|N|slim|2a4f7a|e8edf2|e0c050|line|
サヨリ|N|slim|8fb3c0|eef4f6|d04040|line|
シロギス|N|slim|d9c7a8|f2ece4|c0a888|none|
マハゼ|N|fish|9a8a6a|d8cfbd|5a4a3a|spots|
メバル|N|deep|5a4a40|9a8a7a|3a2a20|stripesV|
カサゴ|N|fish|a3452c|e0a080|6a2010|spots|
ウミタナゴ|N|deep|8a7e6a|d9d2c2|6a5e4a|none|
ボラ|N|fish|5f6f78|dfe2e3|3f4f58|line|
スズメダイ|N|deep|3b4a5a|6a7888|1a2a3a|none|
キュウセン|N|slim|7fa36a|e8d9a0|2a3a5a|stripesH|
クロダイ|N|deep|3a3f44|8a9096|23272b|none|
メジナ|N|deep|2f3d46|5a6a72|1a252c|none|
アイナメ|N|fish|7a5a3a|c9b08a|4a3020|spots|
カワハギ|N|deep|b8a888|e2d8c0|5a4a30|spots|
ウマヅラハギ|N|deep|7a8a98|c8d0d6|4a5a68|none|
シログチ|N|fish|b9b6b0|ecebe8|8a8680|none|
トビウオ|N|flying|1f4f8a|e8eef5|7ab0e0|none|
ネンブツダイ|N|deep|e3a080|f4d8c8|2a2020|stripesH|
ギンポ|N|long|9a7a50|c8b080|5a4030|spots|
クサフグ|N|puff|5a6a3a|f2f2ea|2a3a1a|spots|
ソウダガツオ|N|fish|2a3f6a|e4e8ee|1a2a4a|wave|
カマス|N|slim|8a8f7a|e6e6dc|5a5f4a|line|
ニシン|N|fish|375c80|eef1f4|8ab0d0|none|
ホッケ|N|fish|7a7660|dcd6c4|4a4630|stripesV|
シマイサキ|N|fish|a8a090|e8e4dc|3a3020|stripesH|
イサキ|N|fish|6a6a50|c8c4b0|4a4a30|stripesH|
マゴチ|N|fish|8a7a5a|d9cdb0|4a3a2a|spots|
ササノハベラ|N|slim|b0583a|e8c0a0|6a2a1a|stripesH|
オヤビッチャ|N|deep|c8c060|f0f0e0|2a2a2a|stripesV|
ソラスズメダイ|N|deep|1a6af0|f0d020|0a3aa0|none|
ハオコゼ|N|fish|8a5a3a|c09070|4a2a1a|spots|
チカ|N|slim|8aa0a8|eef2f2|6a8088|line|
マダイ|R|deep|e0605a|f6d0c8|5ac0f0|dots|
ヒラメ|R|flounder|6a5a40|f0efe8|3a2a1a|spots|
マコガレイ|R|flounder|7a6a4a|f4f2ec|4a3a2a|spots|
スズキ|R|fish|5a6a70|e4e8ea|3a4a50|none|
イシダイ|R|deep|d8d4c8|e8e4dc|1a1a1a|stripesV|bold
イシガキダイ|R|deep|d0ccc0|e8e4dc|2a2a2a|spots|
ブリ|R|fish|3a5a7a|eef0f2|e0d050|line|
ヒラマサ|R|fish|4a6a8a|eef2f4|e8d040|line|
カンパチ|R|fish|8a7a70|ece6e0|c0a060|line|
シマアジ|R|deep|8aa0a8|eef0ee|e0d040|line|
タチウオ|R|long|d0d8e4|f8fafc|e8eef6|none|silver
マアナゴ|R|long|7a6a50|e8e0d0|f0f0f0|dots|
ウツボ|R|long|a08040|d8b870|3a2a10|spots|
ハリセンボン|R|puff|b8a070|f0ead8|5a4020|spots|spines
ホウボウ|R|flying|c05040|f0c0a0|3a90e0|none|
アカハタ|R|fish|d04a30|f0a080|a02010|spots|
オニカサゴ|R|fish|c04030|e09070|6a1a10|spots|
サワラ|R|slim|4a6a8a|eef0f4|2a4a6a|dots|
マダラ|R|fish|8a7a5a|e8e2d4|5a4a30|spots|
アカアマダイ|R|fish|e08070|f4d8c8|f0d050|none|
イトヨリダイ|R|fish|e07a8a|f8e0e4|f0d040|stripesH|
タカベ|R|fish|3a6aa0|e8eef4|f0d020|stripesH|
ウスバハギ|R|deep|a8a8a0|e0e0d8|6a6a60|spots|
キジハタ|R|fish|c07a50|f0c8a0|f0a040|dots|
コショウダイ|R|deep|a0a098|e4e4e0|2a2a2a|spots|
カゴカキダイ|R|deep|f0d040|f8f0c0|1a1a1a|stripesH|bold
ミノカサゴ|R|lion|c04030|f0e0d0|f4f0ea|stripesV|
ハコフグ|R|puff|d8c040|f0e8b0|3a6ac0|dots|box
ニザダイ|R|deep|6a6a70|9a9aa0|f0e060|none|
マハタ|R|fish|6a6a60|bab0a0|3a3a30|stripesV|
カツオ|SR|fish|1a2a5a|eef0f4|3a4a6a|stripesH|
キハダマグロ|SR|tuna|1a3a6a|e8ecf0|f0d020|none|
クロマグロ|SR|tuna|10204a|e4e8ee|6a7a9a|none|
シイラ|SR|fish|2aa070|f0d040|3aa0f0|dots|
マンボウ|SR|sun|7a8a98|d8dee4|5a6a78|none|
アカエイ|SR|flat|8a5a3a|f0e4d8|6a3a1a|none|
トラフグ|SR|puff|4a4a40|f4f4f0|1a1a1a|spots|
クエ|SR|fish|5a4a3a|8a7a6a|3a2a20|stripesV|
キンメダイ|SR|deep|e03020|f08070|f0e060|none|
ノドグロ|SR|fish|e04a40|f4c0b0|c03028|none|
タマカイ|SR|fish|5a5a3a|c8c090|f0d040|spots|
メガネモチノウオ|SR|deep|3a8a7a|7ac0b0|f0a060|wave|
オニオコゼ|SR|fish|8a5a40|b08060|5a3020|spots|
アオブダイ|SR|deep|2a6ac0|8ac0e0|1a4a90|none|
ロウニンアジ|SR|deep|5a6a70|dfe2e4|3a4a50|none|
ギンガメアジ|SR|deep|8a9aa8|eef0f2|5a6a78|none|silver
コブダイ|SR|deep|a05a6a|e0b0b8|703a48|none|
アブラボウズ|SR|fish|3a3a40|6a6a70|202024|none|
メカジキ|UR|sword|2a3a5a|e0e4ea|1a2a4a|none|
バショウカジキ|UR|sword|1a3a7a|e0e8f0|3a8af0|dots|sail
ジンベエザメ|UR|shark|3a4a5a|e8ecf0|f0f4f8|dots|
シュモクザメ|UR|shark|6a7a84|e0e4e6|4a5a64|none|hammer
ホホジロザメ|UR|shark|5a6670|f0f2f2|3a4650|none|
オニイトマキエイ|UR|flat|1a1f2a|f0f0f0|3a4050|none|manta
リュウグウノツカイ|UR|long|c8d0dc|f0f4f8|e04050|dots|oar
シーラカンス|UR|fish|2a3a5a|4a5a7a|e0e8f0|spots|lobe
チョウチンアンコウ|UR|puff|2a2a2a|4a4040|60f0ff|none|angler
黄金竜鯛|LR|deep|ffcf40|fff4c0|ff8020|scales|gold
虹鱗カジキ|LR|sword|ff4060|f0f8ff|40c0ff|rainbow|sail
蒼き海神魚|LR|long|2050ff|a0e0ff|80ffff|glow|oar`;

export const RARITY = {
  N: { c: '#b4c0cb', w: 52, star: 1, name: 'ノーマル' },
  R: { c: '#3fa9ff', w: 30, star: 2, name: 'レア' },
  SR: { c: '#c47bff', w: 13, star: 3, name: 'スーパーレア' },
  UR: { c: '#ffc531', w: 4.2, star: 4, name: 'ウルトラレア' },
  LR: { c: '#ff5ad0', w: 0.8, star: 5, name: 'レジェンドレア' },
};
export const RANKS = ['N', 'R', 'SR', 'UR', 'LR'];

export const FISH = RAW.trim().split('\n').map((l, i) => {
  const [name, r, kind, top, belly, acc, pat, flags] = l.split('|');
  return { id: i + 1, name, r, kind, top: '#' + top, belly: '#' + belly, acc: '#' + acc, pat, flags: (flags || '').split(',').filter(Boolean) };
});

// ---------- shape definitions ----------
const K = {
  fish: { H: .25, W: .12, pk: .38, e: .55, ped: .22, tail: 'fork', tl: .22, th: .8, dor: [.24, -.3, .16], anal: [-.1, -.36, .1], pec: .1 },
  slim: { H: .15, W: .085, pk: .42, e: .62, ped: .25, tail: 'fork', tl: .2, th: 1, dor: [.06, -.22, .11], anal: [-.12, -.34, .07], pec: .07 },
  deep: { H: .34, W: .11, pk: .42, e: .5, ped: .18, tail: 'fork', tl: .22, th: .75, dor: [.3, -.34, .2], anal: [-.02, -.38, .14], pec: .1 },
  tuna: { H: .3, W: .2, pk: .4, e: .55, ped: .1, tail: 'lunate', tl: .24, th: 1.1, dor: [.16, -.02, .13], anal: [-.12, -.25, .08], pec: .14, finlets: 1 },
  long: { H: .07, W: .05, pk: .25, e: .4, ped: .2, tail: 'point', tl: .06, th: .8, dor: [.42, -.5, .04], anal: [.05, -.5, .03], pec: .035 },
  puff: { H: .46, W: .42, L: .85, pk: .45, e: .4, ped: .3, tail: 'round', tl: .14, th: .45, dor: [-.12, -.28, .08], anal: [-.12, -.28, .08], pec: .09 },
  flounder: { H: .52, W: .06, pk: .42, e: .6, ped: .15, tail: 'round', tl: .15, th: .5, dor: [.44, -.46, .07], anal: [.22, -.46, .07], pec: .05 },
  sun: { H: .72, W: .12, L: .8, pk: .52, e: .45, ped: .55, tail: 'clavus', tl: .08, th: .9, dor: [-.18, -.36, .42], anal: [-.18, -.36, .42], pec: .06, spike: 1 },
  sword: { H: .2, W: .13, pk: .38, e: .6, ped: .1, tail: 'lunate', tl: .24, th: 1.2, dor: [.3, .1, .2], anal: [-.1, -.25, .07], pec: .12, bill: .45 },
  shark: { H: .2, W: .17, pk: .33, e: .55, ped: .18, tail: 'hetero', tl: .3, th: 1.1, dor: [.12, -.1, .2], anal: [-.3, -.38, .05], pec: .22, spike: 1 },
  flying: { H: .2, W: .12, pk: .4, e: .55, ped: .22, tail: 'fork', tl: .22, th: 1, dor: [.05, -.2, .07], anal: [-.12, -.3, .05], pec: .42, wing: 1 },
  lion: { H: .3, W: .13, pk: .4, e: .5, ped: .2, tail: 'round', tl: .16, th: .6, dor: [.3, -.3, .26], anal: [-.1, -.3, .1], pec: .34, wing: 1, spike: 1 },
  flat: { H: .055, W: .5, L: .62, pk: .38, e: .75, ped: .08, tail: 'none', tl: 0, th: 0, pec: 0 },
};

const sm = (a, b, x) => { const t = Math.min(Math.max((x - a) / (b - a), 0), 1); return t * t * (3 - 2 * t); };
function prof(u, pk, e, ped) {
  const k = Math.log(.5) / Math.log(pk);
  const t = Math.pow(Math.min(Math.max(u, 0), 1), k);
  const v = Math.pow(Math.max(4 * t * (1 - t), 0), e);
  return Math.max(v, ped * sm(.55, 1, u));
}
const spow = (x, p) => Math.sign(x) * Math.pow(Math.abs(x), p);

function bodyGeo(L, hf, wf, segU = 56, segV = 32) {
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= segU; i++) {
    const u = i / segU, x = L * (.5 - u), h = hf(u), w = wf(u);
    for (let j = 0; j <= segV; j++) {
      const a = j / segV * Math.PI * 2, y = Math.cos(a), z = Math.sin(a);
      const yy = y > 0 ? h * spow(y, .85) : h * .92 * spow(y, .9);
      pos.push(x, yy, w * spow(z, .85));
      uv.push(u, 1 - j / segV);
    }
  }
  const r = segV + 1;
  for (let i = 0; i < segU; i++) for (let j = 0; j < segV; j++) {
    const a = i * r + j, b = a + r;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const n = g.attributes.normal;
  for (let i = 0; i <= segU; i++) { // fix seam
    const a = i * r, b = i * r + segV;
    const v = new THREE.Vector3(n.getX(a) + n.getX(b), n.getY(a) + n.getY(b), n.getZ(a) + n.getZ(b)).normalize();
    n.setXYZ(a, v.x, v.y, v.z); n.setXYZ(b, v.x, v.y, v.z);
  }
  return g;
}

// ---------- textures ----------
const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
function vnoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
const hex = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
function hsl(h, s, l) {
  const k = n => (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
  const f = n => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [f(0) * 255, f(8) * 255, f(4) * 255];
}

function fishCanvas(f) {
  const W = 256, H = 128, c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d'), img = ctx.createImageData(W, H), d = img.data;
  const top = hex(f.top), bel = hex(f.belly), acc = hex(f.acc), seed = f.id * 3.7;
  const bold = f.flags.includes('bold');
  for (let j = 0; j < H; j++) {
    const a = j / H * Math.PI * 2, y = Math.cos(a), z = Math.sin(a);
    for (let i = 0; i < W; i++) {
      const u = i / W;
      let col = mix(top, bel, sm(.35, -.35, y));
      let t = 0;
      switch (f.pat) {
        case 'line': t = Math.abs(y - .08) < .045 ? .65 : 0; break;
        case 'stripesV': t = (Math.sin(u * Math.PI * 2 * (bold ? 3.5 : 5.5) + 1.3) > (bold ? .1 : .45) && y > -.55 && u > .06) ? .88 : 0; break;
        case 'stripesH': t = Math.sin(y * 15 + .5) > .55 && u < .9 ? .8 : 0; break;
        case 'dots': {
          const gx = u * 26, gy = (y + 1) * 7 + (Math.floor(u * 26) % 2) * .5;
          const dx = gx - Math.floor(gx) - .5, dy = gy - Math.floor(gy) - .5;
          t = (dx * dx + dy * dy < .07 && y > -.4) ? .9 : 0; break;
        }
        case 'spots': t = sm(.58, .66, vnoise(u * 18 + seed, (y * 3 + z) * 6 + seed)) * (y > -.6 ? .85 : .3); break;
        case 'wave': t = (Math.sin(u * 46 + Math.sin(y * 9 + u * 7) * 2.6) > .45 && y > .05) ? .9 : 0; break;
        case 'scales': t = .35 * vnoise(u * 40, y * 20); break;
        case 'rainbow': col = mix(hsl((u * 300 + y * 80 + 360) % 360, .85, .6), bel, sm(-.1, -.7, y) * .6); break;
        case 'glow': t = .6 * sm(.3, 1, Math.sin(u * 30 + y * 6) * .5 + .5); break;
      }
      col = mix(col, acc, t);
      // scale texture + lateral shading
      const sx = u * 70, sy = (y + 1) * 18 + (Math.floor(u * 70) % 2) * .5;
      const fy = sy - Math.floor(sy), fx = sx - Math.floor(sx);
      const sc = .9 + .1 * Math.min(1, Math.hypot(fx - .5, fy) * 1.2);
      const k = sc * (1 - .25 * sm(.1, 0, u)) * (.92 + .08 * vnoise(u * 9 + seed, y * 4));
      const p = (j * W + i) * 4;
      d[p] = Math.min(255, col[0] * k); d[p + 1] = Math.min(255, col[1] * k); d[p + 2] = Math.min(255, col[2] * k); d[p + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

// ---------- fins ----------
function finMat(f, k, sil) {
  if (sil) return sil;
  const c = new THREE.Color(f.acc).lerp(new THREE.Color(f.top), f.pat === 'none' ? .7 : .35);
  if (f.flags.includes('oar')) c.set(f.flags.includes('glow') ? '#7ff' : '#e83048');
  const m = new THREE.MeshStandardMaterial({ color: c, roughness: .5, metalness: .1, side: THREE.DoubleSide, transparent: true, opacity: .88 });
  if (f.r === 'LR') { m.emissive = c.clone(); m.emissiveIntensity = .35; }
  return m;
}
function shapeMesh(pts, mat) {
  const s = new THREE.Shape(pts.map(p => new THREE.Vector2(p[0], p[1])));
  return new THREE.Mesh(new THREE.ShapeGeometry(s, 8), mat);
}

export function buildFish(f, sil = null) {
  const k = { ...K[f.kind] };
  if (f.flags.includes('sail')) k.dor = [.32, -.18, .32];
  const L = k.L || 1;
  const g = new THREE.Group();
  const hf = u => k.H * prof(u, k.pk, k.e, k.ped);
  let wf = u => k.W * prof(u, k.pk, k.e * .9, k.ped * .8);
  if (f.kind === 'flat') wf = u => k.W * Math.pow(Math.max(Math.sin(Math.PI * Math.pow(u, .75)), 0), .7);
  const geo = bodyGeo(L, hf, wf);
  let bodyMat;
  if (sil) bodyMat = sil;
  else {
    const tex = new THREE.CanvasTexture(fishCanvas(f));
    tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const opt = { map: tex, roughness: .32, metalness: .22 };
    if (f.flags.includes('silver')) Object.assign(opt, { metalness: .85, roughness: .18 });
    if (f.r === 'LR') {
      bodyMat = new THREE.MeshPhysicalMaterial({ ...opt, metalness: .6, roughness: .15, clearcoat: 1, iridescence: 1, iridescenceIOR: 1.6, emissive: new THREE.Color(f.acc), emissiveIntensity: .22 });
    } else if (f.r === 'UR' || f.r === 'SR') {
      bodyMat = new THREE.MeshPhysicalMaterial({ ...opt, clearcoat: .8, clearcoatRoughness: .2 });
    } else bodyMat = new THREE.MeshStandardMaterial(opt);
  }
  const body = new THREE.Mesh(geo, bodyMat);
  g.add(body);
  const fm = finMat(f, k, sil);
  const yTop = x => hf(.5 - x / L);
  const tailX = -L / 2;

  // dorsal & anal fins
  const fin = (spec, dir) => {
    if (!spec) return;
    const [xs, xe, hh] = spec, n = 14, base = [], tip = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n, x = xs + (xe - xs) * t;
      const by = yTop(x) * (dir > 0 ? .8 : -.74);
      let prof2 = Math.pow(Math.sin(Math.PI * Math.min(t * 1.08, 1)), .55) * (1 - .45 * t);
      if (f.kind === 'shark' || f.kind === 'sword' && !f.flags.includes('sail')) prof2 = t < .3 ? t / .3 : Math.pow(1 - (t - .3) / .7, 1.4) * (1 - t * .2);
      if (f.kind === 'tuna' && dir > 0) prof2 = t < .25 ? t / .25 : 1 - (t - .25) / .75;
      if (f.flags.includes('spines') || f.kind === 'lion' || (f.kind === 'fish' && f.r !== 'N' && f.pat === 'spots')) prof2 *= .75 + .25 * Math.abs(Math.sin(t * 22));
      base.push([x, by]); tip.push([x - hh * .25 * t, by + dir * hh * prof2]);
    }
    g.add(shapeMesh([...base, ...tip.reverse()], fm));
  };
  if (f.kind !== 'flat') {
    fin(k.dor, 1); fin(k.anal, -1);
    if (f.kind === 'shark') fin([-.28, -.36, .06], 1);
  }
  // tail
  const th = k.H * k.th, tl = k.tl, ph = hf(1);
  let tp = null;
  const x0 = tailX + .02;
  switch (k.tail) {
    case 'fork': tp = [[x0, ph * .7], [x0 - tl * .5, th * .55], [x0 - tl, th], [x0 - tl * .55, 0], [x0 - tl, -th], [x0 - tl * .5, -th * .55], [x0, -ph * .7]]; break;
    case 'lunate': tp = [[x0, ph * .8], [x0 - tl * .55, th * .5], [x0 - tl * 1.05, th * 1.05], [x0 - tl * .5, th * .2], [x0 - tl * .3, 0], [x0 - tl * .5, -th * .2], [x0 - tl * 1.05, -th * 1.05], [x0 - tl * .55, -th * .5], [x0, -ph * .8]]; break;
    case 'round': { tp = []; for (let i = 0; i <= 12; i++) { const a = -Math.PI / 2 + Math.PI * i / 12; tp.push([x0 - Math.cos(a) * tl, Math.sin(a) * th]); } tp.unshift([x0, -ph * .7]); tp.push([x0, ph * .7]); break; }
    case 'point': tp = [[x0 + .02, ph], [x0 - tl, 0], [x0 + .02, -ph]]; break;
    case 'clavus': { tp = []; for (let i = 0; i <= 10; i++) { const t = i / 10, y = (t - .5) * 2 * th * .55; tp.push([x0 - tl * (.6 + .4 * Math.abs(Math.sin(t * 15))), y]); } tp.unshift([x0 + .03, -th * .55]); tp.push([x0 + .03, th * .55]); break; }
    case 'hetero': tp = [[x0, ph * .8], [x0 - tl * .6, th * .55], [x0 - tl * 1.1, th * 1.05], [x0 - tl * .7, th * .3], [x0 - tl * .45, 0], [x0 - tl * .55, -th * .45], [x0, -ph * .8]]; break;
  }
  if (tp) {
    const tail = new THREE.Group(); tail.position.x = tailX;
    const m = shapeMesh(tp.map(p => [p[0] - tailX, p[1]]), fm); tail.add(m);
    g.add(tail); g.userData.tail = tail;
  }
  // pectoral fins
  if (k.pec) {
    for (const s of [-1, 1]) {
      const p = k.pec, pts = k.wing
        ? [[0, 0], [-p * .3, p * .25], [-p, p * .3], [-p * 1.05, p * .1], [-p * .7, -p * .1], [0, -.02]]
        : [[0, 0], [-p * .4, p * .35], [-p, p * .3], [-p * .9, 0], [0, -.02]];
      const m = shapeMesh(pts, fm);
      const xp = L / 2 - L * .26;
      m.position.set(xp, -hf(.26) * .25, s * k.W * prof(.26, k.pk, k.e, k.ped) * .92);
      m.rotation.set(s * .3, s * (k.wing ? -.25 : -.55), -.25);
      g.add(m);
    }
  }
  // flat rays: tail + horns
  if (f.kind === 'flat') {
    const tm = sil || new THREE.MeshStandardMaterial({ color: f.top, roughness: .5 });
    const t = new THREE.Mesh(new THREE.CylinderGeometry(.004, .012, .55, 6), tm);
    t.rotation.z = Math.PI / 2; t.position.x = -L / 2 - .25; g.add(t);
    if (f.flags.includes('manta')) for (const s of [-1, 1]) {
      const h = new THREE.Mesh(new THREE.BoxGeometry(.09, .018, .03), tm);
      h.position.set(L / 2 + .02, 0, s * .07); h.rotation.y = s * .3; g.add(h);
    }
  }
  // bill
  if (k.bill) {
    const bm = sil || new THREE.MeshStandardMaterial({ color: new THREE.Color(f.top).multiplyScalar(.8), roughness: .4, metalness: .3 });
    const b = new THREE.Mesh(new THREE.ConeGeometry(.018, k.bill, 10), bm);
    b.rotation.z = -Math.PI / 2; b.position.set(L / 2 + k.bill / 2 - .03, k.H * .02, 0); g.add(b);
  }
  if (f.flags.includes('hammer')) {
    const hm = new THREE.Mesh(new THREE.BoxGeometry(.06, .03, .34), sil || bodyMat);
    hm.position.set(L / 2 - .02, .01, 0); g.add(hm);
  }
  if (f.flags.includes('lobe')) for (const s of [-1, 1]) {
    const lb = new THREE.Mesh(new THREE.SphereGeometry(.05, 10, 8), fm); lb.scale.set(1.6, .5, .5);
    lb.position.set(-.05, -k.H * .7, s * .05); g.add(lb);
  }
  if (f.flags.includes('spines')) {
    const sm2 = sil || new THREE.MeshStandardMaterial({ color: f.acc, roughness: .5 });
    for (let i = 0; i < 70; i++) {
      const u = .1 + .75 * hash(i, 1), a = hash(i, 2) * Math.PI * 2;
      const x = L * (.5 - u), h = hf(u), w = wf(u);
      const p = new THREE.Vector3(x, Math.cos(a) * h, Math.sin(a) * w);
      const c = new THREE.Mesh(new THREE.ConeGeometry(.008, .06, 5), sm2);
      c.position.copy(p);
      c.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, Math.cos(a), Math.sin(a)));
      g.add(c);
    }
  }
  if (f.flags.includes('angler')) {
    const st = new THREE.Mesh(new THREE.CylinderGeometry(.004, .006, .28, 6), sil || bodyMat);
    st.position.set(L / 2 - .05, k.H + .08, 0); st.rotation.z = -.6; g.add(st);
    const lure = new THREE.Mesh(new THREE.SphereGeometry(.03, 12, 10), sil || new THREE.MeshBasicMaterial({ color: '#9ff' }));
    lure.position.set(L / 2 + .05, k.H + .2, 0); g.add(lure);
  }
  if (f.flags.includes('box')) body.scale.set(1, .92, 1.08);
  // eyes
  if (f.kind !== 'flat' || true) {
    const ue = f.kind === 'flat' ? .2 : (f.kind === 'long' ? .05 : .11);
    const xe = L / 2 - L * ue, he = hf(ue), we = wf(ue);
    const er = Math.max(.012, Math.min(.05, .018 + k.H * .05)) * (f.flags.includes('angler') ? .6 : 1) * (f.name === 'キンメダイ' ? 1.6 : 1);
    const white = sil || new THREE.MeshStandardMaterial({ color: f.name === 'キンメダイ' ? '#ffd23a' : '#e8e4d8', roughness: .15, metalness: .2 });
    const black = sil || new THREE.MeshStandardMaterial({ color: '#050505', roughness: .05, metalness: .3 });
    for (const s of [-1, 1]) {
      if (f.kind === 'flat' && s < 0) continue;
      const ey = f.kind === 'flat' ? he * .95 : he * .32;
      const ez = f.kind === 'flat' ? s * .05 : s * we * .78;
      const e1 = new THREE.Mesh(new THREE.SphereGeometry(er, 14, 10), white);
      e1.position.set(xe, ey, ez); e1.scale.z = .55; g.add(e1);
      const e2 = new THREE.Mesh(new THREE.SphereGeometry(er * .58, 12, 8), black);
      e2.position.set(xe + er * .05, ey, ez + s * er * .32); e2.scale.z = .5; g.add(e2);
    }
  }
  if (f.kind === 'flat') { g.rotation.x = 1.05; g.rotation.z = .15; }
  g.updateMatrixWorld(true);
  // normalise to length 1
  const box = new THREE.Box3().setFromObject(g), sz = new THREE.Vector3(), ctr = new THREE.Vector3();
  box.getSize(sz); box.getCenter(ctr);
  const s = 1 / Math.max(sz.x, sz.y * 1.35, sz.z);
  const root = new THREE.Group();
  g.position.copy(ctr).multiplyScalar(-1);
  root.add(g); root.scale.setScalar(s);
  root.userData = { tail: g.userData.tail, fish: f };
  root.traverse(o => { if (o.isMesh) { o.castShadow = false; } });
  return root;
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
