"""Preview pictures of finished GLB files on snow under a sunny sky, with the shared materials.
   blender -b --python tools/art/preview.py -- out.png file[:lod][@x,y,z[,yaw[,scale]]] ... [cam=x,y,z] [at=x,y,z] [fov=35] [sun=elev,azim] [n=48] [size=1280x720] [ground=0] [+ out2.png ...]   '+' starts another picture"""
import bpy, sys, json, struct, numpy as np, math, os
A = sys.argv[sys.argv.index('--') + 1:]; O = O_ = 'public/art'
def read(path):
    b = open(path, 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; j = json.loads(b[20:20 + n]); B = b[28 + n:]; T = {5120: 'i1', 5121: 'u1', 5123: '<u2', 5125: '<u4', 5126: '<f4'}; W = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}
    def acc(i):
        a = j['accessors'][i]; v = j['bufferViews'][a['bufferView']]; t = np.dtype(T[a['componentType']]); w = W[a['type']]; st = v.get('byteStride', t.itemsize * w); k = st // t.itemsize; return np.frombuffer(B, t, a['count'] * k, v['byteOffset']).reshape(a['count'], k)[:, :w]
    return {m['name']: {**{k: acc(i) for k, i in m['primitives'][0]['attributes'].items()}, 'idx': acc(m['primitives'][0]['indices']).reshape(-1, 3)} for m in j['meshes']}
MJ = json.load(open(f'{O}/materials.json')); cache = {}
def img(f, cs):
    i = bpy.data.images.load(os.path.abspath(f), check_existing=True); i.alpha_mode = 'CHANNEL_PACKED'; i.colorspace_settings.name = cs; return i
def material(i):
    if i in cache: return cache[i]
    if i >= 16: return tree_material(i)
    d = MJ['materials'][i]; m = bpy.data.materials.new(d['name']); m.use_nodes = True; N = m.node_tree.nodes; L = m.node_tree.links; p = N['Principled BSDF']; uv = N.new('ShaderNodeUVMap'); mp = N.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (1 / d['tile'],) * 2 + (1,); L.new(uv.outputs[0], mp.inputs[0])
    a = N.new('ShaderNodeTexImage'); a.image = img(f"{O}/mat-a-{d['layer']:02d}.webp", 'sRGB'); n = N.new('ShaderNodeTexImage'); n.image = img(f"{O}/mat-n-{d['layer']:02d}.webp", 'Non-Color'); L.new(mp.outputs[0], a.inputs[0]); L.new(mp.outputs[0], n.inputs[0]); c = N.new('ShaderNodeVertexColor'); c.layer_name = 'Col'; x = N.new('ShaderNodeMix'); x.data_type = 'RGBA'; x.blend_type = 'MULTIPLY'; x.inputs[0].default_value = 1; L.new(a.outputs[0], x.inputs[6]); L.new(c.outputs[0], x.inputs[7])
    s = N.new('ShaderNodeSeparateColor'); L.new(n.outputs[0], s.inputs[0]); k = N.new('ShaderNodeCombineColor'); L.new(s.outputs[0], k.inputs[0]); L.new(s.outputs[1], k.inputs[1]); k.inputs[2].default_value = .95; nm = N.new('ShaderNodeNormalMap'); nm.inputs[0].default_value = 1; L.new(k.outputs[0], nm.inputs[1]); L.new(nm.outputs[0], p.inputs['Normal'])
    L.new(x.outputs[2], p.inputs['Base Color']); L.new(a.outputs[1], p.inputs['Roughness']); p.inputs['Metallic'].default_value = d['metalness']
    if i == 3: p.inputs['Roughness'].default_value = .04; L.remove(p.inputs['Roughness'].links[0]); p.inputs['IOR'].default_value = 1.7
    if i == 7: p.inputs['Subsurface Weight'].default_value = .15; p.inputs['Subsurface Radius'].default_value = (.03, .05, .08)
    if i == 9: L.new(x.outputs[2], p.inputs['Emission Color']); p.inputs['Emission Strength'].default_value = 3
    cache[i] = m; return m
