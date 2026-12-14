// 古いiOS Safariでも動く1本のJSにまとめる（three r162 は WebGL1 にも自動で切り替わる）
import * as esbuild from 'esbuild';
import { cpSync, mkdirSync } from 'fs';
const out = '../docs';
mkdirSync(out + '/assets', { recursive: true });
await esbuild.build({
  entryPoints: ['../game/main.js'], bundle: true, minify: true, format: 'iife',
  target: ['es2017', 'safari12', 'ios12'], nodePaths: ['./node_modules'],
  outfile: out + '/game.js', legalComments: 'none',
});
cpSync('../game/index.html', out + '/index.html');
cpSync('../game/assets/scene.json', out + '/assets/scene.json');
cpSync('../game/fish', out + '/fish', { recursive: true });
cpSync('../game/thumbs', out + '/thumbs', { recursive: true });
console.log('built');
