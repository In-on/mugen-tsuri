# Blender script: Objects Kit（なちゃっと水族館、CC0）の石・流木・水草・砂を、AQUA の水槽用に軽くして 1 つの GLB にまとめる
# run: blender -b --factory-startup -P aqua_objects.py -- <キットの glb があるフォルダ> <out.glb>
import bpy, bmesh, random, sys
src, out = sys.argv[sys.argv.index('--') + 1:][:2]
random.seed(4)
# 名前: (残す面の割合, 株や葉を残す割合, 画像の大きさ)
ITEMS = {'k2': (.3, 1, 1024), 'k3': (.3, 1, 1024), 'k5': (.34, 1, 1024), 'w1': (.5, 1, 1024),
         'anubias': (1, 1, 512), 'fern': (.6, 1, 512), 'crypt': (.6, 1, 512), 'hair': (1, .4, 0), 'river_sand': (1, 1, 1024)}
bpy.ops.wm.read_factory_settings(use_empty=True)
for name, (dec, keep, size) in ITEMS.items():
    old = set(bpy.data.objects); imgs = set(bpy.data.images)
    bpy.ops.import_scene.gltf(filepath=f'{src}/{name}.glb')
    new = [o for o in bpy.data.objects if o not in old]
    for im in set(bpy.data.images) - imgs:
        if size and max(im.size) > size: k = size / max(im.size); im.scale(max(1, int(im.size[0] * k)), max(1, int(im.size[1] * k)))
    if name == 'river_sand': bpy.data.objects.remove(next(o for o in new if o.name.startswith('side'))); new = [o for o in bpy.data.objects if o not in old]   # 横の面は使わない
    meshes = [o for o in new if o.type == 'MESH']
    for i, o in enumerate(meshes):
        mw = o.matrix_world.copy(); o.parent = None; o.data.transform(mw); o.matrix_world.identity()
        if keep < 1:
            bm = bmesh.new(); bm.from_mesh(o.data); bm.verts.ensure_lookup_table(); seen = set(); kill = []
            for v in bm.verts:
                if v in seen: continue
                isl, st = [], [v]; seen.add(v)
                while st:
                    a = st.pop(); isl.append(a)
                    for e in a.link_edges:
                        b = e.other_vert(a)
                        if b not in seen: seen.add(b); st.append(b)
                if random.random() > keep: kill += isl
            bmesh.ops.delete(bm, geom=kill, context='VERTS'); bm.to_mesh(o.data); bm.free()
        if dec < 1:
            bpy.context.view_layer.objects.active = o
            m = o.modifiers.new('d', 'DECIMATE'); m.ratio = dec; bpy.ops.object.modifier_apply(modifier=m.name)
        o.name = f'{name}__{i}'; o.data.name = o.name
        print('OBJ', o.name, len(o.data.polygons), [c.name for c in o.data.color_attributes])
    for o in new:
        if o.type != 'MESH': bpy.data.objects.remove(o)
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_image_format='WEBP', export_image_quality=82, export_vertex_color='ACTIVE',
    export_all_vertex_colors=True, export_animations=False, export_yup=True)
