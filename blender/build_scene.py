# Blender script: builds pier, fishing rod, islands, lighthouse, buoy -> GLB
# run: blender -b -P build_scene.py -- <out.glb>
import bpy, bmesh, math, random, sys
from mathutils import Vector, noise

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
white = mat("PaintWhite", (0.9, 0.9, 0.88), 0.6)
red = mat("PaintRed", (0.7, 0.07, 0.05), 0.6)
glass = mat("LampGlass", (1.0, 0.95, 0.7), 0.1)
terrain = mat("Terrain", (1, 1, 1), 0.95, vcol=True)
bucketM = mat("BucketBlue", (0.08, 0.25, 0.55), 0.5)
yellow = mat("PaintYellow", (0.9, 0.7, 0.05), 0.6)

# ---------------- pier (blender: +Y = sea forward, Z up) ----------------
pier = link(bpy.data.objects.new("Pier", None))
deckZ = 1.4
for i in range(80):
    y = -38 + i * 0.5
    w = 0.44 + random.uniform(-0.02, 0.02)
    p = box(f"Plank{i}", (1.6, w / 2, 0.05), (random.uniform(-0.01, 0.01), y, deckZ + random.uniform(-0.01, 0.01)), wood,
            rot=(0, random.uniform(-0.01, 0.01), random.uniform(-0.004, 0.004)), parent=pier)
for j in range(10):
    y = -36 + j * 4
    for x in (-1.5, 1.5):
        cyl(f"Post{j}_{x}", 0.16, 0.16, 6, (x, y, deckZ - 2.6), woodDark, parent=pier)
    box(f"Beam{j}", (1.7, 0.1, 0.12), (0, y, deckZ - 0.18), woodDark, parent=pier)
for x in (-1.5, 1.5):
    box(f"Stringer{x}", (0.08, 20, 0.12), (x, -18, deckZ - 0.1), woodDark, parent=pier)
    # railing
    for j in range(10):
        y = -36 + j * 4
        box(f"RailPost{j}_{x}", (0.06, 0.06, 0.5), (x, y, deckZ + 0.5), woodDark, parent=pier)
    box(f"Rail{x}", (0.07, 18, 0.05), (x, -18, deckZ + 1.0), wood, parent=pier)
# end bollards & rope
for x in (-1.3, 1.3):
    cyl(f"Bollard{x}", 0.14, 0.14, 0.5, (x, 1.5, deckZ + 0.27), iron, parent=pier)
    cyl(f"BollardCap{x}", 0.2, 0.2, 0.08, (x, 1.5, deckZ + 0.55), iron, parent=pier)
    torus(f"RopeCoil{x}", 0.18, 0.035, (x, 1.5, deckZ + 0.2), rope, parent=pier)
# bucket + tackle box near the player
cyl("Bucket", 0.17, 0.2, 0.34, (0.9, -0.6, deckZ + 0.2), bucketM, rot=(math.pi, 0, 0), parent=pier)
torus("BucketHandle", 0.18, 0.008, (0.9, -0.6, deckZ + 0.38), iron, rot=(math.pi / 2, 0, 0.3), parent=pier)
box("TackleBox", (0.25, 0.14, 0.12), (-0.95, -0.3, deckZ + 0.15), red, rot=(0, 0, 0.25), parent=pier)
box("TackleLid", (0.26, 0.15, 0.02), (-0.95, -0.3, deckZ + 0.28), PaintRed if False else red, rot=(0, 0, 0.25), parent=pier)
box("TackleHandle", (0.08, 0.02, 0.03), (-0.95, -0.3, deckZ + 0.32), iron, rot=(0, 0, 0.25), parent=pier)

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

# ---------------- islands ----------------
def island(name, cx, cy, radius, height, seed, rough=1.0):
    n = 64
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=n, y_segments=n, size=radius * 1.25)
    off = Vector((seed * 13.1, seed * 7.7, seed * 3.3))
    for v in bm.verts:
        x, y = v.co.x, v.co.y
        d = math.sqrt(x * x + y * y) / radius
        base = max(0.0, 1 - d ** 1.6)
        p = Vector((x / radius * 2.2, y / radius * 2.2, 0)) + off
        nz = noise.fractal(p, 0.6, 2.1, 6)
        ridge = 1 - abs(noise.noise(p * 1.7 + off))
        h = height * (base ** 1.25) * (0.75 + 0.45 * nz * rough + 0.35 * ridge * base)
        v.co.z = h - 6 * (1 - base) * (d > 0.9) - 4
    col = bm.loops.layers.color.new("Col")
    bm.normal_update()
    for f in bm.faces:
        for l in f.loops:
            z = l.vert.co.z
            slope = 1 - abs(l.vert.normal.z)
            r = random.uniform(-0.03, 0.03)
            if z < 1.5:
                c = (0.76 + r, 0.70 + r, 0.55 + r)  # sand
            elif slope > 0.55 or z > height * 0.78:
                g = 0.33 + r + 0.08 * noise.noise(l.vert.co * 0.1)
                c = (g, g * 0.95, g * 0.9)  # rock
            else:
                g = 0.5 + 0.5 * noise.noise(l.vert.co * 0.05 + off)
                c = (0.12 + 0.08 * g + r, 0.26 + 0.12 * g + r, 0.09 + r)  # forest
            l[col] = (*c, 1)
    bm.to_mesh(me); bm.free()
    for p in me.polygons: p.use_smooth = True
    me.materials.append(terrain)
    o = link(bpy.data.objects.new(name, me))
    o.location = (cx, cy, 0)
    return o

