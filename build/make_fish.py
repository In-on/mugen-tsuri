# 見本の絵（横向きの魚）から、その形と見た目そのままの魚を作る。
# 1. 見本の絵から白い背景を抜いて魚を切り抜く（これがそのまま魚の表面の絵になる）
# 2. 体の輪郭から丸みのある立体の体を作り、ヒレは輪郭どおりの薄い板にする
#    （体の下に付くヒレは左右1枚ずつ、体の横から外へ少し開く）
# 3. Fish Kit の「手作りの魚」（crafted）の形で glb に書き出す（泳ぐ動き・ヒレのなびきはキットが付ける）
# 4. 図鑑の画像（切り抜いた絵、頭を右向き）も作る
# 実行: python make_fish.py [魚の名前…]   （省略するとぜんぶ）  確認用の絵は環境変数 FISH_DEBUG のフォルダへ
import sys, os, io, json, struct, math
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

HERE = os.path.dirname(os.path.abspath(__file__))
OUT_GLB = os.path.join(HERE, '..', 'game', 'fish', 'v2')
OUT_THUMB = os.path.join(HERE, '..', 'game', 'thumbs')
DBG = os.environ.get('FISH_DEBUG')

# key: 見本の絵・横向きの魚のまわり（絵の座標）・全長(m)・体の取り方
FISHES = {
    'cosmoguppy': dict(name='コスモグッピー', src='ref/cosmoguppy.jpg', crop=(790, 70, 2016, 902), length=.05, grow=8,
                       body=[(800, 420), (812, 395), (835, 372), (870, 352), (920, 335), (970, 328), (1000, 327), (1050, 332), (1100, 342),
                             (1150, 356), (1200, 372), (1250, 390), (1290, 402), (1330, 410), (1345, 430), (1340, 462), (1320, 482),
                             (1280, 487), (1240, 497), (1200, 510), (1150, 525), (1100, 535), (1040, 542), (990, 543), (950, 538),
                             (900, 522), (860, 500), (830, 478), (812, 455), (802, 437)]),
    'suishoukujira': dict(name='スイショウクジラ', src='ref/sheet1.jpg', crop=(430, 20, 1410, 512), length=1.5,
                          body=[(440, 290), (470, 258), (520, 225), (600, 197), (700, 180), (800, 185), (900, 200), (1000, 222), (1100, 248),
                                (1200, 266), (1240, 274), (1250, 283), (1240, 292), (1200, 293), (1100, 298), (1000, 307), (900, 322),
                                (800, 336), (700, 346), (600, 347), (500, 337), (455, 315)]),
    'akebonogoi': dict(name='アケボノゴイ', src='ref/sheet1.jpg', crop=(433, 537, 1410, 916), length=.5,
                       body=[(445, 750), (460, 720), (500, 680), (560, 648), (620, 633), (700, 645), (800, 672), (900, 697), (1000, 712),
                             (1060, 722), (1075, 735), (1060, 750), (1000, 756), (900, 770), (800, 790), (700, 808), (600, 812), (520, 800), (470, 782)]),
    'kinkanryu': dict(name='キンカンリュウ', src='ref/sheet2.jpg', crop=(578, 47, 1566, 474), length=1.0, grow=26, pairs=False,
                      body=[(590, 240), (610, 215), (650, 192), (720, 170), (800, 172), (900, 192), (1000, 215), (1100, 238), (1200, 238),
                            (1270, 213), (1330, 183), (1400, 162), (1450, 170), (1490, 195), (1495, 222), (1460, 232), (1400, 242), (1330, 262),
                            (1270, 292), (1200, 322), (1100, 342), (1000, 336), (900, 322), (800, 310), (700, 300), (640, 280), (605, 260)]),
    'kasumiuo': dict(name='カスミウオ', src='ref/sheet2.jpg', crop=(604, 536, 1579, 908), length=.4,
                     body=[(615, 690), (640, 660), (700, 632), (780, 620), (860, 626), (950, 645), (1050, 665), (1150, 680), (1240, 690),
                           (1290, 694), (1295, 700), (1285, 708), (1200, 713), (1100, 726), (1000, 741), (900, 751), (800, 756), (700, 746), (640, 720)]),
}


