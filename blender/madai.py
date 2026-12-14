# マダイ（真鯛）を写真の比率から作る Blender スクリプト
# 形: 写真（側面）から測った背と腹の輪郭・厚み・ヒレの位置で作る
# 見た目: 体表テクスチャ（鱗・青い斑点・側線・エラぶた）を numpy で描く
# 実行: blender -b -P madai.py -- <出力フォルダ>
import bpy, bmesh, math, sys, os
import numpy as np
from mathutils import Vector

OUT = sys.argv[sys.argv.index("--") + 1]
os.makedirs(OUT, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scn = bpy.context.scene

# ---------- 写真から測った値（写真のピクセル座標: x右, y下） ----------
X0, Y0, L = 50.0, 420.0, 670.0          # 吻端と全長(px)
# 側面の輪郭（背の線 top / 腹の線 bot）
ST = [  # x,  top, bot, 半分の厚み
    (50, 416, 424, 3), (58, 396, 434, 10), (70, 372, 445, 17), (85, 349, 453, 23),
    (100, 330, 459, 28), (130, 300, 468, 35), (160, 279, 478, 41), (200, 259, 487, 45),
    (240, 247, 493, 47), (280, 242, 496, 47), (320, 241, 496, 45), (360, 246, 494, 42),
    (400, 256, 488, 38), (440, 269, 478, 33), (480, 286, 465, 27), (520, 306, 450, 21),
    (560, 331, 435, 15), (600, 364, 421, 10), (618, 372, 414, 7),
]
ST = np.array(ST, float)
def prof(x):
    return (np.interp(x, ST[:, 0], ST[:, 1]), np.interp(x, ST[:, 0], ST[:, 2]), np.interp(x, ST[:, 0], ST[:, 3]))

def P(px, py, y=0.0):  # 写真px → Blender座標 (X右, Z上, Yは厚み方向)
    return Vector(((px - X0) / L, y / L, (Y0 - py) / L))

# ---------- 体のメッシュ ----------
NU, NV = 140, 72
xs = np.linspace(50, 618, NU)
# 吻端側を細かく
xs = 50 + (618 - 50) * (np.linspace(0, 1, NU) ** 1.25)
bm = bmesh.new()
uvl = bm.loops.layers.uv.new("UV")
grid = []
for i, x in enumerate(xs):
    t, b, w = prof(x)
    c, h = (t + b) / 2, (b - t) / 2
    row = []
    for j in range(NV):
        th = j / NV * 2 * math.pi
        ct, s = math.cos(th), math.sin(th)
        py = c - h * ct                      # th=0 が背中
        # 鯛は平たく、背と腹は尖り気味（レンズ形の断面）
        yy = w * math.copysign(abs(s) ** 0.75, s) * (1 - 0.35 * ct * ct)
        row.append(bm.verts.new(P(x, py, yy)))
    grid.append(row)
faces = []
for i in range(NU - 1):
    for j in range(NV):
        j2 = (j + 1) % NV
        f = bm.faces.new((grid[i][j], grid[i + 1][j], grid[i + 1][j2], grid[i][j2]))
        for lp, (ii, jj) in zip(f.loops, ((i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1))):
            lp[uvl].uv = ((xs[ii] - 50) / (618 - 50), jj / NV)
# 尾の付け根と吻端を閉じる
for ring, rev in ((grid[-1], False), (grid[0], True)):
    cen = bm.verts.new(sum((v.co for v in ring), Vector()) / len(ring))
    for j in range(NV):
        a, b2 = ring[j], ring[(j + 1) % NV]
        f = bm.faces.new((a, cen, b2) if not rev else (b2, cen, a))
        for lp in f.loops:
            lp[uvl].uv = (1.0 if not rev else 0.0, 0.5)
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
me = bpy.data.meshes.new("Body"); bm.to_mesh(me); bm.free()
for p in me.polygons: p.use_smooth = True
body = bpy.data.objects.new("Body", me); scn.collection.objects.link(body)

# ---------- 体表テクスチャを描く ----------
TW, TH = 2048, 1024
u = (np.arange(TW) + .5) / TW
v = (np.arange(TH) + .5) / TH
U, V = np.meshgrid(u, v)
PX = 50 + (618 - 50) * U
T_, B_, W_ = prof(PX)
C_, H_ = (T_ + B_) / 2, (B_ - T_) / 2
TH_ = V * 2 * np.pi
PY = C_ - H_ * np.cos(TH_)
tt = (PY - T_) / np.maximum(B_ - T_, 1)     # 0=背 1=腹

def ss(a, b, x):
    k = np.clip((x - a) / (b - a), 0, 1); return k * k * (3 - 2 * k)
def mixc(a, b, k):
    return a * (1 - k[..., None]) + np.array(b) * k[..., None]
rng = np.random.default_rng(3)
def hash2(a, b):
    s = np.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - np.floor(s)
def vnoise(x, y):
    xi, yi = np.floor(x), np.floor(y); xf, yf = x - xi, y - yi
    a, b, c, d = hash2(xi, yi), hash2(xi + 1, yi), hash2(xi, yi + 1), hash2(xi + 1, yi + 1)
    uu, vv = xf * xf * (3 - 2 * xf), yf * yf * (3 - 2 * yf)
    return a + (b - a) * uu + (c - a) * vv + (a - b - c + d) * uu * vv

# 縦のグラデーション：背は濃い赤褐色、体側は銀ピンク、腹は白っぽい
col = np.zeros((TH, TW, 3))
col[:] = (0.40, 0.19, 0.17)
col = mixc(col, (0.55, 0.33, 0.30), ss(0.02, 0.32, tt))
col = mixc(col, (0.68, 0.52, 0.49), ss(0.32, 0.66, tt))
col = mixc(col, (0.82, 0.73, 0.70), ss(0.66, 0.97, tt))

# エラぶたの線（写真の (165,300)→(200,360)→(215,430)→(205,470)）
opY = np.array([290, 300, 360, 430, 470, 485]); opX = np.array([168, 170, 200, 215, 205, 198])
op_x = np.interp(PY, opY, opX)
head = ss(6, -6, PX - op_x)            # 1 = エラぶたより前（頭）
# 頭はなめらかでピンク寄り
col = mixc(col, (0.58, 0.38, 0.36), head * 0.25 * (1 - ss(0.7, 1, tt)))
# 前鰓蓋の線
pre_x = np.interp(PY, [300, 360, 420, 470], [150, 165, 178, 172])
col = mixc(col, (0.45, 0.25, 0.23), np.exp(-((PX - pre_x) / 2.2) ** 2) * 0.35 * (PY > 330))
# 鱗（頭以外）: ずらした格子、後ろ側の縁が暗い
S = 7.0
sy = PY / S; row_ = np.floor(sy)
sx = PX / S + 0.5 * (row_ % 2)
fx, fy = sx - np.floor(sx), sy - row_
d = np.hypot((fx - .25) * 1.0, (fy - .5) * 1.1)
edge = ss(.38, .52, d)
scale_mask = 1 - head * 0.55
shade = 1 - 0.22 * edge * scale_mask
glint = 1 + (0.02 + 0.08 * hash2(np.floor(sx) + 7, row_ + 3)) * (1 - ss(0, .3, d)) * scale_mask
col *= (shade * glint)[..., None]
# 青い斑点（マダイの特徴）: 鱗ごとにランダム、背側中心
cellid_x, cellid_y = np.floor(sx), row_
hsh = hash2(cellid_x, cellid_y)
dot = (hsh < 0.10) & (tt < 0.62) & (PX > 215) & (PX < 590)
dd = np.hypot(fx - .45, fy - .5)
dotk = dot * (1 - ss(.10, .17, dd)) * (1 - head) * (0.6 - 0.5 * tt)
col = mixc(col, (0.18, 0.48, 0.95), np.clip(dotk, 0, 1))
# 側線: 背の線に沿って弧を描く
ll = T_ + 0.20 * (B_ - T_)
col = mixc(col, (0.74, 0.58, 0.55), np.exp(-((PY - ll) / 1.4) ** 2) * 0.28 * (1 - head) * (PX > 210))
# エラぶたの縁を暗く
col = mixc(col, (0.30, 0.13, 0.12), np.exp(-((PX - op_x) / 3.0) ** 2) * 0.7 * (PY > 285))
# 目のまわり
ed = np.hypot(PX - 120, PY - 360)
col = mixc(col, (0.40, 0.22, 0.20), np.exp(-((ed - 25) / 4) ** 2) * 0.5)
# 唇はピンク
col = mixc(col, (0.80, 0.52, 0.50), ss(80, 58, PX) * ss(0.25, 0.45, tt))
# 口の線
mouth_y = np.interp(PX, [50, 66, 82], [421, 428, 433])
col = mixc(col, (0.25, 0.10, 0.10), np.exp(-((PY - mouth_y) / 1.4) ** 2) * ss(86, 80, PX) * 0.8)
# 尾の付け根に向かって赤み
col = mixc(col, (0.55, 0.22, 0.20), ss(520, 615, PX) * 0.35)
# 細かいムラ
n = vnoise(PX / 9, PY / 9) * 0.5 + vnoise(PX / 30, PY / 30) * 0.5
col *= (0.92 + 0.12 * n)[..., None]
col = np.clip(col, 0, 1)

def make_image(name, arr, non_color=False):
    img = bpy.data.images.new(name, TW, TH, alpha=False, float_buffer=False)
    rgba = np.ones((TH, TW, 4), np.float32)
    rgba[..., :3] = arr if arr.ndim == 3 else arr[..., None]
    img.pixels.foreach_set(rgba.ravel())
    if non_color: img.colorspace_settings.name = 'Non-Color'
    img.pack()
    return img
img_col = make_image("madai_color", col ** 2.2)   # sRGB→linear
height = (1 - edge) * scale_mask * 0.6 + 0.4
img_h = make_image("madai_height", height, True)

def bsdf_mat(name):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; b = nt.nodes["Principled BSDF"]
    return m, nt, b
m, nt, b = bsdf_mat("MadaiSkin")
tx = nt.nodes.new("ShaderNodeTexImage"); tx.image = img_col
nt.links.new(tx.outputs["Color"], b.inputs["Base Color"])
th_ = nt.nodes.new("ShaderNodeTexImage"); th_.image = img_h
bump = nt.nodes.new("ShaderNodeBump"); bump.inputs["Strength"].default_value = .35; bump.inputs["Distance"].default_value = .002
nt.links.new(th_.outputs["Color"], bump.inputs["Height"]); nt.links.new(bump.outputs["Normal"], b.inputs["Normal"])
b.inputs["Metallic"].default_value = .3
b.inputs["Roughness"].default_value = .45
for k in ("Coat Weight", "Clearcoat"):
    if k in b.inputs: b.inputs[k].default_value = .15
body.data.materials.append(m)
sub = body.modifiers.new("Sub", 'SUBSURF'); sub.levels = 1; sub.render_levels = 2

# ---------- ヒレ ----------
def fin_mat(name, base, dark, origin_rays=True, freq=60):
    m, nt, b = bsdf_mat(name)
    tc = nt.nodes.new("ShaderNodeTexCoord")
    mp = nt.nodes.new("ShaderNodeMapping"); mp.inputs["Rotation"].default_value = (math.pi / 2, 0, 0)
    gr = nt.nodes.new("ShaderNodeTexGradient"); gr.gradient_type = 'RADIAL'
    mul = nt.nodes.new("ShaderNodeMath"); mul.operation = 'MULTIPLY'; mul.inputs[1].default_value = freq
    sn = nt.nodes.new("ShaderNodeMath"); sn.operation = 'SINE'
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = .55; ramp.color_ramp.elements[0].color = (*base, 1)
    ramp.color_ramp.elements[1].position = 1.0; ramp.color_ramp.elements[1].color = (*dark, 1)
    nt.links.new(tc.outputs["Object"], mp.inputs["Vector"]); nt.links.new(mp.outputs["Vector"], gr.inputs["Vector"])
    nt.links.new(gr.outputs["Fac"], mul.inputs[0]); nt.links.new(mul.outputs[0], sn.inputs[0])
    nt.links.new(sn.outputs[0], ramp.inputs["Fac"]); nt.links.new(ramp.outputs["Color"], b.inputs["Base Color"])
    b.inputs["Roughness"].default_value = .35
    b.inputs["Alpha"].default_value = .9
    for k in ("Transmission Weight", "Transmission"):
        if k in b.inputs: b.inputs[k].default_value = .0
    try: m.surface_render_method = 'BLENDED'
    except Exception: pass
    return m

def fin(name, pts_px, origin_px, mat, y_off=0.0, thick=.0025, rot=None):
    """写真の輪郭点(px)からヒレを作る。origin はヒレの付け根（スジの放射中心）"""
    o = P(*origin_px)
    me = bpy.data.meshes.new(name); bm = bmesh.new()
    vs = [bm.verts.new(P(*p) - o) for p in pts_px]
    bm.faces.new(vs)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new(name, me); scn.collection.objects.link(ob)
    ob.location = o + Vector((0, y_off, 0))
    if rot: ob.rotation_euler = rot
    so = ob.modifiers.new("S", 'SOLIDIFY'); so.thickness = thick; so.offset = 0
    ob.data.materials.append(mat)
    return ob

red_fin = fin_mat("FinRed", (0.25, 0.055, 0.045), (0.09, 0.015, 0.012), freq=900)
tail_mat = fin_mat("TailRed", (0.21, 0.035, 0.028), (0.05, 0.007, 0.006), freq=1000)
pale_fin = fin_mat("FinPale", (0.45, 0.14, 0.11), (0.26, 0.07, 0.06), freq=800)

# 背ビレ：棘条部（高い・トゲ先がギザギザ）→ 軟条部（低い）
top = lambda x: float(prof(x)[0])
dpts = []
xs_d = np.linspace(255, 568, 40)
for k, x in enumerate(xs_d):
    tpos = (x - 255) / (568 - 255)
    if tpos < .62:
        hh = 62 * (1 - .55 * tpos) * (1 if tpos > .04 else tpos / .04)
        # トゲとトゲの間の膜はへこむ
        hh *= 1 - .28 * (math.sin(tpos * math.pi * 11 * 1.0) ** 2) * (tpos > .03)
    else:
        hh = 30 * (1 - .4 * ((tpos - .62) / .38) ** 1.5)
    dpts.append((x + hh * .35, top(x) - hh))
base_d = [(x, top(x) + 3) for x in xs_d[::-1]]
dor = fin("Dorsal", dpts + base_d, (330, 250), red_fin)
# 背ビレのトゲ（棘条）
spine_m, snt, sb = bsdf_mat("Spine"); sb.inputs["Base Color"].default_value = (0.20, 0.05, 0.04, 1); sb.inputs["Roughness"].default_value = .3
for k in range(12):
    tpos = k / 11 * .6 + .02
    x = 255 + tpos * (568 - 255)
    hh = 62 * (1 - .55 * tpos) * (1 if tpos > .04 else .5) + 4
    a, b2 = P(x, top(x) + 4), P(x + hh * .35, top(x) - hh)
    mid, dv = (a + b2) / 2, (b2 - a)
    bpy.ops.mesh.primitive_cone_add(vertices=6, radius1=.0028, radius2=.0004, depth=dv.length, location=mid)
    sp = bpy.context.active_object; sp.name = f"Spine{k}"
    sp.rotation_mode = 'QUATERNION'; sp.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(dv.normalized())
    sp.data.materials.append(spine_m)

# 尻ビレ
bot = lambda x: float(prof(x)[1])
xs_a = np.linspace(432, 548, 20)
apts = []
for x in xs_a:
    tpos = (x - 432) / 116
    hh = 34 * (1 - .5 * tpos) * min(1, tpos / .1 + .2)
    apts.append((x + hh * .55, bot(x) + hh))
fin("Anal", [(x, bot(x) - 3) for x in xs_a[::-1]] + apts, (470, 470), pale_fin)

# 尾ビレ（二叉形・後縁が黒っぽい）
tail_pts = [(610, 366), (640, 345), (675, 318), (708, 296), (700, 318), (680, 352), (658, 388),
            (682, 420), (704, 446), (712, 456), (676, 440), (640, 425), (610, 418)]
tail = fin("Caudal", tail_pts, (605, 392), tail_mat, thick=.003)

# 胸ビレ（長く尖る・体側に沿う）: 左右
pect = [(212, 398), (260, 395), (320, 402), (388, 414), (330, 418), (265, 426), (214, 430)]
pec_o = (214, 414)
for s in (-1, 1):
    w_here = float(prof(240)[2])
    ob = fin(f"Pectoral{'L' if s < 0 else 'R'}", pect, pec_o, pale_fin, y_off=s * (w_here * 0.98) / L)
    ob.rotation_euler = (0, -0.03, s * 0.12)
# 腹ビレ: 左右
pelv = [(244, 488), (275, 500), (330, 522), (300, 506), (250, 494)]
for s in (-1, 1):
    ob = fin(f"Pelvic{'L' if s < 0 else 'R'}", pelv, (246, 490), pale_fin, y_off=s * 0.012)
    ob.rotation_euler = (s * 0.35, 0, 0)

# ---------- 目 ----------
eye_m, ent, eb = bsdf_mat("Eye")
etc = ent.nodes.new("ShaderNodeTexCoord")
emp = ent.nodes.new("ShaderNodeMapping"); emp.inputs["Scale"].default_value = (1, 0, 1)
egr = ent.nodes.new("ShaderNodeTexGradient"); egr.gradient_type = 'SPHERICAL'
eramp = ent.nodes.new("ShaderNodeValToRGB")
el = eramp.color_ramp.elements
el[0].position = 0.0; el[0].color = (0.03, 0.01, 0.008, 1)
el[1].position = 0.12; el[1].color = (0.10, 0.04, 0.012, 1)
e3 = el.new(0.30); e3.color = (0.30, 0.15, 0.03, 1)
e4 = el.new(0.36); e4.color = (0.01, 0.01, 0.01, 1)
e5 = el.new(1.0); e5.color = (0.0, 0.0, 0.0, 1)
ent.links.new(etc.outputs["Object"], emp.inputs["Vector"]); ent.links.new(emp.outputs["Vector"], egr.inputs["Vector"])
ent.links.new(egr.outputs["Fac"], eramp.inputs["Fac"]); ent.links.new(eramp.outputs["Color"], eb.inputs["Base Color"])
eb.inputs["Roughness"].default_value = .12
for k in ("Coat Weight", "Clearcoat"):
    if k in eb.inputs: eb.inputs[k].default_value = .35
r_eye = 21 / L
ew = float(prof(120)[2]) / L
for s in (-1, 1):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=16, radius=1, location=P(120, 360, s * ew * 0.78 * L))
    e = bpy.context.active_object; e.name = "Eye"
    e.scale = (r_eye, r_eye * .3, r_eye)
    bpy.ops.object.shade_smooth()
    e.data.materials.append(eye_m)

