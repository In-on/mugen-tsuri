# Blender script: 幻想的な湖の釣り場（崖・滝・遺跡のアーチ・松・クリスタル・浮島・桟橋・小舟）と釣り竿 -> GLB
# run: blender -b -P build_scene.py -- <out.glb>
import bpy, bmesh, math, random, sys
from mathutils import Vector, Matrix, Euler, noise

out = sys.argv[sys.argv.index("--") + 1]
random.seed(7)

bpy.ops.wm.read_factory_settings(use_empty=True)
scn = bpy.context.scene

def mat(name, color, rough=0.8, metal=0.0, vcol=False):
    m = bpy.data.materials.get(name)
    if m: return m
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    if vcol:
        n = m.node_tree.nodes.new("ShaderNodeVertexColor")
        n.layer_name = "Col"
        m.node_tree.links.new(n.outputs["Color"], bsdf.inputs["Base Color"])
    return m

def link(obj, parent=None):
    scn.collection.objects.link(obj)
    if parent: obj.parent = parent
    return obj

def box(name, size, loc, material, rot=(0, 0, 0), parent=None):
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co = Vector((v.co.x * size[0], v.co.y * size[1], v.co.z * size[2]))
    bm.to_mesh(me); bm.free()
    me.materials.append(material)
    o = link(bpy.data.objects.new(name, me), parent)
    o.location = loc; o.rotation_euler = rot
    return o

def cyl(name, r1, r2, depth, loc, material, seg=16, rot=(0, 0, 0), parent=None):
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r1, radius2=r2, depth=depth)
    bm.to_mesh(me); bm.free()
    for p in me.polygons: p.use_smooth = True
    me.materials.append(material)
    o = link(bpy.data.objects.new(name, me), parent)
    o.location = loc; o.rotation_euler = rot
    return o

