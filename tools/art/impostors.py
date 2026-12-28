"""Far trees: each tree's near model seen from 8 sides, into tree-far-a.webp (rgb albedo, a cover) and tree-far-n.webp (rg normal in the quad's own space, b snow, a occlusion).
   sh tools/art/bl.sh tools/art/impostors.py"""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *; import textures as T, bpy
import importlib.util; from preview import read, img
from trees import DEFS, HALF; from twigs import dilate
CW, CH, VIEWS = 128, 256, 8
def main():
    bpy.ops.wm.read_factory_settings(use_empty=True); names = list(DEFS); Wd, H = CW * VIEWS, CH * len(names); S = bpy.context.scene; vs, uv, cs, ns, ts, mt, o = [], [], [], [], [], [], 0
    for r, nm in enumerate(names):
        q = read(f'{OUT}/{nm}.glb')['lod0']; hw = HALF[nm]
        for k in range(VIEWS):
            R = rotm('y', -k * 360 / VIEWS); v = q['POSITION'] @ R.T; n = nrm(q['NORMAL'].astype(float)) @ R.T; vs.append(np.c_[(k + .5) * CW + np.clip(v[:, 0] / hw, -.99, .99) * CW / 2, H - (r + 1) * CH + np.clip((v[:, 1] + .02) / 1.07, 0, .995) * CH, v[:, 2] * 200]); ns.append(n); uv.append(q['TEXCOORD_0'] * [1, -1]); cs.append(q['COLOR_0'] / 255); mt.append(q['_MAT'][:, 0][q['idx'][:, 0]]); ts.append(q['idx'].astype(int) + o); o += len(v)
    v, t, u, c, n, m = map(np.concatenate, (vs, ts, uv, cs, ns, mt)); me = bpy.data.meshes.new('a'); me.vertices.add(len(v)); me.vertices.foreach_set('co', v.astype('f4').ravel()); me.loops.add(len(t) * 3); me.loops.foreach_set('vertex_index', t.astype('i4').ravel()); me.polygons.add(len(t)); me.polygons.foreach_set('loop_start', np.arange(len(t), dtype='i4') * 3); me.update(calc_edges=True); me.uv_layers.new(name='UVMap').data.foreach_set('uv', u[t.ravel()].astype('f4').ravel())
    f = n[:, 2] < 0; n[f] = nrm(n[f] * [1, 1, .2] + V(0, 0, .15))   # seen from behind: lean the soft normal towards the viewer
    for nm, a in (('Col', c[:, :3]), ('Nrm', n * .5 + .5), ('Occ', np.repeat(c[:, 3:], 3, 1))): me.color_attributes.new(nm, 'FLOAT_COLOR', 'POINT').data.foreach_set('color', np.c_[a, np.ones(len(a))].astype('f4').ravel())
    ob = bpy.data.objects.new('a', me); bpy.context.collection.objects.link(ob); cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); cam.data.type = 'ORTHO'; cam.data.ortho_scale = max(Wd, H); cam.location = (Wd / 2, H / 2, 3000); cam.data.clip_end = 6000; bpy.context.collection.objects.link(cam); S.camera = cam; S.render.resolution_x, S.render.resolution_y = Wd, H; S.render.film_transparent = True; S.view_settings.view_transform = 'Raw'; S.render.engine = 'CYCLES'; S.cycles.samples = 48; S.cycles.use_denoising = False; S.cycles.transparent_max_bounces = 64; S.cycles.filter_width = 1.1
    pr = bpy.context.preferences.addons['cycles'].preferences; pr.compute_device_type = 'OPTIX'; pr.get_devices(); [setattr(q, 'use', q.type == 'OPTIX') for q in pr.devices]; S.cycles.device = 'GPU'
    M = bpy.data.materials.new('m'); me.materials.append(M); M.use_nodes = True; N = M.node_tree.nodes; L = M.node_tree.links; N.clear(); O = N.new('ShaderNodeOutputMaterial'); E = N.new('ShaderNodeEmission'); X = N.new('ShaderNodeMixShader'); Z = N.new('ShaderNodeBsdfTransparent'); A = N.new('ShaderNodeTexImage'); A.image = img(f'{OUT}/tree-a.webp', 'sRGB'); B = N.new('ShaderNodeTexImage'); B.image = img(f'{OUT}/tree-n.webp', 'Non-Color'); g = N.new('ShaderNodeMath'); g.operation = 'GREATER_THAN'; g.inputs[1].default_value = .5; L.new(A.outputs[1], g.inputs[0]); L.new(g.outputs[0], X.inputs[0]); L.new(Z.outputs[0], X.inputs[1]); L.new(E.outputs[0], X.inputs[2]); L.new(X.outputs[0], O.inputs[0])
    at = {}
    for nm in ('Col', 'Nrm', 'Occ'): at[nm] = N.new('ShaderNodeVertexColor'); at[nm].layer_name = nm
    mul = N.new('ShaderNodeVectorMath'); mul.operation = 'MULTIPLY'; L.new(A.outputs[0], mul.inputs[0]); L.new(at['Col'].outputs[0], mul.inputs[1]); out = []
    for i, s in enumerate((mul.outputs[0], at['Nrm'].outputs[0], at['Occ'].outputs[0], B.outputs[0])):
        L.new(s, E.inputs[0]); S.render.image_settings.file_format = 'OPEN_EXR'; S.render.image_settings.color_mode = 'RGBA'; p = os.path.abspath(f'data-raw/cache/art/far{i}.exr'); S.render.filepath = p; bpy.ops.render.render(write_still=True); im = bpy.data.images.load(p); im.colorspace_settings.name = 'Non-Color'; a = np.empty(Wd * H * 4, 'f4'); im.pixels.foreach_get(a); out.append(a.reshape(H, Wd, 4)[::-1])
    K = np.clip(out[0][..., 3], 0, 1); w = K[..., None]; dl = lambda x: np.concatenate([dl1(x[y:y + 512]) for y in range(0, H, 512)]); dl1 = lambda x: np.concatenate([dilate(x[:, a:a + 512, :-1], x[:, a:a + 512, -1]) for a in range(0, Wd, 512)], 1); un = lambda x: np.dstack([x[..., :3] / np.maximum(w, 1e-4), K]); al, no, oc, dt = [dl(un(x)) for x in out]; no = nrm(no * 2 - 1); ka = np.maximum(np.round(np.clip(K * 1.25, 0, 1) * 24) / 24, .012)
    A = np.dstack([T.srgb(np.clip(al, 0, 1)), ka]); B = np.dstack([no[..., :2] * .5 + .5, dt[..., 2], np.maximum(np.round(oc[..., 0] * 20) / 20, .05)]); print('KB', T.enc(f'{OUT}/tree-far-a.webp', A, 70) // 1024, T.enc(f'{OUT}/tree-far-n.webp', B, 60) // 1024, 'phone', T.enc(f'{OUT}/tree-far-a-s.webp', T.half(A), 72) // 1024, T.enc(f'{OUT}/tree-far-n-s.webp', T.half(B), 62) // 1024); g = V(.36, .42, .52); T.enc('shots/art/far.webp', np.dstack([T.srgb(np.clip(al * ka[..., None] + g * (1 - ka[..., None]), 0, 1)), np.ones((H, Wd))]), 85)
main()
