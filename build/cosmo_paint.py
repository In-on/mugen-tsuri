# 宇宙グッピーの模様を描く。
# なちゃっと水族館（CC0）のグッピーの絵（体・ヒレ・目・口の中）から、ウロコやヒレの筋の陰影だけを借り、
# 色を宇宙のような青紫〜ピンクのグラデーション・星雲のもや・星のきらめきに塗り替える。
# 実行: python cosmo_paint.py <guppy_atlas.png> <guppy_head.png> <guppy_cover.png> <出力フォルダ>
import sys, os
import numpy as np
from PIL import Image, ImageFilter

src_atlas, src_head, src_cover, out = sys.argv[1:5]
os.makedirs(out, exist_ok=True)
rng = np.random.default_rng(7)


def smooth_noise(h, w, cell, seed):
    """なめらかな雲模様（小さい乱数を拡大してぼかす）を何段か重ねる"""
    r = np.random.default_rng(seed)
    acc = np.zeros((h, w)); amp = 1; tot = 0
    for k in range(4):
        c = max(2, int(cell / 2 ** k))
        g = r.random((h // c + 2, w // c + 2))
        im = Image.fromarray((g * 255).astype(np.uint8)).resize((w + 2 * c, h + 2 * c), Image.BICUBIC)
        acc += np.asarray(im, float)[c:c + h, c:c + w] / 255 * amp
        tot += amp; amp *= .5
    acc /= tot
    return (acc - acc.min()) / (acc.max() - acc.min() + 1e-6)


def lerp(a, b, t): return a + (b - a) * t[..., None]
def C(*v): return np.array(v, float) / 255
def sstep(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)


def stars(h, w, n, rmin, rmax, seed):
    """星：小さな光の点（ぼけた光の輪つき）と、少しだけ十字に光る星"""
    r = np.random.default_rng(seed)
    img = np.zeros((h, w))
    yy, xx = np.mgrid[0:h, 0:w]
    for _ in range(n):
        x, y = r.random() * w, r.random() * h
        rad = rmin + (rmax - rmin) * r.random() ** 3
        x0, x1 = int(max(0, x - rad * 6)), int(min(w, x + rad * 6 + 1))
        y0, y1 = int(max(0, y - rad * 6)), int(min(h, y + rad * 6 + 1))
        if x0 >= x1 or y0 >= y1: continue
        dx = xx[y0:y1, x0:x1] - x; dy = yy[y0:y1, x0:x1] - y
        d2 = dx * dx + dy * dy
        v = np.exp(-d2 / (rad * rad * .5)) + .35 * np.exp(-d2 / (rad * rad * 4))
        if rad > rmax * .8:  # 大きい星は十字に光らせる
            v += .6 * np.exp(-(dx * dx) / (rad * .2) ** 2 - (dy * dy) / (rad * 2.5) ** 2)
            v += .6 * np.exp(-(dy * dy) / (rad * .2) ** 2 - (dx * dx) / (rad * 2.5) ** 2)
        img[y0:y1, x0:x1] = np.maximum(img[y0:y1, x0:x1], v)
    return np.clip(img, 0, 1.4)


def detail_of(rgb, blur):
    """元の絵の明るさの細かい変化（ウロコ・ヒレの筋）だけを取り出す"""
    L = (rgb * [.3, .59, .11]).sum(2)
    Li = Image.fromarray((L * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(blur))
    Lb = np.asarray(Li, float) / 255
    return L, np.clip(L - Lb, -.12, .12)


# 宇宙の色
DEEP = C(28, 24, 120)     # 深い藍
BLUE = C(60, 70, 225)     # 青
VIO = C(125, 90, 235)     # 青紫
LAV = C(190, 160, 245)    # ラベンダー
PINK = C(240, 160, 225)   # ピンク
CYAN = C(110, 210, 255)   # 水色
PEARL = C(232, 228, 244)  # 真珠色（おなか）


def cosmic(h, w, base, seed, nebula=1.0, star_n=0, star_r=(1, 3), sparkle=1.0):
    n1 = smooth_noise(h, w, 90, seed)
    n2 = smooth_noise(h, w, 60, seed + 1)
    n3 = smooth_noise(h, w, 40, seed + 2)
    col = base.copy()
    col = lerp(col, PINK, sstep(.55, .85, n1) * .55 * nebula)
    col = lerp(col, CYAN, sstep(.6, .9, n2) * .45 * nebula)
    col = lerp(col, DEEP, sstep(.62, .92, n3) * .35 * nebula)
    s = stars(h, w, star_n, *star_r, seed + 3) * sparkle if star_n else 0
    return col, s


# ---------- 体・ヒレ・目の絵 ----------
A = np.asarray(Image.open(src_atlas).convert('RGBA'), float) / 255
H, W = A.shape[:2]
rgb, alpha = A[..., :3], A[..., 3]
L, D = detail_of(rgb, 3)
L = np.asarray(Image.fromarray((L * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(8)), float) / 255 * .5 + .25  # 元の模様の大きな濃淡は消す
out_rgb = rgb.copy()
yy, xx = np.mgrid[0:H, 0:W].astype(float)

# 体（上の段）：背中は深い青紫、横は青紫〜ラベンダー、おなかは真珠色。頭は淡い
BODY_H = 576
by = 1 - yy / 560  # 絵の上がおなか側、下が背中側（0=背中, 1=おなか）
base = lerp(lerp(lerp(DEEP, BLUE, sstep(.0, .3, by)), VIO, sstep(.3, .55, by)), PEARL, sstep(.55, .85, by))
headk = sstep(330, 120, xx)  # 頭の方ほど淡く
base = lerp(base, lerp(LAV, PEARL, sstep(.3, .7, by)), headk * .75)
col, st = cosmic(H, W, base, 11, nebula=1.0, star_n=1600, star_r=(.8, 4.5))
neb = 1 - sstep(.5, .85, by)  # 星雲と星は背中〜横だけに
col = lerp(base, col, neb * (1 - headk * .6))
shade = .78 + .45 * L + D * 1.6
body = np.clip(col * shade[..., None] + (st * neb * (1 - headk * .5))[..., None] * C(255, 245, 255), 0, 1)
m = yy < BODY_H
out_rgb[m] = body[m]

# ヒレ：付け根は青、先へ行くほど青紫→ピンク・ラベンダー。筋の陰影を強めに残す
def fin(x0, x1, y0, y1, d, seed, stars_n):
    sl = (slice(y0, y1), slice(x0, x1))
    h, w = y1 - y0, x1 - x0
    dd = np.clip(d, 0, 1)
    base = lerp(lerp(DEEP, BLUE, sstep(.0, .3, dd)), VIO, sstep(.3, .65, dd))
    base = lerp(base, lerp(LAV, PINK, sstep(.75, 1., dd)), sstep(.6, .95, dd))
    c, s = cosmic(h, w, base, seed, nebula=.9, star_n=stars_n, star_r=(.8, 5))
    sh = .62 + .45 * L[sl] + D[sl] * 2.2
    v = np.clip(c * sh[..., None] + s[..., None] * C(255, 248, 255), 0, 1)
    out_rgb[sl] = v

fy, fx = yy, xx
fin(33, 542, 594, 1245, np.hypot(fx[594:1245, 33:542] - 40, (fy[594:1245, 33:542] - 915) * .85) / 500, 21, 650)   # 尾びれ
fin(578, 961, 593, 789, (789 - fy[593:789, 578:961]) / 190 * .8 + (fx[593:789, 578:961] - 578) / 383 * .3, 22, 300)  # 背びれ
fin(998, 1166, 593, 754, np.hypot(fx[593:754, 998:1166] - 1000, fy[593:754, 998:1166] - 600) / 210, 23, 40)  # 胸びれ
fin(1203, 1292, 592, 715, (fy[592:715, 1203:1292] - 592) / 123, 24, 25)  # しりびれ
fin(1448, 1655, 592, 660, (fx[592:660, 1448:1655] - 1448) / 207, 25, 30)  # 腹びれ

# 目：大きな黒い瞳に青い縁、上に光の点
ex0, ex1, ey0, ey1 = 1328, 1415, 592, 679
cx, cy = (ex0 + ex1) / 2, (ey0 + ey1) / 2
R = (ex1 - ex0) / 2
sl = (slice(ey0, ey1), slice(ex0, ex1))
r = np.hypot(xx[sl] - cx, yy[sl] - cy) / R
eye = lerp(C(8, 8, 22), C(30, 45, 120), sstep(.55, .82, r))
eye = lerp(eye, C(70, 90, 190), sstep(.82, .9, r))
eye = lerp(eye, out_rgb[sl] * .5 + C(90, 80, 160) * .5, sstep(.9, 1., r))
hl = np.exp(-(((xx[sl] - (cx - R * .28)) ** 2 + (yy[sl] - (cy - R * .3)) ** 2) / (R * .13) ** 2))
hl2 = np.exp(-(((xx[sl] - (cx + R * .22)) ** 2 + (yy[sl] - (cy + R * .25)) ** 2) / (R * .06) ** 2))
eye = np.clip(eye + (hl * .95 + hl2 * .6)[..., None], 0, 1)
out_rgb[sl] = eye

Image.fromarray((np.dstack([out_rgb, alpha]) * 255).round().astype(np.uint8), 'RGBA').save(os.path.join(out, 'atlas.png'))


# ---------- 口を開けた時の頭・エラ蓋の絵：赤いエラの中はそのまま、外側を淡い青紫の宇宙柄に ----------
def head_img(path, name, seed, eye=None):
    im = np.asarray(Image.open(path).convert('RGBA'), float) / 255
    h, w = im.shape[:2]
    rgb, a = im[..., :3], im[..., 3]
    L, D = detail_of(rgb, 4)
    mx, mn = rgb.max(2), rgb.min(2)
    red = sstep(.25, .45, (rgb[..., 0] - np.maximum(rgb[..., 1], rgb[..., 2]))) * sstep(.15, .35, mx - mn)
    y = np.mgrid[0:h, 0:w][0] / h
    base = lerp(lerp(VIO, LAV, sstep(.1, .45, y)), PEARL, sstep(.45, .8, y))
    c, s = cosmic(h, w, base, seed, nebula=.6, star_n=60, star_r=(.8, 3))
    v = np.clip(c * (.8 + .4 * L + D * 1.4)[..., None] + (s * (1 - sstep(.4, .8, y)))[..., None], 0, 1)
    v = lerp(v, rgb, red)
    if eye:  # 目：大きな黒い瞳に青い縁と光の点（体の絵の目と同じ見た目）
        cx, cy, R = eye
        yy, xx = np.mgrid[0:h, 0:w].astype(float)
        r = np.hypot(xx - cx, yy - cy) / R
        e = lerp(C(8, 8, 22), C(30, 45, 120), sstep(.55, .82, r))
        e = lerp(e, C(70, 90, 190), sstep(.82, .9, r))
        hl = np.exp(-(((xx - (cx - R * .28)) ** 2 + (yy - (cy - R * .3)) ** 2) / (R * .13) ** 2))
        hl2 = np.exp(-(((xx - (cx + R * .22)) ** 2 + (yy - (cy + R * .25)) ** 2) / (R * .06) ** 2))
        e = np.clip(e + (hl * .95 + hl2 * .6)[..., None], 0, 1)
        v = lerp(v, e, 1 - sstep(.92, 1.02, r))
    Image.fromarray((np.dstack([v, a]) * 255).round().astype(np.uint8), 'RGBA').save(os.path.join(out, name))

head_img(src_head, 'head.png', 31, (152, 117, 47))
head_img(src_cover, 'cover.png', 32)
print('painted')
