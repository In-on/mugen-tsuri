# Blender script: 深い森の秘境の湖（地形・湖底・滝・広葉樹・茂み・シダ・草花・岩・桟橋）と釣り竿 -> GLB
# 手順: ① 地形と湖・滝 → ② 植物（インスタンス配置）→ ③ 桟橋と小物 → ④ 釣りスポット
# 座標: X 右, Y 湖の奥（北）, Z 上。桟橋の先端 (0,0) が最初の立ち位置
# run: blender -b -P build_forest.py -- <out.glb>
import bpy, bmesh, math, random, sys
from mathutils import Vector, Matrix, Euler, noise

out = sys.argv[sys.argv.index("--") + 1]
random.seed(11)
bpy.ops.wm.read_factory_settings(use_empty=True)
scn = bpy.context.scene

def mat(name, color, rough=0.8, metal=0.0, vcol=False):
    m = bpy.data.materials.get(name)
    if m: return m
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes.get("Principled BSDF")
    b.inputs["Base Color"].default_value = (*color, 1); b.inputs["Roughness"].default_value = rough; b.inputs["Metallic"].default_value = metal
    if vcol:
        n = m.node_tree.nodes.new("ShaderNodeVertexColor"); n.layer_name = "Col"
        m.node_tree.links.new(n.outputs["Color"], b.inputs["Base Color"])
    return m

def link(obj, parent=None):
    scn.collection.objects.link(obj)
    if parent: obj.parent = parent
    return obj

def box(name, size, loc, material, rot=(0, 0, 0), parent=None):
    me = bpy.data.meshes.new(name); bm = bmesh.new(); bmesh.ops.create_cube(bm, size=2.0)
    for v in bm.verts: v.co = Vector((v.co.x * size[0], v.co.y * size[1], v.co.z * size[2]))
    bm.to_mesh(me); bm.free(); me.materials.append(material)
    o = link(bpy.data.objects.new(name, me), parent); o.location = loc; o.rotation_euler = rot; return o

def cyl(name, r1, r2, depth, loc, material, seg=16, rot=(0, 0, 0), parent=None):
    me = bpy.data.meshes.new(name); bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r1, radius2=r2, depth=depth)
    bm.to_mesh(me); bm.free(); me.materials.append(material)
    for p in me.polygons: p.use_smooth = True
    o = link(bpy.data.objects.new(name, me), parent); o.location = loc; o.rotation_euler = rot; return o

def torus(name, R, r, loc, material, rot=(0, 0, 0), parent=None):
    bpy.ops.mesh.primitive_torus_add(major_radius=R, minor_radius=r, major_segments=24, minor_segments=8, location=loc, rotation=rot)
    o = bpy.context.active_object; o.name = name; o.data.materials.append(material)
    if parent: o.parent = parent
    return o

# ---------------- materials ----------------
wood = mat("Wood", (0.42, 0.29, 0.18), 0.85)
woodDark = mat("WoodDark", (0.22, 0.15, 0.10), 0.9)
iron = mat("Iron", (0.12, 0.12, 0.13), 0.45, 0.8)
rope = mat("Rope", (0.62, 0.52, 0.36), 0.95)
cork = mat("Cork", (0.58, 0.42, 0.26), 0.9)
blank = mat("RodBlank", (0.05, 0.07, 0.12), 0.25, 0.3)
reelM = mat("Reel", (0.75, 0.76, 0.8), 0.3, 1.0)
gold = mat("Gold", (0.9, 0.65, 0.2), 0.3, 1.0)
glass = mat("LampGlass", (1.0, 0.85, 0.5), 0.1)
terrainM = mat("Terrain", (1, 1, 1), 0.95, vcol=True)
vegM = mat("Veg", (1, 1, 1), 0.9, vcol=True)          # 木・茂み（片面）
barkM = mat("Bark", (1, 1, 1), 0.95, vcol=True)       # 幹と枝（ゲーム側で木の皮の写真を貼る）
leafM = mat("Leaf", (1, 1, 1), 0.8, vcol=True)        # 葉のかたまり（葉の写真を切り抜いた板。ゲーム側で葉の絵を貼る）
vegDS = mat("VegDS", (1, 1, 1), 0.9, vcol=True)       # シダ・草・花びら（両面）
rockM = mat("Rock", (1, 1, 1), 0.95, vcol=True)
crystalM = mat("Crystal", (0.45, 0.6, 1.0), 0.15)
fallM = mat("Waterfall", (0.85, 0.95, 1.0), 0.2)

def lin(c): return tuple(((v / 255) ** 2.2) for v in c)
def mixc(a, b, t): t = max(0, min(1, t)); return tuple(a[i] * (1 - t) + b[i] * t for i in range(3))
def mulc(a, k): return tuple(min(1, v * k) for v in a)
def sm(a, b, x):
    t = min(1, max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t)
def fbm(x, y, o=4):
    s, a, f = 0.0, 1.0, 1.0
    for i in range(o): s += a * noise.noise(Vector((x * f, y * f, i * 7.31))); a *= .5; f *= 2.03
    return s

