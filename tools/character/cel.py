"""Preview look: two-step cel shading, inverted-hull outline, light background; renders tiles and joins them into sheets."""
import bpy, math, numpy as np
from mathutils import Vector, Matrix
SUN = Vector((-.45, -.62, .75)).normalized()

def setup(res=(480, 540)):
    sc = bpy.context.scene; sc.render.engine = 'BLENDER_EEVEE'; sc.eevee.taa_render_samples = 16; sc.render.resolution_x, sc.render.resolution_y = res; sc.view_settings.view_transform = 'Standard'
    sc.render.image_settings.file_format = 'PNG'; sc.render.film_transparent = False; w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; bg = [n for n in w.node_tree.nodes if n.type == 'BACKGROUND'][0]; bg.inputs[0].default_value = (.80, .87, .95, 1); bg.inputs[1].default_value = 1
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam; return cam

def cel_material(name, colour=None, gloss=False, attr='Color'):
    """emission = albedo * (light or cool shadow), band from N.L"""
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear(); N = nt.nodes.new; L = nt.links.new
    out = N('ShaderNodeOutputMaterial'); em = N('ShaderNodeEmission'); L(em.outputs[0], out.inputs[0]); geo = N('ShaderNodeNewGeometry'); dot = N('ShaderNodeVectorMath'); dot.operation = 'DOT_PRODUCT'; dot.inputs[1].default_value = SUN; L(geo.outputs['Normal'], dot.inputs[0])
    if colour is None: c = N('ShaderNodeVertexColor'); c.layer_name = attr; col = c.outputs[0]
    else: c = N('ShaderNodeRGB'); c.outputs[0].default_value = (*colour, 1); col = c.outputs[0]
    def step(a, b, src):
        r = N('ShaderNodeMapRange'); r.inputs[1].default_value = a; r.inputs[2].default_value = b; L(src, r.inputs[0]); return r.outputs[0]
    def mix(f, a, b, mode='MIX'):
        x = N('ShaderNodeMix'); x.data_type = 'RGBA'; x.blend_type = mode; s = [i for i in x.inputs if i.type == 'RGBA']
        if isinstance(f, float): x.inputs[0].default_value = f
        else: L(f, x.inputs[0])
        for i, v in zip(s, (a, b)):
            if isinstance(v, tuple): i.default_value = v
            else: L(v, i)
        return [o for o in x.outputs if o.type == 'RGBA'][0]
    sh = mix(1.0, col, (.36, .40, .66, 1), 'MULTIPLY'); mid = mix(1.0, col, (.70, .72, .88, 1), 'MULTIPLY')
    c1 = mix(step(-.02, .01, dot.outputs['Value']), sh, mid); c2 = mix(step(.24, .27, dot.outputs['Value']), c1, col)
    if gloss:
        rf = N('ShaderNodeVectorMath'); rf.operation = 'REFLECT'; L(geo.outputs['Incoming'], rf.inputs[0]); L(geo.outputs['Normal'], rf.inputs[1]); d2 = N('ShaderNodeVectorMath'); d2.operation = 'DOT_PRODUCT'; d2.inputs[1].default_value = -SUN; L(rf.outputs[0], d2.inputs[0]); c2 = mix(step(.93, .945, d2.outputs['Value']), c2, (1, 1, 1, 1))
    L(c2, em.inputs[0]); m.use_backface_culling = False; return m

def ink_material():
    m = bpy.data.materials.new('ink'); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear(); o = nt.nodes.new('ShaderNodeOutputMaterial'); mx = nt.nodes.new('ShaderNodeMixShader'); g = nt.nodes.new('ShaderNodeNewGeometry'); e = nt.nodes.new('ShaderNodeEmission'); e.inputs[0].default_value = (.012, .012, .045, 1); t = nt.nodes.new('ShaderNodeBsdfTransparent')
    nt.links.new(g.outputs['Backfacing'], mx.inputs[0]); nt.links.new(e.outputs[0], mx.inputs[1]); nt.links.new(t.outputs[0], mx.inputs[2]); nt.links.new(mx.outputs[0], o.inputs[0]); m.use_backface_culling = True; return m
_ink = None
def outline(o, w=.0035):
    global _ink
    try: _ink.name
    except Exception: _ink = ink_material()
    k = len(o.data.materials); o.data.materials.append(_ink); s = o.modifiers.new('ink', 'SOLIDIFY'); s.thickness = w; s.offset = 1; s.use_flip_normals = True; s.use_rim = False; s.material_offset = 99; s.use_quality_normals = False

def dress(o, gloss=('helmet',), line=.0035):
    for s in o.material_slots:
        n = s.material.name.split('.')[0]; s.material = cel_material(n + '_cel', gloss=n in gloss)
    outline(o, line)

def aim(cam, pos, target, lens=50, ortho=None):
    cam.location = pos; cam.rotation_euler = (Vector(target) - Vector(pos)).to_track_quat('-Z', 'Y').to_euler(); cam.data.lens = lens; cam.data.type = 'ORTHO' if ortho else 'PERSP'
    if ortho: cam.data.ortho_scale = ortho

_lab = None
def label(cam, text, res):
    """text pinned to the lower left of the frame"""
    global _lab
    try: _lab.name
    except Exception:
        cu = bpy.data.curves.new('lab', 'FONT'); _lab = bpy.data.objects.new('lab', cu); bpy.context.scene.collection.objects.link(_lab); m = bpy.data.materials.new('labm'); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear(); e = nt.nodes.new('ShaderNodeEmission'); e.inputs[0].default_value = (.01, .015, .06, 1); o = nt.nodes.new('ShaderNodeOutputMaterial'); nt.links.new(e.outputs[0], o.inputs[0]); cu.materials.append(m); _lab.parent = cam
    d = .3; hw = d * 18 / cam.data.lens if cam.data.type == 'PERSP' else cam.data.ortho_scale / 2; big = max(res); hx, hy = hw * res[0] / big, hw * res[1] / big; k = hw * 2 / big
    _lab.data.body = text; _lab.data.size = 25 * k; _lab.location = (-hx + 14 * k, -hy + 16 * k, -d); cam.data.clip_start = .05

def shot(path, res):
    sc = bpy.context.scene; sc.render.resolution_x, sc.render.resolution_y = res; sc.render.filepath = path; bpy.ops.render.render(write_still=True); im = bpy.data.images.load(path); a = np.zeros(res[0] * res[1] * 4, 'f4'); im.pixels.foreach_get(a); bpy.data.images.remove(im); return a.reshape(res[1], res[0], 4)[::-1]
def sheet(tiles, cols, path, gap=6):
    h, w = tiles[0].shape[:2]; rows = math.ceil(len(tiles) / cols); A = np.ones((rows * h + (rows - 1) * gap, cols * w + (cols - 1) * gap, 4), 'f4')
    for i, t in enumerate(tiles): r, c = divmod(i, cols); A[r * (h + gap):r * (h + gap) + h, c * (w + gap):c * (w + gap) + w] = t
    im = bpy.data.images.new('sheet', A.shape[1], A.shape[0]); im.pixels.foreach_set(A[::-1].ravel()); im.filepath_raw = path; im.file_format = 'PNG'; im.save(); bpy.data.images.remove(im)
