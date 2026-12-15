# キットの魚と同じ作りで、見本の絵から魚を作る（make_fish.py から呼ばれる）
# 体（立体）・ヒレ（1枚ずつ）・胸ビレ・腹ビレ（左右1対で動く）・目（立体）・飾り（金の輪）を別々の部品にし、
# テクスチャは部品ごとに描き直す。体は横から見た色の並びをもとに背中→腹へ一周ぶん広げ、うろこ等の模様を描く。
# ヒレは付け根から広がる筋を描く。見本の絵から使うのは「形」と「色の並び」だけ。
#   fins: kind = mid（体の真ん中の板：背ビレ・尻ビレ・尾ビレ）/ pect（胸ビレ：体の横に沿い、開いて動く）/ pair（腹ビレ：左右1対）
#         poly = そのヒレを囲む線（絵の座標）。mid は前に書いたものが優先、pect・pair はほかと重なってよい
import os
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage
from make_fish import write_glb, HERE, OUT_THUMB, DBG

MODELS = {
    'suishoukujira': dict(name='スイショウクジラ', src='ref/sheet1.jpg', crop=(430, 20, 1410, 512), length=1.5, width=(.72, .42),
        style='crystal', eye=(620, 264, 9), iris=((25, 70, 190), (120, 220, 255)), rays=12,
        body=[(440, 290), (470, 258), (520, 225), (600, 197), (700, 180), (800, 185), (900, 200), (1000, 222), (1100, 248),
              (1200, 266), (1240, 274), (1250, 283), (1240, 292), (1200, 293), (1100, 298), (1000, 307), (900, 322),
              (800, 336), (700, 346), (600, 347), (500, 337), (455, 315)],
        fins=[dict(kind='mid', poly=[(640, 215), (700, 150), (800, 70), (900, 25), (1000, 15), (1075, 40), (1000, 55), (940, 90), (905, 150), (905, 215)]),
              dict(kind='mid', poly=[(1000, 240), (1050, 190), (1110, 148), (1135, 150), (1110, 200), (1095, 250)]),
              dict(kind='mid', poly=[(1110, 258), (1160, 200), (1230, 148), (1248, 158), (1215, 230), (1195, 270)]),
              dict(kind='mid', poly=[(1190, 255), (1280, 200), (1380, 125), (1420, 135), (1420, 425), (1380, 415), (1300, 355), (1190, 300)]),
              dict(kind='mid', poly=[(950, 318), (1040, 313), (1110, 343), (1180, 383), (1165, 397), (1080, 377), (990, 352)]),
              dict(kind='pect', root=(700, 258), poly=[(680, 245), (720, 245), (800, 305), (900, 390), (1000, 468), (1012, 494), (990, 498), (900, 465), (800, 405), (720, 340), (690, 300)]),
              dict(kind='pair', root=(845, 336), poly=[(800, 336), (870, 333), (950, 368), (1035, 400), (1037, 420), (960, 416), (880, 396), (820, 370)])]),
    'akebonogoi': dict(name='アケボノゴイ', src='ref/sheet1.jpg', crop=(433, 537, 1410, 916), length=.5, width=(.62, .38),
        style='scales', scale=15, eye=(497, 722, 14), iris=((150, 90, 10), (240, 190, 60)), rays=9,
        body=[(445, 750), (460, 720), (500, 680), (560, 648), (620, 633), (700, 645), (800, 672), (900, 697), (1000, 712),
              (1060, 722), (1075, 735), (1060, 750), (1000, 756), (900, 770), (800, 790), (700, 808), (600, 812), (520, 800), (470, 782)],
        fins=[dict(kind='mid', poly=[(560, 660), (600, 612), (700, 575), (800, 572), (900, 588), (975, 652), (930, 655), (860, 642), (850, 720), (700, 700), (580, 690)]),
              dict(kind='mid', poly=[(870, 725), (920, 690), (1000, 672), (1022, 688), (990, 722), (930, 740)]),
              dict(kind='mid', poly=[(1040, 760), (1040, 700), (1100, 660), (1200, 575), (1330, 545), (1425, 555), (1425, 905), (1330, 905), (1200, 865), (1100, 785)]),
              dict(kind='mid', poly=[(735, 790), (800, 792), (852, 858), (842, 882), (790, 852), (742, 822)]),
              dict(kind='mid', poly=[(880, 785), (960, 785), (1002, 830), (1012, 882), (962, 882), (902, 842)]),
              dict(kind='pect', root=(624, 754), poly=[(608, 742), (660, 742), (730, 758), (800, 778), (795, 802), (720, 812), (650, 802), (612, 772)]),
              dict(kind='pair', root=(628, 802), poly=[(595, 792), (660, 798), (722, 860), (712, 912), (668, 902), (620, 852)])]),
    'kinkanryu': dict(name='キンカンリュウ', src='ref/sheet2.jpg', crop=(578, 47, 1566, 474), length=1.0, width=(.85, .6),
        style='skin', scale=7, eye=(650, 262, 9), iris=((120, 25, 20), (230, 120, 60)), rays=8, gold=True, swim={'lambda': .75, 'amp': .85},
        body=[(590, 240), (610, 215), (650, 192), (720, 170), (800, 172), (900, 192), (1000, 215), (1100, 238), (1200, 238),
              (1270, 213), (1330, 183), (1400, 162), (1450, 170), (1490, 195), (1495, 222), (1460, 232), (1400, 242), (1330, 262),
              (1270, 292), (1200, 322), (1100, 342), (1000, 336), (900, 322), (800, 310), (700, 300), (640, 280), (605, 260)],
        fins=[dict(kind='mid', poly=[(655, 225), (685, 165), (715, 112), (765, 100), (805, 128), (825, 182), (800, 225)]),
              dict(kind='mid', poly=[(850, 205), (900, 148), (1000, 165), (1100, 182), (1195, 208), (1150, 240), (1050, 230), (950, 215)]),
              dict(kind='mid', poly=[(1380, 160), (1420, 100), (1480, 75), (1545, 105), (1568, 200), (1562, 265), (1500, 235), (1450, 222), (1400, 205)]),
              dict(kind='mid', poly=[(640, 290), (742, 300), (900, 340), (1050, 360), (1150, 360), (1100, 380), (900, 370), (700, 330)])]),
    'kasumiuo': dict(name='カスミウオ', src='ref/sheet2.jpg', crop=(604, 536, 1592, 908), length=.4, width=(.55, .34),
        style='ghost', scale=10, eye=(663, 643, 9), iris=((20, 40, 90), (90, 150, 230)), rays=10, fin_alpha=.8,
        body=[(615, 690), (640, 660), (700, 632), (780, 620), (860, 626), (950, 645), (1050, 665), (1150, 680), (1240, 690),
              (1290, 694), (1295, 700), (1285, 708), (1200, 713), (1100, 726), (1000, 741), (900, 751), (800, 756), (700, 746), (640, 720)],
        fins=[dict(kind='mid', poly=[(740, 652), (780, 600), (850, 560), (920, 545), (1000, 558), (1080, 588), (1128, 615), (1080, 612), (1000, 592), (950, 602), (935, 660), (870, 655), (800, 650)]),
              dict(kind='mid', poly=[(1240, 712), (1290, 650), (1380, 600), (1460, 578), (1590, 585), (1592, 745), (1500, 722), (1400, 705), (1300, 725)]),
              dict(kind='mid', poly=[(880, 748), (1000, 742), (1150, 736), (1300, 728), (1450, 742), (1592, 782), (1592, 860), (1450, 872), (1300, 882), (1100, 905), (950, 905), (902, 862)]),
              dict(kind='pect', root=(714, 726), poly=[(700, 718), (760, 718), (822, 800), (882, 880), (862, 892), (802, 842), (742, 792), (710, 752)]),
              dict(kind='pair', root=(812, 752), poly=[(790, 745), (860, 745), (932, 820), (1002, 892), (972, 902), (902, 862), (832, 802)])]),
}


