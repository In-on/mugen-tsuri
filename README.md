# 無限釣り

ボタンひとつで遊べる、一人称視点の3D海釣りガチャゲーム。177種類の魚（N / R / SR / UR / LR）を釣って図鑑をうめよう。図鑑が30種になると10連釣りが解放されます。

## 遊ぶ
https://in-on.github.io/mugen-tsuri/ をスマホのブラウザで開くと遊べます（iOS 14 以降）。

## 魚のモデル
魚の3Dモデルとテクスチャは [なちゃっと水族館](https://cda-social.github.io/aquarium/models-gallery.html) の素材（CC0 1.0）を使っています。

## 構成
- `docs/` … 公開用（index.html / game.js / assets / fish / thumbs）
- `game/` … ソース（Three.js）。`game/fishdata.js` が魚の名前とレアリティ
- `blender/build_scene.py` … 桟橋・釣り竿・島・灯台などを作る Blender スクリプト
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