def tree_material(i):
    m = bpy.data.materials.new('tree'); m.use_nodes = True; N = m.node_tree.nodes; L = m.node_tree.links; p = N['Principled BSDF']; O = N['Material Output']; a = N.new('ShaderNodeTexImage'); a.image = img(f'{O_}/tree-a.webp', 'sRGB'); n = N.new('ShaderNodeTexImage'); n.image = img(f'{O_}/tree-n.webp', 'Non-Color')
    c = N.new('ShaderNodeVertexColor'); c.layer_name = 'Col'; x = N.new('ShaderNodeMix'); x.data_type = 'RGBA'; x.blend_type = 'MULTIPLY'; x.inputs[0].default_value = 1; L.new(a.outputs[0], x.inputs[6]); L.new(c.outputs[0], x.inputs[7]); y = N.new('ShaderNodeMix'); y.data_type = 'RGBA'; y.blend_type = 'MULTIPLY'; y.inputs[0].default_value = 1; L.new(x.outputs[2], y.inputs[6]); L.new(c.outputs[1], y.inputs[7]); L.new(y.outputs[2], p.inputs['Base Color']); p.inputs['Roughness'].default_value = .75; cache[i] = m
    if i == 17: return m
    t = N.new('ShaderNodeBsdfTranslucent'); L.new(y.outputs[2], t.inputs[0]); k = N.new('ShaderNodeMixShader'); k.inputs[0].default_value = .3; L.new(p.outputs[0], k.inputs[1]); L.new(t.outputs[0], k.inputs[2]); T = N.new('ShaderNodeBsdfTransparent'); z = N.new('ShaderNodeMixShader'); g = N.new('ShaderNodeMath'); g.operation = 'GREATER_THAN'; g.inputs[1].default_value = .5; L.new(a.outputs[1], g.inputs[0]); L.new(g.outputs[0], z.inputs[0]); L.new(T.outputs[0], z.inputs[1]); L.new(k.outputs[0], z.inputs[2]); L.new(z.outputs[0], O.inputs[0]); return m
def add(q, name, at, yaw, k=1.):
    v = q['POSITION'].astype(float) * k; r = math.radians(yaw); c, s = math.cos(r), math.sin(r); R = np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]]); n = q['NORMAL'].astype(float) @ R.T; v = v @ R.T + np.array(at); C = np.array([[1, 0, 0], [0, 0, -1], [0, 1, 0]]); v = v @ C.T; n = n @ C.T; t = q['idx'].astype(int)
    me = bpy.data.meshes.new(name); me.from_pydata(v.tolist(), [], t.tolist()); f = t.ravel(); u = me.uv_layers.new(name='UVMap'); uv = q['TEXCOORD_0'][f] * [1, -1]; u.data.foreach_set('uv', uv.astype('f4').ravel()); ca = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT'); ca.data.foreach_set('color', (q['COLOR_0'] / 255).astype('f4').ravel()); mi = q['_MAT'][:, 0].astype(int)[t[:, 0]]; u2 = np.unique(mi)
    for i in u2: me.materials.append(material(int(i)))
    me.polygons.foreach_set('material_index', np.searchsorted(u2, mi)); me.polygons.foreach_set('use_smooth', np.ones(len(t), bool)); me.normals_split_custom_set_from_vertices((n / np.linalg.norm(n, axis=1, keepdims=True)).tolist()); ob = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(ob)