# ---- 頂点カラー付きメッシュを組み立てる小道具 ----
class VB:
    def __init__(self, name):
        self.name = name; self.bm = bmesh.new(); self.col = self.bm.loops.layers.color.new("Col"); self.uv = None
    def paint(self, faces, color, per_vert=True):
        cache = {}
        for f in faces:
            fc = None
            for l in f.loops:
                if not callable(color): c = color
                elif per_vert:
                    v = l.vert
                    if v not in cache: cache[v] = color(v.co, v.normal)
                    c = cache[v]
                else:
                    if fc is None: fc = color(f.calc_center_median(), f.normal)
                    c = fc
                l[self.col] = (*c, 1)
    def _vf(self, verts): return {f for v in verts for f in v.link_faces}
    def seg(self, p, q, r1, r2, color, sg=7):
        p, q = Vector(p), Vector(q); d = q - p
        m = Matrix.Translation((p + q) / 2) @ d.to_track_quat('Z', 'Y').to_matrix().to_4x4()
        res = bmesh.ops.create_cone(self.bm, cap_ends=False, segments=sg, radius1=r1, radius2=r2, depth=d.length, matrix=m)
        self.bm.normal_update(); self.paint(self._vf(res['verts']), color)
    def ico(self, r, m, color, sub=2, rough=0.25, seed=0, freq=1.6):
        res = bmesh.ops.create_icosphere(self.bm, subdivisions=sub, radius=r, matrix=Matrix.Identity(4))
        for v in res['verts']:
            v.co *= 1 + rough * noise.noise(v.co * (freq / r) + Vector((seed, seed * 2.1, seed * .7)))
            v.co = m @ v.co
        self.bm.normal_update(); self.paint(self._vf(res['verts']), color)
        return res['verts']
    def strip(self, pts, side, widths, color):
        # pts に沿った帯（両側に widths だけ広げる）
        vs = []
        for p, w in zip(pts, widths):
            p = Vector(p); vs.append((self.bm.verts.new(p - side * w), self.bm.verts.new(p + side * w)))
        fs = []
        for i in range(len(vs) - 1):
            a, b = vs[i]; c, d = vs[i + 1]
            fs.append(self.bm.faces.new((a, b, d, c)))
        self.bm.normal_update(); self.paint(fs, color)
    def card(self, c, up, side, w, h, u0, color):
        # 葉の写真の板（下の辺の中央が c。up 方向へ h、横に w）。UV は葉の絵の左半分か右半分
        if self.uv is None: self.uv = self.bm.loops.layers.uv.new("UVMap")
        c = Vector(c); a = c - side * w / 2; b = c + side * w / 2
        vs = [self.bm.verts.new(a), self.bm.verts.new(b), self.bm.verts.new(b + up * h), self.bm.verts.new(a + up * h)]
        f = self.bm.faces.new(vs); f.material_index = 1
        for l, uv in zip(f.loops, [(u0, 0), (u0 + .5, 0), (u0 + .5, 1), (u0, 1)]): l[self.uv].uv = uv
        for l, k in zip(f.loops, [0, 0, 1, 1]): l[self.col] = (*color(k), 1)
        return f
    def done(self, mat_, smooth=True, parent=None, mat2=None):
        me = bpy.data.meshes.new(self.name); self.bm.normal_update(); self.bm.to_mesh(me); self.bm.free()
        for p in me.polygons: p.use_smooth = smooth
        me.materials.append(mat_)
        if mat2: me.materials.append(mat2)
        return link(bpy.data.objects.new(self.name, me), parent)

def M(loc=(0, 0, 0), rot=(0, 0, 0), s=1.0):
    sc = (s,) * 3 if not isinstance(s, tuple) else s
    return Matrix.Translation(Vector(loc)) @ Euler(rot).to_matrix().to_4x4() @ Matrix.Diagonal((*sc, 1))

# ======================= ① 地形・湖・滝 =======================
LC = (0.0, 17.0); RX, RY = 27.0, 23.0
def wob(a): return 1 + .07 * math.sin(3 * a + .5) + .05 * math.sin(5 * a + 2) + .03 * math.sin(9 * a)
def lake_s(x, y):
    dx = (x - LC[0]) / RX; dy = (y - LC[1]) / RY
    return math.hypot(dx, dy) / wob(math.atan2(dy, dx)) - 1
def shore(th, off=0.0):
    """角度 th の方向の岸の点。off>0 で陸側へ、off<0 で湖側へ（m）"""
    k = .5
    while lake_s(LC[0] + math.cos(th) * RX * k, LC[1] + math.sin(th) * RY * k) < 0: k += .002
    p = Vector((LC[0] + math.cos(th) * RX * k, LC[1] + math.sin(th) * RY * k, 0))
    d = Vector((math.cos(th) * RX, math.sin(th) * RY, 0)).normalized()
    return p + d * off, d

# 釣りスポット（立つ場所を先に決めて、地形を平らにならす）
SPOTS = []   # (name, pos, look, base_h)
FLATS = []   # (x, y, r, h)
FALL_X, FALL2_X = 3.0, -14.0
p1, d1 = shore(math.radians(195), -1.2)   # 西の岩場（湖に少し出た平たい岩の上）
p2, d2 = shore(math.radians(-18), 1.4)    # 東の草地
p3, d3 = shore(math.radians(52), 1.3)     # 北東の大樹の下
FLATS += [(p2.x, p2.y, 3.2, .45), (p3.x, p3.y, 3.2, .5), (0, -10.5, 5, .55)]

def H(x, y):
    s = lake_s(x, y)
    hin = -.3 - 2.9 * sm(0, .6, -s) + .35 * fbm(x * .12, y * .12, 2)
    hout = .32 + 1.1 * sm(0, .3, s) + 2.6 * fbm(x * .035 + 3, y * .035, 4) * sm(.05, .7, s) + 10 * sm(.6, 3.4, s) ** 1.4
    h = hin + (hout - hin) * sm(-.02, .02, s)
    # 奥の崖（主の滝が落ちる）
    cl = sm(38.5, 42.0, y) * sm(24, 11, abs(x - FALL_X))
    h += 6.8 * cl
    h -= .9 * sm(2.6, .8, abs(x - FALL_X)) * sm(41.5, 44, y)          # 滝の上の流れの溝
    # 北西の小さな段（小さい滝）
    c2 = sm(33.5, 36.5, y) * sm(8, 3.5, abs(x - FALL2_X)) * (1 - cl)
    h += 3.2 * c2 - .5 * sm(1.6, .5, abs(x - FALL2_X)) * sm(36, 38, y) * c2
    for fx, fy, r, fh in FLATS:
        d = math.hypot(x - fx, y - fy)
        h += (fh - h) * sm(r, r * .45, d)
    return h

# 地形メッシュ（中心が細かく、外側ほど粗いグリッド）
NG = 150
def gx(u):
    t = 2 * u - 1; return 165 * (.33 * t + .67 * t ** 3)
def gy(u):
    t = 2 * u - 1; return 25 + 160 * (.33 * t + .67 * t ** 3)
GRASS = lin((84, 142, 52)); GRASS2 = lin((118, 168, 62)); FOREST = lin((52, 92, 40)); DIRT = lin((146, 118, 82))
SAND = lin((206, 196, 150)); WETS = lin((112, 104, 80)); BED = lin((112, 176, 156)); BEDD = lin((64, 136, 136))
ROCKC = lin((132, 130, 122)); MOSS = lin((92, 140, 58))
def on_path(x, y, s):
    if abs(x) < 1.3 and -34 < y < -7: return 1
    near_fall = y > 33 and (abs(x - FALL_X) < 14 or abs(x - FALL2_X) < 7)
    return 0 if near_fall else sm(.035, .015, abs(s - .16))