def thin(m):
    """細線化（Zhang-Suen）"""
    m = m.astype(np.uint8).copy()
    while True:
        changed = False
        for step in (0, 1):
            P = np.pad(m, 1)
            p2, p3, p4, p5 = P[:-2, 1:-1], P[:-2, 2:], P[1:-1, 2:], P[2:, 2:]
            p6, p7, p8, p9 = P[2:, 1:-1], P[2:, :-2], P[1:-1, :-2], P[:-2, :-2]
            B = p2 + p3 + p4 + p5 + p6 + p7 + p8 + p9
            seq = [p2, p3, p4, p5, p6, p7, p8, p9, p2]
            A = sum(((seq[i] == 0) & (seq[i + 1] == 1)).astype(np.uint8) for i in range(8))
            c = ((p2 * p4 * p6 == 0) & (p4 * p6 * p8 == 0)) if step == 0 else ((p2 * p4 * p8 == 0) & (p2 * p6 * p8 == 0))
            d = (m == 1) & (B >= 2) & (B <= 6) & (A == 1) & c
            if d.any(): m[d] = 0; changed = True
        if not changed: return m.astype(bool)


def trace_paths(sk):
    """細線を線の並びにする：端から、なるべくまっすぐ進む隣の点へたどる（分かれ目は別の線になる）"""
    pts = set(zip(*np.where(sk)))
    def nb(p, r=1):
        y, x = p
        return [(y + dy, x + dx) for dy in range(-r, r + 1) for dx in range(-r, r + 1) if (dy or dx) and (y + dy, x + dx) in pts]
    deg = {p: len(nb(p)) for p in pts}
    left = set(pts); paths = []
    while left:
        ends = [p for p in left if sum(q in left for q in nb(p)) <= 1]
        p = min(ends) if ends else min(left)
        path = [p]; left.discard(p)
        while True:
            c = [q for q in nb(path[-1]) if q in left] or [q for q in nb(path[-1], 2) if q in left]
            if not c: break
            if len(path) >= 3:
                d = np.subtract(path[-1], path[-3]); d = d / (np.linalg.norm(d) + 1e-9)
                c.sort(key=lambda q: -np.dot(np.subtract(q, path[-1]) / (np.linalg.norm(np.subtract(q, path[-1])) + 1e-9), d))
            else:
                c.sort(key=lambda q: np.hypot(*np.subtract(q, path[-1])))
            q = c[0]; path.append(q); left.discard(q)
            for o in nb(path[-2]):                 # 通った所の横の点は使い終わりにする（ギザギザの枝を作らない）
                if o in left and np.hypot(*np.subtract(o, q)) <= 1.5: left.discard(o)
        paths.append(np.array(path, float))
    return paths, {p: 1 for p in pts}


def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)