def scene(cam, look, fov, sun, n, size, ground):
    S = bpy.context.scene; S.render.engine = 'CYCLES'; S.cycles.samples = n; S.cycles.use_denoising = True; S.cycles.max_bounces = 6; S.cycles.transparent_max_bounces = 90
    try:
        pr = bpy.context.preferences.addons['cycles'].preferences; pr.compute_device_type = 'OPTIX'; pr.get_devices()
        for d in pr.devices: d.use = d.type == 'OPTIX'
        S.cycles.device = 'GPU'
    except Exception as e: print('cpu', e)
    w = bpy.data.worlds.new('w'); S.world = w; w.use_nodes = True; k = w.node_tree.nodes.new('ShaderNodeTexSky'); k.sun_elevation, k.sun_rotation = [math.radians(x) for x in sun]; k.sun_size = math.radians(.8); k.altitude = 2500
    w.node_tree.links.new(k.outputs[0], w.node_tree.nodes['Background'].inputs[0]); w.node_tree.nodes['Background'].inputs[1].default_value = .105
    if ground:
        g = np.linspace(-1, 1, 161); X, Y = np.meshgrid(np.sign(g) * np.abs(g) ** 2 * 160, np.sign(g) * np.abs(g) ** 2 * 160); Z = .05 * np.sin(X * .9 + np.sin(Y * .7)) * np.sin(Y * .8) + np.clip(np.hypot(X, Y) - 30, 0, 200) * .1 * (1 + .6 * np.sin(X * .03 + 1) * np.cos(Y * .04)); v = np.c_[X.ravel(), Y.ravel(), Z.ravel()]; i, j = np.meshgrid(np.arange(160), np.arange(160), indexing='ij'); a = (i * 161 + j).ravel(); me = bpy.data.meshes.new('g'); me.from_pydata(v.tolist(), [], np.c_[a, a + 1, a + 162, a + 161].tolist()); me.uv_layers.new(name='UVMap').data.foreach_set('uv', v[np.array([list(p.vertices) for p in me.polygons]).ravel()][:, :2].astype('f4').ravel()); me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', np.ones(len(v) * 4, 'f4')); me.materials.append(material(7)); me.polygons.foreach_set('use_smooth', [True] * len(me.polygons)); bpy.context.collection.objects.link(bpy.data.objects.new('g', me))
    from mathutils import Vector
    c = bpy.data.objects.new('c', bpy.data.cameras.new('c')); bpy.context.collection.objects.link(c); f = lambda p: Vector((p[0], -p[2], p[1])); c.location = f(cam); c.rotation_euler = (f(look) - f(cam)).to_track_quat('-Z', 'Y').to_euler(); c.data.angle = math.radians(fov); c.data.clip_end = 2000; S.camera = c; S.render.resolution_x, S.render.resolution_y = size; S.view_settings.view_transform = 'AgX'; S.view_settings.look = 'AgX - Medium High Contrast'; S.render.image_settings.file_format = 'PNG'
def shot(A):
    cache.clear()
    bpy.ops.wm.read_factory_settings(use_empty=True); o = dict(x.split('=') for x in A[1:] if '=' in x); fl = lambda s: [float(x) for x in s.split(',')]; lo, hi = np.full(3, 1e9), np.full(3, -1e9)
    for a in [x for x in A[1:] if '=' not in x]:
        f, _, p = a.partition('@'); f, _, l = f.partition(':'); p = fl(p) if p else [0, 0, 0]; q = read(f'{O}/{f}.glb'); q = q[l or next(iter(q))]; k = p[4] if len(p) > 4 else 1; add(q, f, p[:3], p[3] if len(p) > 3 else 0, k); lo = np.minimum(lo, q['POSITION'].min(0) * k + p[:3]); hi = np.maximum(hi, q['POSITION'].max(0) * k + p[:3])
    c = (lo + hi) / 2; r = np.linalg.norm(hi - lo); at = fl(o['at']) if 'at' in o else c; cam = fl(o['cam']) if 'cam' in o else c + np.array([.55, .12, .85]) * r * 1.25
    scene(cam, at, float(o.get('fov', 35)), fl(o.get('sun', '32,125')), int(o.get('n', 40)), [int(x) for x in o.get('size', '1280x720').split('x')], int(o.get('ground', 1))); bpy.context.scene.render.filepath = os.path.abspath(A[0]); bpy.ops.render.render(write_still=True)
if __name__ == '__main__':
    shots = [[]]
    for x in A: shots.append([]) if x == '+' else shots[-1].append(x)
    for q in shots: shot(q)
