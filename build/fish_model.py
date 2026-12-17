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

def _betta(dy):
    """ベタの形（ピンクの座標。青は dy だけ下）"""
    def sh(pts): return [(x, y + dy) for x, y in pts]
    return dict(src='ref/betta.jpg', crop=(770, 40 + dy, 2000, 1000 + dy), length=.16, width=(.62, .32),
        style='photo', soft=.6, fill_blur=.6, fin_edge_cut=3.2, picture=True, fin_q=1, fill_shift=[(150, 0), (-120, 0), (150, -30), (230, -20), (0, -45), (300, -40)], fin_alpha=.9, eye=(921, 595 + dy, 27), eye_clear=1.35, pupil=.8,
        iris=((8, 8, 14), (45, 38, 52)), swim={'craftAmp': .045},
        body=sh([(793, 612), (805, 585), (831, 565), (870, 527), (901, 500), (950, 475), (995, 458), (1060, 440), (1113, 428), (1230, 422), (1300, 430),
                 (1348, 440), (1407, 462), (1440, 480), (1455, 520), (1440, 560), (1407, 581), (1340, 605), (1289, 628), (1230, 640), (1172, 648),
                 (1100, 665), (1054, 681), (972, 699), (920, 698), (878, 683), (840, 665), (807, 640)]),
        # 背ビレ・尾ビレ・尻ビレは、ハーフムーンらしく1枚につなげる（波もうねりも続いて、間にすき間ができない）。
        # 下のヒレは左右の胸ビレだけ（体の下の真ん中に垂れる腹ビレは作らず、その所は大きなヒレの一部になる）
        fins=[dict(kind='mid', ruffle=(.075, 24), poly=sh([(1085, 425), (1083, 316), (1113, 216), (1172, 152), (1254, 111), (1372, 81), (1489, 64), (1584, 58), (1650, 100),
                                     (1760, 95), (1860, 160), (1925, 300), (1940, 450), (1935, 620), (1890, 760), (1820, 900), (1700, 960), (1600, 965), (1480, 960),
                                     (1350, 945), (1220, 930), (1120, 905), (1085, 820), (1066, 690), (1172, 652), (1289, 632), (1407, 585), (1440, 480), (1425, 450), (1360, 435)])),
              dict(kind='pect', ruffle=(.05, 7), root=(1062, 655), poly=sh([(1050, 640), (1110, 622), (1180, 640), (1250, 680), (1300, 740), (1310, 800), (1290, 850),
                                                          (1240, 860), (1170, 830), (1110, 770), (1070, 710)]))])


