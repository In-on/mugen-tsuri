// 水の音を WAV に書き出して確かめる（render/water/）
import { writeFileSync } from 'fs';
import { waterSound } from '../game/water.js';
const sr = 44100;
const wav = x => { const b = Buffer.alloc(44 + x.length * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + x.length * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(x.length * 2, 40); x.forEach((v, i) => b.writeInt16LE(Math.max(-1, Math.min(1, v)) * 32767 | 0, 44 + i * 2)); return b; };
for (const [n, s] of [['1_bobber_land', .35], ['2_bobber_pull', .2], ['3_fish_splash', 1], ['4_big_splash', 1.8]]) {
  const t0 = performance.now(); const x = waterSound(sr, s, 3);
  writeFileSync(`../render/water/${n}.wav`, wav(x)); console.log(n, (x.length / sr).toFixed(2) + 's', (performance.now() - t0).toFixed(0) + 'ms');
}