# ---------- 全体をまとめて少し傾ける ----------
root = bpy.data.objects.new("Madai", None); scn.collection.objects.link(root)
for o in list(scn.collection.objects):
    if o is not root and o.parent is None: o.parent = root
root.location = (-0.49, 0, -0.07)

# ---------- ライティング・カメラ・背景 ----------
world = bpy.data.worlds.new("W"); scn.world = world; world.use_nodes = True
bg = world.node_tree.nodes["Background"]; bg.inputs["Color"].default_value = (0.012, 0.03, 0.05, 1); bg.inputs["Strength"].default_value = 1
def area(name, loc, rot, size, energy, color=(1, 1, 1)):
    d = bpy.data.lights.new(name, 'AREA'); d.shape = 'DISK'; d.size = size * 2.2; d.energy = energy; d.color = color
    o = bpy.data.objects.new(name, d); o.location = loc; o.rotation_euler = rot; scn.collection.objects.link(o)
area("Key", (-0.3, -1.2, 1.1), (math.radians(45), 0, math.radians(-15)), 1.2, 180, (1, .96, .9))
area("Fill", (0.8, -1.4, -0.2), (math.radians(95), 0, math.radians(30)), 1.5, 60, (.8, .9, 1))
area("Rim", (0.2, 1.2, 0.8), (math.radians(-50), 0, math.radians(180)), 1.0, 160, (.9, .95, 1))
area("Top", (0, 0, 1.4), (0, 0, 0), 1.6, 60)
# 背景の板（グラデーション）
bpy.ops.mesh.primitive_plane_add(size=8, location=(0, 1.2, 0), rotation=(math.pi / 2, 0, 0))
bgp = bpy.context.active_object
bm_, bnt, bbs = bsdf_mat("Backdrop")
bbs.inputs["Base Color"].default_value = (0.05, 0.11, 0.16, 1); bbs.inputs["Roughness"].default_value = 1
bgp.data.materials.append(bm_)

