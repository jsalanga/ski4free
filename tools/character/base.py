"""MPFB body -> restyled anatomical base (numpy arrays, Blender space: z up, faces -y, left = +x)."""
import bpy, numpy as np
from bl_ext.blender_org.mpfb.services.humanservice import HumanService
from bl_ext.blender_org.mpfb.services.targetservice import TargetService

BONES = ['pelvis', 'spine', 'chest', 'neck', 'head'] + [b + s for s in 'LR' for b in
         ('clavicle', 'upperArm', 'foreArm', 'foreArmTwist', 'hand', 'thigh', 'shin', 'foot')]
BI = {b: i for i, b in enumerate(BONES)}
V = lambda *a: np.array(a, float)
nrm = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)
sm = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))

def frame(axis, ref):
    """columns: side, axis, ref-perp"""
    y = nrm(axis); z = nrm(ref - y * ref.dot(y)); return np.stack([np.cross(y, z), y, z], 1)

def rot(axis, ang):
    a = nrm(axis); K = np.array([[0, -a[2], a[1]], [a[2], 0, -a[0]], [-a[1], a[0], 0]])
    return np.eye(3) + np.sin(ang) * K + (1 - np.cos(ang)) * K @ K

def skeleton(c):
    """Rest joints of our own rig from the character config."""
    J = {}; h = c['hip']
    J['pelvis'] = V(0, .0, h[2] + .02); J['spine'] = V(0, .012, c['waist']); J['chest'] = V(0, .012, c['chest'])
    J['neck'] = V(0, .012, c['neck']); J['head'] = V(0, -.012, c['head']); J['top'] = V(0, -.012, c['top'])
    a = np.radians(c.get('armDown', 45)); d = V(np.cos(a), 0, -np.sin(a)); fz = V(0, -1, 0)
    for s, k in (('L', 1), ('R', -1)):
        m = V(k, 1, 1); sh = V(*c['shoulder'])
        J['clavicle' + s] = V(.022, -.01, c['neck'] - .045) * m; J['upperArm' + s] = sh * m
        el = sh + d * c['upperArm']; wr = el + d * c['foreArm']
        J['foreArm' + s] = el * m; J['foreArmTwist' + s] = (el + wr) / 2 * m; J['hand' + s] = wr * m
        J['handTip' + s] = (wr + d * .10) * m
        J['thigh' + s] = V(*h) * m; J['shin' + s] = V(*c['knee']) * m; J['foot' + s] = V(*c['ankle']) * m
        t = np.radians(c.get('toeOut', 6)); J['footTip' + s] = (V(*c['ankle']) + V(np.sin(t) * .15, -np.cos(t) * .15, .0)) * m
        J['footTip' + s][2] = .03
    return J

def tails():
    t = {'pelvis': 'spine', 'spine': 'chest', 'chest': 'neck', 'neck': 'head', 'head': 'top'}
    for s in 'LR':
        t.update({'clavicle' + s: 'upperArm' + s, 'upperArm' + s: 'foreArm' + s, 'foreArm' + s: 'hand' + s, 'foreArmTwist' + s: 'hand' + s,
                  'hand' + s: 'handTip' + s, 'thigh' + s: 'shin' + s, 'shin' + s: 'foot' + s, 'foot' + s: 'footTip' + s})
    return t
PARENT = {'pelvis': None, 'spine': 'pelvis', 'chest': 'spine', 'neck': 'chest', 'head': 'neck'}
for _s in 'LR':
    PARENT.update({'clavicle' + _s: 'chest', 'upperArm' + _s: 'clavicle' + _s, 'foreArm' + _s: 'upperArm' + _s, 'foreArmTwist' + _s: 'foreArm' + _s,
                   'hand' + _s: 'foreArm' + _s, 'thigh' + _s: 'pelvis', 'shin' + _s: 'thigh' + _s, 'foot' + _s: 'shin' + _s})

