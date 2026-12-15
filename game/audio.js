// WebAudio 合成によるBGM（フルートとオーケストラ）と効果音（リール・水しぶき など）
let ctx = null, master = null, sfx = null, amb = null, noiseBuf = null, on = true;
const T = () => ctx.currentTime;
const rnd = (a, b) => a + Math.random() * (b - a);

function noise() {
  const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true; return s;
}
function mkPan() {
  if (ctx.createStereoPanner) return ctx.createStereoPanner();
  const g = ctx.createGain(); g.pan = { value: 0 }; return g; // 古いSafari: 左右なし
}
function gain(v, to) { const g = ctx.createGain(); g.gain.value = v; if (to) g.connect(to); return g; }
function filt(type, f, q = .7, to) { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; if (to) b.connect(to); return b; }

export function initAudio() {
  if (ctx) { ctx.resume(); return; }
  // iPhone: マナーモード中でも鳴るよう再生用セッションにする
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) { }
  try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return; }
  ctx.resume();
  // 別の画面・アプリに切り替えたら音を止め、戻ったら再開する
  const hide = () => { if (ctx.state === 'running') ctx.suspend(); };
  const show = () => { if (!document.hidden && ctx.state !== 'running') ctx.resume(); };
  document.addEventListener('visibilitychange', () => { document.hidden ? hide() : show(); });
  addEventListener('pagehide', hide); addEventListener('blur', hide);
  addEventListener('pageshow', show); addEventListener('focus', show);
  addEventListener('touchend', show);
  addEventListener('mousedown', show);
  const comp = ctx.createDynamicsCompressor(); comp.connect(ctx.destination);
  master = gain(on ? 1 : 0, comp);
  amb = gain(.9, master); sfx = gain(.8, master);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  startMusic();
}
export function setSound(v) {
  on = v;
  if (master) master.gain.setTargetAtTime(v ? 1 : 0, T(), .1);
}
export const soundOn = () => on;