MODELS = {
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
    # ---- 写真のような絵から（キットの魚と同じく、表面は絵をそのまま使う） ----
    'coelacanth': dict(name='シーラカンス', src='ref/coelacanth.jpg', crop=(540, 160, 1774, 720), length=1.6, width=(.78, .3),
        style='photo', soft=.5, fill_blur=.5, fill_shift=[(0, -70), (160, -30), (-160, -30), (0, -130), (220, -60), (-220, -60), (300, -90), (-300, -90)], eye=(659, 435, 21), eye_clear=1.5, pupil=.55, iris=((25, 30, 32), (115, 125, 112)),
        body=[(558, 492), (565, 462), (578, 445), (617, 406), (694, 368), (771, 345), (848, 325), (925, 314), (1002, 310), (1078, 314), (1155, 325),
              (1210, 342), (1254, 348), (1300, 362), (1362, 383), (1430, 384), (1500, 380), (1550, 372), (1572, 400), (1576, 470), (1560, 540),
              (1500, 548), (1420, 550), (1354, 545), (1292, 568), (1230, 585), (1177, 597), (1110, 595), (1000, 600), (900, 598), (809, 587),
              (732, 564), (655, 545), (600, 528), (578, 521), (562, 505)],
        erase=[[(846, 598), (900, 596), (935, 612), (968, 640), (970, 705), (846, 705)]],
        mouth=dict(lip=[(555, 493), (570, 492), (590, 492), (610, 494), (630, 497), (645, 500)], joint=(652, 503)),   # 唇の線（鼻先の真ん中から口の角へ）
        gill_cover=dict(hinge=[(790, 360), (815, 393), (832, 430), (836, 470), (828, 505), (805, 537)],
                        edge=[(812, 362), (850, 378), (884, 400), (906, 430), (916, 462), (916, 492), (903, 516), (870, 535), (830, 545)],
                        poly=[(790, 360), (815, 393), (832, 430), (836, 470), (828, 505), (805, 537), (830, 545), (870, 535), (903, 516), (916, 492),
                              (916, 462), (906, 430), (884, 400), (850, 378), (812, 362)]),
        fins=[dict(kind='mid', poly=[(955, 312), (985, 265), (1020, 225), (1060, 195), (1095, 178), (1115, 185), (1128, 215), (1140, 250), (1140, 290), (1132, 322), (1050, 318)]),
              dict(kind='mid', poly=[(1250, 348), (1269, 325), (1300, 290), (1331, 262), (1392, 233), (1454, 225), (1492, 245), (1495, 285), (1462, 333), (1408, 368), (1362, 385), (1300, 368)]),
              dict(kind='mid', poly=[(1500, 380), (1562, 352), (1638, 333), (1700, 345), (1738, 371), (1756, 429), (1752, 483), (1731, 545), (1685, 587), (1631, 610),
                                     (1592, 602), (1531, 575), (1485, 548), (1480, 460)]),
              dict(kind='mid', poly=[(1340, 548), (1354, 545), (1423, 552), (1462, 583), (1485, 629), (1477, 664), (1438, 660), (1392, 637), (1362, 598)]),
              dict(kind='pect', root=(886, 545), poly=[(868, 528), (920, 510), (975, 515), (1025, 545), (1060, 590), (1080, 640), (1085, 680), (1060, 697),
                                                       (1020, 690), (970, 662), (920, 627), (885, 592), (868, 560)]),
              dict(kind='pair', root=(1125, 596), poly=[(1108, 591), (1177, 602), (1254, 629), (1296, 668), (1292, 698), (1254, 703), (1200, 684), (1146, 645), (1115, 612)])]),
    # ---- ジンベエザメ（見本の絵 jinbei.jpg の右の横向き。口は閉じ気味にして、呼吸で少し開く） ----
    'jinbei': dict(name='ジンベエザメ', src='ref/jinbei.jpg', crop=(640, 0, 2048, 480), length=1.6, width=(1.35, .42),
        style='photo', soft=.5, fill_blur=.8, fill_shift=[(0, 12), (0, -12), (0, -60), (80, -40), (-80, -40), (0, -110), (150, -60), (-150, -60), (220, -90)],
        eye=(775, 271, 12), eye_clear=1.6, pupil=.6, iris=((10, 12, 16), (70, 80, 90)), swim={'craftAmp': .012},
        body=[(658, 262), (665, 240), (680, 222), (700, 213), (740, 199), (780, 187), (820, 177), (860, 167), (900, 157), (940, 148), (980, 141), (1020, 134),
              (1060, 130), (1100, 127), (1140, 124), (1180, 123), (1220, 122), (1260, 118), (1360, 128), (1471, 154), (1500, 163), (1540, 170), (1580, 178),
              (1620, 187), (1665, 195), (1758, 219), (1840, 222), (1840, 292), (1780, 301), (1700, 312), (1660, 325), (1620, 325), (1580, 333), (1540, 345),
              (1500, 358), (1460, 372), (1420, 370), (1380, 377), (1340, 386), (1300, 393), (1260, 398), (1220, 402), (1180, 405), (1140, 408), (1100, 410),
              (1060, 411), (1020, 411), (980, 410), (940, 407), (900, 403), (860, 396), (820, 387), (780, 373), (740, 355), (700, 334), (680, 318), (661, 300), (656, 280)],
        erase=[[(659, 262), (680, 264), (710, 274), (740, 291), (756, 304), (740, 302), (710, 295), (680, 291), (660, 289), (656, 276)]],   # 絵の開いた口（周りの肌で埋めて閉じる）
        mouth=dict(lip=[(656, 277), (680, 279), (710, 286), (735, 295), (752, 302)], joint=(760, 304)),
        fins=[dict(kind='mid', poly=[(1255, 120), (1300, 88), (1350, 48), (1400, 18), (1435, 10), (1446, 30), (1440, 80), (1448, 125), (1472, 156), (1400, 146), (1330, 132)]),
              dict(kind='mid', poly=[(1655, 196), (1700, 170), (1735, 157), (1743, 166), (1740, 195), (1762, 224), (1700, 216)]),
              dict(kind='mid', poly=[(1815, 225), (1860, 180), (1900, 135), (1950, 88), (2000, 52), (2038, 38), (2042, 55), (2010, 110), (1980, 160), (1955, 210),
                                     (1940, 255), (1950, 300), (1980, 360), (2010, 410), (2024, 444), (2000, 442), (1960, 420), (1900, 370), (1860, 330), (1830, 300), (1812, 290)]),
              dict(kind='mid', poly=[(1688, 308), (1745, 300), (1740, 330), (1743, 356), (1730, 357), (1708, 337)]),
              dict(kind='pect', root=(1085, 338), poly=[(1050, 335), (1110, 320), (1190, 330), (1250, 350), (1300, 400), (1332, 450), (1322, 464), (1280, 461), (1230, 441),
                                                        (1170, 411), (1110, 386), (1068, 364)]),
              dict(kind='pair', root=(1440, 348), poly=[(1428, 346), (1480, 344), (1530, 354), (1562, 378), (1556, 388), (1510, 381), (1460, 369)])]),
    # ---- ベタ（見本の絵 betta.jpg の右の2匹。上がピンク、下が青。ヒレは前後に波打つ立体） ----
    'betta_pink': dict(name='ベタ（パステルピンク）', **_betta(0)),
    'betta_blue': dict(name='ベタ（ラベンダーブルー）', **_betta(981)),
    'aobianko': dict(name='アオビアンコウ', src='ref/sheet4.jpg', crop=(1440, 30, 2030, 436), length=.6, width=(.95, .42),
        front_grow=6, snout_blur=10, style='deep', scale=11, eye=(1528, 261, 18), eye_clear=1.7, pupil=.5, iris=((70, 35, 15), (175, 115, 60)), rays=9, glow=.9,
        body=[(1455, 290), (1460, 255), (1480, 225), (1510, 200), (1560, 180), (1620, 175), (1680, 180), (1740, 200), (1790, 228), (1830, 248),
              (1862, 262), (1866, 285), (1862, 302), (1820, 315), (1760, 335), (1700, 355), (1640, 365), (1580, 365), (1530, 355), (1480, 330), (1460, 310)],
        erase=[[(1440, 95), (1505, 40), (1560, 32), (1612, 60), (1615, 168), (1585, 170), (1580, 80), (1550, 62), (1515, 70), (1508, 178), (1440, 182)]],
        lure=dict(path=[(1596, 182), (1598, 150), (1597, 112), (1590, 82), (1575, 60), (1550, 47), (1525, 49), (1505, 61), (1492, 81), (1484, 104), (1478, 124)],
                  r=(5, 1.8), ball=(1476, 148, 20), stalk=((28, 32, 80), (70, 120, 230)), light=(175, 238, 255),
                  fil=[(-60, 26, .35, 1.1), (40, 34, -.3, 1.2), (150, 20, .4, 1.0), (-150, 15, -.5, .9)]),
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


def fin_texture(C, M, rx, ry, q, cfg, rng):
    """ヒレのテクスチャ（キットの魚のヒレのように）：付け根から細い筋が通り、先へ行くと2本に枝分かれする。
    筋の間の膜はひだになって光と影ができ、先ほど白っぽく透ける。ふちは筋の間の膜が少し引っ込んで、ほつれて見える。
    C: 色（絵の座標の切り抜き）、M: ヒレの形、(rx, ry): 付け根、q: 絵の何倍の細かさで描くか。返り値: (RGBA, 付け根からいちばん遠い所までの長さ)"""
    Cq = np.stack([ndimage.zoom(C[..., c], q, order=1) for c in range(3)], -1)
    Mq = ndimage.zoom(M.astype(float), q, order=1) > .5
    yy, xx = np.mgrid[0:Mq.shape[0], 0:Mq.shape[1]]
    dx, dy = (xx + .5) / q - .5 - rx, (yy + .5) / q - .5 - ry
    rr = np.hypot(dx, dy); th = np.arctan2(dy, dx)
    rmax = rr[Mq].max(); t = rr / rmax
    def nz(sig):
        n = ndimage.gaussian_filter(rng.standard_normal(Mq.shape), sig * q); return n / (n.std() + 1e-9)
    th0 = np.angle(np.mean(np.exp(1j * th[Mq])))
    ph = (th - th0 + np.pi) % (2 * np.pi) - np.pi
    ph = ph + .007 * nz(30) * smoothstep(.2, 1, t)               # 筋はまっすぐすぎず、少しゆらぐ
    sp = cfg.get('ray_sp', .085) * rmax                           # 先での筋の間かく（枝分かれの前）
    dth = sp / rmax
    a = ph / dth                                                 # 整数のところに筋が通る
    fa = a - np.round(a)
    sb = smoothstep(.42, .95, t)                                 # 先へ行くほど2本に分かれて開く
    d = np.abs(np.abs(fa) - .24 * sb)
    dpx = d * dth * rr                                           # 筋からの距離（絵の画素）
    lw = .7 + .6 * (1 - t)                                       # 筋の太さ（付け根ほど太い）
    line = np.exp(-(dpx / lw) ** 2) * smoothstep(.03, .18, t)
    line *= .84 + .16 * np.cos(2 * np.pi * rr / max(sp * .6, 2.5) + np.round(a) * 1.7) ** 2   # 筋の節
    side = np.clip(np.exp(-(dpx / (lw * 2.8)) ** 2) - line, 0, 1)
    fold = (np.sin(2 * np.pi * a) * (1 - sb) + np.cos(4 * np.pi * a) * sb) * smoothstep(.08, .45, t)   # 筋と筋の間の膜のひだ（片側が光り、片側が影）
    big = np.sin(2 * np.pi * a / 3.3 + 1.2 * nz(40)) * smoothstep(.15, .85, t)   # 大きなひだ
    shade = 1 + .13 * fold + .08 * big + .03 * nz(6)
    col = Cq * shade[..., None]
    col = col * (1 - .08 * side)[..., None]
    col = col + (255 - col) * (.12 * line)[..., None]
    col = col + (255 - col) * (.16 * smoothstep(.5, 1.02, t) ** 1.4 * (1 - line))[..., None]   # 先は白っぽく透ける
    col = np.stack([ndimage.gaussian_filter(col[..., c], .45 * q) for c in range(3)], -1)
    fa_ = cfg.get('fin_alpha', .95)
    memb = fa_ * (.84 - .34 * smoothstep(.45, 1.02, t)) * (1 + .05 * fold)
    A = memb + (fa_ - memb) * np.clip(line * 1.4, 0, 1)
    A = np.maximum(A, fa_ * smoothstep(.2, .06, t))
    ed = ndimage.distance_transform_edt(Mq) / q
    notch = (1.7 * (1 - np.clip(line * 1.5, 0, 1)) + .6 * np.abs(nz(1.5))) * smoothstep(.45, .9, t)   # ふちのほつれ
    A = A * np.clip((ed - notch) / 1.3, 0, 1)
    return np.dstack([np.clip(col, 0, 255), np.clip(A, 0, 1) * 255]), rmax


def fin_photo(C, M, rx, ry, q, cfg):
    """写真のヒレ（キットの魚と同じく、写真の切り抜きをそのまま使う）：筋は写真のまま。先とふちだけ少し透かす"""
    Cq = np.stack([ndimage.zoom(C[..., c], q, order=3) for c in range(3)], -1)
    Mq = ndimage.zoom(M.astype(float), q, order=1) > .5
    yy, xx = np.mgrid[0:Mq.shape[0], 0:Mq.shape[1]]
    rr = np.hypot((xx + .5) / q - .5 - rx, (yy + .5) / q - .5 - ry)
    rmax = rr[Mq].max(); t = rr / rmax
    ed = ndimage.distance_transform_edt(Mq) / q
    fa_ = cfg.get('fin_alpha', .97)
    A = fa_ * (1 - .16 * smoothstep(.6, 1.02, t)) * np.clip((ed - cfg.get('fin_edge_cut', .3)) / 1.6, 0, 1)
    return np.dstack([np.clip(Cq, 0, 255), np.clip(A, 0, 1) * 255]), rmax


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
        if cfg.get('fill_shift'):                 # 写真の魚：隠れた所は、少し離れた所の肌をそのまま写して埋める（模様と肌理を残す）
            todo = ~known
            for dx, dy in cfg['fill_shift']:
                sy, sx = np.clip(yy + dy, 0, H - 1), np.clip(xx + dx, 0, W - 1)
                ok = todo & known[sy, sx]
                fb[ok] = ref[sy[ok], sx[ok]]; todo &= ~ok
            dk = ndimage.distance_transform_edt(~known)
            w = smoothstep(0, 4, dk)[..., None]
            return np.where(known[..., None], ref, f * (1 - w) + fb * w)
        out = np.where(known[..., None], ref, fb)
        return np.stack([ndimage.gaussian_filter(out[..., c], cfg.get('fill_blur', 1.6)) for c in range(3)], -1)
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
    G = 8; FQ = cfg.get('fin_q', 2)                                  # FQ: ヒレは絵の2倍の細かさで描く（細い筋が見えるように）
    for f in items:
        M = f['M']
        known = M & ndimage.binary_erosion(solid, iterations=2) & ~goldd & ~eye_m
        if f['kind'] != 'pect': known &= ~body
        if known.sum() < 50: known = M & ~goldd
        _, (iy, ix) = ndimage.distance_transform_edt(~known, return_indices=True)
        Cf = ref[iy, ix]
        if st != 'photo':
            Cf = np.stack([ndimage.gaussian_filter(Cf[..., c], 2.2) for c in range(3)], -1)
            Cf = np.clip(Cf.mean(2, keepdims=True) + (Cf - Cf.mean(2, keepdims=True)) * 1.12, 0, 255)   # ヒレは色をほんの少し濃く
        if 'root' in f: Rx, Ry = f['root'][0] - X0, f['root'][1] - Y0
        else:
            near = M & ndimage.binary_dilation(body, iterations=3)
            if not near.any(): near = M
            ys, xs = np.where(near); Rx, Ry = xs.mean(), ys.mean()
        ys, xs = np.where(M)
        x0, x1 = max(xs.min() - G - 4, 0), min(xs.max() + G + 5, W)
        y0, y1 = max(ys.min() - G - 4, 0), min(ys.max() + G + 5, H)
        sl = (slice(y0, y1), slice(x0, x1))
        f.update(R=(Rx, Ry), box=(x0, y0, x1, y1), q=FQ)
        if st == 'photo': f['img'], f['rmax'] = fin_photo(Cf[sl], M[sl], Rx - x0, Ry - y0, FQ, cfg)
        else: f['img'], f['rmax'] = fin_texture(Cf[sl], M[sl], Rx - x0, Ry - y0, FQ, cfg, rng)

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
    if cfg.get('lure'):                           # ちょうちん（竿・発光器の袋・中の光・まわりの光・垂れる糸）
        lc = cfg['lure']; a_, b_ = np.array(lc['stalk'][0], float), np.array(lc['stalk'][1], float)
        lt = np.array(lc['light'], float)
        lrng = np.random.default_rng(7)
        # 竿：体の色から先へ行くほど青く透ける。節の輪と、背の側の細い線
        t_ = (np.arange(128)[:, None] + .5) / 128 * np.ones((1, 32))
        a2 = (np.arange(32)[None, :] + .5) / 32 * np.ones((128, 1))
        sc_ = a_ + (b_ - a_) * smoothstep(.35, 1, t_)[..., None]
        ring = (.5 + .5 * np.cos(2 * np.pi * (t_ * 26 + .08 * np.sin(2 * np.pi * a2)))) ** 6
        sc_ = sc_ * (1 - .32 * ring * smoothstep(.95, .3, t_))[..., None]
        sc_ = sc_ * (.72 + .42 * np.sin(np.pi * a2) ** .7)[..., None]
        line = np.exp(-((a2 - .5) / .05) ** 2) * smoothstep(.2, .9, t_)
        sc_ = sc_ + (lt - sc_) * (line * .55)[..., None]
        sc_ = ndimage.gaussian_filter(sc_, (.8, .8, 0))
        extra['stalk'] = np.dstack([np.clip(sc_, 0, 255), np.full((128, 32), 255.)])
        # 発光器の袋：上（竿の付く側）は黒っぽい色素の帽子、下は透ける膜に細い筋
        BU = 96
        vv, uu = np.mgrid[0:BU, 0:BU]; vv = (vv + .5) / BU; uu = (uu + .5) / BU
        cap = smoothstep(.46, .3, vv + .02 * np.sin(2 * np.pi * uu * 3) + .012 * np.sin(2 * np.pi * uu * 7 + 1))
        spk = ndimage.gaussian_filter(lrng.random((BU, BU)), 1.2); spk = (spk - spk.mean()) / (spk.std() + 1e-9)
        vein = (.5 + .5 * np.cos(2 * np.pi * (uu * 7 + .05 * np.sin(2 * np.pi * vv * 3)))) ** 30 * smoothstep(.35, .6, vv) * smoothstep(1, .8, vv)
        mem = np.array([120, 200, 255.]) * np.ones((BU, BU, 1))
        mem = mem + (lt - mem) * (vein * .5)[..., None]
        capc = np.array([22, 26, 70.]) * (1 + .18 * spk)[..., None]
        capc = capc + (np.array([60, 110, 200.]) - capc) * (smoothstep(.25, .42, vv) * .6)[..., None]   # 帽子のふちは光が透けて少し青い
        col = mem + (capc - mem) * cap[..., None]
        A = .26 + .15 * vein
        A = A + (1 - A) * cap
        extra['bulb'] = np.dstack([np.clip(col, 0, 255), np.clip(A, 0, 1) * 255])
        # 中の光（向きで色を変えるのはシェーダー）・まわりの光・糸
        extra['glow'] = np.dstack([np.broadcast_to(lt, (16, 16, 3)), np.full((16, 16), 255.)])
        extra['halo'] = np.dstack([np.broadcast_to(lt, (16, 16, 3)), np.full((16, 16), 255.)])
        fv = (np.arange(64)[:, None] + .5) / 64 * np.ones((1, 8))
        fc = np.array([60, 90, 190.]) + (lt - np.array([60, 90, 190.])) * smoothstep(.1, .95, fv)[..., None]
        fc = fc * (1 - .08 * ((.5 + .5 * np.cos(2 * np.pi * fv * 9)) ** 6))[..., None]
        extra['fil'] = np.dstack([np.clip(fc, 0, 255), (.75 - .4 * fv) * 255])

    if cfg.get('mouth'):                            # 口の中（天井と床）：唇のふちは淡い肉色、奥ほど暗い
        mu = (np.arange(32)[None, :] + .5) / 32 * np.ones((8, 1))
        mc = np.array([150, 92, 96.]) + (np.array([40, 16, 22.]) - np.array([150, 92, 96.])) * smoothstep(0, .8, mu)[..., None]
        extra['mouthin'] = np.dstack([mc, np.full(mu.shape, 255.)])

    # ---------- エラぶた（開くと下の赤いえらが見える）：ふたの肌は別に写し、下の体にはえらを描く ----------
    gcv = cfg.get('gill_cover')
    if gcv:
        m = Image.new('L', (W, H), 0); ImageDraw.Draw(m).polygon([(x - X0, y - Y0) for x, y in gcv['poly']], fill=255)
        Mg = np.asarray(m) > 0
        hl = Image.new('L', (W, H), 0); ImageDraw.Draw(hl).line([(x - X0, y - Y0) for x, y in gcv['hinge']], fill=255, width=3)
        Dg = ndimage.distance_transform_edt(np.asarray(hl) == 0)          # 付け根（前のふち）からの距離 px
        Dmax = float(Dg[Mg].max())
        PYg = zc[None, :] - np.cos(aa)[:, None] * hz[None, :]              # 体の輪と同じ対応（テクスチャの行 = 輪の角度）
        inside = ndimage.map_coordinates(ndimage.binary_dilation(Mg, iterations=6).astype(float), [PYg, PX], order=0, mode='constant') > .5
        rr_, cc_ = np.where(inside)
        gr0, gr1, gc0, gc1 = max(rr_.min() - 4, 0), min(rr_.max() + 5, TH), max(cc_.min() - 4, 0), min(cc_.max() + 5, TW)
        ga_ = ndimage.map_coordinates(ndimage.gaussian_filter(Mg.astype(float), 1.), [PYg, PX], order=1, mode='constant')   # ふたの形は透明度で切る（ふちが滑らかに）
        extra['gcover'] = np.dstack([tex[gr0:gr1, gc0:gc1].copy(), np.clip(ga_[gr0:gr1, gc0:gc1] * 255, 0, 255)])
        # えら：ふたの後ろ寄りの下だけ。暗い赤に細い鰓弁の筋
        wr = ndimage.binary_erosion(Mg, iterations=6) * smoothstep(.3 * Dmax, .7 * Dmax, Dg)   # ふちから少し内側だけ（閉じた時にすき間から赤が見えない）
        wr = ndimage.gaussian_filter(wr.astype(float), 2)
        fil_ = .5 + .5 * np.sin(yy * 1.9 + 2.5 * np.sin(xx * .07))
        gcol = np.array([118, 22, 30.])[None, None] * (.55 + .5 * fil_[..., None]) * (.6 + .4 * smoothstep(0, Dmax, Dg))[..., None]
        wt = ndimage.map_coordinates(wr, [PYg, PX], order=1, mode='constant')[..., None]
        gt = np.stack([ndimage.map_coordinates(gcol[..., c], [PYg, PX], order=1, mode='nearest') for c in range(3)], -1)
        tex = tex * (1 - wt) + gt * wt

    # ---------- アトラスに並べる（上：体、下：ヒレ・目・金） ----------
    AW, AH = 2048, 2048
    atlas = np.zeros((AH, AW, 4)); atlas[:TH, :TW, :3] = tex; atlas[:TH, :TW, 3] = 255
    sc = 1.0
    while True:
        place = {}; x = 4; y = TH + 4; rowh = 0; fits = True
        boxes = sorted([(int(f['img'].shape[1] * sc) + 6, int(f['img'].shape[0] * sc) + 6, i) for i, f in enumerate(items)]
                       + [(e.shape[1] + 8, e.shape[0] + 8, k) for k, e in extra.items() if k == 'gcover'], key=lambda b: -b[1])
        for w, h, i in boxes + [(e.shape[1] + 8, e.shape[0] + 8, k) for k, e in extra.items() if k != 'gcover']:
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
    mo = cfg.get('mouth')                           # 口：唇の線で上下に切り、下あごは口の角を軸に開く（中は体の裏が暗く見えて空洞になる）
    jL = NV // 4; lowerJ = set()
    if mo:
        lx = np.array([p[0] - X0 for p in mo['lip']], float); ly = np.array([p[1] - Y0 for p in mo['lip']], float)
        xcor = lx.max()
        def lipA(px):
            zc_, hz_ = at(px); return float(np.arccos(np.clip((zc_ - np.interp(px, lx, ly)) / hz_, -.9, .9)))
        jL = int(round(lipA((lx.min() + xcor) / 2) / (2 * np.pi) * NV))
        lowerJ = set(range(jL + 1, NV - jL))
    def ring_angles(px):
        U = [2 * np.pi * j / NV for j in range(NV)]
        if not mo or px > xcor + 30: return U
        A0 = 2 * np.pi * jL / NV
        A = lipA(min(px, xcor)); A = A + (A0 - A) * smoothstep(xcor, xcor + 30, px)
        half = [A * j / jL if j <= jL else A + (np.pi - A) * (j - jL) / (NV // 2 - jL) for j in range(NV // 2 + 1)]
        return [half[j] if j <= NV // 2 else 2 * np.pi - half[NV - j] for j in range(NV)]
    # 輪の並び（鼻先→尾）。口のある魚は鼻先に丸いドームの輪を足して、上あご・下あごの先を丸くする
    specs = []                                      # (形の px, 角度を決める px, UV の t, 縮め, 前へ出す px)
    if mo:
        KD = 6; hz0 = at(bx0)[1]
        for m in range(KD, 0, -1):
            th = m / KD * np.pi / 2 * .93
            specs.append((bx0, 0., float(np.cos(th)), float(np.sin(th) * hz0 * .55)))
    for i in range(NU + 1):
        specs.append((bx0 + (bx1 - bx0) * i / NU, i / NU, .2 if (i == 0 and not mo) else 1., 0.))
    rpx = [sp[0] - sp[3] for sp in specs]
    rows = []; rowsL = []; jawv = {}
    for px0, t, shrink, fwd in specs:
        px = px0
        zc_, hz_ = at(px); k = kf(px)
        if not mo: hz_ *= shrink
        yc0 = float(np.interp(px, lx, ly)) if mo else zc_          # ドームは唇の線へ向かってすぼまる（上下のあごの先がそれぞれ丸くなる）
        ring = []; ringL = {}
        cut = bool(mo) and px < xcor
        jw = float(smoothstep(mo['joint'][0] - X0 + 10, mo['joint'][0] - X0 - 10, px)) if mo else 0.
        for j, a in enumerate(ring_angles(px)):
            c, s = np.cos(a), np.sin(a)
            v = a / np.pi if a <= np.pi else (2 * np.pi - a) / np.pi
            mk = lambda: vert(P(px - fwd, yc0 + (zc_ - c * hz_ - yc0) * (shrink if mo else 1), s * hz_ * k * (1 - .06 * c) * S * (shrink if mo else 1)), [0, 0, 0], [t * TW / AW, v * TH / AH], [0, 0, 0])
            ring.append(mk())
            if j in lowerJ and jw > 0: jawv[ring[-1]] = jw
            if cut and j in (jL, NV - jL):
                ringL[j] = mk(); jawv[ringL[j]] = jw
        rows.append(ring); rowsL.append(ringL)
    def Lv(i, j): return rowsL[i].get(j, rows[i][j])
    NR = len(rows) - 1
    for i in range(NR):
        for j in range(NV):
            j1 = (j + 1) % NV
            if mo and jL <= j < NV - jL:
                a, b, c, d = Lv(i, j), Lv(i, j1), Lv(i + 1, j), Lv(i + 1, j1)
            else:
                a, b = rows[i][j], rows[i][j1]; c, d = rows[i + 1][j], rows[i + 1][j1]
            idx += [a, c, b, b, c, d]
    for ring, frontcap in ((rows[0], True), (rows[-1], False)):
        cen = vert(np.mean([pos[q] for q in ring], 0).tolist(), [0, 0, 0], np.mean([uv[q] for q in ring], 0).tolist(), [0, 0, 0])
        cenL = cen
        if frontcap and mo:
            cenL = vert(list(pos[cen]), [0, 0, 0], list(uv[cen]), [0, 0, 0]); jawv[cenL] = 1.
        for j in range(NV):
            if frontcap:
                lo_ = mo and jL <= j < NV - jL
                idx += [cenL, Lv(0, j), Lv(0, (j + 1) % NV)] if lo_ else [cen, ring[j], ring[(j + 1) % NV]]
            else:
                idx += [cen, ring[(j + 1) % NV], ring[j]]
    if mo:                                          # 口の中の天井（上あご）と床（下あご）。開くと奥の暗い空洞が見える
        smi = slot['mouthin']; NSm = 8
        def muv(dep): return [(smi[0] + 1 + dep * (smi[2] - 2)) / AW, (smi[1] + smi[3] / 2) / AH]
        ytop_ = lambda px: at(px)[0] - at(px)[1]; ybot_ = lambda px: at(px)[0] + at(px)[1]
        for roof in (True, False):
            strip = []
            for i in range(NR + 1):
                px = rpx[i]
                if px >= xcor: break
                A_, B_ = (rows[i][jL], rows[i][NV - jL]) if roof else (Lv(i, jL), Lv(i, NV - jL))
                pa, pb = np.array(pos[A_]), np.array(pos[B_])
                taper = float(smoothstep(xcor, xcor - .35 * (xcor - bx0), px)) * float(smoothstep(bx0 - .55 * at(bx0)[1], bx0 + 8, px))
                yl = np.interp(px, lx, ly)
                dep = (.42 * (yl - ytop_(px)) if roof else -.42 * (ybot_(px) - yl)) * S * taper
                jw = jawv.get(B_, 0.) if not roof else 0.
                ring_ = []
                for q in range(NSm + 1):
                    sq = -1 + 2 * q / NSm
                    pm = pa + (pb - pa) * (q / NSm); pm = pm.copy(); pm[1] += dep * np.sqrt(max(0., 1 - sq * sq))
                    v_ = vert(pm.tolist(), [0, 0, 0], muv(np.sqrt(max(0., 1 - sq * sq)) * (.4 + .6 * taper)), [0, 0, 0])
                    if jw > 0: jawv[v_] = jw
                    ring_.append(v_)
                strip.append(ring_)
            # 角の所は上下とも唇の線に集まって閉じる
            tris = []
            for a_r, b_r in zip(strip[:-1], strip[1:]):
                for q in range(NSm):
                    tris += [a_r[q], b_r[q], a_r[q + 1], a_r[q + 1], b_r[q], b_r[q + 1]]
            # 面の向き：天井は下（口の中）、床は上を向くように
            t0 = tris[:3]; P0, P1, P2 = (np.array(pos[k]) for k in t0)
            nrm = np.cross(P1 - P0, P2 - P0)
            mid_ = strip[len(strip) // 2]
            want = -1 if roof else 1
            # 中央の頂点が上(天井)/下(床)へ凹んでいるので、ふちから中心への向きで判定
            cdir = np.array(pos[mid_[NSm // 2]]) - (np.array(pos[mid_[0]]) + np.array(pos[mid_[-1]])) / 2
            if np.dot(nrm, cdir) * 1 > 0: tris = [tris[k + o] for k in range(0, len(tris), 3) for o in (0, 2, 1)]
            idx += tris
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
                    u_ = (sx_ + (np.clip(px, x0, x1 - 1) - x0 + .5) * f['q'] * sc) / AW
                    v_ = (sy_ + (np.clip(py, y0, y1 - 1) - y0 + .5) * f['q'] * sc) / AH
                    vid[(ix, iy)] = vert(p, nn, [float(u_), float(v_)], [part, fw, 0], pv)
                return vid[(ix, iy)]
            for iy in range(gy0, gy1):
                for ix in range(gx0, gx1):
                    if not M[iy * G:(iy + 1) * G, ix * G:(ix + 1) * G].any(): continue
                    a, b, c, d = v(ix, iy), v(ix + 1, iy), v(ix, iy + 1), v(ix + 1, iy + 1)
                    idx.extend([a, c, b, b, c, d] if side > 0 else [a, b, c, b, d, c])

    # ヒレのなみなみ（ruffle=(強さ, 波の数)）：付け根から先へ行くほど、扇の向きに沿って前後に波打つ立体にする。
    # 隣のヒレとの境目は波をなくして、すき間ができないようにする
    allfins = np.zeros((H, W), bool)
    for f in items: allfins |= f['M']
    for f in items:
        if not f.get('ruffle'): continue
        others = allfins & ~f['M']
        dO = ndimage.distance_transform_edt(~others) if others.any() else np.full((H, W), 1e9)
        amp, k = f['ruffle']; Rx, Ry = f['R']; rmax = f['rmax']; ph = f.get('ruffle_ph', 0.)
        th = np.arctan2(yy - Ry, xx - Rx); t = np.hypot(xx - Rx, yy - Ry) / rmax
        h = amp * rmax * smoothstep(.12, 1., t) ** 1.3 * np.sin(k * th + ph + 1.3 * t) * smoothstep(0, 30, dO)
        f['ruf'] = ndimage.gaussian_filter(h, 2)
    def ruf(f, px, py):
        if 'ruf' not in f: return 0., 0., 0.
        h = f['ruf']; x = int(np.clip(px, 1, W - 2)); y = int(np.clip(py, 1, H - 2))
        return float(h[y, x]), float(h[y, x + 1] - h[y, x - 1]) / 2, float(h[y + 1, x] - h[y - 1, x]) / 2
    def rnorm(gx, gy, sd=1):
        n = np.array([gx, gy, float(sd)]); n = n / np.linalg.norm(n); return n.tolist()   # 面 z = sd*(..+S*h) の外向き

    for f in items:
        Rx, Ry = f['R']; rmax = f['rmax']
        if f['kind'] == 'mid':
            def place_m(px, py, sd, f=f):
                h, gx, gy = ruf(f, px, py)
                return P(px, py, h * S), rnorm(gx, gy), 0, (0, 0, 0)
            plate(f, place_m, 1)
            continue
        if f['kind'] == 'pect':                     # 胸ビレ：体の横に沿わせ、付け根を軸に開く
            m = f['M'] & body
            zf = float((surf(xx[m], yy[m]).max() if m.any() else surf(Rx, Ry)) * S + .006 * LEN); part = 4
        else:                                       # 腹ビレ：体の下に左右1枚ずつ、付け根を軸に外へ開く
            zf = float(max(surf(Rx, Ry - 6) * S * .8, .008 * LEN)); part = 5
        def place_f(px, py, sd, zf=zf, Rx=Rx, Ry=Ry, rmax=rmax, f=f):
            pv = P(Rx, Ry, sd * zf)
            fw = float(np.clip(np.hypot(px - Rx, py - Ry) / rmax, 0, 1))
            h, gx, gy = ruf(f, px, py)
            return P(px, py, sd * (zf + h * S)), rnorm(gx, gy, sd), fw, (pv[0], -pv[2], pv[1])
        plate(f, place_f, part, (1, -1))

    if gcv:
        sl = slot['gcover']; off = .0025 * LEN
        Mgd = ndimage.binary_dilation(Mg, iterations=4)
        ys, xs = np.where(Mgd); Gg = 6
        for side in (1, -1):
            vid = {}
            def gv(ix, iy):
                if (ix, iy) not in vid:
                    px = float(min(ix * Gg, W - 1)); py = float(min(iy * Gg, H - 1))
                    f0 = lambda x_, y_: float(surf(x_, y_)) * S
                    fx = -(f0(px + 1, py) - f0(px - 1, py)) / 2 / S; fy = -(f0(px, py + 1) - f0(px, py - 1)) / 2 / S
                    nn = np.array([-fx, -fy, side]); nn /= np.linalg.norm(nn)
                    zc_, hz_ = at(px)
                    col_ = (px - bx0) / (bx1 - bx0) * TW; row_ = np.arccos(np.clip((zc_ - py) / hz_, -1, 1)) / np.pi * TH
                    u_ = (sl[0] + np.clip(col_ - gc0, 0, gc1 - gc0 - 1)) / AW; v_ = (sl[1] + np.clip(row_ - gr0, 0, gr1 - gr0 - 1)) / AH
                    p = np.array(P(px, py, side * f0(px, py))) + nn * off
                    vid[(ix, iy)] = vert(p.tolist(), nn.tolist(), [float(u_), float(v_)], [7, float(Dg[int(py), int(px)] * S), 0])
                return vid[(ix, iy)]
            for iy in range(ys.min() // Gg, ys.max() // Gg + 1):
                for ix in range(xs.min() // Gg, xs.max() // Gg + 1):
                    if not Mgd[iy * Gg:(iy + 1) * Gg, ix * Gg:(ix + 1) * Gg].any(): continue
                    a, b, c, d = gv(ix, iy), gv(ix + 1, iy), gv(ix, iy + 1), gv(ix + 1, iy + 1)
                    idx.extend([a, c, b, b, c, d] if side > 0 else [a, b, c, b, d, c])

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

    # ちょうちん：おでこから伸びる竿、先の発光器（色素の帽子をかぶった透ける袋と、中の光）、垂れる糸、まわりの光
    # 部品 12＝竿、13＝中の光、14＝袋、15＝まわりの光、16＝糸。_FIN の 2 番目は竿の付け根からの割合（揺れに使う）
    def tube(Q, Rr, k, part, s0, s1, NS=10):
        T = np.gradient(Q, axis=0); T /= np.linalg.norm(T, axis=1, keepdims=True) + 1e-12
        N1 = np.cross(T[0], [0, 0, 1.] if abs(T[0][2]) < .9 else [0, 1., 0]); N1 /= np.linalg.norm(N1)
        first = len(pos)
        for q in range(len(Q)):
            N1 = N1 - T[q] * np.dot(N1, T[q]); N1 /= np.linalg.norm(N1) + 1e-12
            B1 = np.cross(T[q], N1); s_ = q / (len(Q) - 1)
            for jj in range(NS + 1):
                a2 = 2 * np.pi * jj / NS
                dv = N1 * np.cos(a2) + B1 * np.sin(a2)
                vert((Q[q] + dv * Rr[q]).tolist(), dv.tolist(), tuv(k, jj / NS, s_), [part, s0 + (s1 - s0) * s_, 0])
        for q in range(len(Q) - 1):
            for jj in range(NS):
                a, b = first + q * (NS + 1) + jj, first + q * (NS + 1) + jj + 1
                idx.extend([a, a + NS + 1, b, b, a + NS + 1, b + NS + 1])

    def blob(C, r, k, part, s, rfn=lambda th, ph: 1.0, NLA=18, NLO=28):
        first = len(pos)
        for i in range(NLA + 1):
            th = np.pi * i / NLA
            for j in range(NLO + 1):
                ph = 2 * np.pi * j / NLO
                n = np.array([np.sin(th) * np.cos(ph), np.cos(th), np.sin(th) * np.sin(ph)])
                vert((np.array(C) + n * r * rfn(th, ph)).tolist(), n.tolist(), tuv(k, j / NLO, i / NLA), [part, s, 0])
        for i in range(NLA):
            for j in range(NLO):
                a, b = first + i * (NLO + 1) + j, first + i * (NLO + 1) + j + 1
                idx.extend([a, b, a + NLO + 1, b, b + NLO + 1, a + NLO + 1])

    if cfg.get('lure'):
        lc = cfg['lure']
        pts = np.array([(x - X0, y - Y0) for x, y in lc['path']], float)
        seg = np.r_[0, np.cumsum(np.hypot(*np.diff(pts, axis=0).T))]
        ss = np.linspace(0, seg[-1], 64)
        Q = np.array([P(np.interp(s_, seg, pts[:, 0]), np.interp(s_, seg, pts[:, 1])) for s_ in ss])
        Q = np.stack([ndimage.gaussian_filter1d(Q[:, c], 2, mode='nearest') for c in range(3)], 1)
        tq = np.linspace(0, 1, len(Q))
        Rr = (lc['r'][0] + (lc['r'][1] - lc['r'][0]) * tq ** .6) * S
        Rr = Rr * (1 + .5 * np.exp(-(tq / .05) ** 2))           # 付け根は少し太く、おでこから生える
        tube(Q, Rr, 'stalk', 12, 0, 1, NS=12)
        bx_, by_, br = lc['ball']
        R0 = br * S
        Td = Q[-1] - Q[-4]; Td /= np.linalg.norm(Td)
        C = Q[-1] + Td * R0 * .62                               # 竿の先が袋の上にちょうど刺さる所
        # 中の光：袋の下寄りに、少し縦長
        blob(C + np.array([0, -.14 * R0, 0]), R0 * .38, 'glow', 13, 1, lambda th, ph: 1 + .15 * np.cos(th) ** 2, 12, 20)
        # 袋：竿の側がすぼまったしずく形。ふちが少しでこぼこ
        def bulb_r(th, ph):
            return (.78 + .22 * smoothstep(0, 1.4, th)) * (1 + .035 * np.sin(5 * ph + 1.3) * np.sin(th) + .025 * np.sin(9 * ph) * np.sin(th) ** 2)
        blob(C, R0 * .92, 'bulb', 14, 1, bulb_r)
        # 糸：袋の下から垂れて、先に小さな光の粒
        for ang, ln, curl, rr in lc.get('fil', []):
            a = np.radians(ang)
            d0 = np.array([np.sin(a) * .55, -1., np.cos(a) * .55]); d0 /= np.linalg.norm(d0)
            st = C + d0 * R0 * .82
            nq = 18; L_ = ln * S
            side = np.cross(d0, [0, 0, 1.]) if abs(d0[2]) < .9 else np.array([1., 0, 0]); side /= np.linalg.norm(side)
            Qf = np.array([st + d0 * L_ * u + side * L_ * curl * u * u + np.array([0, -.15, 0]) * L_ * u * u for u in np.linspace(0, 1, nq)])
            Rf = np.linspace(rr, rr * .35, nq) * S
            tube(Qf, Rf, 'fil', 16, 1, 1.6, NS=6)
            blob(Qf[-1], rr * 1.05 * S, 'glow', 13, 1.6, NLA=6, NLO=8)
        # まわりの光（ふちほど薄くなるのはシェーダー）
        blob(C, R0 * 2.2, 'halo', 15, 1, NLA=12, NLO=20)
        swim_lure = [float(v) for v in Q[0]] + [1.0]

    pos = np.array(pos, np.float32); nor = np.array(nor, np.float32); uv = np.array(uv, np.float32)
    fin = np.array(fin, np.float32); piv = np.array(piv, np.float32)
    idx = np.array(idx, np.uint32 if len(pos) > 65535 else np.uint16)
    swim = {'snout': LEN / 2, 'length': LEN, 'lambda': 1, 'freq': 2.4, 'amp': .72, 'env': [.015, -.07, .16], 'flat': False,
            'name': cfg['name'], 'photo': [837.5, 461.54, 31660], 'crafted': True, 'maker': 'fish_photo' if cfg['style'] == 'photo' and not cfg.get('picture') else 'fish_model'}   # 描き直したテクスチャなので、色の濃さを戻す補正はしない
    if cfg.get('lure'): swim['lure'] = swim_lure            # 竿の付け根（fish-kit.js の uLure：ここを軸に揺れる）
    if cfg.get('glow'): swim['glow'] = cfg['glow']          # 明るい所が少し光る（fish-kit.js の uGaming.w）
    swim.update(cfg.get('swim', {}))
    jaw = None
    if mo:
        jx, jy, _ = P(mo['joint'][0] - X0, mo['joint'][1] - Y0)
        swim['mouth'] = {'joint': [jx, jy], 'close': 0, 'upperPivot': [jx, jy], 'upperClose': 0, 'photoClose': 0}
        jaw = np.zeros((len(pos), 2), np.float32)
        for q, w_ in jawv.items(): jaw[q, 0] = w_
    if gcv:                                         # エラぶた（fish-kit.js：swim.gill があると呼吸に合わせて uGill で開く）
        def gl_(pts): return [[P(x - X0, y - Y0)[1], P(x - X0, y - Y0)[0]] for x, y in pts]
        swim['gill'] = {'edge': gl_(gcv['edge']), 'hinge': gl_(gcv['hinge']),
                        'top': max(P(0, y - Y0)[1] for _, y in gcv['poly']), 'bottom': min(P(0, y - Y0)[1] for _, y in gcv['poly'])}
    if DBG and jaw is not None: np.savez(os.path.join(DBG, key + '_mesh.npz'), pos=pos, idx=idx, jaw=jaw, fin=fin, joint=np.array(swim['mouth']['joint']))
    out = write_glb(key, swim, pos, nor, uv, fin, piv, idx, atlas_img, jaw)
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
