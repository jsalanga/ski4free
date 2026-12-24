"""Review sheet for the yeti: blender -b --python tools/character/yeti.py -- sheet   (writes shots/yeti/yeti-sheet.png)"""
import os, math, numpy as np, bpy
import cel, yeti as Y
RES = (340, 380); INK = .018   # same outline rule as src/render/yeti.ts
B = lambda v: np.c_[v[:, 0], -v[:, 2], v[:, 1]]   # game space to Blender space
P = lambda x, y, z: (x, -z, y)
SRC = {}; MAT = {}
def source(low):
    if low not in SRC: m = Y.build(low); SRC[low] = (m, Y.face_normals(m.v, m.t))
    return SRC[low]
def obj(name, v, t, mat, n=None, c=None):
    me = bpy.data.meshes.new(name); me.from_pydata(B(v).tolist(), [], t.tolist()); me.polygons.foreach_set('use_smooth', [True] * len(t)); me.update()
    if c is not None: me.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', np.c_[c, np.ones(len(c))].astype('f4').ravel())
    if n is not None: me.normals_split_custom_set_from_vertices(B(n).tolist())
    o = bpy.data.objects.new(name, me); me.materials.append(mat); bpy.context.scene.collection.objects.link(o); return o
def place(pose, eye, low=False, extra=None):
    """yeti in a pose, with ink pushed out by the game's rule for this camera"""
    m, hull = source(low); G, X, sc = Y.solve(pose); v, n = Y.skin(m, G, X, sc); h = type('H', (), dict(v=m.v, w=m.w, n=hull)); _, hn = Y.skin(h, G, X, 1.); t = m.t if sc > .05 else m.t[m.w[m.t[:, 0], Y.BI['ski']] < .5]; c = m.c
    if extra: ev, et = extra; t = np.r_[t, et + len(v)]; en = Y.face_normals(ev, et); v, n, hn, c = np.r_[v, ev], np.r_[n, en], np.r_[hn, en], np.r_[c, np.tile(Y.lin('#e2574c'), (len(ev), 1))]
    a = v - np.array(eye, float); d = np.linalg.norm(a, axis=1, keepdims=True); iv = v + hn * INK * np.clip(d / 8, .6, 9) + a / d * (np.minimum(d * .012, .3) + .02)
    return [obj('yeti', v, t, MAT['cel'], n, c), obj('ink', iv, t[:, ::-1], MAT['ink'])]
def tile(cam, pose, eye, at, lens, text, res=RES, **k):
    o = place(pose, eye, **k); cel.aim(cam, P(*eye), P(*at), lens); cel.label(cam, text, res); a = cel.shot(os.path.join(Y.SHOTS, '_tile.png'), res)
    for x in o: d = x.data; bpy.data.objects.remove(x); bpy.data.meshes.remove(d)
    return a
def rider():
    """a plain 1.75 m figure for scale"""
    parts = [Y.ball((1.9, .55, .9), (.2, .56, .2)), Y.ball((1.9, 1.15, .9), (.26, .38, .2)), Y.ball((1.9, 1.61, .9), (.14, .14, .14))]; v = np.concatenate([p[0] for p in parts]); k = np.cumsum([0] + [len(p[0]) for p in parts[:-1]]); return v, np.concatenate([p[1] + i for p, i in zip(parts, k)])
def main(args):
    os.makedirs(Y.SHOTS, exist_ok=True); bpy.ops.wm.read_factory_settings(use_empty=True); cam = cel.setup(RES); MAT.update(cel=cel.cel_material('yeti_cel'), ink=cel.ink_material()); T = []; f = Y.CLIPS; rest = Y.REST; A = (0, 1.75, 0)
    T += [tile(cam, rest, (.4, 2.3, 9.2), (.4, 1.75, 0), 62, 'front, 1.75 m rider', extra=rider()), tile(cam, rest, (9.2, 2.2, .3), A, 62, 'side'), tile(cam, rest, (0, 2.6, -9.2), A, 62, 'back'), tile(cam, rest, (5, 3, 7.7), A, 62, 'three quarter'), tile(cam, rest, (1.3, 3.1, 4.4), (0, 2.72, .2), 80, 'face'), tile(cam, rest, (.0, 2.3, 9.2), A, 62, 'phone model', low=True)]
    # What the player sees: about 60 px tall on white, real size and three times enlarged
    bg = [n for n in bpy.context.scene.world.node_tree.nodes if n.type == 'BACKGROUND'][0]; keep = tuple(bg.inputs[0].default_value); bg.inputs[0].default_value = (.93, .95, 1, 1); s = tile(cam, f['run']['f'](.40), (4, 16, 38), (0, 1.75, 0), 36 * 41.3 / 4.6, '', (84, 84)); bg.inputs[0].default_value = keep
    q = np.ones((RES[1], RES[0], 4), 'f4'); q[..., :3] = s[0, 0, :3]; big = np.repeat(np.repeat(s, 3, 0), 3, 1); q[4:4 + big.shape[0], 44:44 + big.shape[1]] = big; q[-92:-8, 128:212] = s; T.append(q)
    for x, e in ((0, 's'), (.12, 's'), (.25, 's'), (.38, 's'), (.12, 'c'), (.38, 'c'), (.62, 'c')): T.append(tile(cam, f['run']['f'](x), *(((9.5, 2, .6), (0, 1.7, .2), 58) if e == 's' else ((1.5, 6.5, 11.5), (0, 1.6, .3), 74)), 'run %.2f' % x))
    for t in (.30, Y.SNACK, .90, 1.02, Y.GULP, 2.30, 2.80): T.append(tile(cam, f['gobble']['f'](t), (3.8, 2.7, 9.6), (.35, 1.65, .7), 55, 'gobble %.2f s' % t))
    for c, t in (('lunge', .17), ('lunge', .34), ('lunge', .45), ('giveup', .75), ('giveup', .88), ('giveup', 2.), ('giveup', 2.6)): T.append(tile(cam, f[c]['f'](t), (4.6, 2.6, 9.2), (.1, 1.7, .6), 55, '%s %.2f s' % (c, t)))
    cel.sheet(T, 7, os.path.join(Y.SHOTS, 'yeti-sheet.png')); os.remove(os.path.join(Y.SHOTS, '_tile.png')); print('sheet done', len(T))
