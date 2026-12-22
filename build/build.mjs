// 1本のJSにまとめる（three r187。魚の表示は Fish Kit = game/fish-kit.js）
import * as esbuild from 'esbuild';
import { cpSync, mkdirSync, rmSync } from 'fs';
const out = '../docs';
mkdirSync(out + '/assets', { recursive: true });
await esbuild.build({
  entryPoints: ['../game/main.js'], bundle: true, minify: true, format: 'iife',
  target: ['es2017', 'safari12', 'ios12'], nodePaths: ['./node_modules'],
  outfile: out + '/game.js', legalComments: 'none',
});
cpSync('../game/index.html', out + '/index.html');
cpSync('../game/assets/scene.glb', out + '/assets/scene.glb');
cpSync('../game/assets/aqua.glb', out + '/assets/aqua.glb');   // AQUA の石・流木・水草・砂（Objects Kit, CC0）
rmSync(out + '/assets/tex', { recursive: true, force: true }); cpSync('../game/assets/tex', out + '/assets/tex', { recursive: true });   // 写真の質感（Poly Haven, CC0）
rmSync(out + '/fish', { recursive: true, force: true }); rmSync(out + '/thumbs', { recursive: true, force: true });
cpSync('../game/fish', out + '/fish', { recursive: true });
cpSync('../game/thumbs', out + '/thumbs', { recursive: true });
console.log('built');
