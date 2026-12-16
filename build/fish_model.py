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
    'kasumiuo': dict(name='カスミウオ', src='ref/sheet2.jpg', crop=(604, 536, 1592, 908), length=.4, width=(.55, .34),
        style='ghost', scale=10, eye=(663, 643, 9), iris=((20, 40, 90), (90, 150, 230)), rays=10, fin_alpha=.8,
        body=[(615, 690), (640, 660), (700, 632), (780, 620), (860, 626), (950, 645), (1050, 665), (1150, 680), (1240, 690),
              (1290, 694), (1295, 700), (1285, 708), (1200, 713), (1100, 726), (1000, 741), (900, 751), (800, 756), (700, 746), (640, 720)],
        fins=[dict(kind='mid', poly=[(740, 652), (780, 600), (850, 560), (920, 545), (1000, 558), (1080, 588), (1128, 615), (1080, 612), (1000, 592), (950, 602), (935, 660), (870, 655), (800, 650)]),
              dict(kind='mid', poly=[(1240, 712), (1290, 650), (1380, 600), (1460, 578), (1590, 585), (1592, 745), (1500, 722), (1400, 705), (1300, 725)]),
              dict(kind='mid', poly=[(880, 748), (1000, 742), (1150, 736), (1300, 728), (1450, 742), (1592, 782), (1592, 860), (1450, 872), (1300, 882), (1100, 905), (950, 905), (902, 862)]),
              dict(kind='pect', root=(714, 726), poly=[(700, 718), (760, 718), (822, 800), (882, 880), (862, 892), (802, 842), (742, 792), (710, 752)]),
              dict(kind='pair', root=(812, 752), poly=[(790, 745), (860, 745), (932, 820), (1002, 892), (972, 902), (902, 862), (832, 802)])]),
    # ---- 見本の絵 sheet3・sheet4 から（形と表面の質感に力を入れたもの） ----
    'nijihanekumanomi': dict(name='ニジハネクマノミ', src='ref/sheet3.jpg', crop=(860, 95, 1990, 780), length=.35, width=(.85, .45),
        front_grow=9, snout_blur=40, style='pearl', scale=9, eye=(951, 424, 31), eye_clear=1.6, pupil=.66, iris=((70, 30, 10), (170, 95, 35)), rays=10, fin_alpha=.92,
        body=[(868, 425), (885, 375), (920, 330), (980, 292), (1060, 258), (1150, 236), (1250, 236), (1340, 256), (1420, 290), (1480, 322),
              (1530, 342), (1560, 350), (1566, 410), (1560, 470), (1520, 482), (1460, 505), (1400, 545), (1320, 588), (1220, 604),
              (1120, 595), (1020, 565), (950, 530), (900, 490)],
        fins=[dict(kind='mid', poly=[(1170, 225), (1200, 160), (1280, 118), (1380, 110), (1470, 130), (1540, 170), (1580, 230), (1580, 280), (1540, 300), (1470, 300), (1440, 292)]),
              dict(kind='mid', poly=[(1555, 350), (1620, 335), (1700, 300), (1780, 240), (1860, 195), (1950, 180), (1975, 215), (1930, 320), (1910, 420),
                                     (1925, 520), (1915, 620), (1840, 645), (1760, 590), (1690, 510), (1620, 475), (1560, 470)]),
              dict(kind='mid', poly=[(1390, 555), (1440, 505), (1510, 490), (1570, 505), (1595, 570), (1585, 640), (1545, 680), (1480, 665), (1420, 615)]),
              dict(kind='pect', root=(1090, 478), poly=[(1075, 470), (1130, 440), (1210, 430), (1280, 445), (1325, 480), (1335, 540), (1310, 595), (1255, 605), (1180, 590), (1110, 545)]),
              dict(kind='pair', root=(1195, 580), poly=[(1185, 575), (1240, 585), (1300, 640), (1350, 700), (1348, 760), (1300, 765), (1245, 720), (1205, 660)]),
              dict(kind='pair', root=(1150, 600), poly=[(1120, 598), (1170, 602), (1192, 660), (1198, 725), (1172, 745), (1138, 700), (1120, 640)])]),
    'sakuraerauo': dict(name='サクラエラウオ', src='ref/sheet3.jpg', crop=(860, 830, 1995, 1500), length=.4, width=(.92, .5),
        snout_blur=40, style='pearl', scale=10, eye=(975, 1215, 27), pupil=.72, iris=((30, 15, 35), (130, 70, 110)), rays=8, fin_alpha=.84,
        body=[(868, 1262), (880, 1215), (915, 1165), (970, 1128), (1050, 1108), (1150, 1100), (1250, 1105), (1350, 1125), (1450, 1158),
              (1550, 1188), (1650, 1205), (1720, 1212), (1732, 1230), (1720, 1250), (1650, 1256), (1550, 1268), (1450, 1290), (1350, 1306),
              (1250, 1325), (1150, 1340), (1050, 1350), (960, 1345), (900, 1322), (872, 1290)],
        erase=[[(866, 1090), (905, 1078), (932, 1130), (908, 1165), (872, 1150)],                   # 絵のエラ（立体のエラを別に作る）
               [(878, 935), (940, 945), (1002, 995), (1018, 1080), (1002, 1135), (958, 1125), (908, 1062)],
               [(1036, 1085), (1100, 998), (1205, 955), (1222, 990), (1165, 1068), (1205, 1108), (1215, 1172), (1160, 1195), (1078, 1180), (1036, 1142)]],
        gills=dict(at=(1092, 1150), col=((248, 118, 148), (255, 214, 224), (214, 178, 240)),
                   fronds=[(72, 150, 34, .5, -26), (28, 142, 32, .55, 0), (-18, 120, 28, .6, 24)]),
        fins=[dict(kind='mid', poly=[(1705, 1215), (1720, 1130), (1705, 1000), (1750, 900), (1850, 850), (1940, 860), (1960, 900), (1905, 940), (1960, 1000),
                                     (1955, 1150), (1985, 1200), (1980, 1250), (1935, 1350), (1935, 1400), (1860, 1460), (1800, 1430), (1720, 1340), (1705, 1262)]),
              dict(kind='mid', poly=[(1445, 1170), (1480, 1140), (1530, 1128), (1565, 1135), (1565, 1165), (1500, 1180)]),
              dict(kind='mid', poly=[(1460, 1292), (1550, 1272), (1650, 1258), (1715, 1262), (1738, 1330), (1720, 1355), (1650, 1342), (1550, 1322)]),
              dict(kind='pect', root=(1120, 1305), poly=[(1105, 1300), (1200, 1292), (1300, 1322), (1380, 1372), (1412, 1422), (1385, 1462), (1322, 1478), (1250, 1462), (1172, 1422), (1122, 1372)])]),
    'shabonuo': dict(name='シャボンウオ', src='ref/sheet4.jpg', crop=(405, 40, 1005, 430), length=.3, width=(1.0, .55),
        snout_blur=60, style='opal', scale=9, eye=(480, 274, 17), eye_clear=1.7, pupil=.74, iris=((10, 20, 60), (80, 140, 235)), rays=7, fin_alpha=.7, glow=.55,
        body=[(418, 275), (428, 242), (448, 218), (470, 200), (520, 182), (560, 176), (600, 180), (650, 195), (700, 215), (750, 243),
              (800, 266), (845, 278), (848, 300), (800, 302), (750, 315), (700, 330), (650, 350), (600, 362), (550, 366), (500, 356), (450, 332), (425, 302)],
        erase=[(775, 190, 34), (578, 393, 44), (752, 374, 47), (468, 184, 17)],
        bubbles=[dict(x=775, y=192, r=28, z=38), dict(x=578, y=390, r=35, z=46), dict(x=752, y=372, r=37, z=40), dict(x=470, y=190, r=13, z=0)],
        fins=[dict(kind='mid', poly=[(575, 182), (600, 125), (640, 85), (680, 78), (720, 96), (760, 110), (808, 102), (798, 122), (760, 150), (720, 180), (700, 212), (650, 196)]),
              dict(kind='mid', poly=[(838, 282), (862, 222), (900, 172), (950, 160), (990, 196), (1000, 260), (988, 320), (962, 360), (952, 400), (900, 410), (862, 380), (842, 320)]),
              dict(kind='pect', root=(592, 286), poly=[(588, 272), (615, 262), (640, 274), (642, 310), (626, 332), (600, 326), (590, 300)])]),
    'aobianko': dict(name='アオビアンコウ', src='ref/sheet4.jpg', crop=(1440, 30, 2030, 436), length=.6, width=(.95, .42),
        front_grow=6, snout_blur=10, style='deep', scale=11, eye=(1528, 261, 18), eye_clear=1.7, pupil=.5, iris=((70, 35, 15), (175, 115, 60)), rays=9, glow=.9,
        body=[(1455, 290), (1460, 255), (1480, 225), (1510, 200), (1560, 180), (1620, 175), (1680, 180), (1740, 200), (1790, 228), (1830, 248),
              (1862, 262), (1866, 285), (1862, 302), (1820, 315), (1760, 335), (1700, 355), (1640, 365), (1580, 365), (1530, 355), (1480, 330), (1460, 310)],
        erase=[[(1440, 95), (1505, 40), (1560, 32), (1612, 60), (1615, 168), (1585, 170), (1580, 80), (1550, 62), (1515, 70), (1508, 178), (1440, 182)]],
        lure=dict(path=[(1596, 182), (1598, 150), (1597, 112), (1590, 82), (1575, 60), (1550, 47), (1525, 49), (1505, 61), (1492, 81), (1484, 104), (1478, 124)],
                  r=(6.5, 3.5), ball=(1476, 146, 22), stalk=((28, 32, 80), (70, 120, 230)), light=(175, 238, 255)),
        fins=[dict(kind='mid', poly=[(1620, 172), (1700, 112), (1765, 78), (1762, 118), (1805, 158), (1795, 192), (1825, 236), (1700, 196)]),
              dict(kind='mid', poly=[(1862, 268), (1900, 240), (1950, 212), (2002, 202), (1990, 240), (1985, 300), (1995, 358), (1980, 368), (1920, 352), (1870, 310)]),
              dict(kind='mid', poly=[(1722, 342), (1762, 322), (1802, 312), (1810, 332), (1792, 360), (1762, 375), (1722, 360)]),
              dict(kind='pect', root=(1652, 272), poly=[(1642, 262), (1682, 266), (1722, 300), (1762, 350), (1782, 410), (1742, 415), (1702, 390), (1672, 350), (1646, 300)]),
              dict(kind='pair', root=(1592, 362), poly=[(1576, 358), (1622, 364), (1652, 400), (1652, 426), (1622, 410), (1590, 395)])]),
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
    era = np.zeros_like(solid)                    # 絵の中で使わない所（立体で別に作る飾り：エラ・泡・ちょうちん）
    for e in cfg.get('erase', []):
        if len(e) == 3 and not isinstance(e[0], (tuple, list)): era |= (xx - (e[0] - X0)) ** 2 + (yy - (e[1] - Y0)) ** 2 < e[2] ** 2
        else: era |= pm(e)
    goldd |= era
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
    eye_m = (xx - ex) ** 2 + (yy - ey) ** 2 < (er * cfg.get('eye_clear', 2.4)) ** 2

    # ヒレ：囲んだ線の中を種にして、体の外の切り抜きの中を、隣のヒレとぶつかるまで広げる（形は絵の輪郭どおり）
    outside = solid & ~body & ~era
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
        else: front |= ndimage.binary_dilation(M, iterations=cfg.get('front_grow', 3))
        if f['kind'] == 'pair': front |= ndimage.binary_dilation(M & body, iterations=cfg.get('front_grow', 3))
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
    L0 = tex.mean(2) / 255
    def noise(sig, shape=PY.shape):
        n = ndimage.gaussian_filter(rng.standard_normal(shape), sig, mode='wrap'); return n / (n.std() + 1e-9)
    def irid(ph):                                 # 薄い膜の虹色（水色・桃色・薄紫をめぐる）
        return np.stack([.5 + .5 * np.cos(2 * np.pi * (ph + o)) for o in (0, .33, .67)], -1)
    if st in ('pearl', 'opal', 'deep'):           # ごく細かいうろこ（つやの下にうっすら）
        s = cfg['scale']; rowh = s * .78
        best = np.full(PY.shape, np.inf); dd = np.ones(PY.shape); post = np.zeros(PY.shape)
        r0 = np.floor(Yp / rowh)
        for dr in (-1, 0, 1):
            r = r0 + dr; cy = (r + .5) * rowh; off = (r % 2) * s * .5
            c0 = np.floor((Xp - off) / s)
            for dc in (-1, 0, 1):
                cx = (c0 + dc + .5) * s + off
                d = np.hypot(Xp - cx, Yp - cy) / (s * .66)
                win = (d < 1) & (cx < best)
                best = np.where(win, cx, best); dd = np.where(win, d, dd); post = np.where(win, (Xp - cx) / (s * .66), post)
        rim = smoothstep(.72, .95, dd) * (post > -.2)
        amt = {'pearl': .22, 'opal': .05, 'deep': .7}[st]
        lum *= 1 + amt * (.10 * rim - .07 * (1 - dd) + .05 * post)
        add += (amt * 14 * rim * (post > .2))[..., None]
    if st == 'pearl':                             # 真珠のつや：背中の側に光の帯、明るい所ほど虹色にうつろう
        band = np.exp(-((aa[:, None] / np.pi - .30) / .09) ** 2) + .5 * np.exp(-((aa[:, None] / np.pi - .62) / .07) ** 2)
        lum *= 1 + .09 * band - .05 * smoothstep(.75, 1, aa[:, None] / np.pi)
        ph = Xp / 260 + Yp / 170 + .35 * noise(40)
        k = smoothstep(.55, .95, L0)[..., None]
        tex = tex + (irid(ph) * np.array([70, 60, 90]) - 28) * k * .25
        add += (band * smoothstep(.4, .9, L0) * 26)[..., None]
    if st == 'opal':                              # オパール：大きくうつろう虹色・中で光る粒・ちらちら光る細かい点
        ph = Xp / 420 + .45 * noise(90)
        col = irid(ph) * np.array([110, 110, 80]) + np.array([120, 150, 215])
        tex = tex * .8 + col * .2
        lum *= 1 + .08 * noise(45) * smoothstep(.1, .5, aa[:, None] / np.pi)
        for n_, sig, k_ in ((22, 10, 1500), (70, 4, 800), (420, 1.0, 380)):
            sp = np.zeros(PY.shape); iy = rng.integers(0, TH, n_); ix = rng.integers(0, TW, n_); sp[iy, ix] = 1
            blob = ndimage.gaussian_filter(sp, sig, mode='wrap') * k_ * sig ** 2 / 8
            tint = irid(ndimage.gaussian_filter(rng.random(PY.shape), 25) * 6)
            add += blob[..., None] * (.55 + .45 * tint) * np.array([.9, 1, 1.1])
        add += (smoothstep(.15, .0, aa[:, None] / np.pi) * 20 + 0 * Xp)[..., None]
    if st == 'deep':                              # 深海の肌：背は濃く、細かい光る点がまばらに
        lum *= 1 - .10 * np.cos(aa)[:, None] * (np.cos(aa)[:, None] > 0) + .04 * noise(6)
        for p_, sig, k_ in ((.9988, 1.1, 620), (.99965, 1.8, 900)):
            sp = (rng.random(PY.shape) > p_).astype(float) * smoothstep(.05, .35, aa[:, None] / np.pi) * smoothstep(.9, .6, aa[:, None] / np.pi)
            add += ndimage.gaussian_filter(sp, sig)[..., None] * k_ * sig ** 2 * np.array([.55, .8, 1.15])
    tex = np.clip(tex * lum[..., None] + add, 0, 255)
    if cfg.get('snout_blur'):                     # 頭の先ほど、背→腹の向きに模様を均す
        bl = ndimage.gaussian_filter1d(tex, cfg['snout_blur'], axis=0, mode='nearest')
        w = (smoothstep(.16, 0, tt) * .9)[None, :, None]; tex = tex * (1 - w) + bl * w
    fz = smoothstep(.05, 0, tt)[None, :, None]       # 口の先は1点に集まるので、模様を均して放射状の筋を消す
    tex = tex * (1 - fz) + tex[:, :8].mean((0, 1)) * fz
    tex = np.stack([ndimage.gaussian_filter(tex[..., c], cfg.get('soft', 3.0)) for c in range(3)], -1)   # 表面を少しぼかす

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
        col = np.stack([ndimage.gaussian_filter(col[..., c], 1.4) for c in range(3)], -1)   # ヒレの筋も少しぼかす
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
    pr = cfg.get('pupil', .44)
    iris = ia + (ib - ia) * smoothstep(.88, pr + .02, d)[..., None]
    iris = iris * (1 + .12 * np.cos(ang * 23) * (d > pr))[..., None]
    eimg = np.where((d < pr)[..., None], np.array([8, 10, 16.]), iris)
    eimg = np.where((d > .88)[..., None], np.array([20, 22, 30.]), eimg)
    hl = np.exp(-((ex_ - ES * .36) ** 2 + (ey_ - ES * .34) ** 2) / (ES * .07) ** 2)
    hl2 = np.exp(-((ex_ - ES * .62) ** 2 + (ey_ - ES * .64) ** 2) / (ES * .035) ** 2)   # 小さい2つ目の光（うるんだ目）
    eimg = eimg + (255 - eimg) * np.clip(hl * .95 + hl2 * .75, 0, 1)[..., None]
    eye_tex = np.dstack([np.clip(eimg, 0, 255), np.full((ES, ES), 255.)])
    # 金の輪のテクスチャ（管のまわりに光の帯）
    gy_ = np.linspace(0, 1, 64)[:, None] * np.ones((1, 64))
    gb = np.array([250, 196, 55.]) * (.7 + .45 * np.clip(np.cos(2 * np.pi * gy_), 0, 1))[..., None]
    gb = gb + (255 - gb) * (np.exp(-((gy_ - .03) / .05) ** 2) * .8)[..., None]
    gold_tex = np.dstack([np.clip(gb, 0, 255), np.full((64, 64), 255.)])
    extra = {'eye': eye_tex, 'gold': gold_tex}
    if cfg.get('gills'):                          # エラの房：真ん中の軸から細い枝が斜めに出る羽の形
        gc = [np.array(c, float) for c in cfg['gills']['col']]
        FWd, FHd = 96, 256
        fy, fx = np.mgrid[0:FHd, 0:FWd]
        s_ = (fy + .5) / FHd; x_ = (fx + .5) / FWd * 2 - 1
        w_ = np.sin(np.pi * np.clip(s_ * .96, 0, 1) ** .7) ** .55 * (1 - .25 * s_ ** 2)      # 丸い羽の形（ふちはなめらか）
        w_ = np.maximum(w_, .14 * (s_ < .2))
        rel = np.abs(x_) / np.maximum(w_, 1e-3)
        barb = (.5 + .5 * np.cos(2 * np.pi * (s_ * 22 - np.abs(x_) * 3.0))) ** 3
        barb = ndimage.gaussian_filter(barb, .8)
        col = gc[0] + (gc[2] - gc[0]) * smoothstep(.5, 1.05, rel)[..., None]
        col = col + (gc[1] - col) * (np.exp(-(x_ / .06) ** 2) * .8 + barb * .22 * smoothstep(1, .3, rel))[..., None]
        col = col * (1 - .1 * s_)[..., None]
        A = smoothstep(1.02, .7, rel) * (.84 + .16 * barb) * smoothstep(1, .9, s_)
        A = np.maximum(A, (np.abs(x_) < .05) * smoothstep(1, .9, s_))
        extra['frond'] = np.dstack([np.clip(col, 0, 255), A * 255])
    if cfg.get('bubbles'):                        # 泡：薄い膜の虹色の帯、ふちほど濃く
        BS = 128
        by_, bx_ = np.mgrid[0:BS, 0:BS]
        u_ = (bx_ + .5) / BS; v_ = (by_ + .5) / BS
        ph = v_ * 2.2 + .25 * np.sin(2 * np.pi * u_ * 2) + .1 * np.sin(2 * np.pi * u_ * 5)
        col = irid(ph) * np.array([90, 80, 70]) + np.array([150, 170, 230])
        A = .30 + .22 * (.5 + .5 * np.cos(2 * np.pi * ph * 2))
        spk = np.exp(-(((u_ - .3) / .05) ** 2 + ((v_ - .25) / .07) ** 2)) + .6 * np.exp(-(((u_ - .8) / .04) ** 2 + ((v_ - .3) / .05) ** 2))
        col = col + (255 - col) * spk[..., None]; A = np.clip(A + spk * .6, 0, 1)
        extra['bubble'] = np.dstack([np.clip(col, 0, 255), A * 255])
    if cfg.get('lure'):                           # ちょうちん：竿（先へ行くほど青く光る）と光の玉
        lc = cfg['lure']; a_, b_ = np.array(lc['stalk'][0], float), np.array(lc['stalk'][1], float)
        t_ = np.linspace(0, 1, 64)[:, None] * np.ones((1, 16))
        sc_ = a_ + (b_ - a_) * smoothstep(.55, 1, t_)[..., None]
        sc_ = sc_ * (.8 + .35 * np.sin(np.linspace(0, np.pi, 16))[None, :, None])
        extra['stalk'] = np.dstack([np.clip(sc_, 0, 255), np.full((64, 16), 255.)])
        gy2, gx2 = np.mgrid[0:64, 0:64]
        dl = np.hypot(gx2 - 31.5, gy2 - 31.5) / 32
        lt = np.array(lc['light'], float)
        extra['glow'] = np.dstack([np.clip(lt + (255 - lt) * smoothstep(.6, 0, dl)[..., None], 0, 255), np.full((64, 64), 255.)])
        hc = lt * .85
        extra['halo'] = np.dstack([np.broadcast_to(hc, (64, 64, 3)), np.full((64, 64), 255. * .22)])

    # ---------- アトラスに並べる（上：体、下：ヒレ・目・金） ----------
    AW, AH = 2048, 2048
    atlas = np.zeros((AH, AW, 4)); atlas[:TH, :TW, :3] = tex; atlas[:TH, :TW, 3] = 255
    sc = 1.0
    while True:
        place = {}; x = 4; y = TH + 4; rowh = 0; fits = True
        boxes = sorted([(int(f['img'].shape[1] * sc) + 6, int(f['img'].shape[0] * sc) + 6, i) for i, f in enumerate(items)], key=lambda b: -b[1])
        for w, h, i in boxes + [(e.shape[1] + 8, e.shape[0] + 8, k) for k, e in extra.items()]:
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
    slot = {}
    for k, e in extra.items():
        qx, qy = place[k]; atlas[qy + 4:qy + 4 + e.shape[0], qx + 4:qx + 4 + e.shape[1]] = e; slot[k] = (qx + 4, qy + 4, e.shape[1], e.shape[0])
    epx, epy = slot['eye'][0] - 4, slot['eye'][1] - 4
    gpx, gpy = slot['gold'][0] - 4, slot['gold'][1] - 4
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

    def tuv(k, u, v):                             # 飾りのテクスチャの中の位置
        qx, qy, qw, qh = slot[k]
        return [float((qx + .5 + u * (qw - 1)) / AW), float((qy + .5 + v * (qh - 1)) / AH)]

    def sphere(C, r, k, part, sq=(1, 1, 1), NLA=12, NLO=20, side=1):
        first = len(pos)
        for i in range(NLA + 1):
            th = np.pi * i / NLA
            for j in range(NLO + 1):
                ph = 2 * np.pi * j / NLO
                n = np.array([np.sin(th) * np.cos(ph), np.cos(th), np.sin(th) * np.sin(ph) * side])
                p = np.array(C) + n * r * np.array(sq)
                vert(p.tolist(), (n / np.array(sq)).tolist(), tuv(k, j / NLO, i / NLA), [part, 0, 0])
        for i in range(NLA):
            for j in range(NLO):
                a, b = first + i * (NLO + 1) + j, first + i * (NLO + 1) + j + 1
                c, d = a + NLO + 1, b + NLO + 1
                idx.extend([a, b, c, b, d, c] if side > 0 else [a, c, b, b, c, d])

    # エラ（羽の房）：頭の後ろの左右から3本ずつ、外へ広がる。付け根を軸にゆっくりそよぐ
    if cfg.get('gills'):
        gl = cfg['gills']; gx, gy = gl['at'][0] - X0, gl['at'][1] - Y0
        for side in (1, -1):
            for phi, ln, wd, back, dy in gl['fronds']:
                ry = gy + dy
                root = np.array(P(gx, ry, side * float(surf(gx, ry)) * S * .8))
                phr = np.radians(phi)
                dv = np.array([-back, np.sin(phr), side * np.cos(phr)]); dv /= np.linalg.norm(dv)
                n0 = np.array([1., 0, side * .7]); n0 /= np.linalg.norm(n0)
                wv = np.cross(dv, n0); wv /= np.linalg.norm(wv)
                nv = np.cross(wv, dv); nv /= np.linalg.norm(nv)
                L_, Wd_ = ln * S, wd * S
                NSg, NWg = 14, 4; first = len(pos)
                pv = root.tolist()
                for i in range(NSg + 1):
                    s_ = i / NSg
                    for j in range(NWg + 1):
                        xw = j / NWg * 2 - 1
                        p = root + dv * L_ * s_ + wv * Wd_ * xw + nv * L_ * (.12 * s_ * s_ - .06 * xw * xw * s_)   # 先が少し反り、横に丸まる
                        vert(p.tolist(), nv.tolist(), tuv('frond', j / NWg, s_), [5, .45 * s_, 0], (pv[0], -pv[2], pv[1]))
                for i in range(NSg):
                    for j in range(NWg):
                        a, b = first + i * (NWg + 1) + j, first + i * (NWg + 1) + j + 1
                        idx.extend([a, b, a + NWg + 1, b, b + NWg + 1, a + NWg + 1])

    # 泡（半透明の玉）
    for bb in cfg.get('bubbles', []):
        bx_, by_ = bb['x'] - X0, bb['y'] - Y0
        for side in ((1, -1) if bb['z'] > 0 else (1,)):
            sphere(P(bx_, by_, side * bb['z'] * S), bb['r'] * S, 'bubble', 3)

    # ちょうちん：おでこから伸びる竿（管）と、先の光る玉
    if cfg.get('lure'):
        lc = cfg['lure']
        pts = np.array([(x - X0, y - Y0) for x, y in lc['path']], float)
        seg = np.r_[0, np.cumsum(np.hypot(*np.diff(pts, axis=0).T))]
        ss = np.linspace(0, seg[-1], 48)
        Q = np.array([P(np.interp(s_, seg, pts[:, 0]), np.interp(s_, seg, pts[:, 1])) for s_ in ss])
        Q = np.stack([ndimage.gaussian_filter1d(Q[:, c], 1.5, mode='nearest') for c in range(3)], 1)
        Rr = np.linspace(lc['r'][0], lc['r'][1], len(Q)) * S
        T = np.gradient(Q, axis=0); T /= np.linalg.norm(T, axis=1, keepdims=True) + 1e-12
        NS = 10; first = len(pos)
        for q in range(len(Q)):
            N1 = np.array([0, 0, 1.]); B1 = np.cross(T[q], N1); B1 /= np.linalg.norm(B1) + 1e-12
            for jj in range(NS + 1):
                a2 = 2 * np.pi * jj / NS
                dv = N1 * np.cos(a2) + B1 * np.sin(a2)
                vert((Q[q] + dv * Rr[q]).tolist(), dv.tolist(), tuv('stalk', jj / NS, q / (len(Q) - 1)), [12, 0, 0])
        for q in range(len(Q) - 1):
            for jj in range(NS):
                a, b = first + q * (NS + 1) + jj, first + q * (NS + 1) + jj + 1
                idx.extend([a, a + NS + 1, b, b, a + NS + 1, b + NS + 1])
        bx_, by_, br = lc['ball']
        sphere(P(bx_ - X0, by_ - Y0), br * S, 'glow', 13)
        sphere(P(bx_ - X0, by_ - Y0), br * 1.6 * S, 'halo', 3)

    pos = np.array(pos, np.float32); nor = np.array(nor, np.float32); uv = np.array(uv, np.float32)
    fin = np.array(fin, np.float32); piv = np.array(piv, np.float32)
    idx = np.array(idx, np.uint32 if len(pos) > 65535 else np.uint16)
    swim = {'snout': LEN / 2, 'length': LEN, 'lambda': 1, 'freq': 2.4, 'amp': .72, 'env': [.015, -.07, .16], 'flat': False,
            'name': cfg['name'], 'photo': [837.5, 461.54, 31660], 'crafted': True, 'maker': 'fish_model'}   # 描き直したテクスチャなので、色の濃さを戻す補正はしない
    if cfg.get('glow'): swim['glow'] = cfg['glow']          # 明るい所が少し光る（fish-kit.js の uGaming.w）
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
        render_thumb(pos, nor, uv, idx, atlas_img, os.path.join(DBG, key + '_front.png'), 600, 600, ry=-1.25, rx=.1)
    print(key, 'verts', len(pos), 'tris', len(idx) // 3, 'fins', len(items), 'rings', nrings, 'scale', round(sc, 2), 'size', os.path.getsize(out))


def render_thumb(pos, nor, uv, idx, atlas_img, out, W=720, H=480, ry=-.38, rx=.16):
    """図鑑の画像：作った立体を、少し斜め前から見た絵にする（頭を右）"""
    A = np.asarray(atlas_img, float) / 255; AH_, AW_ = A.shape[:2]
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
    if out.endswith('.png'): im.save(out); return
    im.resize((W // 2, H // 2), Image.LANCZOS).save(out, 'WEBP', quality=86, method=6)