def torus(name, R, r, loc, material, rot=(0, 0, 0), parent=None):
    bpy.ops.mesh.primitive_torus_add(major_radius=R, minor_radius=r, major_segments=20, minor_segments=8, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.name = name
    o.data.materials.append(material)
    for p in o.data.polygons: p.use_smooth = True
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
terrain = mat("Terrain", (1, 1, 1), 0.95, vcol=True)
crystalM = mat("Crystal", (0.45, 0.6, 1.0), 0.15)
fallM = mat("Waterfall", (0.85, 0.95, 1.0), 0.2)

def lin(c):  # sRGB(0-255) -> linear
    return tuple(((v / 255) ** 2.2) for v in c)
def jit(c, a=0.06):
    k = 1 + random.uniform(-a, a)
    return tuple(min(1, v * k) for v in c)
def sm(a, b, x):
    t = min(1, max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t)

GRASS = [lin((96, 170, 60)), lin((120, 190, 70)), lin((80, 150, 55))]
ROCK = [lin((158, 156, 182)), lin((140, 136, 166)), lin((172, 166, 190))]
SAND = lin((190, 180, 140))
PINE = [lin((36, 92, 60)), lin((44, 110, 66)), lin((30, 80, 58))]
TRUNK = lin((92, 62, 40))
STONE = lin((150, 152, 170))
MOSS = lin((100, 165, 70))

# ---- 頂点カラー付きメッシュを組み立てる小道具 ----
class VB:
    def __init__(self, name):
        self.name = name; self.bm = bmesh.new(); self.col = self.bm.loops.layers.color.new("Col")
    def _paint(self, f0, color, per_vert=False, faces=None):
        if faces is None:
            self.bm.faces.ensure_lookup_table(); faces = self.bm.faces[f0:]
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
    def _vf(self, verts):
        return {f for v in verts for f in v.link_faces}
    def cone(self, r1, r2, depth, m, color, seg=8):
        res = bmesh.ops.create_cone(self.bm, cap_ends=True, segments=seg, radius1=r1, radius2=r2, depth=depth, matrix=m)
        self._paint(0, color, faces=self._vf(res['verts']))
    def ico(self, r, m, color, sub=2, rough=0.25, seed=0):
        f0 = len(self.bm.faces)
        res = bmesh.ops.create_icosphere(self.bm, subdivisions=sub, radius=r, matrix=Matrix.Identity(4))
        for v in res['verts']:
            v.co *= 1 + rough * noise.noise(v.co * (1.6 / r) + Vector((seed, seed * 2, 0)))
            v.co = m @ v.co
        self.bm.normal_update(); self._paint(0, color, faces=self._vf(res['verts']))
    def cube(self, size, m, color):
        f0 = len(self.bm.faces)
        res = bmesh.ops.create_cube(self.bm, size=1.0)
        for v in res['verts']:
            v.co = m @ Vector((v.co.x * size[0], v.co.y * size[1], v.co.z * size[2]))
        self.bm.normal_update(); self._paint(0, color, faces=self._vf(res['verts']))
    def done(self, mat_=None, smooth=False, parent=None):
        me = bpy.data.meshes.new(self.name); self.bm.normal_update(); self.bm.to_mesh(me); self.bm.free()
        for p in me.polygons: p.use_smooth = smooth
        me.materials.append(mat_ or terrain)
        return link(bpy.data.objects.new(self.name, me), parent)

def M(loc=(0, 0, 0), rot=(0, 0, 0), s=1.0):
    return Matrix.Translation(Vector(loc)) @ Euler(rot).to_matrix().to_4x4() @ Matrix.Diagonal((*((s,) * 3 if not isinstance(s, tuple) else s), 1))

# ---------------- 湖と崖の地形 ----------------
LC = Vector((0, 98)); RX, RY = 130, 112
def lake_d(x, y):
    dx, dy = (x - LC.x) / RX, (y - LC.y) / RY
    th = math.atan2(dy, dx)
    wob = 1 + 0.13 * noise.noise(Vector((math.cos(th) * 1.4 + 3, math.sin(th) * 1.4 + 1, 0.5))) + 0.04 * math.sin(th * 7)
    return math.hypot(dx, dy) / wob
def H(x, y):
    d = lake_d(x, y)
    if d < 1.0:
        return -0.5 - 5 * sm(0, 0.25, 1 - d)
    if d < 1.06:
        return -0.5 + 1.9 * sm(1.0, 1.06, d)
    P = 16 + 26 * (0.5 + noise.fractal(Vector((x / 110, y / 110, 2.0)), 0.6, 2.0, 4)) + 40 * max(0, d - 1.35)
    P = min(P, 110)
    h = 1.4 + sm(1.06, 1.24, d) * (P - 1.4)
    if h > 3:
        q = 7.0; k = math.floor(h / q); f = h / q - k
        h = (k + sm(0.5, 0.92, f)) * q + noise.noise(Vector((x / 9, y / 9, 7))) * 0.6
    return h

GX0, GX1, GY0, GY1, NG = -420.0, 420.0, -220.0, 520.0, 170
gh = [[H(GX0 + (GX1 - GX0) * i / NG, GY0 + (GY1 - GY0) * j / NG) for i in range(NG + 1)] for j in range(NG + 1)]
def Hm(x, y):  # メッシュと同じ補間の高さ
    u = (x - GX0) / (GX1 - GX0) * NG; v = (y - GY0) / (GY1 - GY0) * NG
    i = max(0, min(NG - 1, int(u))); j = max(0, min(NG - 1, int(v))); fu, fv = u - i, v - j
    return (gh[j][i] * (1 - fu) + gh[j][i + 1] * fu) * (1 - fv) + (gh[j + 1][i] * (1 - fu) + gh[j + 1][i + 1] * fu) * fv
def flat(x, y, r=3):
    return max(abs(Hm(x + r, y) - Hm(x - r, y)), abs(Hm(x, y + r) - Hm(x, y - r))) / (2 * r)

tv = VB("Terrain")
bm = tv.bm
vs = [[bm.verts.new((GX0 + (GX1 - GX0) * i / NG, GY0 + (GY1 - GY0) * j / NG, gh[j][i])) for i in range(NG + 1)] for j in range(NG + 1)]
for j in range(NG):
    for i in range(NG):
        bm.faces.new((vs[j][i], vs[j][i + 1], vs[j + 1][i + 1], vs[j + 1][i]))
bm.normal_update()
def tcol(co, n):
    z = co.z
    if z < 0.2:
        k = sm(-4, 0.2, z); return tuple(SAND[c] * (0.35 + 0.65 * k) * (1, 1.05, 1.1)[c] for c in range(3))
    if z < 1.6 and n.z > 0.8: return jit(SAND, .05)
    if n.z > 0.82:
        g = GRASS[int(abs(noise.noise(co / 18)) * 7) % 3]; return jit(g, .08)
    band = int(z / 2.3) % 3
    r = ROCK[band]; k = 0.85 + 0.25 * n.z
    return jit(tuple(c * k for c in r), .05)
tv._paint(0, tcol, per_vert=True)
tv.done(smooth=True)

# ---------------- 小物（松・岩・遺跡・睡蓮） ----------------
props = VB("Props")
def pine(x, y, s=1.0):
    z = Hm(x, y) - 0.3; col = random.choice(PINE)
    props.cone(0.35 * s, 0.25 * s, 3 * s, M((x, y, z + 1.5 * s)), TRUNK, seg=6)
    for k, (r, h, dz) in enumerate([(2.6, 4.2, 3.2), (2.1, 3.8, 5.6), (1.5, 3.2, 7.8), (0.9, 2.4, 9.7)]):
        c = tuple(v * (1 + k * 0.07) for v in col)
        props.cone(r * s, 0.05 * s, h * s, M((x, y, z + dz * s), (random.uniform(-.05, .05), random.uniform(-.05, .05), random.uniform(0, 3))), c, seg=7)
def rockcol(co, n):
    return jit(MOSS, .08) if n.z > 0.55 else jit(ROCK[random.randint(0, 2)], .04)
def rock(x, y, z, r, sq=0.6):
    props.ico(r, M((x, y, z), (0, 0, random.uniform(0, 6)), (1, random.uniform(.7, 1.1), sq)), rockcol, sub=2, rough=.3, seed=random.uniform(0, 50))
def stonecol(top):
    return lambda co, n: jit(MOSS, .1) if (top and n.z > 0.5) else jit(STONE, .07)
def arch(x, y, rz, span=10, hgt=9, broken=False):
    z = Hm(x, y) - 0.5; R = Matrix.Rotation(rz, 4, 'Z'); base = Matrix.Translation((x, y, z)) @ R
    bw = 2.6
    for sx in (-1, 1):
        nb = 5
        for k in range(nb):
            if broken and sx > 0 and k > 2: break
            props.cube((bw / 2 * random.uniform(.95, 1.05), bw / 2, hgt / nb / 2 * .96), base @ M((sx * span / 2, 0, hgt / nb * (k + .5)), (0, 0, random.uniform(-.04, .04))), stonecol(k == nb - 1))
    nseg = 17
    for k in range(nseg):
        if broken and k > 6: break
        a = math.pi * (k + .5) / nseg; rr = span / 2
        props.cube((1.2, bw / 2, 1.3), base @ M((-math.cos(a) * rr, 0, hgt + math.sin(a) * rr), (0, -(math.pi / 2 - a), 0)), stonecol(True))
def pillar(x, y, h=7):
    z = Hm(x, y) - 0.4
    for k in range(int(h / 1.6)):
        props.cube((1.3, 1.3, 0.78), M((x, y, z + 0.8 + k * 1.6), (0, 0, random.uniform(-.2, .2))), stonecol(k == int(h / 1.6) - 1))
    props.cube((1.1, 1.1, 0.3), M((x, y, z + int(h / 1.6) * 1.6 + 0.3)), stonecol(True))

# 木を崖の上の平らなところへ
random.seed(11)
n = 0
while n < 260:
    th = random.uniform(-0.25, math.pi + 0.25); d = random.uniform(1.12, 2.3)
    x = LC.x + math.cos(th) * RX * d * 1.05; y = LC.y + math.sin(th) * RY * d * 1.05
    if not (GX0 + 10 < x < GX1 - 10 and GY0 + 10 < y < GY1 - 10): continue
    if Hm(x, y) < 2 or flat(x, y) > 0.35: continue
    pine(x, y, random.uniform(0.8, 1.5)); n += 1
for k in range(40):  # 後ろ側にも少し
    x = random.uniform(-90, 90); y = random.uniform(-60, -22)
    if Hm(x, y) > 2 and flat(x, y) < 0.35: pine(x, y, random.uniform(0.8, 1.3))
# 水辺の岩
for k in range(26):
    th = random.uniform(-0.3, math.pi + 0.3); d = random.uniform(0.82, 1.02)
    x = LC.x + math.cos(th) * RX * d; y = LC.y + math.sin(th) * RY * d
    if math.hypot(x, y) < 9: continue
    rock(x, y, 0.1, random.uniform(1.2, 3.5))
for (x, y, r) in [(3.6, 13.5, 1.4), (5, 14.5, .8), (-4.5, 21, 1.6), (-8, 34, 2.4), (-6, 35, 1.2), (9, 41, 2.4), (12, 24, 2.0), (-14, 30, 2.4)]:
    rock(x, y, 0.15, r)
# 左手前の小島（クリスタル用）
props.ico(5, M((-9, 6, -1.6), (0, 0, .3), (1.2, 1, .45)), rockcol, sub=3, rough=.2, seed=3)
# 遺跡のアーチと柱
def on_rim(th, d):
    return LC.x + math.cos(th) * RX * d, LC.y + math.sin(th) * RY * d
for th, d, sp, hg, br in [(1.35, 1.3, 20, 16, False), (0.5, 1.28, 16, 13, False), (2.3, 1.3, 15, 12, True), (1.85, 1.5, 12, 11, True)]:
    x, y = on_rim(th, d); arch(x, y, th - math.pi / 2, sp, hg, br)
for th, d in [(1.6, 1.28), (1.1, 1.4), (2.0, 1.26), (0.8, 1.45), (2.7, 1.3)]:
    x, y = on_rim(th, d); pillar(x, y, random.uniform(5, 9))
# 睡蓮の葉
LILY = lin((110, 190, 80))
for k in range(34):
    th = random.uniform(-0.2, math.pi + 0.2); d = random.uniform(0.55, 0.95)
    x = LC.x + math.cos(th) * RX * d; y = LC.y + math.sin(th) * RY * d
    if math.hypot(x, y) < 8: continue
    r = random.uniform(.5, 1.1)
    props.cone(r, r, 0.04, M((x, y, 0.06), (0, 0, random.uniform(0, 6))), jit(LILY, .1), seg=10)
props.done()

# ---------------- 滝（地形に沿って流れるリボン） ----------------
for k, th in enumerate([1.25, 1.62, 0.62, 2.2]):
    w = [15, 10, 11, 8][k]
    dirv = Vector((math.cos(th) * RX, math.sin(th) * RY, 0)); side = Vector((-dirv.y, dirv.x, 0)).normalized()
    pts = []
    t = 1.32
    while t > 0.98:
        p = LC + dirv.xy * t
        pts.append(Vector((p.x, p.y, Hm(p.x, p.y) + 0.6))); t -= 0.004
    me = bpy.data.meshes.new(f"Waterfall{k}"); fb = bmesh.new()
    uv = fb.loops.layers.uv.new("UVMap")
    rows = []; acc = 0
    for i, p in enumerate(pts):
        if i: acc += (p - pts[i - 1]).length
        ww = w * (1 + 0.25 * (p.z / 40))
        rows.append((fb.verts.new(p - side * ww / 2), fb.verts.new(p + side * ww / 2), acc))
    for i in range(len(rows) - 1):
        a, b = rows[i], rows[i + 1]
        f = fb.faces.new((a[0], a[1], b[1], b[0]))
        for l, (uu, vv) in zip(f.loops, [(0, a[2]), (1, a[2]), (1, b[2]), (0, b[2])]): l[uv].uv = (uu, vv / 12)
    fb.to_mesh(me); fb.free(); me.materials.append(fallM)
    link(bpy.data.objects.new(f"Waterfall{k}", me))
    e = link(bpy.data.objects.new(f"FallBase{k}", None)); e.location = (pts[-1].x, pts[-1].y, 0.3)

# ---------------- クリスタル ----------------
cry = VB("Crystals")
def crystal(x, y, z, s=1.0):
    e = link(bpy.data.objects.new("CGlow", None)); e.location = (x, y, z + 1.6 * s); e["s"] = s
    for k in range(random.randint(5, 8)):
        r = random.uniform(.18, .38) * s; h = random.uniform(1.0, 2.8) * s * (1.4 if k == 0 else 1)
        rot = (random.uniform(-.55, .55), random.uniform(-.55, .55), random.uniform(0, 6)) if k else (0, 0, 0)
        R = M((x + random.uniform(-.4, .4) * s, y + random.uniform(-.4, .4) * s, z), rot)
        cry.cone(r, r, h, R @ M((0, 0, h / 2)), (1, 1, 1), seg=6)
        cry.cone(r, 0, r * 2.2, R @ M((0, 0, h + r * 1.1)), (1, 1, 1), seg=6)
crystal(-8.5, 5.5, 0.4, 1.3)
crystal(-6.2, 7.6, 0.2, 0.8)
crystal(3.6, 13.5, 0.5, 0.9)
crystal(-4.5, 21, 0.6, 1.2)
crystal(-8, 34, 0.9, 1.8)
crystal(9, 41, 1.0, 1.6)
for th, d, s in [(0.25, 1.1, 1.5), (2.9, 1.08, 1.6), (1.45, 1.2, 1.2), (0.9, 1.25, 1.0), (2.5, 1.22, 1.1), (1.95, 1.1, 0.9)]:
    x, y = on_rim(th, d); crystal(x, y, Hm(x, y) - 0.2, s)
cry.done(crystalM)

# ---------------- 浮島 ----------------
for k, (x, y, z, r) in enumerate([(70, 210, 95, 12), (-110, 260, 120, 16), (25, 330, 150, 9), (160, 170, 70, 7)]):
    fv = VB(f"Floater{k}")
    fv.cone(r, 0.6, r * 1.4, M((0, 0, -r * 0.7), (math.pi, 0, 0)), lambda co, n: jit(ROCK[random.randint(0, 2)], .06), seg=9)
    fv.ico(r * 0.75, M((0, 0, -r * 0.6)), lambda co, n: jit(ROCK[1], .05), sub=2, rough=.35, seed=k)
    fv.cone(r * 1.02, r * 0.95, 0.8, M((0, 0, 0.3)), lambda co, n: jit(GRASS[k % 3], .08), seg=9)
    for t in range(2 + k % 2):
        px, py = random.uniform(-r * .5, r * .5), random.uniform(-r * .5, r * .5); s = r / 12
        fv.cone(0.3 * s, .2 * s, 2.5 * s, M((px, py, 1.4 * s)), TRUNK, seg=6)
        for j, (rr, hh, dz) in enumerate([(2.4, 4, 3), (1.7, 3.4, 5.2), (1.0, 2.6, 7)]):
            fv.cone(rr * s, .05, hh * s, M((px, py, dz * s)), PINE[j % 3], seg=7)
    o = fv.done(); o.location = (x, y, z)

# ---------------- 桟橋 (blender: +Y = 湖の奥, Z 上) ----------------
# 立っている場所（y≈0）が桟橋の先端。板は後ろの岸へ向かってのびる
pier = link(bpy.data.objects.new("Pier", None))
deckZ = 1.4
END = 2.4
for i in range(40):
    y = END - 0.23 - i * 0.5
    w = 0.46 + random.uniform(-0.02, 0.02)
    box(f"Plank{i}", (1.75, w / 2, 0.07), (random.uniform(-0.03, 0.03), y, deckZ + random.uniform(-0.015, 0.015)), wood,
        rot=(random.uniform(-0.01, 0.01), random.uniform(-0.015, 0.015), random.uniform(-0.01, 0.01)), parent=pier)
# 先端の太い杭（角）と、後ろへ続く杭
for j, y in enumerate([END - 0.1, -2.6, -7.6, -12.6, -17.4]):
    for x in (-1.65, 1.65):
        top = deckZ + (0.6 if j == 0 else 0.25)
        r = 0.27 if j == 0 else 0.22
        cyl(f"Post{j}_{x}", r, r + 0.02, top + 3, (x, y, top - (top + 3) / 2), woodDark, seg=12, parent=pier)
        cyl(f"PostTop{j}_{x}", r + 0.01, r + 0.01, 0.05, (x, y, top), wood, seg=12, parent=pier)
    box(f"Beam{j}", (1.8, 0.12, 0.14), (0, y, deckZ - 0.2), woodDark, parent=pier)
box("EndBoard", (1.9, 0.06, 0.16), (0, END + 0.02, deckZ - 0.05), woodDark, parent=pier)
for x in (-1.65, 1.65):
    box(f"Stringer{x}", (0.1, 10.5, 0.14), (x, END - 10.5, deckZ - 0.12), woodDark, parent=pier)
    for y0, y1 in [(-17.4, -12.6), (-12.6, -7.6), (-7.6, -2.6), (-2.6, END - 0.1)]:
        cyl(f"Rope{x}_{y0}", 0.025, 0.025, y1 - y0, (x, (y0 + y1) / 2, deckZ + 0.22), rope, seg=6, rot=(math.pi / 2, 0, 0), parent=pier)
# ランタンの柱（先端の左の角に立てる）
lx, ly = -1.65, END - 0.1
box("LampPost", (0.14, 0.14, 1.6), (lx, ly, deckZ + 1.9), woodDark, parent=pier)
box("LampArm", (0.55, 0.08, 0.08), (lx - 0.5, ly, deckZ + 3.45), woodDark, parent=pier)
box("LampBrace", (0.4, 0.06, 0.06), (lx - 0.28, ly, deckZ + 3.15), woodDark, rot=(0, 0.75, 0), parent=pier)
box("LampTop", (0.18, 0.18, 0.05), (lx - 0.9, ly, deckZ + 3.05), iron, parent=pier)
box("LampGlassBox", (0.14, 0.14, 0.2), (lx - 0.9, ly, deckZ + 2.8), glass, parent=pier)
box("LampBottom", (0.17, 0.17, 0.04), (lx - 0.9, ly, deckZ + 2.56), iron, parent=pier)
cyl("LampHook", 0.01, 0.01, 0.3, (lx - 0.9, ly, deckZ + 3.25), iron, seg=6, parent=pier)
e = link(bpy.data.objects.new("LampPos", None), pier); e.location = (lx - 0.9, ly, deckZ + 2.8)
# 樽と木箱（先端の左側）
cyl("Barrel", 0.3, 0.3, 0.8, (-1.15, 1.55, deckZ + 0.45), wood, seg=14, parent=pier)
for zz in (0.12, 0.45, 0.75):
    torus(f"Hoop{zz}", 0.315, 0.02, (-1.15, 1.55, deckZ + 0.07 + zz), iron, parent=pier)
box("Crate", (0.26, 0.26, 0.26), (-0.75, 1.95, deckZ + 0.33), wood, rot=(0, 0, 0.3), parent=pier)
box("Crate2", (0.2, 0.2, 0.2), (-1.2, 0.8, deckZ + 0.27), woodDark, rot=(0, 0, -0.2), parent=pier)

# 小舟（右側に係留）
boat = link(bpy.data.objects.new("Boat", None))
boat.location = (3.4, -0.5, 0.05); boat.rotation_euler = (0, 0, 0.1)
me = bpy.data.meshes.new("Hull"); hb = bmesh.new()
secs = []
for i in range(9):
    t = i / 8; yy = -2.2 + 4.4 * t; wdt = 0.75 * math.sin(math.pi * (0.08 + 0.84 * t)) ** 0.7
    zt = 0.45 + 0.25 * abs(t - 0.5) ** 2 * 4
    secs.append([hb.verts.new(p) for p in [(-wdt, yy, zt), (-wdt * 0.75, yy, -0.1), (0, yy, -0.25), (wdt * 0.75, yy, -0.1), (wdt, yy, zt)]])
for i in range(8):
    for k in range(4):
        hb.faces.new((secs[i][k], secs[i][k + 1], secs[i + 1][k + 1], secs[i + 1][k]))
bmesh.ops.solidify(hb, geom=hb.faces[:], thickness=0.05)
hb.normal_update(); hb.to_mesh(me); hb.free(); me.materials.append(wood)
link(bpy.data.objects.new("Hull", me), boat)
box("Seat", (0.62, 0.15, 0.03), (0, 0.3, 0.25), woodDark, parent=boat)
box("Seat2", (0.5, 0.13, 0.03), (0, -1.2, 0.3), woodDark, parent=boat)
cyl("Oar", 0.03, 0.03, 2.6, (0.2, -0.2, 0.35), woodDark, seg=6, rot=(math.pi / 2, 0, 0.25), parent=boat)

# ---------------- fishing rod (separate root, origin at reel seat) ----------------
# rod points along +Y (forward), handle at origin
rod = link(bpy.data.objects.new("Rod", None))
cyl("RodCork", 0.019, 0.017, 0.45, (0, -0.2, 0), cork, rot=(math.pi / 2, 0, 0), parent=rod)
cyl("RodButt", 0.022, 0.022, 0.05, (0, -0.44, 0), iron, rot=(math.pi / 2, 0, 0), parent=rod)
cyl("RodSeat", 0.016, 0.016, 0.14, (0, 0.08, 0), reelM, rot=(math.pi / 2, 0, 0), parent=rod)
L = 2.3
cyl("RodBlank", 0.012, 0.0025, L, (0, 0.15 + L / 2, 0), blank, seg=10, rot=(-math.pi / 2, 0, 0), parent=rod)
cyl("RodWinding", 0.015, 0.015, 0.04, (0, 0.17, 0), gold, rot=(math.pi / 2, 0, 0), parent=rod)
for k, t in enumerate([0.25, 0.45, 0.62, 0.76, 0.88, 0.97]):
    y = 0.15 + L * t
    rr = 0.03 * (1 - t) + 0.006
    torus(f"Guide{k}", rr, 0.0018, (0, y, -0.012 - rr), reelM, rot=(math.pi / 2, 0, 0), parent=rod)
# spinning reel under the rod
cyl("ReelStem", 0.006, 0.006, 0.07, (0, 0.06, -0.04), reelM, parent=rod)
cyl("ReelBody", 0.03, 0.03, 0.05, (0, 0.06, -0.085), iron, rot=(math.pi / 2, 0, 0), parent=rod)
cyl("ReelSpool", 0.026, 0.024, 0.04, (0, 0.105, -0.085), reelM, rot=(math.pi / 2, 0, 0), parent=rod)
torus("ReelLine", 0.023, 0.009, (0, 0.105, -0.085), mat("Line", (0.85, 0.9, 0.95), 0.4), rot=(math.pi / 2, 0, 0), parent=rod)
box("ReelHandleArm", (0.04, 0.004, 0.004), (0.05, 0.06, -0.085), reelM, parent=rod)
cyl("ReelKnob", 0.008, 0.008, 0.025, (0.09, 0.06, -0.085), woodDark, rot=(0, math.pi / 2, 0), parent=rod)
tip = link(bpy.data.objects.new("RodTip", None), rod)
tip.location = (0, 0.15 + L, 0)


bpy.ops.object.select_all(action='SELECT')
kw = dict(filepath=out, export_format='GLB', export_yup=True, export_apply=True, use_selection=False)
try:
    bpy.ops.export_scene.gltf(**kw, export_vertex_color='ACTIVE')
except TypeError:
    bpy.ops.export_scene.gltf(**kw)
print("EXPORTED", out)