def tcol(co, n):
    x, y, z = co; s = lake_s(x, y)
    r = noise.noise(Vector((x * .45, y * .45, 3))) ; r2 = noise.noise(Vector((x * 1.7, y * 1.7, 9)))
    if s < -.01 or z < -.05:
        k = sm(-.25, -.02, z)                          # 浅いほど明るい砂
        c = mixc(mixc(BEDD, BED, sm(-3.0, -1.0, z)), SAND, k * .8)
        c = mixc(c, mulc(c, 1.35), sm(.35, .6, r2))    # 小石のまだら
        return c
    g = mixc(GRASS, GRASS2, sm(-.3, .5, r)); g = mixc(g, FOREST, sm(.25, 1.1, s) * .8 + .15 * r2)
    c = mixc(WETS, g, sm(.0, .06, s))
    c = mixc(c, DIRT, on_path(x, y, s) * sm(.0, .03, s) * (.85 + .15 * r2))
    if n.z < .8: c = mixc(c, mixc(ROCKC, MOSS, sm(.55, .78, n.z) * .7 + .2 * r), sm(.8, .62, n.z))
    return mulc(c, .92 + .16 * r2)

tb = VB("Terrain")
verts = []
for j in range(NG + 1):
    row = []
    for i in range(NG + 1):
        x, y = gx(i / NG), gy(j / NG)
        row.append(tb.bm.verts.new((x, y, H(x, y))))
    verts.append(row)
fs = []
for j in range(NG):
    for i in range(NG):
        fs.append(tb.bm.faces.new((verts[j][i], verts[j][i + 1], verts[j + 1][i + 1], verts[j + 1][i])))
tb.bm.normal_update(); tb.paint(fs, tcol)
tb.done(terrainM, True)

# ---- 滝（地形の上をなぞるリボン）----
def waterfall(name, x0, w, y0, y1, n=26, lift=.3, curve=0.0):
    me = bpy.data.meshes.new(name); b = bmesh.new(); uv = b.loops.layers.uv.new("UVMap")
    rows = []
    for i in range(n + 1):
        t = i / n; y = y0 + (y1 - y0) * t
        x = x0 + curve * math.sin(t * math.pi)
        z = max(H(x, y) + lift, -.05)
        ww = w * (1 + .45 * t * t)
        rows.append([b.verts.new((x - ww / 2, y, z)), b.verts.new((x + ww / 2, y, z))])
    for i in range(n):
        f = b.faces.new((rows[i][0], rows[i][1], rows[i + 1][1], rows[i + 1][0]))
        for l, (u, v) in zip(f.loops, [(0, i), (1, i), (1, i + 1), (0, i + 1)]): l[uv].uv = (u, v / n * 4)
    b.normal_update(); b.to_mesh(me); b.free(); me.materials.append(fallM)
    o = link(bpy.data.objects.new(name, me))
    e = link(bpy.data.objects.new("FallBase_" + name, None)); e.location = (x0, y1 + 1.5, .3)
    return o
waterfall("Waterfall0", FALL_X, 4.2, 47, 37.2, 30)
waterfall("Waterfall1", FALL2_X, 2.0, 40, 32.0, 20, lift=.22)
# 滝の上の小川
waterfall("Waterfall2", FALL_X, 2.6, 70, 47.2, 24, lift=.18, curve=2.5)

# ======================= ② 植物・岩（インスタンス）=======================
def lump_col(base, light, dark, seed):
    def f(co, n):
        r = noise.noise(co * 1.9 + Vector((seed, 0, 0)))
        c = mixc(dark, base, sm(-.7, .3, n.z + .25 * r))
        c = mixc(c, light, sm(.35, .95, n.z) * (.55 + .45 * r))
        return mulc(c, .9 + .2 * noise.noise(co * 6.0))
    return f
BARK = lin((92, 72, 54)); BARKD = lin((58, 46, 36)); BARKM = lin((86, 112, 52))
def bark(co, n):
    # 写真の木の皮に掛ける色（根元はコケで少し緑に）
    r = noise.noise(co * Vector((3, 3, .6)))
    c = mixc((.78, .76, .74), (1, 1, 1), .5 + .5 * r)
    return mixc(c, (.62, .78, .45), sm(1.4, .2, co.z) * .6)
LEAF = [(lin((74, 138, 44)), lin((168, 206, 78)), lin((30, 72, 30))),
        (lin((62, 124, 46)), lin((140, 196, 74)), lin((26, 64, 32))),
        (lin((88, 146, 40)), lin((190, 214, 86)), lin((36, 78, 28))),
        (lin((56, 112, 52)), lin((120, 180, 82)), lin((22, 56, 34)))]

def leaf_cards(v, c, rr, sq, n, size, seed):
    # 葉のかたまり：中心から外向きに、葉の写真の板を重ねて丸い樹冠にする（内側・下側ほど暗く）
    rnd_ = random.Random(seed)
    for i in range(n):
        while True:
            d = Vector((rnd_.uniform(-1, 1), rnd_.uniform(-1, 1), rnd_.uniform(-1, 1)))
            if .2 < d.length <= 1: break
        p = Vector((d.x * sq[0], d.y * sq[1], d.z * sq[2])) * rr * rnd_.uniform(.55, 1.0)
        out = Vector((d.x, d.y, d.z * .6 + .35)).normalized()
        up = (out + Vector((rnd_.uniform(-.5, .5), rnd_.uniform(-.5, .5), rnd_.uniform(-.2, .5)))).normalized()
        side = up.cross(Vector((rnd_.uniform(-1, 1), rnd_.uniform(-1, 1), rnd_.uniform(-1, 1)))).normalized()
        if side.length < .1: side = Vector((1, 0, 0))
        s = size * rnd_.uniform(.8, 1.25)
        shade = .45 + .55 * max(0, min(1, (p.length / rr) * .7 + (d.z * .5 + .5) * .5))
        tint = (rnd_.uniform(.85, 1.0), rnd_.uniform(.92, 1.05), rnd_.uniform(.8, .95))
        col = lambda k, sh=shade, t=tint: tuple(min(1, t[j] * sh * (1.0 if k else .78)) for j in range(3))
        v.card(c + p - up * s * .35, up, side, s, s, rnd_.choice((0, .5)), col)

