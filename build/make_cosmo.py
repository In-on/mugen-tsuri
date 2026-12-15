# コスモグッピーを、見本の絵（横向きの魚）の形と見た目そのままに作る。
# 1. 見本の絵から白い背景を抜いて魚を切り抜く（これがそのまま魚の表面の絵になる）
# 2. 体の輪郭から丸みのある立体の体を作り、ヒレ（背びれ・尾びれ・腹側のヒレ）は輪郭どおりの薄い板にする
# 3. Fish Kit の「手作りの魚」（crafted）の形で glb に書き出す（泳ぐ動き・ヒレのなびきはキットが付ける）
# 実行: python make_cosmo.py <見本の絵> <出力glb> [確認用の絵の出力フォルダ]
import sys, os, io, json, struct, math
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage

src, out_glb = sys.argv[1:3]
dbg = sys.argv[3] if len(sys.argv) > 3 else None

# ---------- 1. 切り抜き ----------
img = Image.open(src).convert('RGB')
X0, Y0, X1, Y1 = 790, 70, 2016, 902          # 横向きの魚のまわり（見本の絵の座標）
crop = np.asarray(img.crop((X0, Y0, X1, Y1)), float)
H, W = crop.shape[:2]
dist = np.sqrt(((255 - crop) ** 2).sum(2))   # 白からどれだけ離れているか
solid = ndimage.binary_fill_holes(ndimage.binary_closing(dist > 28, iterations=3))
lab, n = ndimage.label(solid)
solid = lab == (np.argmax(ndimage.sum(solid, lab, range(1, n + 1))) + 1)
# 切り抜いた形の内側は不透明、ふちだけ少しぼかす（ヒレの透け感はキットが付ける）
solid = ndimage.binary_erosion(solid, iterations=1)
alpha = np.clip(ndimage.gaussian_filter(solid * 1.0, 1.2) * 1.6 - .3, 0, 1)

# 体の輪郭（見本の絵の座標で、口先→背中→尾の付け根→おなか）
BODY = [(800, 420), (812, 395), (835, 372), (870, 352), (920, 335), (970, 328), (1000, 327), (1050, 332), (1100, 342),
        (1150, 356), (1200, 372), (1250, 390), (1290, 402), (1330, 410), (1345, 430), (1340, 462), (1320, 482),
        (1280, 487), (1240, 497), (1200, 510), (1150, 525), (1100, 535), (1040, 542), (990, 543), (950, 538),
        (900, 522), (860, 500), (830, 478), (812, 455), (802, 437)]
bm = Image.new('L', (W, H), 0)
ImageDraw.Draw(bm).polygon([(x - X0, y - Y0) for x, y in BODY], fill=255)
body = ndimage.binary_dilation(np.asarray(bm) > 127, iterations=8) & solid  # 輪郭の少しのずれは切り抜きの形に合わせる

rgb = crop.copy()
# 見えない所の色を外へにじませる（ふちに白い線が出ないように）
for _ in range(12):
    m = ndimage.binary_erosion(solid, iterations=3) if _ == 0 else m2
    blur = np.stack([ndimage.uniform_filter(rgb[..., c] * m, 5) for c in range(3)], -1)
    wsum = ndimage.uniform_filter(m * 1.0, 5)[..., None]
    rgb = np.where(m[..., None], rgb, np.where(wsum > 0, blur / np.maximum(wsum, 1e-6), rgb))
    m2 = m | (wsum[..., 0] > 0)
atlas = np.dstack([rgb, alpha * 255]).round().astype(np.uint8)
atlas_img = Image.fromarray(atlas, 'RGBA')

# ---------- 2. 形 ----------
LEN = .05                                    # キットの寸法（全長）
px0, px1 = 800, 2004                          # 口先・尾の先
S = LEN / (px1 - px0)
CX = (px0 + px1) / 2
CY = 430
def P(px, py, z=0.0): return [(CX - px) * S, (CY - py) * S, z]   # 頭が +X、上が +Y
def UV(px, py): return [(px - X0) / W, (py - Y0) / H]

pos, nor, uv, fin = [], [], [], []
idx = []
def vert(p, n, t, f):
    pos.append(p); nor.append(n); uv.append(t); fin.append(f); return len(pos) - 1

