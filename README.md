# 無限釣り

ボタンひとつで遊べる、一人称視点の3D釣りガチャゲーム。滝と遺跡とクリスタルに囲まれた幻想的な湖が舞台です。177種類の魚（N / R / SR / UR / LR）を釣って図鑑をうめよう。図鑑が30種になると10連釣りが解放されます。

## 遊ぶ
https://in-on.github.io/mugen-tsuri/ をスマホのブラウザで開くと遊べます（iOS 14 以降）。

## 魚のモデル
魚の3Dモデルとテクスチャは [なちゃっと水族館](https://cda-social.github.io/aquarium/models-gallery.html) の素材（CC0 1.0）を使っています。

## 構成
- `docs/` … 公開用（index.html / game.js / assets/scene.glb / fish / thumbs）
- `game/` … ソース（Three.js）。`game/fishdata.js` が魚の名前とレアリティ
- `blender/build_scene.py` … 湖・崖・滝・遺跡・松・クリスタル・浮島・桟橋・小舟・釣り竿を作る Blender スクリプト
- `blender/thumbs.py` … 図鑑用の魚サムネイルを Blender で描画
- `build/fetch-fish.mjs` … 魚モデルを `game/fish/` に取得
- `build/build.mjs` … `game/` を1本のJSへまとめて `docs/` に出力

## ビルド
```
cd build
npm install
node fetch-fish.mjs
node build.mjs
```
サムネイルを作り直すときは: `blender -b -P blender/thumbs.py -- game/fish game/thumbs`