def make_tree(name, h, seed, sub=2):
    random.seed(seed); v = VB(name)
    r0 = .028 * h + .12
    lean = Vector((random.uniform(-.06, .06), random.uniform(-.06, .06), 1))
    # 幹（少し曲がりながら細くなる）
    pts = [Vector((0, 0, -.4))]
    for i in range(1, 6):
        t = i / 5; pts.append(Vector((lean.x * h * t + .25 * math.sin(t * 3 + seed), lean.y * h * t + .2 * math.cos(t * 2.3 + seed), h * .62 * t)))
    for i in range(5):
        v.seg(pts[i], pts[i + 1], r0 * (1 - .14 * i) * (1.35 if i == 0 else 1), r0 * (1 - .14 * (i + 1)), bark, 9)
    # 根の張り出し
    for k in range(5):
        a = k / 5 * 6.283 + random.uniform(-.3, .3)
        v.seg((0, 0, r0 * 2.2), (math.cos(a) * r0 * 3.2, math.sin(a) * r0 * 3.2, -.25), r0 * .45, r0 * .12, bark, 6)
    # 枝と葉のかたまり
    ends = [pts[-1] + Vector((0, 0, h * .08))]
    nb = random.randint(4, 6)
    for k in range(nb):
        a = k / nb * 6.283 + random.uniform(-.4, .4)
        hz = h * random.uniform(.36, .58); base = Vector((lean.x * hz, lean.y * hz, hz))
        L = h * random.uniform(.22, .34)
        tip = base + Vector((math.cos(a) * L, math.sin(a) * L, L * random.uniform(.45, .85)))
        mid = (base + tip) / 2 + Vector((0, 0, L * .12))
        v.seg(base, mid, r0 * .42, r0 * .26, bark, 6); v.seg(mid, tip, r0 * .26, r0 * .1, bark, 5)
        ends.append(tip)
    for k, e in enumerate(ends):
        for q in range(2 if k == 0 else 1):
            rr = h * random.uniform(.17, .23) * (1.1 if k == 0 else 1)
            off = Vector((random.uniform(-1, 1), random.uniform(-1, 1), random.uniform(-.2, .6))) * rr * .6
            leaf_cards(v, e + off, rr, (1, 1, random.uniform(.7, .85)), 85 if sub > 1 else 30, h * (.125 if sub > 1 else .19), seed * 3 + k * 7 + q)
    return v.done(barkM, True, mat2=leafM)

def make_bush(name, seed, s=1.0, flowers=None):
    random.seed(seed); v = VB(name)
    base_c, light_c, dark_c = LEAF[(seed + 1) % len(LEAF)]
    n = random.randint(3, 6); tops = []
    for k in range(n):
        a = random.uniform(0, 6.28); d = random.uniform(0, .6) * s
        rr = random.uniform(.45, .8) * s
        c = Vector((math.cos(a) * d, math.sin(a) * d, rr * .55))
        leaf_cards(v, c, rr, (1, 1, .8), 26, .7 * s, seed * 5 + k)
        tops.append((c, rr))
    if flowers:
        for k in range(14):
            c, rr = random.choice(tops); a = random.uniform(0, 6.28); el = random.uniform(.1, 1.1)
            p = c + Vector((math.cos(a) * math.cos(el), math.sin(a) * math.cos(el), math.sin(el))) * rr * .95
            v.ico(.06 * s, M(p), flowers, sub=1, rough=0)
    return v.done(vegM, True, mat2=leafM)

def make_fern(name, seed, s=1.0):
    random.seed(seed); v = VB(name)
    c0, c1 = lin((60, 128, 44)), lin((132, 190, 70))
    n = random.randint(7, 10)
    for k in range(n):
        a = k / n * 6.283 + random.uniform(-.25, .25); L = random.uniform(.8, 1.25) * s
        up = random.uniform(.55, .8)
        pts, ws = [], []
        for i in range(13):
            t = i / 12
            pts.append((math.cos(a) * L * t, math.sin(a) * L * t, L * (up * t - (up + .25) * t * t) + .05))
            ws.append(.17 * s * math.sin(math.pi * min(1, t * 1.15 + .04)) * (1 if i % 2 else .55))
        side = Vector((-math.sin(a), math.cos(a), 0))
        v.strip(pts, side, ws, lambda co, nn: mixc(c0, c1, sm(0, .9 * s, co.length) * .8 + .2 * random.random()))
    return v.done(vegDS, True)

def make_grass(name, seed, s=1.0, tall=False):
    random.seed(seed); v = VB(name)
    c0, c1 = lin((58, 112, 40)), lin((150, 196, 84)) if not tall else lin((140, 170, 80))
    for k in range(16 if not tall else 12):
        a = random.uniform(0, 6.28); d = random.uniform(0, .18) * s
        hh = random.uniform(.28, .55) * s * (2.6 if tall else 1)
        bend = random.uniform(.1, .3) * hh; ba = random.uniform(0, 6.28)
        p0 = Vector((math.cos(a) * d, math.sin(a) * d, 0))
        pts = [p0 + Vector((math.cos(ba) * bend * t * t, math.sin(ba) * bend * t * t, hh * t)) for t in (0, .35, .7, 1)]
        side = Vector((-math.sin(ba + 1.2), math.cos(ba + 1.2), 0))
        w = .025 * s * (1.4 if tall else 1)
        v.strip(pts, side, [w, w * .8, w * .5, .002], lambda co, nn: mixc(c0, c1, sm(0, .5 * s, co.z)))
    return v.done(vegDS, True)

def make_lupine(name, seed, col):
    random.seed(seed); v = VB(name)
    leaf = lin((70, 130, 50))
    for k in range(random.randint(3, 5)):
        a = random.uniform(0, 6.28); d = random.uniform(0, .25)
        bx, by = math.cos(a) * d, math.sin(a) * d; hh = random.uniform(.6, 1.0)
        v.seg((bx, by, 0), (bx, by, hh * .55), .012, .01, lambda co, n: leaf, 4)
        for i in range(10):
            t = i / 9; z = hh * (.45 + .55 * t); rr = .055 * (1.1 - .7 * t)
            cc = mixc(col, mulc(col, 1.5), t)
            v.ico(rr, M((bx, by, z), s=(1, 1, 1.3)), cc, sub=0, rough=.1)
        for i in range(5):
            b = random.uniform(0, 6.28)
            pts = [(bx, by, .05), (bx + math.cos(b) * .14, by + math.sin(b) * .14, .12), (bx + math.cos(b) * .26, by + math.sin(b) * .26, .08)]
            v.strip(pts, Vector((-math.sin(b), math.cos(b), 0)), [.01, .04, .005], leaf)
    return v.done(vegDS, True)