def build_model(key, cfg):
    rng = np.random.default_rng(sum(map(ord, key)))
    img = Image.open(os.path.join(HERE, cfg['src'])).convert('RGB')
    X0, Y0, X1, Y1 = cfg['crop']
    ref = np.asarray(img.crop((X0, Y0, X1, Y1)), float)
    H, W = ref.shape[:2]
    def pm(pts):
        m = Image.new('L', (W, H), 0); ImageDraw.Draw(m).polygon([(x - X0, y - Y0) for x, y in pts], fill=255)
        return np.asarray(m) > 127
    yy, xx = np.mgrid[0:H, 0:W]

    # ---------- 形を読む ----------
    dist = np.sqrt(((255 - ref) ** 2).sum(2))
    solid = ndimage.binary_closing(dist > 28, iterations=3)
    holes = ndimage.binary_fill_holes(solid) & ~solid
    hl, hn = ndimage.label(holes)
    if hn: solid |= np.isin(hl, 1 + np.where(ndimage.sum(holes, hl, range(1, hn + 1)) < 2500)[0])
    lab, n = ndimage.label(solid)
    solid = lab == (np.argmax(ndimage.sum(solid, lab, range(1, n + 1))) + 1)
    r_, g_, b_ = ref[..., 0], ref[..., 1], ref[..., 2]
    gold = np.zeros_like(solid)
    if cfg.get('gold'):
        gold = (r_ > 140) & (g_ > 100) & (b_ < .62 * g_) & (r_ - b_ > 80) & solid
        gold = ndimage.binary_closing(ndimage.binary_opening(gold, iterations=1), iterations=2)
        gl, gn = ndimage.label(gold)
        gold = np.isin(gl, 1 + np.where(ndimage.sum(gold, gl, range(1, gn + 1)) > 300)[0])
    goldd = ndimage.binary_dilation(gold, iterations=3)
    bp = pm(cfg['body'])                          # 金の輪が横切っても体は切らない
    body = bp | (ndimage.binary_dilation(bp, iterations=cfg.get('grow', 6)) & solid & ~goldd)
    body = ndimage.binary_fill_holes(body)
    lab, n = ndimage.label(body)
    body = lab == (np.argmax(ndimage.sum(body, lab, range(1, n + 1))) + 1)

    sx = np.where(solid.any(0))[0]
    LEN = cfg['length']; S = LEN / (sx[-1] - sx[0])
    CX = (sx[0] + sx[-1]) / 2; CY = np.where(body)[0].mean()
    def P(px, py, z=0.0): return [float((CX - px) * S), float((CY - py) * S), float(z)]

    cols = np.where(body.any(0))[0]; bx0, bx1 = cols[0], cols[-1]
    tops = np.full(W, np.nan); bots = np.full(W, np.nan)
    for xi in cols:
        ys = np.where(body[:, xi])[0]; tops[xi], bots[xi] = ys.min(), ys.max()
    ok = ~np.isnan(tops); xs_ = np.arange(W)
    tops = ndimage.gaussian_filter1d(np.interp(xs_, xs_[ok], tops[ok]), 3)
    bots = ndimage.gaussian_filter1d(np.interp(xs_, xs_[ok], bots[ok]), 3)
    k0, k1 = cfg['width']
    def kf(px): return k0 + (k1 - k0) * np.clip((px - bx0) / (bx1 - bx0), 0, 1) ** 1.2
    def at(px):
        top = np.interp(px, xs_, tops); bot = np.interp(px, xs_, bots)
        return (top + bot) / 2, (bot - top) / 2
    def surf(px, py):
        """横から見て (px,py) の所の、体の表面までの厚み（px）"""
        zc, hz = at(px); e = np.clip((py - zc) / np.maximum(hz, 1), -1, 1)
        return hz * kf(px) * np.sqrt(1 - e * e) * (1 + .06 * e)

    # ---------- 色の下地（見本の絵の色の並び。目・金の輪・手前のヒレの下は周りの色で埋める） ----------
    def fill(known, sig):
        _, (iy, ix) = ndimage.distance_transform_edt(~known, return_indices=True)
        f = ref[iy, ix]
        fb = np.stack([ndimage.gaussian_filter(f[..., c], sig) for c in range(3)], -1)
        out = np.where(known[..., None], ref, fb)
        return np.stack([ndimage.gaussian_filter(out[..., c], 1.6) for c in range(3)], -1)
    ex, ey, er = cfg['eye']; ex -= X0; ey -= Y0
    eye_m = (xx - ex) ** 2 + (yy - ey) ** 2 < (er * 2.4) ** 2

    # ヒレ：囲んだ線の中を種にして、体の外の切り抜きの中を、隣のヒレとぶつかるまで広げる（形は絵の輪郭どおり）
    outside = solid & ~body
    seeds = np.zeros((H, W), np.int32); polys = []
    for i, f in enumerate(cfg['fins']):
        R = pm(f['poly']); polys.append(R)
        seeds[(R & outside) & (seeds == 0)] = i + 1
    lab_ = seeds.copy()
    for _ in range(400):
        g = ndimage.grey_dilation(lab_, size=3)
        grow_ = (lab_ == 0) & outside & (g > 0)
        if not grow_.any(): break
        lab_[grow_] = g[grow_]
    items = []; front = np.zeros_like(solid)
    for i, f in enumerate(cfg['fins']):
        M = lab_ == i + 1
        if f['kind'] == 'pect': M |= polys[i] & (solid | body)          # 体に重なる所は囲んだ線のとおり
        if f['kind'] == 'pair': M |= polys[i] & solid
        M = ndimage.binary_opening(M, iterations=2)
        lab, n = ndimage.label(M)
        if not n: continue
        M = ndimage.binary_fill_holes(lab == (np.argmax(ndimage.sum(M, lab, range(1, n + 1))) + 1))
        if f['kind'] != 'pect':                     # 付け根を体の中へ少し入れる
            M |= ndimage.binary_dilation(M, iterations=9) & body & ~ndimage.binary_erosion(body, iterations=8)
        else: front |= ndimage.binary_dilation(M, iterations=3)
        if f['kind'] == 'pair': front |= ndimage.binary_dilation(M & body, iterations=3)
        items.append(dict(f, M=M))

    known_b = body & ~eye_m & ~front & ~goldd & ndimage.binary_erosion(solid, iterations=3)
    Cb = fill(known_b, 7)

    # ---------- 体のテクスチャ（横から見た色を、背中→腹へ一周ぶん広げる。左右は同じ絵） ----------
    TW, TH = 2048, 1024
    tt = (np.arange(TW) + .5) / TW; aa = np.pi * (np.arange(TH) + .5) / TH
    bxs = bx0 + (bx1 - bx0) * tt
    zc, hz = at(bxs)
    PY = zc[None, :] - np.cos(aa)[:, None] * hz[None, :] * .96
    PX = np.broadcast_to(bxs[None, :], PY.shape)
    tex = np.stack([ndimage.map_coordinates(Cb[..., c], [PY, PX], order=1, mode='nearest') for c in range(3)], -1)
    Xp = np.broadcast_to((bxs - bx0)[None, :], PY.shape)
    Yp = aa[:, None] * (hz * (1 + kf(bxs)) / 2)[None, :]
    lum = np.ones(PY.shape); add = np.zeros(PY.shape + (3,))
    st = cfg['style']
    if st in ('scales', 'skin', 'ghost'):
        s = cfg['scale']; rowh = s * .78
        best = np.full(PY.shape, np.inf); dd = np.ones(PY.shape); post = np.zeros(PY.shape)
        r0 = np.floor(Yp / rowh)
        for dr in (-1, 0, 1):
            r = r0 + dr; cy = (r + .5) * rowh; off = (r % 2) * s * .5
            c0 = np.floor((Xp - off) / s)
            for dc in (-1, 0, 1):
                cx = (c0 + dc + .5) * s + off
                d = np.hypot(Xp - cx, Yp - cy) / (s * .66)
                win = (d < 1) & (cx < best)          # 頭に近いうろこが上に重なる
                best = np.where(win, cx, best); dd = np.where(win, d, dd); post = np.where(win, (Xp - cx) / (s * .66), post)
        rim = smoothstep(.72, .95, dd) * (post > -.2)
        amt = {'scales': 1, 'skin': .35, 'ghost': .55}[st]
        lum *= 1 + amt * (.10 * rim - .07 * (1 - dd) + .05 * post)
        add += (amt * 22 * rim * (post > .2))[..., None]
    if st == 'crystal':
        from scipy.spatial import cKDTree
        npt = int((bx1 - bx0) * Yp.max() / 500)
        seeds = np.stack([rng.uniform(0, bx1 - bx0, npt), rng.uniform(0, Yp.max() * 1.05, npt)], 1)
        q = np.stack([Xp.ravel(), Yp.ravel()], 1)
        dd2, ii = cKDTree(seeds).query(q, k=2)
        edge = (dd2[:, 1] - dd2[:, 0]).reshape(PY.shape)
        ang = rng.uniform(0, 2 * np.pi, npt)[ii[:, 0]]
        rel = q - seeds[ii[:, 0]]
        grad = ((rel[:, 0] * np.cos(ang) + rel[:, 1] * np.sin(ang)) / 22).reshape(PY.shape)
        lum *= 1 + .10 * np.clip(grad, -1, 1) + rng.uniform(-.07, .07, npt)[ii[:, 0]].reshape(PY.shape)
        add += np.exp(-(edge / 1.6) ** 2)[..., None] * np.array([70, 110, 120]) * .8
    if st == 'ghost':
        nz = ndimage.gaussian_filter(rng.standard_normal(PY.shape), 18); nz /= nz.std()
        add += np.stack([8 * nz, -4 * nz, -2 * nz], -1)
        spark = (rng.random(PY.shape) > .9985).astype(float)
        add += ndimage.gaussian_filter(spark, 1.3)[..., None] * 900
    if st == 'skin':
        streak = ndimage.gaussian_filter(rng.standard_normal((TH, TW // 16)), (2, .6)).astype(np.float32)
        streak = np.asarray(Image.fromarray(streak).resize((TW, TH), Image.BICUBIC))
        lum *= 1 + .05 * streak / (streak.std() + 1e-6)
    tex = np.clip(tex * lum[..., None] + add, 0, 255)

    # ---------- ヒレのテクスチャ（付け根から広がる筋を描く） ----------
    G = 8
    for f in items:
        M = f['M']
        known = M & ndimage.binary_erosion(solid, iterations=2) & ~goldd & ~eye_m
        if f['kind'] != 'pect': known &= ~body
        if known.sum() < 50: known = M & ~goldd
        _, (iy, ix) = ndimage.distance_transform_edt(~known, return_indices=True)
        Cf = ref[iy, ix]
        Cf = np.stack([ndimage.gaussian_filter(Cf[..., c], 2.2) for c in range(3)], -1)
        Cf = np.clip(Cf.mean(2, keepdims=True) + (Cf - Cf.mean(2, keepdims=True)) * 1.35, 0, 255)   # ヒレは色を少し濃く
        if 'root' in f: Rx, Ry = f['root'][0] - X0, f['root'][1] - Y0
        else:
            near = M & ndimage.binary_dilation(body, iterations=3)
            if not near.any(): near = M
            ys, xs = np.where(near); Rx, Ry = xs.mean(), ys.mean()
        ys, xs = np.where(M)
        x0, x1 = max(xs.min() - G - 4, 0), min(xs.max() + G + 5, W)
        y0, y1 = max(ys.min() - G - 4, 0), min(ys.max() + G + 5, H)
        sl = (slice(y0, y1), slice(x0, x1))
        X, Y = xx[sl], yy[sl]
        rr = np.hypot(X - Rx, Y - Ry); th = np.arctan2(Y - Ry, X - Rx)
        Ms = M[sl]
        rmax = rr[Ms].max(); rref = np.median(rr[Ms])
        ph = (th - np.median(th[Ms]) + np.pi) % (2 * np.pi) - np.pi
        ray = (.5 + .5 * np.cos(2 * np.pi * ph * rref / cfg['rays'])) ** 4
        ray *= smoothstep(.05, .25, rr / rmax)
        col = Cf[sl] * (.88 + .30 * ray * (.4 + .6 * rr / rmax))[..., None]
        col += (255 - col) * (.06 * (rr / rmax) ** 2)[..., None]
        ed = np.clip(ndimage.distance_transform_edt(Ms) / 2.2, 0, 1)
        A = ed * cfg.get('fin_alpha', .95) * (.86 + .14 * ray) * (1 - .35 * smoothstep(.7, 1, rr / rmax))
        A = np.where(rr / rmax < .12, ed, A)
        f.update(R=(Rx, Ry), rmax=rmax, box=(x0, y0, x1, y1), img=np.dstack([np.clip(col, 0, 255), A * 255]))

    # 目のテクスチャ
    ES = 128
    ey_, ex_ = np.mgrid[0:ES, 0:ES]
    d = np.hypot(ex_ - ES / 2 + .5, ey_ - ES / 2 + .5) / (ES / 2)
    ia, ib = np.array(cfg['iris'][0], float), np.array(cfg['iris'][1], float)
    ang = np.arctan2(ey_ - ES / 2, ex_ - ES / 2)
    iris = ia + (ib - ia) * smoothstep(.85, .45, d)[..., None]
    iris = iris * (1 + .12 * np.cos(ang * 23) * (d > .42))[..., None]
    eimg = np.where((d < .44)[..., None], np.array([8, 10, 16.]), iris)
    eimg = np.where((d > .86)[..., None], np.array([20, 22, 30.]), eimg)
    hl = np.exp(-((ex_ - ES * .36) ** 2 + (ey_ - ES * .34) ** 2) / (ES * .07) ** 2)
    eimg = eimg + (255 - eimg) * hl[..., None] * .95
    eye_tex = np.dstack([np.clip(eimg, 0, 255), np.full((ES, ES), 255.)])
    # 金の輪のテクスチャ（管のまわりに光の帯）
    gy_ = np.linspace(0, 1, 64)[:, None] * np.ones((1, 64))
    gb = np.array([250, 196, 55.]) * (.7 + .45 * np.clip(np.cos(2 * np.pi * gy_), 0, 1))[..., None]
    gb = gb + (255 - gb) * (np.exp(-((gy_ - .03) / .05) ** 2) * .8)[..., None]
    gold_tex = np.dstack([np.clip(gb, 0, 255), np.full((64, 64), 255.)])

    # ---------- アトラスに並べる（上：体、下：ヒレ・目・金） ----------
    AW, AH = 2048, 2048
    atlas = np.zeros((AH, AW, 4)); atlas[:TH, :TW, :3] = tex; atlas[:TH, :TW, 3] = 255
    sc = 1.0
    while True:
        place = {}; x = 4; y = TH + 4; rowh = 0; fits = True
        boxes = sorted([(int(f['img'].shape[1] * sc) + 6, int(f['img'].shape[0] * sc) + 6, i) for i, f in enumerate(items)], key=lambda b: -b[1])
        for w, h, i in boxes + [(ES + 8, ES + 8, 'eye'), (72, 72, 'gold')]:
            if x + w > AW: x = 4; y += rowh; rowh = 0
            if y + h > AH: fits = False; break
            place[i] = (x, y); x += w; rowh = max(rowh, h)
        if fits: break
        sc *= .92
    for i, f in enumerate(items):
        im = Image.fromarray(f['img'].round().astype(np.uint8), 'RGBA')
        im = im.resize((max(1, int(im.width * sc)), max(1, int(im.height * sc))), Image.LANCZOS)
        px_, py_ = place[i]; atlas[py_ + 3:py_ + 3 + im.height, px_ + 3:px_ + 3 + im.width] = np.asarray(im, float)
        f['slot'] = (px_ + 3, py_ + 3)
    epx, epy = place['eye']; atlas[epy + 4:epy + 4 + ES, epx + 4:epx + 4 + ES] = eye_tex
    gpx, gpy = place['gold']; atlas[gpy + 4:gpy + 68, gpx + 4:gpx + 68] = gold_tex
    a = atlas[..., 3] > 8                           # 透けている所の色を外へにじませる（ふちに黒い線が出ないように）
    _, (iy, ix) = ndimage.distance_transform_edt(~a, return_indices=True)
    atlas[..., :3] = atlas[iy, ix, :3]
    atlas_img = Image.fromarray(np.clip(atlas, 0, 255).round().astype(np.uint8), 'RGBA')

    # ---------- 形（メッシュ） ----------
    pos, nor, uv, fin, piv, idx = [], [], [], [], [], []
    def vert(p, nn, t, f, pv=(0, 0, 0)):
        pos.append(p); nor.append(nn); uv.append(t); fin.append(f); piv.append(pv); return len(pos) - 1

    NU, NV = 110, 44
    rows = []
    for i in range(NU + 1):
        t = i / NU; px = bx0 + (bx1 - bx0) * t
        zc_, hz_ = at(px); k = kf(px)
        if i == 0: hz_ *= .2
        ring = []
        for j in range(NV):
            a = 2 * np.pi * j / NV; c, s = np.cos(a), np.sin(a)
            v = a / np.pi if a <= np.pi else (2 * np.pi - a) / np.pi
            ring.append(vert(P(px, zc_ - c * hz_, s * hz_ * k * (1 - .06 * c) * S), [0, 0, 0], [t * TW / AW, v * TH / AH], [0, 0, 0]))
        rows.append(ring)
    for i in range(NU):
        for j in range(NV):
            a, b = rows[i][j], rows[i][(j + 1) % NV]; c, d = rows[i + 1][j], rows[i + 1][(j + 1) % NV]
            idx += [a, c, b, b, c, d]
    for ring, frontcap in ((rows[0], True), (rows[-1], False)):
        cen = vert(np.mean([pos[q] for q in ring], 0).tolist(), [0, 0, 0], np.mean([uv[q] for q in ring], 0).tolist(), [0, 0, 0])
        for j in range(NV):
            idx += [cen, ring[j], ring[(j + 1) % NV]] if frontcap else [cen, ring[(j + 1) % NV], ring[j]]
    nb_ = len(pos)
    Pp = np.array(pos); Ii = np.array(idx).reshape(-1, 3)            # 体の法線は面から求める
    fnv = np.cross(Pp[Ii[:, 1]] - Pp[Ii[:, 0]], Pp[Ii[:, 2]] - Pp[Ii[:, 0]])
    Nn = np.zeros_like(Pp)
    for k_ in range(3): np.add.at(Nn, Ii[:, k_], fnv)
    Nn /= np.linalg.norm(Nn, axis=1, keepdims=True) + 1e-12
    side_v = rows[NU // 2][NV // 4]
    if Nn[side_v][2] < 0:
        Nn = -Nn; idx = Ii[:, ::-1].ravel().tolist()
    for q in range(nb_): nor[q] = Nn[q].tolist()

    def plate(f, place3, part, sides=(1,)):
        M = ndimage.binary_dilation(f['M'], iterations=2)
        x0, y0, x1, y1 = f['box']; sx_, sy_ = f['slot']
        ys, xs = np.where(M)
        gx0, gx1, gy0, gy1 = xs.min() // G, xs.max() // G + 1, ys.min() // G, ys.max() // G + 1
        for side in sides:
            vid = {}
            def v(ix, iy):
                if (ix, iy) not in vid:
                    px = min(ix * G, W - 1); py = min(iy * G, H - 1)
                    p, nn, fw, pv = place3(px, py, side)
                    u_ = (sx_ + (np.clip(px, x0, x1 - 1) - x0) * sc) / AW
                    v_ = (sy_ + (np.clip(py, y0, y1 - 1) - y0) * sc) / AH
                    vid[(ix, iy)] = vert(p, nn, [float(u_), float(v_)], [part, fw, 0], pv)
                return vid[(ix, iy)]
            for iy in range(gy0, gy1):
                for ix in range(gx0, gx1):
                    if not M[iy * G:(iy + 1) * G, ix * G:(ix + 1) * G].any(): continue
                    a, b, c, d = v(ix, iy), v(ix + 1, iy), v(ix, iy + 1), v(ix + 1, iy + 1)
                    idx.extend([a, c, b, b, c, d] if side > 0 else [a, b, c, b, d, c])

    for f in items:
        Rx, Ry = f['R']; rmax = f['rmax']
        if f['kind'] == 'mid':
            plate(f, lambda px, py, sd: (P(px, py), [0, 0, 1], 0, (0, 0, 0)), 1)
            continue
        if f['kind'] == 'pect':                     # 胸ビレ：体の横に沿わせ、付け根を軸に開く
            m = f['M'] & body
            zf = float((surf(xx[m], yy[m]).max() if m.any() else surf(Rx, Ry)) * S + .006 * LEN); part = 4
        else:                                       # 腹ビレ：体の下に左右1枚ずつ、付け根を軸に外へ開く
            zf = float(max(surf(Rx, Ry - 6) * S * .8, .008 * LEN)); part = 5
        def place_f(px, py, sd, zf=zf, Rx=Rx, Ry=Ry, rmax=rmax):
            pv = P(Rx, Ry, sd * zf)
            fw = float(np.clip(np.hypot(px - Rx, py - Ry) / rmax, 0, 1))
            return P(px, py, sd * zf), [0, 0, sd], fw, (pv[0], -pv[2], pv[1])
        plate(f, place_f, part, (1, -1))

    # 目（立体のふくらみ）
    erm = er * 1.08 * S
    zc_, hz_ = at(ex); e = float(np.clip((ey - zc_) / hz_, -.95, .95))
    for side in (1, -1):
        zs = float(surf(ex, ey)) * S
        nn = np.array([0, -e / hz_, side * np.sqrt(1 - e * e) / (hz_ * kf(ex))]); nn /= np.linalg.norm(nn)
        t1 = np.array([1., 0, 0]); t2 = np.cross(nn, t1); t2 /= np.linalg.norm(t2)
        fmax = np.radians(55); Rs = erm / np.sin(fmax)
        C = np.array(P(ex, ey, side * zs)) - nn * erm * .12 - nn * Rs * np.cos(fmax)
        NR, NA = 6, 16; first = len(pos)
        for i in range(NR + 1):
            fi = fmax * i / NR
            for jj in range(NA if i else 1):
                psi = 2 * np.pi * jj / NA
                dirv = nn * np.cos(fi) + (t1 * np.cos(psi) + t2 * np.sin(psi)) * np.sin(fi)
                lu = np.sin(fi) / np.sin(fmax) * np.cos(psi) * .5; lv = np.sin(fi) / np.sin(fmax) * np.sin(psi) * .5
                vert((C + dirv * Rs).tolist(), dirv.tolist(), [float((epx + 4 + (.5 + lu) * ES) / AW), float((epy + 4 + (.5 - side * lv) * ES) / AH)], [6, 0, 0])
        def ri(i, jj): return first if i == 0 else first + 1 + (i - 1) * NA + jj % NA
        for i in range(NR):
            for jj in range(NA):
                tris = [[ri(0, 0), ri(1, jj), ri(1, jj + 1)]] if i == 0 else [[ri(i, jj), ri(i + 1, jj), ri(i, jj + 1)], [ri(i, jj + 1), ri(i + 1, jj), ri(i + 1, jj + 1)]]
                for tri in tris: idx += tri if side > 0 else tri[::-1]

    # 金の輪（体に巻きつく管：見えている所は体の手前、同じ所の奥側にも回す）
    nrings = 0
    if gold.any():
        paths, deg = trace_paths(thin(gold))
        gdt = ndimage.distance_transform_edt(gold)
        for pth in paths:
            if len(pth) < 6: continue
            ends = [tuple(pth[0].astype(int)), tuple(pth[-1].astype(int))]
            if len(pth) < 24: continue
            sm = np.stack([ndimage.uniform_filter1d(pth[:, c], 7, mode='nearest') for c in (0, 1)], 1)
            seg = np.r_[0, np.cumsum(np.hypot(*np.diff(sm, axis=0).T))]
            ss = np.linspace(0, seg[-1], max(int(seg[-1] / 4), 2))
            py = np.interp(ss, seg, sm[:, 0]); px = np.interp(ss, seg, sm[:, 1])
            iy_, ix_ = np.clip(py.round().astype(int), 0, H - 1), np.clip(px.round().astype(int), 0, W - 1)
            rad = np.clip(gdt[iy_, ix_] * 1.15, 4.5, 10) * S
            inb = body[iy_, ix_]
            zs_ = np.array([surf(a, b) for a, b in zip(px, py)]) * S
            for side in (1, -1):
                keep = np.ones(len(px), bool) if side > 0 else ndimage.binary_dilation(inb, iterations=2)
                if not keep.any(): continue
                zz = side * (zs_ + rad * 1.3)
                pts3 = np.array([P(a, b, z) for a, b, z in zip(px, py, zz)])
                lab_, nl = ndimage.label(keep)
                for q_ in range(1, nl + 1):
                    sel = np.where(lab_ == q_)[0]
                    if len(sel) < 3: continue
                    Q = pts3[sel]; Rr = rad[sel]
                    T = np.gradient(Q, axis=0); T /= np.linalg.norm(T, axis=1, keepdims=True) + 1e-12
                    nref = np.array([0, 0, 1.]) if abs(T[0][2]) < .9 else np.array([0, 1., 0])
                    N1 = np.cross(T[0], nref); N1 /= np.linalg.norm(N1)
                    NS = 8; first = len(pos)
                    for q in range(len(Q)):
                        N1 = N1 - T[q] * np.dot(N1, T[q]); N1 /= np.linalg.norm(N1) + 1e-12
                        B1 = np.cross(T[q], N1)
                        for jj in range(NS):
                            a2 = 2 * np.pi * jj / NS
                            dv = N1 * np.cos(a2) + B1 * np.sin(a2)
                            vert((Q[q] + dv * Rr[q]).tolist(), dv.tolist(), [float((gpx + 36) / AW), float((gpy + 6 + 58 * jj / NS) / AH)], [12, 0, 0])
                    for q in range(len(Q) - 1):
                        for jj in range(NS):
                            a, b = first + q * NS + jj, first + q * NS + (jj + 1) % NS
                            idx += [a, a + NS, b, b, a + NS, b + NS]
                    nrings += 1

    pos = np.array(pos, np.float32); nor = np.array(nor, np.float32); uv = np.array(uv, np.float32)
    fin = np.array(fin, np.float32); piv = np.array(piv, np.float32)
    idx = np.array(idx, np.uint32 if len(pos) > 65535 else np.uint16)
    swim = {'snout': LEN / 2, 'length': LEN, 'lambda': 1, 'freq': 2.4, 'amp': .72, 'env': [.015, -.07, .16], 'flat': False,
            'name': cfg['name'], 'photo': [837.5, 461.54, 31660], 'crafted': True, 'maker': 'fish_model'}   # 描き直したテクスチャなので、色の濃さを戻す補正はしない
    swim.update(cfg.get('swim', {}))
    out = write_glb(key, swim, pos, nor, uv, fin, piv, idx, atlas_img)
    render_thumb(pos, nor, uv, idx, atlas_img, os.path.join(OUT_THUMB, key + '.webp'))
    if DBG:
        os.makedirs(DBG, exist_ok=True)
        bg = Image.new('RGBA', atlas_img.size, (40, 40, 60, 255)); bg.alpha_composite(atlas_img)
        bg.convert('RGB').resize((1024, 1024)).save(os.path.join(DBG, key + '_atlas.png'))
        vis = np.zeros((H, W, 3), np.uint8); vis[body] = (110, 110, 110)
        for i, f in enumerate(items): vis[f['M']] = [(230, 80, 80), (80, 200, 80), (80, 120, 230), (220, 200, 60), (200, 80, 220), (60, 210, 210), (240, 140, 40)][i % 7]
        vis[gold] = (255, 230, 0)
        Image.fromarray(vis).save(os.path.join(DBG, key + '_parts.png'))
    print(key, 'verts', len(pos), 'tris', len(idx) // 3, 'fins', len(items), 'rings', nrings, 'scale', round(sc, 2), 'size', os.path.getsize(out))


def render_thumb(pos, nor, uv, idx, atlas_img, out, W=720, H=480):
    """図鑑の画像：作った立体を、少し斜め前から見た絵にする（頭を右）"""
    A = np.asarray(atlas_img, float) / 255; AH_, AW_ = A.shape[:2]
    ry, rx = -.38, .16
    Rym = np.array([[np.cos(ry), 0, np.sin(ry)], [0, 1, 0], [-np.sin(ry), 0, np.cos(ry)]])
    Rxm = np.array([[1, 0, 0], [0, np.cos(rx), -np.sin(rx)], [0, np.sin(rx), np.cos(rx)]])
    Rm = Rxm @ Rym
    Pp = pos @ Rm.T; Nn = nor @ Rm.T
    lo, hi = Pp.min(0), Pp.max(0)
    k = min((W - 40) / (hi[0] - lo[0]), (H - 40) / (hi[1] - lo[1]))
    sx = (Pp[:, 0] - (lo[0] + hi[0]) / 2) * k + W / 2
    sy = H / 2 - (Pp[:, 1] - (lo[1] + hi[1]) / 2) * k
    T = idx.reshape(-1, 3)
    order = np.argsort(Pp[T, 2].mean(1))
    img = np.zeros((H, W, 4))
    L = np.array([.35, .55, .76]); L /= np.linalg.norm(L)
    for t in order:
        a, b, c = T[t]
        xs = sx[[a, b, c]]; ys = sy[[a, b, c]]
        x0, x1 = int(max(np.floor(xs.min()), 0)), int(min(np.ceil(xs.max()), W - 1))
        y0, y1 = int(max(np.floor(ys.min()), 0)), int(min(np.ceil(ys.max()), H - 1))
        if x1 < x0 or y1 < y0: continue
        den = (ys[1] - ys[2]) * (xs[0] - xs[2]) + (xs[2] - xs[1]) * (ys[0] - ys[2])
        if abs(den) < 1e-9: continue
        gy, gx = np.mgrid[y0:y1 + 1, x0:x1 + 1] + .5
        w0 = ((ys[1] - ys[2]) * (gx - xs[2]) + (xs[2] - xs[1]) * (gy - ys[2])) / den
        w1 = ((ys[2] - ys[0]) * (gx - xs[2]) + (xs[0] - xs[2]) * (gy - ys[2])) / den
        w2 = 1 - w0 - w1
        m = (w0 >= -1e-6) & (w1 >= -1e-6) & (w2 >= -1e-6)
        if not m.any(): continue
        w0, w1, w2 = w0[m], w1[m], w2[m]
        u = w0 * uv[a, 0] + w1 * uv[b, 0] + w2 * uv[c, 0]
        v = w0 * uv[a, 1] + w1 * uv[b, 1] + w2 * uv[c, 1]
        tx = A[np.clip((v * AH_).astype(int), 0, AH_ - 1), np.clip((u * AW_).astype(int), 0, AW_ - 1)]
        n = w0[:, None] * Nn[a] + w1[:, None] * Nn[b] + w2[:, None] * Nn[c]
        n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-9
        n *= np.where(n[:, 2:3] < 0, -1, 1)
        dl = np.clip(n @ L, 0, 1)
        sh = .62 + .5 * dl + .25 * dl ** 24
        col = np.clip(tx[:, :3] * sh[:, None], 0, 1); al = tx[:, 3:4]
        yy_, xx_ = np.where(m); yy_ += y0; xx_ += x0
        img[yy_, xx_, :3] = col * al + img[yy_, xx_, :3] * (1 - al)
        img[yy_, xx_, 3] = al[:, 0] + img[yy_, xx_, 3] * (1 - al[:, 0])
    rgb = np.where(img[..., 3:4] > 1e-4, img[..., :3] / np.maximum(img[..., 3:4], 1e-4), 0)
    im = Image.fromarray(np.dstack([np.clip(rgb, 0, 1) * 255, img[..., 3] * 255]).round().astype(np.uint8), 'RGBA')
    im.resize((W // 2, H // 2), Image.LANCZOS).save(out, 'WEBP', quality=86, method=6)
