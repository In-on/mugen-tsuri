# 無限釣り

ボタンひとつで遊べる、一人称視点の3D釣りガチャゲーム。深い森に囲まれた透き通った秘境の湖が舞台です。桟橋・岩場・草地・大樹の下の4か所を歩いて移動して釣れます。181種類の魚（N / R / SR / UR）を釣って図鑑をうめよう。いちばん上の UR は錦鯉（黄金）・ジンベエザメ・レッドビーシュリンプ・アオリイカ・アジアアロワナ（紅龍）・ゲーミングチンアナゴ・タツノオトシゴの7種です（レア度は `game/fish.js` の `RANK_NOW`）。釣れる確率は N 54.5%・R 32%・SR 12.5%・UR 1%。前に作った6種はお休みにしています（`game/fish.js` の `HIDDEN`）。釣れた魚の頭の上には王冠が浮かびます（`game/crown.js`。いまは試しに必ず付く。確率は `game/fish.js` の `CROWN_RATE`）。図鑑が30種になると10連釣りが解放されます。

## 遊ぶ
https://in-on.github.io/mugen-tsuri/ をスマホのブラウザで開くと遊べます（iOS 14 以降）。

## 魚のモデル
魚の3Dモデルとテクスチャは [なちゃっと水族館](https://cda-social.github.io/aquarium/models-gallery.html) の素材（CC0 1.0）を使っています。手作りの魚は、オリジナルの見本の絵（`build/ref/`）から作った手作りの魚です。コスモグッピーは絵から切り抜いた形と絵で（`build/make_fish.py`）、アケボノゴイ・ニジハネクマノミ・サクラエラウオ・シャボンウオ・アオビアンコウはキットの魚と同じく、立体の体・1枚ずつのヒレ・立体の目を部品にして、テクスチャを描き直して作っています（`build/fish_model.py`）。シーラカンスは写真のような絵（`build/ref/coelacanth.jpg`）から同じ部品の作りで作り、表面はキットの魚と同じく絵をそのまま使っています。口は下あごが開いて中が空洞に見え、エラぶたは呼吸に合わせて開きます。ジンベエザメ（`build/ref/jinbei.jpg`）も同じ作りで、絵の開いた口は周りの肌で埋めて閉じ気味にし、呼吸で少し開きます。サクラエラウオの羽のエラ、シャボンウオの泡、アオビアンコウの光るちょうちんも立体の部品です。泳ぐ動きと、コスモグッピーの宇宙の模様が流れる表示は Fish Kit で付けています。

## 構成
- `docs/` … 公開用（index.html / game.js / assets/scene.glb / fish / thumbs）
- `game/` … ソース（Three.js）。`game/fishdata.js` が魚の名前（いまのレア度は `game/fish.js` の `RANK_NOW`）
- `blender/build_forest.py` … 森の湖（地形・湖底・滝・広葉樹・茂み・シダ・草花・岩・桟橋・釣りスポット・釣り竿）を作る Blender スクリプト（いま使っている釣り場）
- `blender/build_scene.py` … 以前の幻想的な湖の釣り場（今は使っていない）
- `blender/aqua_objects.py` … AQUA の水槽に入れる石・流木・水草・砂（なちゃっと水族館 [Objects Kit](https://cda-social.github.io/aquarium/models-gallery.html)、CC0）を軽くして `game/assets/aqua.glb` にまとめる
- `blender/thumbs.py` … 図鑑用の魚サムネイルを Blender で描画
- `build/fetch-fish.mjs` … 魚モデルを `game/fish/v2/` に取得
- `game/assets/tex/`・`blender/assets/` … [Poly Haven](https://polyhaven.com) の写真の質感（CC0）。地面・草・苔岩・木の皮・桟橋の板の写真、葉（island_tree_02 の葉を切り抜いて並べた葉のかたまり）、岩の形（rock_moss_set_01 を軽くしたもの）
- `game/fish-kit.js` … なちゃっと水族館の Fish Kit（CC0）。魚のヒレ・尾の整形、半透明のヒレ、泳ぐ動きを担当
- `game/squid-kit.js`・`game/shrimp-kit.js`・`game/fish/other/` … なちゃっと水族館の Squid & Shrimp Kit（CC0）。アオリイカ・コウイカ・テナガエビ・レッドビーシュリンプの形と動き
- `build/build.mjs` … `game/` を1本のJSへまとめて `docs/` に出力

## ビルド
```
cd build
npm install
node fetch-fish.mjs
node build.mjs
```
サムネイルを作り直すときは: `blender -b -P blender/thumbs.py -- game/fish game/thumbs`
