# 魚モデル(GLB)を1匹ずつ読み込み、図鑑用のサムネイル(webp)を Blender で描画する
# 実行: blender -b -P thumbs.py -- <fishフォルダ> <出力フォルダ>
import bpy, sys, os, math, json
from mathutils import Vector

src, out = sys.argv[sys.argv.index("--") + 1:][:2]
os.makedirs(out, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scn = bpy.context.scene
for eng in ('BLENDER_EEVEE_NEXT', 'BLENDER_EEVEE'):
    try: scn.render.engine = eng; break
    except Exception: pass
r = scn.render
r.resolution_x, r.resolution_y = 360, 240
r.film_transparent = True
r.image_settings.file_format = 'WEBP'
r.image_settings.color_mode = 'RGBA'
r.image_settings.quality = 82
try: scn.view_settings.view_transform = 'Standard'
except Exception: pass

world = bpy.data.worlds.new("W"); scn.world = world; world.use_nodes = True
world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.55, 0.6, 0.65, 1)
world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.9
def light(name, loc, energy):
    d = bpy.data.lights.new(name, 'SUN'); d.energy = energy
    o = bpy.data.objects.new(name, d); scn.collection.objects.link(o)
    o.rotation_euler = (Vector((0, 0, 0)) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
light("Key", (1, -3, 2.5), 3.0)
light("Fill", (-2, -2, -0.5), 0.8)
light("Rim", (0, 3, 1), 1.5)
cam_d = bpy.data.cameras.new("Cam"); cam_d.type = 'ORTHO'
cam = bpy.data.objects.new("Cam", cam_d); scn.collection.objects.link(cam); scn.camera = cam
cam.location = (0, -5, 0); cam.rotation_euler = (math.pi / 2, 0, 0)

files = sorted(f for f in os.listdir(src) if f.endswith('.glb'))
for i, f in enumerate(files):
    key = f[:-4]
    keep = {cam.name, "Key", "Fill", "Rim"}
    for o in list(scn.objects):
        if o.name not in keep: bpy.data.objects.remove(o, do_unlink=True)
    for m in list(bpy.data.meshes):
        if m.users == 0: bpy.data.meshes.remove(m)
    for im in list(bpy.data.images):
        if im.users == 0: bpy.data.images.remove(im)
    bpy.ops.import_scene.gltf(filepath=os.path.join(src, f))
    objs = [o for o in scn.objects if o.type == 'MESH']
    pts = [o.matrix_world @ Vector(c) for o in objs for c in o.bound_box]
    mn = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    mx = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    c = (mn + mx) / 2; sx, sz = mx.x - mn.x, mx.z - mn.z
    cam.location = (c.x, -5, c.z)
    cam_d.ortho_scale = max(sx * 1.08, sz * 1.08 * 1.5)
    r.filepath = os.path.join(out, key + ".webp")
    bpy.ops.render.render(write_still=True)
    print("THUMB", i + 1, len(files), key, flush=True)