# 体：横の輪郭の上下から、断面がだ円の立体を作る（左右どちらにも見本の絵を貼る）
cols = body.any(0)
bx0, bx1 = np.where(cols)[0][[0, -1]]
NU, NV = 90, 48
rows = []
for i in range(NU + 1):
    t = i / NU
    x = bx0 + (bx1 - bx0) * t
    xi = int(round(min(max(x, bx0), bx1)))
    ys = np.where(body[:, xi])[0]
    top, bot = ys.min() + Y0, ys.max() + Y0
    zc, hz = (top + bot) / 2, (bot - top) / 2
    k = .95 - .5 * t                          # 頭は丸く、尾に向かって平たく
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
# 口先と尾の付け根のふた
for ring, cx in ((rows[0], bx0), (rows[-1], bx1)):
    xi = int(cx); ys = np.where(body[:, xi])[0]
    cen = vert(P(cx + X0, (ys.min() + ys.max()) / 2 + Y0), [1 if ring is rows[0] else -1, 0, 0], UV(cx + X0, (ys.min() + ys.max()) / 2 + Y0), [0, 0, 0])
    for j in range(NV):
        idx += [cen, ring[j], ring[(j + 1) % NV]] if ring is rows[0] else [cen, ring[(j + 1) % NV], ring[j]]

# ヒレ：切り抜いた形から体を除き、ひとつずつ板にする（付け根は体に少し入れる）
fins = ndimage.binary_opening(solid & ~body, iterations=5)
fl, fn = ndimage.label(fins)
# ひとつずつ分けてから、付け根を体の中へ 10px 伸ばす
grow = ndimage.grey_dilation(fl, size=21)
fl = np.where(fl > 0, fl, np.where(body & ndimage.binary_erosion(body, iterations=0), 0, 0))
fl = np.where((fl == 0) & body & (grow > 0) & ~ndimage.binary_erosion(body, iterations=10), grow, fl)
fins = fl > 0
G = 10                                        # 板の網目の細かさ（px）
plates = []
for k in range(1, fn + 1):
    m = fl == k
    if m.sum() < 3000: continue
    ys, xs = np.where(m)
    plates.append((m, xs.mean() + X0, ys.mean() + Y0))

def plate(m, place):
    """m の形の板。place(px, py) -> 3D 座標と法線"""
    mm = ndimage.binary_dilation(m, iterations=G)
    ys, xs = np.where(mm)
    gx0, gx1, gy0, gy1 = xs.min() // G, xs.max() // G + 1, ys.min() // G, ys.max() // G + 1
    vid = {}
    def v(ix, iy):
        if (ix, iy) not in vid:
            px, py = min(ix * G, W - 1) + X0, min(iy * G, H - 1) + Y0
            p, n = place(px, py)
            vid[(ix, iy)] = vert(p, n, UV(px, py), [1, 0, 0])
        return vid[(ix, iy)]
    for iy in range(gy0, gy1):
        for ix in range(gx0, gx1):
            cell = mm[iy * G:(iy + 1) * G, ix * G:(ix + 1) * G]
            if not cell.any(): continue
            a, b, c, d = v(ix, iy), v(ix + 1, iy), v(ix, iy + 1), v(ix + 1, iy + 1)
            idx.extend([a, c, b, b, c, d])

# 体の幅（腹側のヒレを体の横に付けるため）
def half_width(px):
    xi = int(np.clip(px - X0, bx0, bx1)); ys = np.where(body[:, xi])[0]
    t = (xi - bx0) / (bx1 - bx0)
    return (ys.max() - ys.min()) / 2 * (.95 - .5 * t)

for m, mx, my in plates:
    if my > 520 and mx < 1300:
        # 腹側のヒレ：左右1枚ずつ、体の下の横から外へ少し開く
        ys, xs = np.where(m)
        base_y = 536
        for side in (1, -1):
            ang = math.radians(28) * side
            def place(px, py, ang=ang, side=side):
                hw = half_width(1060) * .55 * S
                r = (py - base_y) * S
                y = (CY - base_y) * S - r * math.cos(ang)
                z = side * hw + r * math.sin(abs(ang)) * side
                dy, dz = -math.cos(ang), math.sin(abs(ang)) * side
                return [(CX - px) * S, y, z], [0, -dz, dy]
            plate(m, place)
    else:
        plate(m, lambda px, py: (P(px, py), [0, 0, 1]))

