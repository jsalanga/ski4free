"""Review sheets, drawn from the finished GLB files with the game's own skinning rules.
    blender -b --python tools/character/sheets.py -- lineup back colours faces      -> shots/char/<sheet>.png
    blender -b --python tools/character/sheets.py -- turn poses r=moss,pip [low] [q=.6] [p=indy+tail] [final]"""
import sys, os, json, math, struct; HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE); sys.dont_write_bytecode = True
import bpy, numpy as np
import cel, poses
from cel import aim, shot, sheet
from poses import V, C, nrm, Rig, axang
ROOT = os.path.normpath(os.path.join(HERE, '..', '..')); SHOTS = os.path.join(ROOT, 'shots', 'char'); NAMES = ['kit', 'juno', 'moss', 'rio', 'sable', 'pip']
C3 = C[:3, :3]; b3 = lambda v: C3.T @ np.asarray(v, float)      # glTF -> Blender
lin = lambda h: np.array(poses.cel_lin(h))
HALF = [(n + s, up if up == 'pelvis' else up + s, low + s) for s in 'LR' for n, up, low in (('hip', 'pelvis', 'thigh'), ('knee', 'thigh', 'shin'), ('elbow', 'upperArm', 'foreArm'))]
NOLINE = ('face', 'lens', 'lensUp')