// ---------- BGM：フルートが主旋律のゆったりしたオーケストラ（WebAudioで演奏） ----------
let mus = null, rev = null, musDuck = null;
const mf = m => 440 * Math.pow(2, (m - 69) / 12);
const NOTE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const nm = s => { const m = /^([A-G])(#|b)?(\d)$/.exec(s); return 12 * (+m[3] + 1) + NOTE[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0); };
function reverb() {
  const len = ctx.sampleRate * 3.2, b = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2); }
  const cv = ctx.createConvolver(); cv.buffer = b; return cv;
}
function env(g, t, a, peak, hold, r) {
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + a);
  g.gain.setValueAtTime(peak, t + Math.max(a, hold)); g.gain.linearRampToValueAtTime(0, t + Math.max(a, hold) + r);
}
function send(node, wet) { node.connect(mus); const w = gain(wet); node.connect(w).connect(rev); }
// フルート：やわらかいサイン波＋息の音＋あとからかかるビブラート
function flute(t, m, dur, v = .16) {
  const f = mf(m), o = ctx.createOscillator(), o2 = ctx.createOscillator(), g = gain(0), g2 = gain(.12);
  o.frequency.value = f; o2.frequency.value = f * 2; o2.connect(g2).connect(g); o.connect(g);
  const vib = ctx.createOscillator(), vg = gain(0); vib.frequency.value = 5.2; vib.connect(vg); vg.connect(o.frequency); vg.connect(o2.frequency);
  vg.gain.setValueAtTime(0, t); vg.gain.linearRampToValueAtTime(f * .006, t + Math.min(.6, dur * .6));
  env(g, t, .09, v, dur - .05, .28);
  const n = noise(), bp = filt('bandpass', f * 1.5, 1.2), ng = gain(0); n.connect(bp).connect(ng).connect(g);
  ng.gain.setValueAtTime(0, t); ng.gain.linearRampToValueAtTime(.25, t + .04); ng.gain.linearRampToValueAtTime(.05, t + .25);
  send(g, .5);
  const end = t + dur + .4;
  o.start(t); o2.start(t); vib.start(t); n.start(t, Math.random() * 2);
  o.stop(end); o2.stop(end); vib.stop(end); n.stop(end);
}
// 弦楽器のパッド
function strings(t, ms, dur, v = .022) {
  const lp = filt('lowpass', 1100, .5), g = gain(0); lp.connect(g); env(g, t, 1.1, v, dur - .2, 1.4); send(g, .6);
  for (const m of ms) for (const d of [-7, 6]) {
    const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = mf(m); o.detune.value = d; o.connect(lp); o.start(t); o.stop(t + dur + 1.6);
  }
}
// ハープ：はじく音
function harp(t, m, v = .07) {
  const f = mf(m), o = ctx.createOscillator(), o2 = ctx.createOscillator(), g = gain(0), lp = filt('lowpass', 2600, .3);
  o.type = 'triangle'; o.frequency.value = f; o2.frequency.value = f * 2; const g2 = gain(.25); o2.connect(g2).connect(lp); o.connect(lp).connect(g);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + .005); g.gain.exponentialRampToValueAtTime(.0005, t + 2.2);
  send(g, .45); o.start(t); o2.start(t); o.stop(t + 2.3); o2.stop(t + 2.3);
}
// チェロ／コントラバス
function cello(t, m, dur, v = .07) {
  const o = ctx.createOscillator(), lp = filt('lowpass', 380, .7), g = gain(0); o.type = 'sawtooth'; o.frequency.value = mf(m);
  o.connect(lp).connect(g); env(g, t, .35, v, dur - .1, .8); send(g, .35); o.start(t); o.stop(t + dur + 1);
}
// 鉄琴のきらめき
function bell(t, m, v = .03) {
  const o = ctx.createOscillator(), g = gain(0); o.frequency.value = mf(m);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + .004); g.gain.exponentialRampToValueAtTime(.0003, t + 2.5);
  o.connect(g); send(g, .7); o.start(t); o.stop(t + 2.6);
}
// 曲（ニ長調・4/4・66BPM・16小節でループ）
const CH = {
  D: [38, [62, 66, 69]], Bm: [35, [59, 62, 66]], G: [43, [59, 62, 67]], A: [45, [61, 64, 69]],
  DF: [42, [62, 66, 69]], Em: [40, [59, 64, 67]], Fm: [42, [61, 66, 69]],
};
const PROG = ['D', 'Bm', 'G', 'A', 'DF', 'G', 'Em', 'A', 'G', 'A', 'Fm', 'Bm', 'G', 'A', 'D', 'D'];
const MEL = [
  'A5 1.5 F#5 .5 A5 1 D6 1', 'C#6 1.5 B5 .5 A5 2', 'B5 1 G5 1 A5 1 B5 1', 'A5 3 - 1',
  'F#5 1.5 G5 .5 A5 1 F#5 1', 'G5 1.5 A5 .5 B5 1 D6 1', 'E6 1.5 D6 .5 B5 1 G5 1', 'A5 4',
  'B5 1.5 C#6 .5 D6 1 B5 1', 'C#6 1.5 D6 .5 E6 2', 'F#6 1.5 E6 .5 C#6 1 A5 1', 'D6 1.5 C#6 .5 B5 2',
  'B5 1 D6 1 G6 1 F#6 .5 E6 .5', 'E6 2 A5 1 C#6 1', 'D6 3 A5 1', 'D6 4',
].map(b => { const p = b.split(' '), out = []; for (let i = 0; i < p.length; i += 2) out.push([p[i], +p[i + 1]]); return out; });
const BEAT = 60 / 66;
function playBar(t, i, loop) {
  const [bass, pad] = CH[PROG[i]], bar = BEAT * 4;
  strings(t, pad, bar);
  cello(t, bass, BEAT * 2); cello(t + BEAT * 2, bass + (i % 2 ? 7 : 12), BEAT * 2, .05);
  const arp = [pad[0] - 12, pad[1] - 12, pad[2] - 12, pad[0], pad[1], pad[2], pad[1], pad[2] - 12];
  arp.forEach((m, k) => harp(t + k * BEAT / 2, m, k === 0 ? .08 : .055));
  // 2周目の前半はフルートを休ませ、弦とハープだけの間奏にする
  const rest = loop % 2 === 1 && i < 8;
  if (!rest) {
    let b = 0;
    for (const [n, d] of MEL[i]) { if (n !== '-') flute(t + b * BEAT, nm(n), d * BEAT * .96, loop % 2 ? .14 : .16); b += d; }
  } else if (i % 2 === 0) bell(t + BEAT * 3, pad[2] + 12);
  if (i === 15) { bell(t + BEAT * 2, 86); bell(t + BEAT * 2.5, 90); bell(t + BEAT * 3, 93); }
}
function startMusic() {
  rev = reverb(); musDuck = gain(1, amb); mus = gain(.55, musDuck); const rg = gain(.55, musDuck); rev.connect(rg);
  let next = T() + .3, bar = 0, loop = 0;
  const tick = () => {
    while (next < T() + 1.5) { playBar(next, bar, loop); next += BEAT * 4; if (++bar === 16) { bar = 0; loop++; } }
  };
  tick(); setInterval(tick, 400);
}
// 大物の演出中はBGMを小さくする
export function duckMusic(on) { if (musDuck) musDuck.gain.setTargetAtTime(on ? .2 : 1, T(), on ? .3 : 1.2); }

