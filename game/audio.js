// WebAudio 合成による環境音（波・風・桟橋への水音・カモメ）と効果音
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
  // deep ocean bed
  const n1 = noise(), lp1 = filt('lowpass', 180, .5), g1 = gain(.35, amb);
  n1.connect(lp1).connect(g1); n1.start();
  // surf swells (stereo, independent)
  for (const pan of [-.6, .6]) {
    const n = noise(), lp = filt('lowpass', 500, .4), g = gain(.05), p = mkPan();
    p.pan.value = pan; n.connect(lp).connect(g).connect(p).connect(amb); n.start(rnd(0, 1));
    const swell = () => {
      const t = T(), up = rnd(1.6, 2.6), pk = rnd(.18, .32);
      g.gain.setTargetAtTime(pk, t, up * .45); lp.frequency.setTargetAtTime(rnd(1100, 1700), t, up * .4);
      g.gain.setTargetAtTime(.04, t + up, 1.4); lp.frequency.setTargetAtTime(420, t + up, 1.6);
      setTimeout(swell, rnd(5200, 9000));
    };
    setTimeout(swell, rnd(0, 3000));
  }
  // wind
  const nw = noise(), bp = filt('bandpass', 700, .6), gw = gain(.035, amb);
  nw.connect(bp).connect(gw); nw.start();
  const lfo = ctx.createOscillator(), lg = gain(.025); lfo.frequency.value = .07; lfo.connect(lg).connect(gw.gain); lfo.start();
  const lfo2 = ctx.createOscillator(), lg2 = gain(300); lfo2.frequency.value = .05; lfo2.connect(lg2).connect(bp.frequency); lfo2.start();
  // water lapping against the pier posts
  const lap = () => {
    const t = T(), n = noise(), f = filt('bandpass', rnd(350, 900), 1.2), g = gain(0), p = mkPan();
    p.pan.value = rnd(-.8, .8);
    n.connect(f).connect(g).connect(p).connect(amb);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(rnd(.05, .14), t + .05); g.gain.exponentialRampToValueAtTime(.001, t + rnd(.25, .6));
    f.frequency.setTargetAtTime(200, t, .2);
    n.start(t, rnd(0, 2)); n.stop(t + .8);
    setTimeout(lap, rnd(500, 2200));
  };
  setTimeout(lap, 800);
  // seagulls
  const gull = () => {
    const calls = Math.floor(rnd(2, 5)), pan = rnd(-.9, .9), vol = rnd(.015, .045);
    let t = T() + .05;
    for (let i = 0; i < calls; i++) {
      const o = ctx.createOscillator(), f = filt('bandpass', 1600, 2.5), g = gain(0), p = mkPan();
      o.type = 'sawtooth'; p.pan.value = pan;
      const vib = ctx.createOscillator(), vg = gain(70); vib.frequency.value = 28; vib.connect(vg).connect(o.frequency);
      o.connect(f).connect(g).connect(p).connect(amb);
      const d = rnd(.22, .4), f0 = rnd(1100, 1400);
      o.frequency.setValueAtTime(f0, t); o.frequency.linearRampToValueAtTime(f0 * 1.6, t + .06); o.frequency.exponentialRampToValueAtTime(f0 * .8, t + d);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .04); g.gain.linearRampToValueAtTime(0, t + d);
      o.start(t); vib.start(t); o.stop(t + d + .05); vib.stop(t + d + .05);
      t += d + rnd(.05, .18);
    }
    setTimeout(gull, rnd(6000, 16000));
  };
  setTimeout(gull, 2500);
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
export const SFX = {
  whoosh() { if (!ok()) return; const t = T(); burst(t, .55, 300, 3000, .25, 'bandpass', 1.2); },
  splash(v = 1) {
    if (!ok()) return; const t = T();
    burst(t, .7, 3500, 250, .45 * v); tone(420, t, .25, 'sine', .15 * v, sfx, 90);
  },
  plop() { if (!ok()) return; const t = T(); tone(900, t, .18, 'sine', .25, sfx, 220); burst(t, .25, 1800, 300, .2); },
  hit() {
    if (!ok()) return; const t = T();
    [523, 659, 784, 1047].forEach(f => tone(f, t, .5, 'square', .05));
    burst(t, .3, 4000, 600, .2, 'highpass');
  },
  reel(dur = 1.2) {
    if (!ok()) return; const t0 = T();
    for (let t = 0; t < dur; t += .035) tone(3200 + Math.random() * 400, t0 + t, .02, 'square', .035);
  },
  roll(dur = 1.4) {
    if (!ok()) return; const t0 = T();
    for (let t = 0, i = 0; t < dur; i++) { burst(t0 + t, .06, 1200, 400, .12 + .25 * t / dur); t += Math.max(.035, .1 - t * .05); }
  },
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
