// WebAudio 合成による環境音（滝・風・水音・小鳥）と効果音（リール・水しぶき など）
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
  document.addEventListener('visibilitychange', () => { if (!document.hidden) ctx.resume(); });
  addEventListener('touchend', () => { if (ctx.state !== 'running') ctx.resume(); });
  addEventListener('mousedown', () => { if (ctx.state !== 'running') ctx.resume(); });
  const comp = ctx.createDynamicsCompressor(); comp.connect(ctx.destination);
  master = gain(on ? 1 : 0, comp);
  amb = gain(.9, master); sfx = gain(.8, master);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  ambient();
}
export function setSound(v) {
  on = v;
  if (master) master.gain.setTargetAtTime(v ? 1 : 0, T(), .1);
}
export const soundOn = () => on;

function ambient() {
  // 遠くの滝の音（低く太いザーッ）
  const nf = noise(), lpf = filt('lowpass', 700, .4), bpf = filt('peaking', 260, .8), gf = gain(.16, amb);
  bpf.gain.value = 6; nf.connect(lpf).connect(bpf).connect(gf); nf.start();
  const nf2 = noise(), hp2 = filt('bandpass', 2200, .5), gf2 = gain(.018, amb); nf2.connect(hp2).connect(gf2); nf2.start(0, 1.3);
  const lfoF = ctx.createOscillator(), lgF = gain(.03); lfoF.frequency.value = .11; lfoF.connect(lgF).connect(gf.gain); lfoF.start();
  // 木々をゆらす風
  const nw = noise(), bp = filt('bandpass', 700, .6), gw = gain(.03, amb);
  nw.connect(bp).connect(gw); nw.start();
  const lfo = ctx.createOscillator(), lg = gain(.022); lfo.frequency.value = .07; lfo.connect(lg).connect(gw.gain); lfo.start();
  const lfo2 = ctx.createOscillator(), lg2 = gain(300); lfo2.frequency.value = .05; lfo2.connect(lg2).connect(bp.frequency); lfo2.start();
  // 桟橋の杭に当たる小さな水音
  const lap = () => {
    const t = T(), n = noise(), f = filt('bandpass', rnd(350, 900), 1.2), g = gain(0), p = mkPan();
    p.pan.value = rnd(-.8, .8);
    n.connect(f).connect(g).connect(p).connect(amb);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(rnd(.03, .09), t + .05); g.gain.exponentialRampToValueAtTime(.001, t + rnd(.25, .6));
    f.frequency.setTargetAtTime(200, t, .2);
    n.start(t, rnd(0, 2)); n.stop(t + .8);
    if (Math.random() < .3) drop(t + rnd(.05, .3), rnd(.01, .03), p);
    setTimeout(lap, rnd(700, 2600));
  };
  setTimeout(lap, 800);
  // ときどき小鳥の鳴き声
  const bird = () => {
    const k = Math.random();
    if (k < .3) uguisu(); else if (k < .75) chirp(); else if (k < .9) cuckoo(); else trill();
    setTimeout(bird, rnd(4500, 13000));
  };
  setTimeout(bird, 1800);
}
function voice(pan, vol) { const g = gain(0), p = mkPan(); p.pan.value = pan; const f = filt('highpass', 500, .7); g.connect(f).connect(p).connect(amb); return g; }
function note(out, t, f0, f1, d, vol, vib = 0) {
  const o = ctx.createOscillator(), g = gain(0, out);
  o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + d);
  if (vib) { const v = ctx.createOscillator(), vg = gain(vib); v.frequency.value = rnd(28, 40); v.connect(vg).connect(o.frequency); v.start(t); v.stop(t + d + .05); }
  o.connect(g);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + Math.min(.02, d * .3)); g.gain.setValueAtTime(vol, t + d * .7); g.gain.linearRampToValueAtTime(0, t + d);
  o.start(t); o.stop(t + d + .05);
}
// ウグイス「ホーー ホケキョ」
function uguisu() {
  const out = voice(rnd(-.8, .8)), v = rnd(.025, .05), t = T() + .05;
  note(out, t, 880, 960, 1.1, v * .8);
  note(out, t + 1.25, 1500, 1350, .12, v);
  note(out, t + 1.42, 2450, 2150, .16, v);
  note(out, t + 1.62, 2900, 2500, .38, v, 60);
}
// チュンチュン・ピピッ
function chirp() {
  const out = voice(rnd(-.9, .9)), v = rnd(.015, .035); let t = T() + .05;
  const n = Math.floor(rnd(3, 8)), base = rnd(3200, 4600);
  for (let i = 0; i < n; i++) { const d = rnd(.04, .09); note(out, t, base * rnd(.95, 1.15), base * rnd(.7, .85), d, v); t += d + rnd(.04, .14); }
}
// カッコウ（遠く）
function cuckoo() {
  const out = voice(rnd(-.9, .9)), v = rnd(.012, .022), t = T() + .05;
  for (let r = 0; r < 2; r++) { note(out, t + r * 1.1, 700, 690, .28, v); note(out, t + r * 1.1 + .36, 560, 545, .4, v); }
}
// ヒバリのようなさえずり
function trill() {
  const out = voice(rnd(-.9, .9)), v = rnd(.012, .025); let t = T() + .05;
  for (let i = 0; i < 18; i++) { const f = rnd(2800, 5200); note(out, t, f, f * rnd(.8, 1.2), .05, v); t += .055; }
}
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
    [523, 659, 784, 1047].forEach(f => tone(f, t, .5, 'square', .05));
    burst(t, .3, 4000, 600, .2, 'highpass');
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
    for (let t = 0; t < dur; t += rnd(.011, .02)) click(t0 + t, rnd(.07, .13) * vol * (1 - .4 * t / dur), rnd(1.3, 1.7));
  },
  roll(dur = 1.4) {
    if (!ok()) return; const t0 = T();
    for (let t = 0, i = 0; t < dur; i++) { burst(t0 + t, .06, 1200, 400, .12 + .25 * t / dur); t += Math.max(.035, .1 - t * .05); }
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
    const lp = filt('lowpass', 300, 4); o.connect(lp).connect(g); lp.frequency.exponentialRampToValueAtTime(1400, t0 + dur);
    g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(.06, t0 + dur); g.gain.linearRampToValueAtTime(0, t0 + dur + .1);
    o.start(t0); o.stop(t0 + dur + .15);
  },
  // 雷鳴のようなゴロゴロ（UR・LR）
  thunder(v = 1) {
    if (!ok()) return; const t = T();
    burst(t, .15, 6000, 2000, .25 * v, 'highpass', .5);
    burst(t + .03, 2.2, 400, 60, .55 * v, 'lowpass', .7);
  },
  // 衝撃波のドーン
  boom(v = 1) { if (!ok()) return; const t = T(); tone(90, t, .9, 'sine', .4 * v, sfx, 30); burst(t, .6, 1500, 80, .3 * v, 'lowpass', .7); },
  rise(dur = 1.2, top = 1800) { if (!ok()) return; const t = T(); tone(220, t, dur, 'sawtooth', .07, sfx, top); tone(330, t, dur, 'triangle', .06, sfx, top * 1.5); },
  flip(i = 0) { if (!ok()) return; tone(700 + i * 60, T(), .08, 'triangle', .12, sfx, 1400 + i * 80); },
  fanfare(r) {
    if (!ok()) return; const t = T();
    const seq = {
      N: [[523, 0], [659, .1], [784, .2]],
      R: [[523, 0], [659, .08], [784, .16], [1047, .26]],
      SR: [[523, 0], [659, .08], [784, .16], [1047, .24], [1319, .32], [1568, .42]],
      UR: [[392, 0], [523, .1], [659, .2], [784, .3], [1047, .45], [1319, .55], [1568, .65], [2093, .8]],
      LR: [[262, 0], [330, .1], [392, .2], [523, .3], [659, .4], [784, .5], [1047, .6], [1319, .7], [1568, .8], [2093, .95], [2637, 1.1]],
    }[r];
    const type = r === 'N' || r === 'R' ? 'triangle' : 'square', vol = r === 'N' ? .1 : .08;
    seq.forEach(([f, d]) => tone(f, t + d, .45, type, vol));
    if (r !== 'N') {
      const end = seq[seq.length - 1][1] + .12, chord = r === 'R' ? [523, 659, 784] : [523, 659, 784, 1047, 1319];
      chord.forEach(f => { tone(f, t + end, r === 'LR' ? 2.6 : 1.4, 'sawtooth', .035); tone(f * 2, t + end, r === 'LR' ? 2.6 : 1.4, 'sine', .04); });
    }
    if (r === 'UR' || r === 'LR') for (let i = 0; i < (r === 'LR' ? 26 : 14); i++) tone(2000 + Math.random() * 3000, t + .9 + i * .07, .4, 'sine', .03);
  },
  newbie() { if (!ok()) return; const t = T(); tone(1319, t, .15, 'square', .06); tone(1760, t + .1, .3, 'square', .06); },
  click() { if (!ok()) return; tone(1100, T(), .05, 'triangle', .1); },
};