def make_daisy(name, seed):
    random.seed(seed); v = VB(name)
    stem = lin((80, 140, 56)); white = lin((246, 246, 236)); yel = lin((250, 200, 60))
    for k in range(7):
        a = random.uniform(0, 6.28); d = random.uniform(0, .3); hh = random.uniform(.15, .35)
        x, y = math.cos(a) * d, math.sin(a) * d
        v.seg((x, y, 0), (x, y, hh), .006, .005, stem, 4)
        for p in range(8):
            b = p / 8 * 6.283
            v.strip([(x, y, hh), (x + math.cos(b) * .045, y + math.sin(b) * .045, hh + .008)], Vector((-math.sin(b), math.cos(b), 0)), [.012, .01], white)
        v.ico(.014, M((x, y, hh + .01)), yel, sub=1, rough=0)
    return v.done(vegDS, True)

import os
_ROCKSRC = []
def rock_sources():
    # Poly Haven の苔岩セット（CC0）の形を読み込み、軽くして使う（質感はゲーム側で写真を貼る）
    if _ROCKSRC: return _ROCKSRC
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(os.path.dirname(os.path.abspath(__file__)), "assets", "rock_moss_set_01_1k.gltf"))
    for o in [o for o in bpy.data.objects if o not in before]:
        if o.type != 'MESH': continue
        me = o.data.copy(); mw = o.matrix_world.copy()
        tmp = bpy.data.objects.new("tmp", me); scn.collection.objects.link(tmp); tmp.matrix_world = mw
        md = tmp.modifiers.new("d", 'DECIMATE'); md.ratio = 320 / max(1, len(me.polygons))
        bpy.context.view_layer.objects.active = tmp; tmp.select_set(True)
        bpy.ops.object.modifier_apply(modifier="d"); bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        bm = bmesh.new(); bm.from_mesh(tmp.data)
        vs = [v.co.copy() for v in bm.verts]; c = sum(vs, Vector()) / len(vs)
        zmin = min(v.z for v in vs); ext = max(max(abs(v.x - c.x), abs(v.y - c.y)) for v in vs)
        for v in bm.verts: v.co = Vector(((v.co.x - c.x) / ext, (v.co.y - c.y) / ext, (v.co.z - zmin) / ext - .25))
        _ROCKSRC.append(bm)
        bpy.data.objects.remove(tmp, do_unlink=True)
    for o in [o for o in bpy.data.objects if o not in before]: bpy.data.objects.remove(o, do_unlink=True)
    return _ROCKSRC

def make_rock(name, seed, sub=2):
    random.seed(seed); v = VB(name)
    src = rock_sources()[seed % len(rock_sources())]
    v.bm.free(); v.bm = src.copy(); v.col = v.bm.loops.layers.color.new("Col")
    for uvl in list(v.bm.loops.layers.uv): v.bm.loops.layers.uv.remove(uvl)
    def rcp(co, n):
        r = noise.noise(co * 2.2 + Vector((seed, 0, 0)))
        return mixc((.42, .42, .40), (.62, .62, .58), .5 + .5 * r)
    v.bm.normal_update(); v.paint(v.bm.faces, rcp)
    return v.done(rockM, True)

def make_rock_old(name, seed, sub=2):
    random.seed(seed); v = VB(name)
    def rc(co, n):
        r = noise.noise(co * 2.2 + Vector((seed, 0, 0)))
        c = mixc(lin((104, 104, 98)), lin((156, 154, 144)), .5 + .5 * r)
        return mixc(c, mixc(MOSS, lin((120, 168, 70)), .5 + .5 * r), sm(.35, .75, n.z + .2 * r) * .9)
    v.ico(1.0, M((0, 0, .15), (random.uniform(0, 3), random.uniform(0, 3), 0), (1, random.uniform(.75, 1), random.uniform(.55, .8))), rc, sub=sub, rough=.32, seed=seed, freq=1.3)
    return v.done(rockM, True)

def make_lily(name, seed):
    random.seed(seed); v = VB(name)
    g, g2 = lin((60, 128, 52)), lin((110, 170, 70))
    for k in range(random.randint(2, 4)):
        cx, cy = random.uniform(-.6, .6), random.uniform(-.6, .6); r = random.uniform(.22, .38)
        c = v.bm.verts.new((cx, cy, .0)); ring = []
        for i in range(15):
            a = .45 + i / 14 * (6.283 - .9)
            ring.append(v.bm.verts.new((cx + math.cos(a) * r, cy + math.sin(a) * r, 0)))
        fs_ = [v.bm.faces.new((c, ring[i], ring[i + 1])) for i in range(14)]
        v.bm.normal_update(); v.paint(fs_, lambda co, n: mixc(g, g2, random.random() * .6))
        if random.random() < .4:
            v.ico(.06, M((cx, cy, .04), s=(1, 1, .6)), lin((250, 236, 240)), sub=1, rough=.2)
    return v.done(vegDS, True)

def make_log(name, L, r, seed):
    random.seed(seed); v = VB(name)
    v.seg((-L / 2, 0, r), (L / 2, 0, r * .95), r, r * .85, bark, 10)
    for k in range(3):
        x = random.uniform(-L / 2, L / 2)
        v.seg((x, 0, r * 1.6), (x + random.uniform(-.3, .3), .5, r * 2.6), r * .2, r * .05, bark, 5)
    return v.done(vegM, True)

def make_crystal(name, seed):
    random.seed(seed); v = VB(name)
    for k in range(6):
        a = random.uniform(0, 6.28); tilt = random.uniform(0, .6); L = random.uniform(.35, .85); r = random.uniform(.07, .14)
        d = Vector((math.cos(a) * math.sin(tilt), math.sin(a) * math.sin(tilt), math.cos(tilt)))
        m = Matrix.Translation(d * L * .5) @ d.to_track_quat('Z', 'Y').to_matrix().to_4x4()
        res = bmesh.ops.create_cone(v.bm, cap_ends=True, segments=6, radius1=r, radius2=r * .9, depth=L, matrix=m)
        top = [q for q in res['verts'] if (m.inverted() @ q.co).z > 0]
        tipv = v.bm.verts.new(d * (L + r * 1.6))
        for i in range(len(top)): pass
        bmesh.ops.pointmerge(v.bm, verts=top + [tipv], merge_co=d * (L + r * 1.4))
    v.bm.normal_update(); v.paint(v.bm.faces, lin((160, 150, 255)))
    return v.done(crystalM, False)