def to_ours(name):
    s = name[-1] if name[-2:] in ('.L', '.R') else ''; n = name[:-2] if s else name
    if n in ('root', 'pelvis', 'spine05'): return 'pelvis'
    if n in ('spine04', 'spine03'): return 'spine'
    if n in ('spine02', 'spine01', 'breast'): return 'chest'
    if n.startswith('neck'): return 'neck'
    if n == 'clavicle': return 'clavicle' + s
    if n == 'shoulder01': return 'shoulder01' + s
    if n.startswith('upperarm'): return 'upperArm' + s
    if n == 'lowerarm01': return 'foreArm' + s
    if n == 'lowerarm02': return 'foreArmTwist' + s
    if n == 'wrist' or n.startswith('metacarpal') or n.startswith('finger'): return 'hand' + s
    if n.startswith('upperleg'): return 'thigh' + s
    if n.startswith('lowerleg'): return 'shin' + s
    if n.startswith('foot') or n.startswith('toe'): return 'foot' + s
    return 'head'

def build_base(c):
    for o in list(bpy.data.objects): bpy.data.objects.remove(o)
    d = TargetService.get_default_macro_info_dict(); d.update(c['macro'])
    o = HumanService.create_human(macro_detail_dict=d)
    for t, w in c.get('targets', {}).items(): TargetService.load_target(o, TargetService.target_full_path(t), weight=w)
    r = HumanService.add_builtin_rig(o, 'default')
    n = len(o.data.vertices); v = np.zeros(n * 3); mix = o.shape_key_add(name='mix', from_mix=True)
    mix.data.foreach_get('co', v); v = v.reshape(-1, 3)
    B = {b.name: (np.array(b.head_local), np.array(b.tail_local)) for b in r.data.bones}
    names = list(B); bi = {b: i for i, b in enumerate(names)}
    W = np.zeros((n, len(names))); G = {}
    gn = {g.index: g.name for g in o.vertex_groups}
    for vert in o.data.vertices:
        for e in vert.groups:
            k = gn[e.group]
            if k in bi: W[vert.index, bi[k]] = e.weight
            elif e.weight > .5: G.setdefault(k, []).append(vert.index)
    faces = [tuple(p.vertices) for p in o.data.polygons]
    W /= np.maximum(W.sum(1, keepdims=True), 1e-9)
    J = skeleton(c); M = {}; FJ = {}; PN = {}
    # --- torso / head: axis-aligned scale about joints, keeps the natural spine curve
    src = {'pelvis': (B['upperleg01.L'][0] * V(0, 1, 1), .5), 'spine': B['spine04'], 'chest': B['spine02'], 'neck': B['neck01'], 'head': B['head']}
    zs = [src['pelvis'][0][2], B['spine04'][0][2], B['spine02'][0][2], B['neck01'][0][2], B['head'][0][2]]
    zt = [c['hip'][2], c['waist'], c['chest'], c['neck'], c['head']]
    g = c['girth']
    def torso(i, gx, gy):
        sz = (zt[i + 1] - zt[i]) / (zs[i + 1] - zs[i]) if i < 4 else gx
        D = np.diag([gx, gy, sz]); y0 = B['spine03'][0][1] if i < 4 else B['head'][0][1]
        return D, V(0, c.get('torsoY', .012) if i < 4 else J['head'][1], zt[i]) - D @ V(0, y0, zs[i])
    gt = {'pelvis': torso(0, *g['pelvis']), 'spine': torso(1, *g['spine']), 'chest': torso(2, *g['chest']), 'neck': torso(3, *g['neck']), 'head': torso(4, *([g['head']] * 2))}
    hipshift = {}
    for s, k in (('L', 1), ('R', -1)):
        m = V(k, 1, 1); S = lambda b, e=0: B[b + '.' + s][e]
        D = gt['chest'][0]; sh = S('upperarm01'); gt['clavicle' + s] = gt['chest']
        gt['shoulder01' + s] = (D, J['upperArm' + s] - D @ sh)
        el, wr = S('lowerarm01'), S('wrist'); fwd = V(0, -1, 0)
        def seg(a, b, ra, a2, b2, rb, gi):
            Fs, Ft = frame(b - a, ra), frame(b2 - a2, rb); L = np.linalg.norm(b2 - a2) / np.linalg.norm(b - a)
            A = Ft @ np.diag([gi, L, gi]) @ Fs.T; return A, a2 - A @ a
        flex = nrm(wr - el)
        gt['upperArm' + s] = seg(sh, el, flex, J['upperArm' + s], J['foreArm' + s], fwd, g['upperArm'])
        
        # hand frame: axis wrist->middle knuckle, reference = palm normal
        k2, k5 = S('finger2-1'), S('finger5-1'); mid = (S('finger3-1') + S('finger4-1')) / 2; ax = mid - wr
        pn = np.cross(ax, k5 - k2) * k; pn = nrm(pn)          # towards the palm
        if pn.dot(S('finger3-3', 1) - S('finger3-1')) < 0: pn = -pn
        arm = nrm(J['hand' + s] - J['foreArm' + s]); palm = nrm(V(-k * .75, .25, -1.0)); palm = nrm(palm - arm * palm.dot(arm))
        
        PN['L' if k > 0 else 'R'] = palm
        gt['foreArm' + s] = seg(el, wr, nrm(sh - el), J['foreArm' + s], J['hand' + s], -fwd * -1, g['foreArm'])
        gt['foreArmTwist' + s] = seg(el, wr, pn, J['foreArm' + s], J['hand' + s], palm, g['foreArm'])
        A = frame(arm, palm) @ np.diag([g['hand']] * 3) @ frame(ax, pn).T
        H = (A, J['hand' + s] - A @ wr); gt['hand' + s] = H
        # finger curl: forward kinematics on the source finger bones
        for f in range(1, 6):
            Mp = np.eye(4); Mp[:3, :3] = H[0]; Mp[:3, 3] = H[1]
            for j in range(1, 4):
                b = 'finger%d-%d' % (f, j); h0, t0 = S(b), S(b, 1); fd = nrm(t0 - h0)
                if f == 1: axis = np.cross(fd, nrm(pn * .75 + nrm(k5 - k2) * .7)); ang = c['curl'][0][j - 1]
                else: axis = np.cross(fd, pn); ang = c['curl'][1][j - 1] * (1 + .07 * (f - 3))
                T = np.eye(4); R = rot(axis, np.radians(ang)); T[:3, :3] = R; T[:3, 3] = h0 - R @ h0
                Mp = Mp @ T; M[b + '.' + s] = (Mp[:3, :3].copy(), Mp[:3, 3].copy()); FJ[b + s] = (Mp[:3, :3] @ h0 + Mp[:3, 3], Mp[:3, :3] @ t0 + Mp[:3, 3])
        hp, kn, an = S('upperleg01'), S('lowerleg01'), S('foot')
        gt['thigh' + s] = seg(hp, kn, fwd, J['thigh' + s], J['shin' + s], fwd, g['thigh'])
        gt['shin' + s] = seg(kn, an, fwd, J['shin' + s], J['foot' + s], fwd, g['shin'])
        A = np.eye(3) * 1.0; gt['foot' + s] = (A, J['foot' + s] - A @ an)
        # pelvis verts near the hips follow the hip width
    P = np.zeros_like(v)
    for b in names:
        A, t = M.get(b, gt[to_ours(b)]); w = W[:, bi[b]]; q = w > 0
        P[q] += w[q, None] * (v[q] @ A.T + t)
    # our weights
    w = np.zeros((n, len(BONES)))
    for b in names:
        k = to_ours(b)
        if k.startswith('shoulder01'): w[:, BI['clavicle' + k[-1]]] += W[:, bi[b]] * .55; w[:, BI['upperArm' + k[-1]]] += W[:, bi[b]] * .45
        else: w[:, BI[k]] += W[:, bi[b]]
    G = {k: np.array(x) for k, x in G.items()}
    bpy.data.objects.remove(o); bpy.data.objects.remove(r)
    return dict(v=P, w=w, f=faces, g=G, J=J, mhw=W, mhn=names, fingers=FJ, palm=PN)
