# 潮騒フィッシング

ボタンひとつで遊べる、一人称視点の3D海釣りガチャゲーム。100種類の魚（N / R / SR / UR / LR）を釣って図鑑をうめよう。図鑑が30種になると10連釣りが解放されます。

## 遊ぶ
GitHub Pages で `docs/` フォルダを公開すると、スマホのブラウザでそのまま遊べます（古いiPhone／iOSにも対応）。

## 構成
- `docs/` … 公開用（index.html / game.js / assets/scene.json）
- `game/` … ソース（Three.js）
- `blender/build_scene.py` … 桟橋・釣り竿・島・灯台などを作る Blender スクリプト
- `build/build.mjs` … `game/` を古いブラウザ向けに1本のJSへまとめて `docs/` に出力

## ビルド
```
cd build
npm install
node build.mjs
```