def read_glb(path):
    b = open(path, 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; j = json.loads(b[20:20 + n]); base = 28 + n; T = {5120: 'i1', 5121: 'u1', 5123: '<u2', 5125: '<u4', 5126: '<f4'}; K = dict(SCALAR=1, VEC2=2, VEC3=3, VEC4=4, MAT4=16)
    def get(i):
        a = j['accessors'][i]; v = j['bufferViews'][a['bufferView']]; t = np.dtype(T[a['componentType']]); k = K[a['type']]; st = v.get('byteStride', t.itemsize * k)
        r = np.frombuffer(b, 'u1', st * a['count'], base + v['byteOffset']).reshape(a['count'], st)[:, :t.itemsize * k]; r = np.frombuffer(r.tobytes(), t).reshape(a['count'], k).astype(float)
        return r / {5120: 127, 5121: 255, 5123: 65535}[a['componentType']] if a.get('normalized') else r
    names = [j['nodes'][i]['name'] for i in j['skins'][0]['joints']]; parts = []
    for p in j['meshes'][0]['primitives']:
        a = p['attributes']; parts.append(dict(mat=j['materials'][p['material']]['name'], v=get(a['POSITION']), n=get(a['NORMAL']), c=get(a['_PALETTE'])[:, 0].astype(int), j=get(a['JOINTS_0']).astype(int), w=get(a['WEIGHTS_0']), t=get(p['indices']).astype(int).reshape(-1, 3)))
    return names, parts

def half_weights(names, p):
    """same joints as addHalfJoints in src/render/hero.ts: they turn half as far as the limb below them"""
    N = len(names); W = np.zeros((len(p['v']), N + len(HALF)))
    for k in range(4): np.add.at(W, (np.arange(len(W)), p['j'][:, k]), p['w'][:, k])
    ix = {n: i for i, n in enumerate(names)}
    for up in dict.fromkeys(h[1] for h in HALF):
        own = [(ix[l], N + i) for i, (n, u, l) in enumerate(HALF) if u == up]; a0 = W[:, ix[up]].copy(); lo = np.stack([W[:, l] for l, _ in own], 1); s = lo.sum(1); q = (a0 >= .004) & (s >= .004); tot = np.where(q, a0 + s, 1); f = s / tot; half = 1 - np.abs(2 * f - 1); W[q, ix[up]] = (tot * np.maximum(0, 1 - 2 * f))[q]
        for i, (l, h) in enumerate(own): r = lo[:, i] / np.maximum(s, 1e-9); W[q, l] = (tot * np.maximum(0, 2 * f - 1) * r)[q]; W[q, h] += (tot * half * r)[q]
    o = np.argsort(-W, 1)[:, 4:]; np.put_along_axis(W, o, 0, 1); return W / W.sum(1, keepdims=True)

_ink = None
def ink():
    global _ink
    _ink = _ink or cel.ink_material(); return _ink

class Actor:
    line = .0032
    def __init__(s, name, src, low=False):
        s.name = name; s.d = json.load(open(os.path.join(src, 'rig.json')))[name]; s.r = Rig(s.d); s.joints, parts = read_glb(os.path.join(src, name + ('-low' if low else '') + '.glb')); s.root = bpy.data.objects.new(name, None); bpy.context.scene.collection.objects.link(s.root); s.obs = []
        for p in parts:
            o = s.mesh(p['mat'], p['v'], p['t'], cel.cel_material(name + p['mat'], gloss=False)); k = None if p['mat'] in NOLINE else s.mesh(p['mat'] + '_ink', p['v'], p['t'][:, ::-1], ink()); s.obs.append((p, half_weights(s.joints, p), o, k))
        s.way(0); s.show()
    def mesh(s, n, v, t, mat):
        me = bpy.data.meshes.new(n); me.from_pydata((v @ C3).tolist(), [], t.tolist()); me.polygons.foreach_set('use_smooth', np.ones(len(t), bool)); me.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT'); me.materials.append(mat); o = bpy.data.objects.new(n, me); bpy.context.scene.collection.objects.link(o); o.parent = s.root; return o
    def way(s, i):
        T = np.array([lin(h) for h in s.d['palette']['ways'][i]['colors']])
        for p, _, o, _ in s.obs: o.data.color_attributes['Color'].data.foreach_set('color', np.c_[T[p['c']], np.ones(len(p['c']))].astype('f4').ravel()); o.data.update()
    def show(s, up=True, disc='ski', on=True):
        for p, _, o, k in s.obs:
            m = p['mat']; o.hide_render = not on or (m in ('goggles', 'lens') and up) or (m in ('gogglesUp', 'lensUp') and not up) or (m == 'bootsSki' and disc != 'ski') or (m == 'bootsBoard' and disc == 'ski')
            if k: k.hide_render = o.hide_render
    def pose(s, p, press=.045):
        r = s.r; W = r.solve(p); M = []
        for n in s.joints: R, t = W[n]; D = R @ r.R0[n].T; M.append((D, t - D @ r.H[n]))
        for n, up, low in HALF:
            u, d = W[up][0] @ r.R0[up].T, W[low][0] @ r.R0[low].T; q = u.T @ d; a = math.acos(np.clip((np.trace(q) - 1) / 2, -1, 1)); ax = V(q[2, 1] - q[1, 2], q[0, 2] - q[2, 0], q[1, 0] - q[0, 1]); H = u @ axang(ax, a / 2) if a > 1e-4 else u; t = W[low][1].copy()
            if up == 'pelvis': t = t + (H @ nrm(V(0, -math.sin(a / 4), -1))) * -press * math.sin(a / 2)
            M.append((H, t - H @ r.H[low]))
        s.move(M); return W
    def move(s, M):
        D, T = np.array([m[0] for m in M]), np.array([m[1] for m in M])
        for q, w, o, k in s.obs:
            v = np.einsum('ij,jkl,il->ik', w, D, q['v']) + w @ T; n = np.einsum('ij,jkl,il->ik', w, D, q['n']); n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
            o.data.vertices.foreach_set('co', (v @ C3).astype('f4').ravel()); o.data.normals_split_custom_set_from_vertices((n @ C3).tolist()); o.data.update()
            if k: k.data.vertices.foreach_set('co', ((v + n * s.line) @ C3).astype('f4').ravel()); k.data.update()
    def game(s, g):
        """pose from game-poses.mjs: bone matrices worked out by the game's own solver"""
        ix = {n: i for i, n in enumerate(g['joints'])}; M = []
        for n in list(s.joints) + [h[0] for h in HALF]:
            A = np.array(g['m'][ix[n]]).reshape(4, 4).T; low = next((l for h, _, l in HALF if h == n), None); D = A[:3, :3] if low else A[:3, :3] @ s.r.R0[n].T; M.append((D, A[:3, 3] - D @ s.r.H[low or n]))
        s.move(M)
    def place(s, x=0., z=0., yaw=0.): s.root.location = b3((x, 0, z)); s.root.rotation_euler = (0, 0, math.radians(yaw)); bpy.context.view_layer.update()

def stand(r, name):
    """an easy standing pose with a bit of the person in it (glTF space)"""
    p = poses.rest_pose(r); H = r.H; pv = V(*p['pelvis']); w, hy = H['upperArmL'][0], H['upperArmL'][1]; L = r.L['upperArm'] + r.L['foreArm']
    hip = lambda k: dict(at=(k * (H['thighL'][0] + .095), pv[1] + .06, .055), pole=(1, .05, -.55), palm=(-k, .1, -.35), axis=(-k * .35, -.45, .7))
    hang = lambda k: dict(at=(k * (w + .10), hy - L * .955, .06), pole=(.35, 0, -1), palm=(-k, -.1, -.2), axis=(k * .04, -1, .16))
    pocket = lambda k: dict(at=(k * .135, H['pelvis'][1] + .035, .125), pole=(1, -.1, -.6), palm=(-k * .3, .1, -1), axis=(-k, -.45, .25))
    p['handL'], p['handR'] = hang(1), hang(-1); p['footL'] = dict(p['footL'], at=tuple(V(*p['footL']['at']) + V(.02, 0, .03)), rot=(14, 0, 0)); p['footR'] = dict(p['footR'], rot=(-10, 0, 0))
    if name == 'kit': p.update(handR=hip(-1), chest=(4, -2, 2), head=(-14, 0, -3))
    if name == 'juno': p.update(pelvis=(-.02, pv[1] - .008, 0), rot=(0, 0, 3), chest=(0, -1, -5), head=(-16, 2, 5), handL=hip(1))
    if name == 'moss': p.update(handL=dict(at=(-.13, hy - .20, .27), pole=(.7, -.6, .4), palm=(0, 0, -1), axis=(-1, .12, .05)), handR=dict(at=(.13, hy - .30, .25), pole=(.7, -.6, .4), palm=(0, 0, -1), axis=(1, .12, .05)), head=(-14, 0, 3), chest=(0, -3, 0))
    if name == 'rio': p.update(handR=hip(-1), handL=hip(1), pelvis=(.025, pv[1] - .010, 0), rot=(0, 0, -4), chest=(0, -3, 7), head=(-16, -2, -6))
    if name == 'sable': p.update(handR=hip(-1), pelvis=(-.025, pv[1] - .008, 0), rot=(0, 0, 4), chest=(-6, -2, -5), head=(-10, 0, 0))
    if name == 'pip': p.update(handL=pocket(1), handR=pocket(-1), chest=(0, 4, 0), head=(-15, 0, 7))
    return p

def text(s, at, size, align='CENTER'):
    cu = bpy.data.curves.new('t', 'FONT'); cu.body = s; cu.size = size; cu.align_x = align; o = bpy.data.objects.new('t', cu); bpy.context.scene.collection.objects.link(o); m = bpy.data.materials.new('t'); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear(); e = nt.nodes.new('ShaderNodeEmission'); e.inputs[0].default_value = (*lin('#1b2147'), 1); x = nt.nodes.new('ShaderNodeOutputMaterial'); nt.links.new(e.outputs[0], x.inputs[0]); cu.materials.append(m); o.location = b3(at); o.rotation_euler = (math.pi / 2, 0, 0); return o
def drop(os_): [bpy.data.objects.remove(o) for o in os_]
def ortho(cam, c, wide, el=3., dist=12.): e = math.radians(el); aim(cam, b3(V(*c) + dist * V(0, math.sin(e), math.cos(e))), b3(c), 50, wide)
def orbit(cam, c, az, el, dist, lens): a, e = math.radians(az), math.radians(el); aim(cam, b3(V(*c) + dist * V(math.sin(a) * math.cos(e), math.sin(e), math.cos(a) * math.cos(e))), b3(c), lens)

def main(args):
    opt = dict(a.split('=', 1) for a in args if '=' in a); names = opt['r'].split(',') if 'r' in opt else NAMES; low = 'low' in args; src = os.path.join(ROOT, 'public', 'models') if 'final' in args else os.path.join(SHOTS, 'models'); sfx = ('-low' if low else '') + ('-' + '-'.join(names) if 'r' in opt else ''); q = float(opt.get('q', 1))
    for o in list(bpy.data.objects): bpy.data.objects.remove(o)
    cam = cel.setup(); names = [n for n in names if os.path.exists(os.path.join(src, n + '.glb'))]; A = {n: Actor(n, src, low) for n in names}; n = len(names); gap = .92; X = lambda i: (i - (n - 1) / 2) * gap; tmp = os.path.join(SHOTS, '_tmp%d.png' % os.getpid())
    R = lambda w, h: (int(w * q) // 2 * 2, int(h * q) // 2 * 2); out = lambda k: os.path.join(SHOTS, k + sfx + '.png')
    def only(m=None, **k): [a.show(on=m in (None, b), **k) for b, a in A.items()]
    def standing(yaw):
        for i, m in enumerate(names): A[m].pose(stand(A[m].r, m)); A[m].place(X(i), 0, yaw)
    tags = lambda: [text(m.capitalize(), (X(i), -.20, .3), .13) for i, m in enumerate(names)]; w = n * gap + .10
    if 'lineup' in args: standing(28); T = tags(); ortho(cam, (0, .93, 0), max(w, 2.52)); sheet([shot(tmp, R(400 * w, 1008))], 1, out('lineup')); drop(T)
    if 'back' in args:
        only(up=False); standing(180); T = tags(); ortho(cam, (0, .93, 0), max(w, 2.52), 10); rows = [shot(tmp, R(400 * w, 1008))]; drop(T); W = rows[0].shape[1]
        # the size a rider has on screen in the game (about 150 px tall) and as a friend further down (about 60 px)
        for m in names: A[m].pose(poses.fit(A[m].r, poses.skier_poses(A[m].r)['Relaxed carve'], 'ski'))
        for px in (150, 60):
            k = px / 1.8; rr = (W, int(k * 2.2) // 2 * 2)
            for i, m in enumerate(names): A[m].place(X(i) * W / k / w, 0, 180)
            ortho(cam, (0, .88, 0), W / k, 12); rows.append(shot(tmp, rr))
        sheet([np.concatenate(rows, 0)], 1, out('lineup-back')); only()
    if 'colours' in args:
        T = []; standing(28)
        for m in names:
            a = A[m]; only(m); a.place(0, 0, 28); Y = []
            for i, y in enumerate(a.d['palette']['ways']): a.way(i); t = [text(m.capitalize() + ' - ' + y['name'], (0, -.20, .3), .085)]; ortho(cam, (0, .90, 0), 2.4); Y.append(shot(tmp, R(330, 760))); drop(t)
            a.way(0); T.append(np.concatenate(Y, 1))
        sheet(T, 2, out('colours'), 10); only()
    if 'faces' in args:
        T = []; k = 480
        for m in names:
            a = A[m]; a.pose(dict(poses.rest_pose(a.r), chest=(0, 0, 0), head=(0, 0, 0))); ey = a.d['eyeHeight'] + .012
            for up, yaw in ((True, 0), (True, 35), (True, 115), (False, 35)) if 'side' in args else ((True, 0), (True, 35), (False, 35)): only(m, up=up); a.place(0, 0, yaw); t = [text(m.capitalize(), (-.255, ey + .238, .5), .036, 'LEFT')] if yaw == 0 else []; ortho(cam, (0, ey - .005, 0), .55, 1.); T.append(shot(tmp, R(k, k))); drop(t)
        c = len(T) // n; sheet(T, c if n < 3 else 2 * c, out('faces')); only()
    if 'turn' in args:
        for m in names:
            a = A[m]; only(m); a.pose(stand(a.r, m) if 'stand' in args else poses.rest_pose(a.r)); T = []
            for yaw in (0, -40, -90, 180, 140): a.place(0, 0, yaw); ortho(cam, (0, .97, 0), 2.1); T.append(shot(tmp, R(420, 860)))
            sheet(T, 5, os.path.join(SHOTS, 'turn-%s%s.png' % (m, '-low' if low else '')))
        only()
    if 'game' in args:
        # every pose of the game, solved by the game (run game-poses.mjs first): one sheet per rider and discipline
        G = json.load(open(os.path.join(src, 'game-poses.json'))); gs = dict(ski=poses.gear('ski'), board=poses.gear('board')); every = {d: [o for x in g.values() for o in (x if isinstance(x, list) else [x])] for d, g in gs.items()}; want = opt.get('p', '').split('+'); m4 = lambda x: np.array(x).reshape(4, 4).T[:3, :3]
        for m in names:
            for disc in opt.get('d', 'ski,board').split(','):
                a = A[m]; a.place(0, 0, 0); only(m, up=False, disc=disc); T = []
                for d in every: [setattr(o, 'hide_render', d != disc) for o in every[d]]
                for k, p in G[m][disc].items():
                    if not any(y in k.lower() for y in want): continue
                    a.game(p); ah = a.d['ankleHeight']; P = np.array(p['m'])[:, 12:15]; c = P[:21].mean(0)
                    if disc == 'ski':
                        for S in 'LR':
                            R1, an = m4(p['sole'][S]), V(*p['ankle'][S]); y = -V(*p['stick'][S])
                            for o in gs['ski']['ski' + S]: poses.place(o, R1, an + R1 @ V(0, -ah - .034, .045))
                            for o in gs['ski']['pole' + S]: poses.place(o, poses.fr(y, V(0, .1, 1)), V(*p['hand'][S]))
                    else:
                        for o in gs['board']['board']: poses.place(o, m4(p['board']), V(*p['boardAt']) - m4(p['board']) @ V(0, .004, 0))
                    for az, el in [tuple(map(float, x.split('/'))) for x in opt.get('view', '38/8,180/20' if disc == 'ski' else '-42/8,180/20').split(',')]: r = R(330, 330); orbit(cam, c, az, el, 5., 80 * float(opt.get('zoom', 1))); cel.label(cam, k + (' - behind' if az == 180 else ''), r); T.append(shot(tmp, r))
                sheet(T, 8, os.path.join(SHOTS, 'game-%s-%s%s%s.png' % (m, disc, '-low' if low else '', '-' + opt['p'].replace('+', '_').replace(' ', '_') if 'p' in opt else '')))
        only()
    if 'poses' in args:
        # deep tuck and a grab on both kinds of gear, from the front side and from the chase camera
        gs = dict(ski=poses.gear('ski'), board=poses.gear('board')); every = {d: [o for x in g.values() for o in (x if isinstance(x, list) else [x])] for d, g in gs.items()}; T = []; pick = opt.get('p')
        for m in names:
            a = A[m]; a.place(0, 0, 0)
            for disc, table, want in (('ski', poses.skier_poses, ('Deep tuck', 'Safety grab')), ('board', poses.boarder_poses, ('Tuck', 'Indy grab'))):
                P = table(a.r); only(m, up=False, disc=disc)
                for d in every: [setattr(o, 'hide_render', d != disc) for o in every[d]]
                for k in ([x for x in P if any(y in x.lower() for y in pick.split('+'))] if pick else want):
                    p = poses.fit(a.r, P[k], disc); W = a.pose(p, .045 if disc == 'ski' else .065); poses.pose_gear(disc, gs[disc], W, p, a.r); c = (W['pelvis'][1] + W['chest'][1] + W['soleL'][1] * .5 + W['soleR'][1] * .5) / 3; print(m, disc, k, {s: [round(float(x), 3) for x in W['err' + s]] for s in 'LR'})
                    for az, el in [tuple(map(float, x.split('/'))) for x in opt['view'].split(',')] if 'view' in opt else ((-42 if disc == 'board' else 38, 8), (180, 24)): r = R(420, 420); orbit(cam, c, az, el, 5., 92 * float(opt.get('zoom', 1))); cel.label(cam, m.capitalize() + ' - ' + k + (' (%s)' % disc if az != 180 else ' - chase camera'), r); T.append(shot(tmp, r))
        sheet(T, 8 if not pick else 4, out('poses' + ('-' + pick.replace(' ', '_').replace('+', '_') if pick else '')))
    os.path.exists(tmp) and os.remove(tmp)
if __name__ == '__main__': main(sys.argv[sys.argv.index('--') + 1:])