def build(key, cfg):
    img = Image.open(os.path.join(HERE, cfg['src'])).convert('RGB')
    X0, Y0, X1, Y1 = cfg['crop']
    crop = np.asarray(img.crop((X0, Y0, X1, Y1)), float)
    H, W = crop.shape[:2]

    # ---------- 1. 切り抜き ----------
    dist = np.sqrt(((255 - crop) ** 2).sum(2))   # 白からどれだけ離れているか
    solid = ndimage.binary_closing(dist > 28, iterations=3)
    holes = ndimage.binary_fill_holes(solid) & ~solid      # 小さな穴だけ埋める（金の輪の内側などの大きなすき間は抜いたまま）
    hl, hn = ndimage.label(holes)
    if hn: solid |= np.isin(hl, 1 + np.where(ndimage.sum(holes, hl, range(1, hn + 1)) < 2500)[0])
    lab, n = ndimage.label(solid)
    solid = lab == (np.argmax(ndimage.sum(solid, lab, range(1, n + 1))) + 1)
    # 切り抜いた形の内側は不透明、ふちだけ少しぼかす（ヒレの透け感はキットが付ける）
    solid = ndimage.binary_erosion(solid, iterations=1)
    alpha = np.clip(ndimage.gaussian_filter(solid * 1.0, 1.2) * 1.6 - .3, 0, 1)

    # 体：輪郭が決めてあればそれを、なければ細いヒレを削って太い所だけ残す
    if 'body' in cfg:
        bm = Image.new('L', (W, H), 0)
        ImageDraw.Draw(bm).polygon([(x - X0, y - Y0) for x, y in cfg['body']], fill=255)
        body = ndimage.binary_dilation(np.asarray(bm) > 127, iterations=cfg.get('grow', 16)) & solid
    else:
        r = cfg['open']
        yy, xx = np.mgrid[-r:r + 1, -r:r + 1]
        body = ndimage.binary_opening(solid, structure=(xx * xx + yy * yy) <= r * r)
        lab, n = ndimage.label(body)
        body = lab == (np.argmax(ndimage.sum(body, lab, range(1, n + 1))) + 1)
        body = ndimage.binary_dilation(body, iterations=3) & solid

    rgb = crop.copy()
    # 見えない所の色を外へにじませる（ふちに白い線が出ないように）
    m = ndimage.binary_erosion(solid, iterations=3)
    for _ in range(12):
        blur = np.stack([ndimage.uniform_filter(rgb[..., c] * m, 5) for c in range(3)], -1)
        wsum = ndimage.uniform_filter(m * 1.0, 5)[..., None]
        rgb = np.where(m[..., None], rgb, np.where(wsum > 0, blur / np.maximum(wsum, 1e-6), rgb))
        m = m | (wsum[..., 0] > 0)
    atlas_img = Image.fromarray(np.dstack([rgb, alpha * 255]).round().astype(np.uint8), 'RGBA')

    # ---------- 2. 形 ----------
    sx = np.where(solid.any(0))[0]
    px0, px1 = sx[0] + X0, sx[-1] + X0            # 口先・尾の先
    LEN = cfg['length']
    S = LEN / (px1 - px0)
    CX = (px0 + px1) / 2
    CY = np.where(body)[0].mean() + Y0
    def P(px, py, z=0.0): return [(CX - px) * S, (CY - py) * S, z]   # 頭が +X、上が +Y
    def UV(px, py): return [(px - X0) / W, (py - Y0) / H]

    pos, nor, uv, fin, idx = [], [], [], [], []
    def vert(p, nn, t, f):
        pos.append(p); nor.append(nn); uv.append(t); fin.append(f); return len(pos) - 1

    # 体の上下の輪郭（体のない列は前後からつなぐ）
    cols = np.where(body.any(0))[0]
    bx0, bx1 = cols[0], cols[-1]
    tops = np.full(W, np.nan); bots = np.full(W, np.nan)
    for xi in cols:
        ys = np.where(body[:, xi])[0]; tops[xi], bots[xi] = ys.min(), ys.max()
    xs_ = np.arange(W)
    ok = ~np.isnan(tops)
    tops = np.interp(xs_, xs_[ok], tops[ok]); bots = np.interp(xs_, xs_[ok], bots[ok])
    def flat(t): return .95 - .5 * t                # 頭は丸く、尾に向かって平たく

    NU, NV = 90, 48
    rows = []
    for i in range(NU + 1):
        t = i / NU
        x = bx0 + (bx1 - bx0) * t
        xi = int(round(x))
        top, bot = tops[xi] + Y0, bots[xi] + Y0
        zc, hz = (top + bot) / 2, (bot - top) / 2
        k = flat(t)
        if i == 0 or i == NU: hz *= .25
        ring = []
        for j in range(NV):
            a = 2 * math.pi * j / NV              # 0=背中
            s, c = math.sin(a), math.cos(a)
            py = zc - c * hz
            z = s * hz * k * S
            px = x + X0
            nn = np.array([0, c / max(hz, 1), s / max(hz * k, 1)]); nn /= np.linalg.norm(nn) + 1e-9
            ring.append(vert(P(px, py, z), [float(nn[0]), float(nn[1]), float(nn[2])], UV(px, py), [0, 0, 0]))
        rows.append(ring)
    for i in range(NU):
        for j in range(NV):
            a, b = rows[i][j], rows[i][(j + 1) % NV]
            c, d = rows[i + 1][j], rows[i + 1][(j + 1) % NV]
            idx += [a, c, b, b, c, d]
    for ring, xi, front in ((rows[0], bx0, True), (rows[-1], bx1, False)):  # 口先と尾の付け根のふた
        my = (tops[xi] + bots[xi]) / 2 + Y0
        cen = vert(P(xi + X0, my), [1 if front else -1, 0, 0], UV(xi + X0, my), [0, 0, 0])
        for j in range(NV):
            idx += [cen, ring[j], ring[(j + 1) % NV]] if front else [cen, ring[(j + 1) % NV], ring[j]]

    # ヒレ：切り抜いた形から体を除き、ひとつずつ板にする（付け根は体の中へ 10px 伸ばす）
    fins = ndimage.binary_opening(solid & ~body, iterations=7)
    fl, fn = ndimage.label(fins)
    grow = ndimage.grey_dilation(fl, size=21)
    fl = np.where((fl == 0) & body & (grow > 0) & ~ndimage.binary_erosion(body, iterations=10), grow, fl)
    G = 10                                        # 板の網目の細かさ（px）

    def plate(m, place):
        mm = ndimage.binary_dilation(m, iterations=G)
        ys, xs = np.where(mm)
        gx0, gx1, gy0, gy1 = xs.min() // G, xs.max() // G + 1, ys.min() // G, ys.max() // G + 1
        vid = {}
        def v(ix, iy):
            if (ix, iy) not in vid:
                px, py = min(ix * G, W - 1) + X0, min(iy * G, H - 1) + Y0
                p, nn = place(px, py)
                vid[(ix, iy)] = vert(p, nn, UV(px, py), [1, 0, 0])
            return vid[(ix, iy)]
        for iy in range(gy0, gy1):
            for ix in range(gx0, gx1):
                if not mm[iy * G:(iy + 1) * G, ix * G:(ix + 1) * G].any(): continue
                a, b, c, d = v(ix, iy), v(ix + 1, iy), v(ix, iy + 1), v(ix + 1, iy + 1)
                idx.extend([a, c, b, b, c, d])

    nplates = 0
    for k in range(1, fn + 1):
        m = fl == k
        if m.sum() < 1500: continue
        ys, xs = np.where(m)
        mx, my = xs.mean(), ys.mean()
        nplates += 1
        xi = int(np.clip(mx, bx0, bx1))
        below = cfg.get('pairs', True) and my > bots[xi] - 4 and bx0 + 8 < mx < bx1 - 8
        if below:
            # 体の下のヒレ：左右1枚ずつ、体の下の横から外へ少し開く
            base_y = ys.min() + Y0
            for side in (1, -1):
                ang = math.radians(28)
                def place(px, py, side=side, ang=ang, base_y=base_y):
                    xj = int(np.clip(px - X0, bx0, bx1))
                    hw = (bots[xj] - tops[xj]) / 2 * flat((xj - bx0) / max(bx1 - bx0, 1)) * .55 * S
                    r = (py - base_y) * S
                    y = (CY - base_y) * S - r * math.cos(ang)
                    z = side * (hw + r * math.sin(ang))
                    dy, dz = -math.cos(ang), math.sin(ang) * side
                    return [(CX - px) * S, y, z], [0, -dz, dy]
                plate(m, place)
        else:
            plate(m, lambda px, py: (P(px, py), [0, 0, 1]))

    pos = np.array(pos, np.float32); nor = np.array(nor, np.float32); uv = np.array(uv, np.float32)
    fin = np.array(fin, np.float32); piv = np.zeros_like(pos)
    idx = np.array(idx, np.uint32 if len(pos) > 65535 else np.uint16)

    # ---------- 3. glb ----------
    buf = io.BytesIO(); views = []; accs = []
    def add(arr, target=None, typ=None, ctype=5126, minmax=False):
        while buf.tell() % 4: buf.write(b'\0')
        off = buf.tell(); b = arr.tobytes(); buf.write(b)
        v = {'buffer': 0, 'byteOffset': off, 'byteLength': len(b)}
        if target: v['target'] = target
        views.append(v)
        if typ is None: return len(views) - 1
        a = {'bufferView': len(views) - 1, 'componentType': ctype, 'count': int(arr.shape[0]), 'type': typ}
        if minmax: a['min'] = arr.min(0).tolist(); a['max'] = arr.max(0).tolist()
        accs.append(a); return len(accs) - 1
    aF = add(fin, 34962, 'VEC3'); aP = add(piv, 34962, 'VEC3')
    aX = add(pos, 34962, 'VEC3', minmax=True); aN = add(nor, 34962, 'VEC3'); aU = add(uv, 34962, 'VEC2')
    aI = add(idx, 34963, 'SCALAR', 5125 if idx.dtype == np.uint32 else 5123)
    wb = io.BytesIO(); atlas_img.save(wb, 'WEBP', quality=90, method=6)
    vImg = add(np.frombuffer(wb.getvalue(), np.uint8))
    while buf.tell() % 4: buf.write(b'\0')
    swim = {'snout': LEN / 2, 'length': LEN, 'lambda': 1, 'freq': 2.4, 'amp': .72, 'env': [.015, -.07, .16], 'flat': False,
            'name': cfg['name'], 'photo': [837.5, 461.54, 31660], 'crafted': True, 'maker': 'make_fish'}
    j = {'asset': {'version': '2.0', 'generator': 'mugen-tsuri make_fish.py'},
         'scene': 0, 'scenes': [{'nodes': [0]}],
         'nodes': [{'mesh': 0, 'name': key, 'extras': {'swim': swim}}],
         'meshes': [{'name': key, 'primitives': [{'attributes': {'_FIN': aF, '_PIV': aP, 'POSITION': aX, 'NORMAL': aN, 'TEXCOORD_0': aU}, 'indices': aI, 'material': 0}]}],
         'materials': [{'name': key, 'alphaMode': 'BLEND', 'doubleSided': True, 'pbrMetallicRoughness': {'baseColorTexture': {'index': 0}, 'metallicFactor': 0, 'roughnessFactor': .4}}],
         'textures': [{'sampler': 0, 'extensions': {'EXT_texture_webp': {'source': 0}}}],
         'samplers': [{'magFilter': 9729, 'minFilter': 9987}],
         'images': [{'bufferView': vImg, 'mimeType': 'image/webp', 'name': key + '_atlas'}],
         'extensionsUsed': ['EXT_texture_webp'],
         'accessors': accs, 'bufferViews': views, 'buffers': [{'byteLength': buf.tell()}]}
    js = json.dumps(j, ensure_ascii=False).encode()
    js += b' ' * (-len(js) % 4)
    bb = buf.getvalue()
    out = os.path.join(OUT_GLB, key + '.glb')
    with open(out, 'wb') as f:
        f.write(struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(bb)))
        f.write(struct.pack('<II', len(js), 0x4E4F534A)); f.write(js)
        f.write(struct.pack('<II', len(bb), 0x004E4942)); f.write(bb)

    # ---------- 4. 図鑑の画像：切り抜いた絵をそのまま（ほかの魚と同じく頭を右に向け、360x240 に収める） ----------
    th = atlas_img.transpose(Image.FLIP_LEFT_RIGHT)
    th = th.crop(th.getbbox())
    k = min(340 / th.width, 224 / th.height)
    th = th.resize((round(th.width * k), round(th.height * k)), Image.LANCZOS)
    canvas = Image.new('RGBA', (360, 240), (0, 0, 0, 0))
    canvas.alpha_composite(th, ((360 - th.width) // 2, (240 - th.height) // 2))
    canvas.save(os.path.join(OUT_THUMB, key + '.webp'), 'WEBP', quality=86, method=6)

    if DBG:
        os.makedirs(DBG, exist_ok=True)
        vis = (body * 110 + (fl > 0) * 255).clip(0, 255).astype(np.uint8)
        Image.fromarray(vis).save(os.path.join(DBG, key + '_parts.png'))
        bg = Image.new('RGBA', atlas_img.size, (40, 40, 60, 255)); bg.alpha_composite(atlas_img)
        bg.convert('RGB').save(os.path.join(DBG, key + '_atlas.png'))
    print(key, 'verts', len(pos), 'tris', len(idx) // 3, 'plates', nplates, 'size', os.path.getsize(out))


for key in (sys.argv[1:] or FISHES):
    build(key, FISHES[key])