// 水滴の「ポチャ」
function drop(t, vol, to) {
  const o = ctx.createOscillator(), g = gain(0);
  g.connect(to || sfx);
  const f0 = rnd(900, 2600);
  o.frequency.setValueAtTime(f0 * .6, t); o.frequency.exponentialRampToValueAtTime(f0, t + .03); o.frequency.exponentialRampToValueAtTime(f0 * .5, t + .07);
  o.connect(g); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .005); g.gain.exponentialRampToValueAtTime(.0005, t + .08);
  o.start(t); o.stop(t + .1);
}

// ---------- SFX ----------
function tone(freq, t, dur, type = 'sine', vol = .2, to = sfx, glide) {
  const o = ctx.createOscillator(), g = gain(0, to);
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (glide) o.frequency.exponentialRampToValueAtTime(glide, t + dur);
  o.connect(g);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .012); g.gain.exponentialRampToValueAtTime(.0008, t + dur);
  o.start(t); o.stop(t + dur + .05);
}
function burst(t, dur, f0, f1, vol = .3, type = 'lowpass', q = .8) {
  const n = noise(), f = filt(type, f0, q), g = gain(0, sfx);
  n.connect(f).connect(g);
  f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .02); g.gain.exponentialRampToValueAtTime(.001, t + dur);
  n.start(t, rnd(0, 2)); n.stop(t + dur + .05);
}
const ok = () => ctx && on;
// やわらかい音色：サイン波＋少しの三角波を高音カットして、ゆるく立ち上げる（金属っぽさを出さない）
let sRev = null;
function sfxRev() { if (!sRev) { sRev = reverb(); sRev.connect(gain(.45, sfx)); } return sRev; }
function soft(freq, t, dur, vol = .1, { attack = .03, cut = 1800, wet = .35, glide } = {}) {
  const lp = filt('lowpass', cut, .5), g = gain(0);
  lp.connect(g); g.connect(sfx); if (wet) { const w = gain(wet); g.connect(w).connect(sfxRev()); }
  for (const [type, k] of [['sine', 1], ['triangle', .35]]) {
    const o = ctx.createOscillator(), og = gain(k, lp); o.type = type;
    o.frequency.setValueAtTime(freq, t); if (glide) o.frequency.exponentialRampToValueAtTime(glide, t + dur);
    o.connect(og); o.start(t); o.stop(t + dur + .1);
  }
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(.0008, t + dur);
}
// ふわっと広がる和音（弦楽器のような立ち上がり）
function pad(freqs, t, dur, vol = .05) {
  for (const f of freqs) for (const d of [-4, 4]) {
    const o = ctx.createOscillator(), lp = filt('lowpass', 1400, .4), g = gain(0);
    o.type = 'triangle'; o.frequency.value = f; o.detune.value = d;
    o.connect(lp).connect(g); g.connect(sfx); const w = gain(.5); g.connect(w).connect(sfxRev());
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .35); g.gain.setValueAtTime(vol, t + dur * .55); g.gain.linearRampToValueAtTime(0, t + dur);
    o.start(t); o.stop(t + dur + .05);
  }
}
// リールのギア音用のクリック（金属的な短い音）
let clickBuf = null;
function getClick() {
  if (clickBuf) return clickBuf;
  const n = Math.floor(ctx.sampleRate * .03); clickBuf = ctx.createBuffer(1, n, ctx.sampleRate);
  const d = clickBuf.getChannelData(0);
  for (let i = 0; i < n; i++) {
    const t = i / ctx.sampleRate, e = Math.exp(-t * 260);
    d[i] = e * ((Math.random() * 2 - 1) * .55 + Math.sin(t * 6.283 * 4300) * .5 + Math.sin(t * 6.283 * 7100) * .3);
  }
  return clickBuf;
}
function click(t, vol, rate = 1, to = sfx) {
  const s = ctx.createBufferSource(), g = gain(vol, to); s.buffer = getClick(); s.playbackRate.value = rate; s.connect(g); s.start(t);
}
export const SFX = {
  // 振りかぶり（竿がしなる音）
  windup() { if (!ok()) return; const t = T(); burst(t, .35, 300, 900, .08, 'bandpass', 2); tone(140, t, .3, 'triangle', .04, sfx, 90); },
  // ビュンッ！と振り抜く音＋糸が出ていく音
  whoosh() {
    if (!ok()) return; const t = T();
    const n = noise(), f = filt('bandpass', 400, 1.6), g = gain(0, sfx);
    n.connect(f).connect(g);
    f.frequency.setValueAtTime(400, t); f.frequency.exponentialRampToValueAtTime(3200, t + .12); f.frequency.exponentialRampToValueAtTime(700, t + .35);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.55, t + .1); g.gain.exponentialRampToValueAtTime(.001, t + .4);
    n.start(t, rnd(0, 2)); n.stop(t + .45);
    tone(110, t + .08, .18, 'sine', .18, sfx, 55);
  },
  lineOut(dur = 1) {
    if (!ok()) return; const t0 = T() + .1;
    for (let t = 0; t < dur; t += .012 + t * .03) click(t0 + t, .05 * (1 - t / dur * .7), rnd(1.6, 2.1));
    const n = noise(), f = filt('highpass', 5000, .7), g = gain(0, sfx); n.connect(f).connect(g);
    g.gain.setValueAtTime(.05, t0); g.gain.exponentialRampToValueAtTime(.001, t0 + dur); n.start(t0, rnd(0, 2)); n.stop(t0 + dur);
  },
  // 本格的な水しぶき：着水の「ドプッ」＋泡のザーッ＋飛び散る水滴
  splash(v = 1) {
    if (!ok()) return; const t = T();
    const th = ctx.createOscillator(), tg = gain(0, sfx);
    th.frequency.setValueAtTime(180, t); th.frequency.exponentialRampToValueAtTime(48, t + .18); th.connect(tg);
    tg.gain.setValueAtTime(0, t); tg.gain.linearRampToValueAtTime(.35 * Math.min(v, 1.4), t + .01); tg.gain.exponentialRampToValueAtTime(.001, t + .25);
    th.start(t); th.stop(t + .3);
    burst(t, .12 + .1 * v, 5000, 1500, .35 * v, 'highpass', .6);
    burst(t + .02, .45 + .45 * v, 2200, 380, .3 * v, 'bandpass', .9);
    burst(t + .05, .8 + .6 * v, 900, 200, .12 * v, 'lowpass', .5);
    const nd = Math.floor(8 + 26 * v);
    for (let i = 0; i < nd; i++) drop(t + .05 + Math.pow(Math.random(), 1.6) * (.5 + .5 * v), rnd(.02, .07) * Math.min(v, 1.5));
  },
  plop() {
    if (!ok()) return; const t = T();
    const o = ctx.createOscillator(), g = gain(0, sfx);
    o.frequency.setValueAtTime(260, t); o.frequency.exponentialRampToValueAtTime(900, t + .05); o.frequency.exponentialRampToValueAtTime(320, t + .14);
    o.connect(g); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.3, t + .01); g.gain.exponentialRampToValueAtTime(.001, t + .2); o.start(t); o.stop(t + .25);
    burst(t, .25, 1800, 300, .15, 'bandpass', 1);
    for (let i = 0; i < 6; i++) drop(t + rnd(.03, .3), rnd(.02, .05));
  },
  hit() {
    if (!ok()) return; const t = T();
    [392, 523, 659, 784].forEach(f => soft(f, t, .7, .07, { attack: .015, cut: 1600 }));
    tone(110, t, .35, 'sine', .3, sfx, 60); burst(t, .25, 900, 200, .12, 'lowpass');
  },
  // 本格的なリール音：ハンドルを回すギアのカリカリ＋ローターのうなり
  reel(dur = 1.2, power = 0) {
    if (!ok()) return; const t0 = T();
    const turns = 3 + power, ticks = 11;
    for (let t = 0; t < dur; t += 1 / (turns * ticks)) {
      const ph = (t * turns) % 1;
      click(t0 + t, (.05 + .04 * Math.sin(ph * 6.283) ** 2) * (.8 + .4 * Math.random()), rnd(.9, 1.1) * (1 + power * .08));
    }
    const o = ctx.createOscillator(), lp = filt('lowpass', 500, 1), g = gain(0, sfx);
    o.type = 'sawtooth'; o.frequency.value = turns * ticks * 2; o.connect(lp).connect(g);
    const am = ctx.createOscillator(), ag = gain(.025); am.frequency.value = turns; am.connect(ag).connect(g.gain);
    g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(.04, t0 + .1); g.gain.setValueAtTime(.04, t0 + dur - .1); g.gain.linearRampToValueAtTime(0, t0 + dur);
    o.start(t0); am.start(t0); o.stop(t0 + dur + .05); am.stop(t0 + dur + .05);
    const n = noise(), bp = filt('bandpass', 1200, 1.5), gn = gain(0, sfx); n.connect(bp).connect(gn);
    gn.gain.setValueAtTime(0, t0); gn.gain.linearRampToValueAtTime(.05, t0 + .1); gn.gain.linearRampToValueAtTime(0, t0 + dur);
    n.start(t0, rnd(0, 2)); n.stop(t0 + dur + .05);
  },
  // ドラグが鳴る「ジィィィーッ」（大物に引っぱられる音）
  drag(dur = .8, vol = 1) {
    if (!ok()) return; const t0 = T();
    // カチカチの金属音ではなく、糸が強く引き出される「シューッ」という擦れ音
    const n = noise(), bp = filt('bandpass', 500, 1.2), lp = filt('lowpass', 1500, .5), g = gain(0, sfx);
    n.connect(bp).connect(lp).connect(g);
    bp.frequency.setValueAtTime(420, t0); bp.frequency.linearRampToValueAtTime(820, t0 + dur);
    g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(.3 * vol, t0 + .06); g.gain.setValueAtTime(.3 * vol, t0 + dur * .7); g.gain.linearRampToValueAtTime(0, t0 + dur);
    n.start(t0, rnd(0, 2)); n.stop(t0 + dur + .05);
    tone(70, t0, dur, 'sine', .12 * vol, sfx, 55);
  },
  roll(dur = 1.4) {
    if (!ok()) return; const t0 = T();
    for (let t = 0, i = 0; t < dur; i++) { burst(t0 + t, .08, 500, 160, .14 + .28 * t / dur); t += Math.max(.04, .1 - t * .05); }
  },
  // 心臓の鼓動（だんだん速く）
  heartbeat(dur = 2, level = 2) {
    if (!ok()) return; const t0 = T();
    for (let t = 0; t < dur;) {
      const k = t / dur;
      for (const [dt, v] of [[0, .5], [.16, .35]]) {
        const o = ctx.createOscillator(), g = gain(0, sfx); o.frequency.setValueAtTime(70, t0 + t + dt); o.frequency.exponentialRampToValueAtTime(38, t0 + t + dt + .15); o.connect(g);
        g.gain.setValueAtTime(0, t0 + t + dt); g.gain.linearRampToValueAtTime(v * (.5 + .5 * k), t0 + t + dt + .015); g.gain.exponentialRampToValueAtTime(.001, t0 + t + dt + .2);
        o.start(t0 + t + dt); o.stop(t0 + t + dt + .25);
      }
      t += Math.max(.32, .8 - k * .5 - level * .05);
    }
    // 不気味なうなり
    const o = ctx.createOscillator(), g = gain(0, sfx); o.type = 'sawtooth'; o.frequency.setValueAtTime(55, t0); o.frequency.exponentialRampToValueAtTime(110 + level * 30, t0 + dur);
    const lp = filt('lowpass', 220, .7); o.connect(lp).connect(g); lp.frequency.exponentialRampToValueAtTime(600, t0 + dur);
    g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(.06, t0 + dur); g.gain.linearRampToValueAtTime(0, t0 + dur + .1);
    o.start(t0); o.stop(t0 + dur + .15);
  },
  // 雷鳴のようなゴロゴロ（UR・LR）
  thunder(v = 1) {
    if (!ok()) return; const t = T();
    burst(t, 2.4, 320, 50, .6 * v, 'lowpass', .7);
  },
  // 衝撃波のドーン
  boom(v = 1) { if (!ok()) return; const t = T(); tone(90, t, .9, 'sine', .4 * v, sfx, 30); burst(t, .6, 1500, 80, .3 * v, 'lowpass', .7); },
  rise(dur = 1.2, top = 1800) { if (!ok()) return; const t = T(); soft(220, t, dur, .08, { attack: dur * .7, cut: 1200, glide: Math.min(top, 880) }); soft(330, t, dur, .06, { attack: dur * .7, cut: 1200, glide: Math.min(top, 880) * 1.5 }); },
  flip(i = 0) { if (!ok()) return; soft(440 + i * 30, T(), .16, .1, { attack: .008, cut: 1500, wet: .15, glide: 700 + i * 40 }); },
  fanfare(r) {
    if (!ok()) return; const t = T();
    const seq = {
      N: [[523, 0], [659, .1], [784, .2]],
      R: [[523, 0], [659, .08], [784, .16], [1047, .26]],
      SR: [[523, 0], [659, .08], [784, .16], [1047, .24], [1319, .32], [1568, .42]],
      UR: [[392, 0], [523, .1], [659, .2], [784, .3], [1047, .45], [1319, .55], [1568, .65], [2093, .8]],
      LR: [[262, 0], [330, .1], [392, .2], [523, .3], [659, .4], [784, .5], [1047, .6], [1319, .7], [1568, .8], [2093, .95], [2637, 1.1]],
    }[r];
    // ハープのようなやわらかいアルペジオ → ふわっと広がる和音（高すぎる音は1オクターブ下げる）
    const vol = r === 'N' ? .11 : .1;
    seq.forEach(([f, d]) => soft(f > 1600 ? f / 2 : f, t + d, .9, vol, { attack: .006, cut: 2000 }));
    if (r !== 'N') {
      const end = seq[seq.length - 1][1] + .12, chord = r === 'R' ? [262, 330, 392] : [196, 262, 330, 392, 523];
      pad(chord, t + end, r === 'LR' ? 3.2 : r === 'UR' ? 2.4 : 1.6, r === 'R' ? .025 : .03);
      soft(131, t + end, r === 'LR' ? 3 : 1.8, .12, { attack: .2, cut: 600, wet: .3 });
    }
    // UR・LR：きらめきは高い金属音ではなく、中音域のやさしいハープの粒
    if (r === 'UR' || r === 'LR') {
      const pent = [523, 587, 659, 784, 880, 1047, 1175, 1319];
      for (let i = 0; i < (r === 'LR' ? 18 : 10); i++) soft(pent[(i * 3) % pent.length], t + .9 + i * .11, .8, .04, { attack: .005, cut: 1800, wet: .6 });
    }
  },
  newbie() { if (!ok()) return; const t = T(); soft(659, t, .5, .1, { attack: .006, cut: 1600 }); soft(988, t + .12, .8, .1, { attack: .006, cut: 1600 }); },
  click() { if (!ok()) return; soft(880, T(), .07, .08, { attack: .004, cut: 1400, wet: 0 }); },
};