# ---- 種類をつくる（ライブラリ置き場は遠くへ隠す）----
LIB = []
def lib(o): o.location = (0, 0, -500); LIB.append(o); return o
TREES = [lib(make_tree(f"TreeV{i}", h, 100 + i)) for i, h in enumerate([13, 16, 18, 20, 22, 25, 15])]
TREES_FAR = [lib(make_tree(f"TreeF{i}", h, 150 + i, 1)) for i, h in enumerate([18, 21, 24, 27])]
BUSHES = [lib(make_bush("BushV0", 200)), lib(make_bush("BushV1", 201, 1.3)), lib(make_bush("BushV2", 202, .8, lin((250, 250, 245)))),
          lib(make_bush("BushV3", 203, 1.0, lin((190, 160, 255))))]
FERNS = [lib(make_fern(f"FernV{i}", 300 + i, s)) for i, s in enumerate([1.0, 1.3, .8])]
GRASSES = [lib(make_grass(f"GrassV{i}", 400 + i, s)) for i, s in enumerate([1.0, .8, 1.25])]
REEDS = [lib(make_grass("ReedV0", 450, 1.0, True)), lib(make_grass("ReedV1", 451, 1.2, True))]
LUPINES = [lib(make_lupine("LupineV0", 500, lin((150, 112, 230)))), lib(make_lupine("LupineV1", 501, lin((176, 132, 240))))]
DAISIES = [lib(make_daisy("DaisyV0", 550))]
ROCKS = [lib(make_rock(f"RockV{i}", 600 + i)) for i in range(6)]
LILIES = [lib(make_lily(f"LilyV{i}", 700 + i)) for i in range(2)]

GROUPS = {}
def place(src, x, y, z, rz=0.0, s=1.0, group="Inst"):
    g = GROUPS.get(group)
    if g is None: g = GROUPS[group] = link(bpy.data.objects.new(group, None))
    o = bpy.data.objects.new(src.name + "_i", src.data); link(o, g)
    o.location = (x, y, z); o.rotation_euler = (0, 0, rz); o.scale = s if isinstance(s, tuple) else (s, s, s)
    return o

def clear_of_spots(x, y, r):
    for _, p, *_ in SPOTS:
        if math.hypot(x - p.x, y - p.y) < r: return False
    return True
def blocked(x, y, big=True):
    if -3.2 < x < 3.2 and -15 < y < 3.5: return True                      # 桟橋と入口
    s = lake_s(x, y)
    if big and abs(s - .16) < .045 and not (y > 33): return True          # 散歩道
    if abs(x) < 1.6 and -36 < y < -7: return True                          # 南へ続く小道
    if abs(x - FALL_X) < 4.5 and 35 < y < 72: return True                  # 滝と小川
    if abs(x - FALL2_X) < 2.5 and 30 < y < 42: return True
    return False
def scatter(n, smin, smax, fn, big=True, spot_r=4.0, tries=40):
    k = 0; it = 0
    while k < n and it < n * tries:
        it += 1
        a = random.uniform(0, 6.283); kk = random.uniform(.0, 1.0)
        rmax = 1 + smax
        rr = math.sqrt(random.uniform((1 + smin) ** 2, rmax ** 2)) if smin > -1 else random.uniform(0, rmax)
        x = LC[0] + math.cos(a) * RX * rr * wob(a); y = LC[1] + math.sin(a) * RY * rr * wob(a)
        s = lake_s(x, y)
        if not (smin <= s <= smax): continue
        if blocked(x, y, big) or not clear_of_spots(x, y, spot_r): continue
        if fn(x, y, s) is not False: k += 1

# 釣りスポットを確定（岩場の岩はここで作る）
SPOTS.append(("Spot0", Vector((0, 0, .9)), Vector((0, 26, 0)), 0))
rk = VB("SpotRock")
def rcol(co, n):
    r = noise.noise(co * 1.5)
    return mixc(mixc(lin((112, 110, 102)), lin((160, 158, 148)), .5 + .5 * r), MOSS, sm(.55, .9, n.z) * sm(.5, -.2, r) * .8)
vs_ = rk.ico(2.4, M((p1.x, p1.y, -.4), (0, 0, .4), (1.25, 1, .5)), rcol, sub=3, rough=.18, seed=5, freq=1.0)
top_z = .55
for vv in vs_:
    if vv.co.z > top_z: vv.co.z = top_z + (vv.co.z - top_z) * .12
rk.bm.normal_update(); rk.paint(rk._vf(vs_), rcol)
rk.done(rockM, True)
SPOTS.append(("Spot1", Vector((p1.x, p1.y, top_z + .04)), Vector((LC[0] + 3, LC[1] + 2, 0)), 0))
SPOTS.append(("Spot2", Vector((p2.x, p2.y, .45)), Vector((LC[0] - 3, LC[1] + 4, 0)), 0))
SPOTS.append(("Spot3", Vector((p3.x, p3.y, .5)), Vector((LC[0] - 4, LC[1] - 6, 0)), 0))

# 木：岸ぞいは湖に枝をのばす大木、その外へ森が遠くまで続く
def put_tree(x, y, s, far=False):
    t = random.choice(TREES if not far else TREES_FAR)
    place(t, x, y, H(x, y) - .1, random.uniform(0, 6.28), s * random.uniform(.85, 1.15), "Trees" if not far else "TreesFar")
random.seed(21)
scatter(70, .2, .5, lambda x, y, s: put_tree(x, y, 1.0), spot_r=5)
scatter(70, .5, .9, lambda x, y, s: put_tree(x, y, 1.05), spot_r=5)
scatter(90, .9, 1.6, lambda x, y, s: put_tree(x, y, 1.15, True), spot_r=5)
scatter(150, 1.6, 4.2, lambda x, y, s: put_tree(x, y, 1.55, True), spot_r=5, tries=10)
# 湖の上に枝がかかる大木（景色の額縁）
for th, sc in [(150, 1.35), (30, 1.3), (95, 1.2), (215, 1.3), (-35, 1.25), (120, 1.3), (60, 1.25)]:
    p, d = shore(math.radians(th), 5.5)
    if clear_of_spots(p.x, p.y, 4) and not blocked(p.x, p.y, False):
        place(TREES[5], p.x, p.y, H(p.x, p.y) - .1, random.uniform(0, 6.28), sc, "Trees")