island("IslandA", -520, 1500, 420, 210, 1)
island("IslandB", 900, 2400, 650, 340, 2)
island("IslandC", 150, 900, 160, 55, 3, 0.6)
island("IslandD", -1800, 2900, 900, 420, 4)
island("IslandE", 2200, 1300, 380, 120, 5)

# lighthouse on island C
lh = link(bpy.data.objects.new("Lighthouse", None))
lh.location = (150, 900, 0)
topz = 0
for k in range(6):
    hgt = 4.0
    r1 = 3.2 - k * 0.25
    cyl(f"LHSeg{k}", r1, r1 - 0.25, hgt, (0, 0, 46 + k * hgt + hgt / 2), red if k % 2 else white, seg=24, parent=lh)
cyl("LHGallery", 2.8, 2.8, 0.4, (0, 0, 70.2), iron, seg=24, parent=lh)
cyl("LHLamp", 1.4, 1.4, 2.4, (0, 0, 71.6), glass, seg=16, parent=lh)
cyl("LHRoof", 1.9, 0.2, 2.0, (0, 0, 73.8), red, seg=16, parent=lh)

# channel buoy
by = link(bpy.data.objects.new("Buoy", None))
by.location = (-38, 160, 0)
cyl("BuoyFloat", 1.3, 1.1, 1.2, (0, 0, 0.2), red, seg=20, parent=by)
cyl("BuoyMast", 0.6, 0.3, 3.0, (0, 0, 2.3), red, seg=12, parent=by)
cyl("BuoyTop", 0.35, 0.0, 0.7, (0, 0, 4.2), red, seg=12, parent=by)
by2 = link(bpy.data.objects.new("Buoy2", None))
by2.location = (60, 260, 0)
cyl("Buoy2Float", 1.3, 1.1, 1.2, (0, 0, 0.2), yellow, seg=20, parent=by2)
cyl("Buoy2Mast", 0.6, 0.3, 3.0, (0, 0, 2.3), yellow, seg=12, parent=by2)

# distant fishing boat
boat = link(bpy.data.objects.new("Boat", None))
boat.location = (-260, 620, 0)
boat.rotation_euler = (0, 0, 0.6)
me = bpy.data.meshes.new("Hull")
bm = bmesh.new()
pts = [(-1.6, -5, 1.2), (1.6, -5, 1.2), (1.8, 2, 1.4), (0, 6, 1.8), (-1.8, 2, 1.4),
       (-1.0, -4.6, -0.6), (1.0, -4.6, -0.6), (1.1, 2, -0.6), (0, 5, 0.2), (-1.1, 2, -0.6)]
vs = [bm.verts.new(p) for p in pts]
for f in [(0, 1, 2, 3, 4), (9, 8, 7, 6, 5), (0, 5, 6, 1), (1, 6, 7, 2), (2, 7, 8, 3), (3, 8, 9, 4), (4, 9, 5, 0)]:
    bm.faces.new([vs[i] for i in f])
bm.normal_update(); bm.to_mesh(me); bm.free()
me.materials.append(white)
link(bpy.data.objects.new("Hull", me), boat)
box("Cabin", (1.1, 1.4, 0.9), (0, -1.8, 2.1), white, parent=boat)
box("CabinRoof", (1.3, 1.6, 0.08), (0, -1.8, 3.05), mat("Navy", (0.05, 0.1, 0.25), 0.6), parent=boat)
cyl("BoatMast", 0.08, 0.06, 4, (0, 0.5, 3.4), iron, parent=boat)

bpy.ops.object.select_all(action='SELECT')
kw = dict(filepath=out, export_format='GLB', export_yup=True, export_apply=True, use_selection=False)
try:
    bpy.ops.export_scene.gltf(**kw, export_vertex_color='ACTIVE')
except TypeError:
    bpy.ops.export_scene.gltf(**kw)
print("EXPORTED", out)