pos = np.array(pos, np.float32); nor = np.array(nor, np.float32); uv = np.array(uv, np.float32)
fin = np.array(fin, np.float32); piv = np.zeros_like(pos)
idx = np.array(idx, np.uint32 if len(pos) > 65535 else np.uint16)
print('verts', len(pos), 'tris', len(idx) // 3, 'plates', len(plates), 'bounds', pos.min(0), pos.max(0))

# ---------- 3. glb ----------
buf = io.BytesIO(); views = []; accs = []
def add(arr, target=None, typ=None, ctype=5126, minmax=False):
    while buf.tell() % 4: buf.write(b'\0')
    off = buf.tell(); b = arr.tobytes(); buf.write(b)
    v = {'buffer': 0, 'byteOffset': off, 'byteLength': len(b)}
    if target: v['target'] = target
    views.append(v)
    if typ is None: return len(views) - 1
    a = {'bufferView': len(views) - 1, 'componentType': ctype, 'count': int(arr.shape[0] if arr.ndim > 1 else arr.size), 'type': typ}
    if minmax: a['min'] = arr.min(0).tolist(); a['max'] = arr.max(0).tolist()
    accs.append(a); return len(accs) - 1
aF = add(fin, 34962, 'VEC3'); aP = add(piv, 34962, 'VEC3')
aX = add(pos, 34962, 'VEC3', minmax=True); aN = add(nor, 34962, 'VEC3'); aU = add(uv, 34962, 'VEC2')
aI = add(idx, 34963, 'SCALAR', 5125 if idx.dtype == np.uint32 else 5123)
wb = io.BytesIO(); atlas_img.save(wb, 'WEBP', quality=90, method=6)
vImg = add(np.frombuffer(wb.getvalue(), np.uint8))
while buf.tell() % 4: buf.write(b'\0')
swim = {'snout': LEN / 2, 'length': LEN, 'lambda': 1, 'freq': 2.4, 'amp': .72, 'env': [.015, -.07, .16], 'flat': False,
        'name': 'コスモグッピー', 'photo': [837.5, 461.54, 31660], 'crafted': True}
j = {'asset': {'version': '2.0', 'generator': 'mugen-tsuri make_cosmo.py'},
     'scene': 0, 'scenes': [{'nodes': [0]}],
     'nodes': [{'mesh': 0, 'name': 'cosmoguppy', 'extras': {'swim': swim}}],
     'meshes': [{'name': 'cosmoguppy', 'primitives': [{'attributes': {'_FIN': aF, '_PIV': aP, 'POSITION': aX, 'NORMAL': aN, 'TEXCOORD_0': aU}, 'indices': aI, 'material': 0}]}],
     'materials': [{'name': 'cosmoguppy', 'alphaMode': 'BLEND', 'doubleSided': True, 'pbrMetallicRoughness': {'baseColorTexture': {'index': 0}, 'metallicFactor': 0, 'roughnessFactor': .4}}],
     'textures': [{'sampler': 0, 'extensions': {'EXT_texture_webp': {'source': 0}}}],
     'samplers': [{'magFilter': 9729, 'minFilter': 9987}],
     'images': [{'bufferView': vImg, 'mimeType': 'image/webp', 'name': 'cosmoguppy_atlas'}],
     'extensionsUsed': ['EXT_texture_webp'],
     'accessors': accs, 'bufferViews': views, 'buffers': [{'byteLength': buf.tell()}]}
js = json.dumps(j, ensure_ascii=False).encode()
js += b' ' * (-len(js) % 4)
bb = buf.getvalue()
with open(out_glb, 'wb') as f:
    f.write(struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(bb)))
    f.write(struct.pack('<II', len(js), 0x4E4F534A)); f.write(js)
    f.write(struct.pack('<II', len(bb), 0x004E4942)); f.write(bb)
# 図鑑の画像：切り抜いた絵をそのまま使う（ほかの魚と同じく頭を右に向け、360x240 に収める）
thumb_out = os.path.join(os.path.dirname(out_glb), '..', '..', 'thumbs', 'cosmoguppy.webp')
th = atlas_img.transpose(Image.FLIP_LEFT_RIGHT)
th = th.crop(th.getbbox())
k = min(340 / th.width, 224 / th.height)
th = th.resize((round(th.width * k), round(th.height * k)), Image.LANCZOS)
canvas = Image.new('RGBA', (360, 240), (0, 0, 0, 0))
canvas.alpha_composite(th, ((360 - th.width) // 2, (240 - th.height) // 2))
canvas.save(thumb_out, 'WEBP', quality=86, method=6)
print('thumb', os.path.normpath(thumb_out))
if dbg:
    os.makedirs(dbg, exist_ok=True)
    bg = Image.new('RGBA', atlas_img.size, (40, 40, 60, 255)); bg.alpha_composite(atlas_img); bg.convert('RGB').save(os.path.join(dbg, 'atlas.png'))
    vis = Image.fromarray((body * 120 + fins * 255).astype(np.uint8)); vis.save(os.path.join(dbg, 'parts.png'))
print('wrote', out_glb, os.path.getsize(out_glb))