# 茂み・シダ・草・花
scatter(230, .05, 1.2, lambda x, y, s: place(random.choice(BUSHES), x, y, H(x, y) - .15, random.uniform(0, 6.28), random.uniform(.8, 1.4), "Bushes"), spot_r=3.5)
scatter(340, .03, .9, lambda x, y, s: place(random.choice(FERNS), x, y, H(x, y) - .05, random.uniform(0, 6.28), random.uniform(.8, 1.3), "Ferns"), spot_r=2.5)
scatter(560, .0, .6, lambda x, y, s: place(random.choice(GRASSES), x, y, H(x, y) - .03, random.uniform(0, 6.28), random.uniform(.8, 1.3), "Grass"), big=False, spot_r=1.2)
scatter(130, .02, .55, lambda x, y, s: place(random.choice(LUPINES), x, y, H(x, y) - .03, random.uniform(0, 6.28), random.uniform(.8, 1.2), "Flowers"), spot_r=2.0)
scatter(100, .02, .6, lambda x, y, s: place(DAISIES[0], x, y, H(x, y) - .02, random.uniform(0, 6.28), random.uniform(.9, 1.4), "Flowers"), big=False, spot_r=1.5)
scatter(110, -.05, .015, lambda x, y, s: place(random.choice(REEDS), x, y, max(H(x, y), -.6) - .05, random.uniform(0, 6.28), random.uniform(.8, 1.2), "Reeds"), spot_r=3.0)
# 岩：水辺・森の中・湖底
scatter(130, -.06, .12, lambda x, y, s: place(random.choice(ROCKS), x, y, H(x, y) - .25, random.uniform(0, 6.28), random.uniform(.5, 1.6), "Rocks"), spot_r=5.5)
scatter(60, .15, 1.5, lambda x, y, s: place(random.choice(ROCKS), x, y, H(x, y) - .3, random.uniform(0, 6.28), random.uniform(.6, 2.2), "Rocks"), spot_r=4)
scatter(110, -.5, -.06, lambda x, y, s: place(random.choice(ROCKS), x, y, H(x, y) - .12, random.uniform(0, 6.28), random.uniform(.25, .8), "Rocks"), big=False, spot_r=0)
# 睡蓮（浅いところに少し）
scatter(26, -.2, -.06, lambda x, y, s: (math.hypot(x, y - 14) > 9) and place(random.choice(LILIES), x, y, .03, random.uniform(0, 6.28), random.uniform(.8, 1.3), "Lilies") or False, big=False, spot_r=6)
# 滝のまわりの大きな苔岩
for x, y, s in [(FALL_X - 4.5, 39.5, 2.6), (FALL_X + 4.8, 39.8, 2.9), (FALL_X - 7.5, 41.5, 3.4), (FALL_X + 8.5, 41, 3.2), (FALL_X + 2.4, 37.2, 1.3),
                (FALL_X - 2.6, 36.8, 1.1), (FALL2_X - 2.4, 34.5, 1.8), (FALL2_X + 2.6, 34.0, 1.6), (FALL_X + 13, 40, 2.4), (FALL_X - 12, 39, 2.2)]:
    place(random.choice(ROCKS), x, y, H(x, y) - .4, random.uniform(0, 6.28), s, "Rocks")
# 倒木
lg = make_log("Log0", 6, .35, 801); lg.location = (FALL_X + 6.5, 37.5, .05); lg.rotation_euler = (0, .05, .5)
lg = make_log("Log1", 4.5, .3, 802); lg.location = (-24, 30, H(-24, 30)); lg.rotation_euler = (0, 0, 1.2)
# 小さなクリスタル（ほんの少しだけ）
CR = lib(make_crystal("CrystalV0", 900))
for i, (x, y, s) in enumerate([(FALL_X + 6.0, 40.8, 1.0), (FALL_X - 6.2, 40.5, .8), (FALL2_X + 3.2, 35.2, .7), (24.5, 26.5, .7), (-27.5, 22, .6)]):
    z = H(x, y) + .2 * s
    place(CR, x, y, z, random.uniform(0, 6.28), s, "Crystals")
    e = link(bpy.data.objects.new(f"CGlow{i}", None)); e.location = (x, y, z + .5 * s); e["s"] = .35 * s

# ======================= ③ 桟橋と小物 =======================
pier = link(bpy.data.objects.new("Pier", None))
deckZ = .9; END = 2.4; NPL = 25
for i in range(NPL):
    y = END - .23 - i * .5
    w = .46 + random.uniform(-.02, .02)
    box(f"Plank{i}", (1.75, w / 2, .07), (random.uniform(-.03, .03), y, deckZ + random.uniform(-.015, .015)), wood,
        rot=(random.uniform(-.01, .01), random.uniform(-.015, .015), random.uniform(-.01, .01)), parent=pier)
BACK = END - NPL * .5
for j, y in enumerate([END - .1, -1.8, -6.0, BACK + .3]):
    for x in (-1.65, 1.65):
        top = deckZ + (.55 if j in (0, 3) else .22)
        r = .26 if j in (0, 3) else .2
        cyl(f"Post{j}_{x}", r, r + .02, top + 3.5, (x, y, top - (top + 3.5) / 2), woodDark, seg=12, parent=pier)
        cyl(f"PostTop{j}_{x}", r + .01, r + .01, .05, (x, y, top), wood, seg=12, parent=pier)
        if j in (0, 3):
            torus(f"PostRope{j}_{x}", r + .02, .035, (x, y, top - .25), rope, parent=pier)
    box(f"Beam{j}", (1.8, .12, .14), (0, y, deckZ - .2), woodDark, parent=pier)
box("EndBoard", (1.9, .06, .16), (0, END + .02, deckZ - .05), woodDark, parent=pier)
for x in (-1.65, 1.65):
    box(f"Stringer{x}", (.1, (END - BACK) / 2, .14), (x, (END + BACK) / 2, deckZ - .12), woodDark, parent=pier)
# 岸側：ランタンの柱・木箱・樽・バケツ・竿立て
lx, ly = -2.3, BACK + .2
box("LampPost", (.13, .13, 1.5), (lx, ly, deckZ + 1.2), woodDark, parent=pier)
box("LampArm", (.5, .08, .08), (lx + .42, ly, deckZ + 2.62), woodDark, parent=pier)
box("LampBrace", (.36, .06, .06), (lx + .22, ly, deckZ + 2.35), woodDark, rot=(0, -.75, 0), parent=pier)
box("LampTop", (.17, .17, .05), (lx + .8, ly, deckZ + 2.25), iron, parent=pier)
box("LampGlassBox", (.13, .13, .19), (lx + .8, ly, deckZ + 2.01), glass, parent=pier)
box("LampBottom", (.16, .16, .04), (lx + .8, ly, deckZ + 1.78), iron, parent=pier)
cyl("LampHook", .01, .01, .3, (lx + .8, ly, deckZ + 2.45), iron, seg=6, parent=pier)
e = link(bpy.data.objects.new("LampPos", None), pier); e.location = (lx + .8, ly, deckZ + 2.01)
box("Crate", (.3, .3, .3), (-1.05, BACK + 1.2, deckZ + .37), wood, rot=(0, 0, .2), parent=pier)
box("Crate2", (.22, .22, .22), (-1.05, BACK + 1.2, deckZ + .89), woodDark, rot=(0, 0, -.3), parent=pier)
cyl("Barrel", .28, .28, .75, (-1.1, BACK + 2.2, deckZ + .44), wood, seg=14, parent=pier)
for zz in (.12, .42, .7):
    torus(f"Hoop{zz}", .295, .02, (-1.1, BACK + 2.2, deckZ + .07 + zz), iron, parent=pier)