cam_d = bpy.data.cameras.new("Cam"); cam = bpy.data.objects.new("Cam", cam_d); scn.collection.objects.link(cam)
scn.camera = cam
r = scn.render
r.engine = 'CYCLES'
scn.cycles.samples = 96
scn.cycles.use_denoising = True
r.resolution_x, r.resolution_y = 1600, 900
r.film_transparent = False
try: scn.view_settings.view_transform = 'AgX'
except Exception: scn.view_settings.view_transform = 'Filmic'
scn.view_settings.look = 'None'

def shoot(name, loc, target, lens=50, ortho=None):
    cam.location = loc
    d = (Vector(target) - Vector(loc))
    cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    if ortho:
        cam_d.type = 'ORTHO'; cam_d.ortho_scale = ortho
    else:
        cam_d.type = 'PERSP'; cam_d.lens = lens
    r.filepath = os.path.join(OUT, name)
    bpy.ops.render.render(write_still=True)
    print("RENDERED", r.filepath)

# 1) 写真と同じ真横（比較用） 2) 斜め前からの見栄えカット
shoot("madai_side.png", (0, -3, 0.0), (0, 0, 0.0), ortho=1.25)
root.rotation_euler = (0, 0, math.radians(-22))
shoot("madai_34.png", (-0.30, -1.95, 0.35), (0.02, 0, 0.0), lens=50)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, "madai.blend"))
