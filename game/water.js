// 本物に近い水の音を、起動時に波形として作る（録音素材なし）。
// 水の音の正体は「水面をたたく音」＋「水中にできた泡が鳴る音」＋「飛び散ったしぶきが落ちる音」。
// 泡の音は Minnaert 共鳴（半径 r の泡は約 3.26/r Hz で鳴り、すぐ減衰しながら音程が少し上がる）で作る。
// size: 0.2 浮が沈む「ポコッ」 / 0.35 浮の着水「チャプッ」 / 1 魚の水しぶき「バシャッ」 / 1.8 大物の「ザバァッ」

function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}
// RBJ biquad（その場で掛ける）
function biquad(x, sr, type, f, q = .7) {
  const w = 2 * Math.PI * Math.min(f, sr * .45) / sr, c = Math.cos(w), al = Math.sin(w) / (2 * q);
  let b0, b1, b2;
  if (type === 'lp') { b0 = (1 - c) / 2; b1 = 1 - c; b2 = b0; }
  else if (type === 'hp') { b0 = (1 + c) / 2; b1 = -(1 + c); b2 = b0; }
  else { b0 = al; b1 = 0; b2 = -al; }
  const a0 = 1 + al, a1 = -2 * c, a2 = 1 - al;
  b0 /= a0; b1 /= a0; b2 /= a0; const A1 = a1 / a0, A2 = a2 / a0;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const y = b0 * x[i] + b1 * x1 + b2 * x2 - A1 * y1 - A2 * y2;
    x2 = x1; x1 = x[i]; y2 = y1; y1 = y; x[i] = y;
  }
  return x;
}
// 泡ひとつ（半径 r[m] の泡が t0 に生まれる）
function bubble(out, sr, t0, r, amp) {
  const f0 = 3.26 / r, d = .13 * f0 + .0072 * Math.pow(f0, 1.5), sig = .1 * d;
  const i0 = Math.floor(t0 * sr), n = Math.min(out.length - i0, Math.ceil(6 / d * sr));
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr, a = Math.min(1, i / (sr * .0006));
    ph += 2 * Math.PI * f0 * (1 + sig * t) / sr;
    out[i0 + i] += amp * a * Math.exp(-d * t) * Math.sin(ph);
  }
}
// 細かい粒のノイズ（しぶきの「シャー」）
function grains(out, sr, R, t0, t1, rate, amp, len = .004) {
  for (let t = t0; t < t1;) {
    const k = (t - t0) / Math.max(t1 - t0, 1e-3);
    t += -Math.log(1 - R()) / (rate * (1 - k * .85));
    const i0 = Math.floor(t * sr), n = Math.floor(len * (.5 + R()) * sr), a = amp * (1 - k) * (.3 + R());
    for (let i = 0; i < n && i0 + i < out.length; i++) out[i0 + i] += a * Math.sin(Math.PI * i / n) * (R() * 2 - 1);
  }
}

export function waterSound(sr, size = 1, seed = 1) {
  const R = rng(seed * 7919 + 13), s = size;
  const dur = .45 + .9 * s, N = Math.ceil(dur * sr);
  const slap = new Float32Array(N), bub = new Float32Array(N), spray = new Float32Array(N), low = new Float32Array(N);

  // 1. 水面をたたく「パッ」：ごく短い広帯域ノイズ
  const st = .004 + .012 * s;
  for (let i = 0; i < Math.min(N, st * 8 * sr); i++) slap[i] = (R() * 2 - 1) * Math.exp(-i / (st * sr));
  biquad(slap, sr, 'hp', 500 + 300 / s); biquad(slap, sr, 'lp', 7000 - 1500 * Math.min(s, 1.5));

  // 2. 物が水に入ってできる大きい泡（「チャポ」「ドプッ」の芯）
  const main = s < .3 ? 1 : 2 + Math.floor(s * 2);
  for (let k = 0; k < main; k++) {
    const r = (s < .3 ? .0045 : .0035 + .004 * Math.min(s, 1.6)) * (.7 + .6 * R());
    bubble(bub, sr, .006 + k * (.012 + .03 * R()) * s, r, .5 * (1 - k * .15));
  }
  // 3. 細かい泡の群れ：はじめに多く、だんだん減る
  const nb = Math.floor(8 + 70 * s);
  const spread = .06 + .4 * s;
  for (let k = 0; k < nb; k++) {
    const t = .004 + spread * Math.pow(R(), 1.8);
    const r = Math.exp(Math.log(.0006) + R() * (Math.log(.0006 + .003 * Math.min(s, 1.6)) - Math.log(.0006)));
    bubble(bub, sr, t, r, (.06 + .14 * R()) * Math.pow(r / .002, .6));
  }

  // 4. しぶき：ザーッと散る水の粒
  if (s >= .3) {
    grains(spray, sr, R, .003, .08 + .35 * s, 700 + 2600 * s, .35 * Math.min(s, 1.3), .003);
    // 5. 落ちてくる水滴：あとからパラパラ（小さい「ピチャ」）
    const nd = Math.floor(6 + 40 * s);
    for (let k = 0; k < nd; k++) {
      const t = .12 + (dur - .3) * Math.pow(R(), 1.4) * (.4 + .6 * Math.min(s, 1));
      const a = .05 + .12 * R() * Math.min(s, 1.2);
      const i0 = Math.floor(t * sr), n = Math.floor(.0025 * sr);
      for (let i = 0; i < n && i0 + i < N; i++) spray[i0 + i] += a * Math.exp(-i / (n * .25)) * (R() * 2 - 1);
      if (R() < .6) bubble(bub, sr, t + .001, .0004 + .0012 * R(), a * .7);
    }
    biquad(spray, sr, 'hp', 900); biquad(spray, sr, 'lp', 9000);
  }

  // 6. 大きい水しぶきは、水が押しのけられる低い「ドッ」
  if (s > .6) {
    const f0 = 95 - 20 * Math.min(s, 1.8), d = 14 - 3 * Math.min(s, 1.8);
    let ph = 0;
    for (let i = 0; i < Math.min(N, .5 * sr); i++) {
      const t = i / sr; ph += 2 * Math.PI * f0 * (1 - .4 * Math.min(t * 6, 1)) / sr;
      low[i] = .35 * Math.min(s, 1.6) * Math.min(1, t / .004) * Math.exp(-d * t) * Math.sin(ph) + .2 * (R() * 2 - 1) * Math.exp(-t * 30);
    }
    biquad(low, sr, 'lp', 260);
  }

  // まとめ：泡は少しこもらせ、全体の最後をなめらかに消す
  biquad(bub, sr, 'lp', 6500);
  const out = new Float32Array(N);
  let pk = 0;
  for (let i = 0; i < N; i++) {
    const fade = Math.min(1, (N - i) / (.06 * sr));
    out[i] = (slap[i] * .9 + bub[i] + spray[i] + low[i]) * fade;
    pk = Math.max(pk, Math.abs(out[i]));
  }
  const g = .9 / (pk || 1);
  for (let i = 0; i < N; i++) out[i] *= g;
  return out;
}