cyl("Bucket", .16, .2, .3, (-.55, BACK + 1.0, deckZ + .22), woodDark, seg=12, parent=pier)
torus("BucketHoop", .19, .012, (-.55, BACK + 1.0, deckZ + .3), iron, parent=pier)
# 竿立て（予備の竿を立てかける）
box("RackA", (.05, .05, .55), (1.25, BACK + 1.0, deckZ + .6), woodDark, parent=pier)
box("RackB", (.05, .05, .55), (1.25, BACK + 2.2, deckZ + .6), woodDark, parent=pier)
box("RackBar", (.04, .7, .04), (1.25, BACK + 1.6, deckZ + 1.05), woodDark, parent=pier)
cyl("SpareRod", .012, .004, 3.0, (1.1, BACK + 1.7, deckZ + 1.3), blank, seg=6, rot=(-.95, 0, 0), parent=pier)
# 木の柵とベンチ（入口の両わき）
for side in (-1, 1):
    pts = [(side * (2.6 + k * 1.9), BACK - .5 - .35 * k * k, 0) for k in range(5)]
    for k, (x, y, _) in enumerate(pts):
        z = H(x, y)
        cyl(f"Fence{side}_{k}", .07, .08, 1.2, (x, y, z + .45), woodDark, seg=8)
        if k:
            x0, y0, _ = pts[k - 1]; z0 = H(x0, y0)
            for hh in (.5, .85):
                d = Vector((x - x0, y - y0, z - z0)); mid = Vector(((x + x0) / 2, (y + y0) / 2, (z + z0) / 2 + hh))
                o = box(f"Rail{side}_{k}_{hh}", (.04, d.length / 2 + .05, .035), mid, wood)
                o.rotation_euler = d.to_track_quat('Y', 'Z').to_euler()
bx_, by_ = 5.2, -12.6
bz = H(bx_, by_)
box("BenchSeat", (.9, .22, .04), (bx_, by_, bz + .48), wood, rot=(0, 0, .35))
for dx in (-.7, .7):
    box(f"BenchLeg{dx}", (.05, .2, .24), (bx_ + dx * math.cos(.35), by_ + dx * math.sin(.35), bz + .22), woodDark, rot=(0, 0, .35))

# ======================= ④ 釣りスポット =======================
for i, (name, p, look, _) in enumerate(SPOTS):
    e = link(bpy.data.objects.new(name, None)); e.location = p
    # 見る方向に湖がどこまで続くか（投げる距離の上限）
    d = (look - Vector((p.x, p.y, 0))); d.z = 0; d.normalize()
    k = 0.0
    while lake_s(p.x + d.x * k, p.y + d.y * k) > -.1 and k < 20: k += .5
    while lake_s(p.x + d.x * k, p.y + d.y * k) < -.1 and k < 60: k += .5
    e["dmax"] = min(38.0, max(12.0, k - 3.0))
    l = link(bpy.data.objects.new(f"Look{i}", None)); l.location = (look.x, look.y, 0)
# 歩くための道（湖のまわりの小道）の情報
e = link(bpy.data.objects.new("LakeInfo", None)); e["lc"] = list(LC); e["r"] = [RX, RY]

# ---------------- fishing rod (separate root, origin at reel seat) ----------------
rod = link(bpy.data.objects.new("Rod", None))
cyl("RodCork", .019, .017, .45, (0, -.2, 0), cork, rot=(math.pi / 2, 0, 0), parent=rod)
cyl("RodButt", .022, .022, .05, (0, -.44, 0), iron, rot=(math.pi / 2, 0, 0), parent=rod)
cyl("RodSeat", .016, .016, .14, (0, .08, 0), reelM, rot=(math.pi / 2, 0, 0), parent=rod)
L = 2.3
cyl("RodBlank", .012, .0025, L, (0, .15 + L / 2, 0), blank, seg=10, rot=(-math.pi / 2, 0, 0), parent=rod)
cyl("RodWinding", .015, .015, .04, (0, .17, 0), gold, rot=(math.pi / 2, 0, 0), parent=rod)
for k, t in enumerate([.25, .45, .62, .76, .88, .97]):
    y = .15 + L * t; rr = .03 * (1 - t) + .006
    torus(f"Guide{k}", rr, .0018, (0, y, -.012 - rr), reelM, rot=(math.pi / 2, 0, 0), parent=rod)
cyl("ReelStem", .006, .006, .07, (0, .06, -.04), reelM, parent=rod)
cyl("ReelBody", .03, .03, .05, (0, .06, -.085), iron, rot=(math.pi / 2, 0, 0), parent=rod)
cyl("ReelSpool", .026, .024, .04, (0, .105, -.085), reelM, rot=(math.pi / 2, 0, 0), parent=rod)
torus("ReelLine", .023, .009, (0, .105, -.085), mat("Line", (.85, .9, .95), .4), rot=(math.pi / 2, 0, 0), parent=rod)
box("ReelHandleArm", (.04, .004, .004), (.05, .06, -.085), reelM, parent=rod)
cyl("ReelKnob", .008, .008, .025, (.09, .06, -.085), woodDark, rot=(0, math.pi / 2, 0), parent=rod)
tip = link(bpy.data.objects.new("RodTip", None), rod); tip.location = (0, .15 + L, 0)

# ライブラリ（元の形）は書き出さない
for o in LIB: bpy.data.objects.remove(o, do_unlink=True)
print("INSTANCES", {k: len(v.children) for k, v in GROUPS.items()})
bpy.ops.object.select_all(action='SELECT')
kw = dict(filepath=out, export_format='GLB', export_yup=True, export_apply=True, use_selection=False, export_extras=True)
try:
    bpy.ops.export_scene.gltf(**kw, export_vertex_color='ACTIVE', export_gpu_instances=True)
except TypeError as ex:
    print("fallback export", ex)
    bpy.ops.export_scene.gltf(**kw)
print("EXPORTED", out)
