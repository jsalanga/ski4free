"""Pose checks and review sheets.  blender -b --python tools/character/poses.py -- skier|boarder [turn] [poses] [test] [low]
Everything here is in glTF space (y up, +z forward, +x the rider's left); bones are driven by world matrices only, exactly like the game will."""
import sys, os, json, math; HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE); sys.dont_write_bytecode = True
import bpy, numpy as np
from mathutils import Matrix, Vector
import cel
from cel import aim, label, shot, sheet
MODELS = os.path.join(HERE, '..', '..', 'public', 'models'); SHOTS = os.path.normpath(os.path.join(HERE, '..', '..', 'shots', 'char'))
V = lambda *a: np.array(a, float); nrm = lambda v: v / max(np.linalg.norm(v), 1e-9)
C = np.array([[1, 0, 0, 0], [0, 0, 1, 0], [0, -1, 0, 0], [0, 0, 0, 1]], float)
def Rx(a): a = math.radians(a); c, s = math.cos(a), math.sin(a); return np.array([[1, 0, 0], [0, c, -s], [0, s, c]])
def Ry(a): a = math.radians(a); c, s = math.cos(a), math.sin(a); return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])
def Rz(a): a = math.radians(a); c, s = math.cos(a), math.sin(a); return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])
def eul(yaw=0, pitch=0, roll=0): return Ry(yaw) @ Rx(pitch) @ Rz(roll)      # +yaw = turn left, +pitch = lean forward, +roll = tip to the right (-x)
def axang(a, t): a = nrm(a); K = np.array([[0, -a[2], a[1]], [a[2], 0, -a[0]], [-a[1], a[0], 0]]); return np.eye(3) + math.sin(t) * K + (1 - math.cos(t)) * K @ K
def fr(axis, ref): y = nrm(axis); z = nrm(ref - y * (ref @ y)); return np.stack([np.cross(y, z), y, z], 1)
def swing(a, b, t=1.): a, b = nrm(a), nrm(b); ax = np.cross(a, b); s = np.linalg.norm(ax); return np.eye(3) if s < 1e-7 else axang(ax, t * math.atan2(s, a @ b))
def twist_angle(R, axis): q = np.array([R[2, 1] - R[1, 2], R[0, 2] - R[2, 0], R[1, 0] - R[0, 1]]); w = 1 + np.trace(R); return 2 * math.atan2(q @ nrm(axis), w)

class Rig:
    def __init__(s, name):
        d = json.load(open(os.path.join(MODELS, 'rig.json')))[name]; s.d = d; s.b = d['bones']; s.H = {k: V(*x['head']) for k, x in s.b.items()}; s.R0 = {k: np.array(x['restMatrix']).reshape(4, 4).T[:3, :3] for k, x in s.b.items()}; s.L = d['lengths']
    def ik(s, a, t, l1, l2, pole):
        d = t - a; L = min(max(np.linalg.norm(d), abs(l1 - l2) + 1e-3), (l1 + l2) * .9985); u = nrm(d); x = (l1 * l1 - l2 * l2 + L * L) / (2 * L); p = nrm(pole - u * (pole @ u)); return a + u * x + p * math.sqrt(max(l1 * l1 - x * x, 0)), a + u * L
    def solve(s, p):
        """pose description -> {bone: (rotation, position)} world transforms"""
        W = {}; H = s.H; off = lambda c, q: W[q][1] + W[q][0] @ s.R0[q].T @ (H[c] - H[q])
        rel = lambda b, par, M: (W[par][0] @ s.R0[par].T @ M @ s.R0[b], off(b, par))
        P = eul(*p.get('rot', (0, 0, 0))); W['pelvis'] = (P @ s.R0['pelvis'], V(*p['pelvis']))
        sp, ch = p.get('spine', (0, 0, 0)), p.get('chest', (0, 0, 0)); W['spine'] = rel('spine', 'pelvis', eul(*sp)); W['chest'] = rel('chest', 'spine', eul(*ch)); CH = W['chest'][0] @ s.R0['chest'].T
        hd = eul(*p.get('head', (0, 0, 0))); q = CH.T @ hd; ang = math.acos(np.clip((np.trace(q) - 1) / 2, -1, 1)); ax = V(q[2, 1] - q[1, 2], q[0, 2] - q[2, 0], q[1, 0] - q[0, 1]); half = axang(ax, ang * .45) if ang > 1e-4 else np.eye(3)
        W['neck'] = (CH @ half @ s.R0['neck'], off('neck', 'chest')); W['head'] = (hd @ s.R0['head'], off('head', 'neck'))
        for S, k in (('L', 1), ('R', -1)):
            A = p['hand' + S]; T = V(*A['at']); T = V(*p['pelvis']) + P @ T if A.get('rel') else T; pole = V(*A['pole']) * (V(k, 1, 1) if A.get('mir', True) else 1)
            c0 = H['clavicle' + S]; sh0 = H['upperArm' + S]; cp = off('clavicle' + S, 'chest'); d = CH.T @ (T - (cp + CH @ (sh0 - c0))); d = nrm(d); up = math.radians(np.clip(28 * max(0, d[1] + .35), 0, 34)); fw = math.radians(np.clip(24 * d[2] * (1 - .4 * abs(d[1])) - 14 * d[0] * k + 4, -14, 26))
            K = axang(V(0, 1, 0), -k * fw) @ axang(V(0, 0, 1), k * up); W['clavicle' + S] = (CH @ K @ s.R0['clavicle' + S], cp); sp_ = off('upperArm' + S, 'clavicle' + S)
            E, Wr = s.ik(sp_, T, s.L['upperArm'], s.L['foreArm'], pole); W['upperArm' + S] = (fr(E - sp_, -pole), sp_); F = fr(Wr - E, -pole); W['foreArm' + S] = (F, E); DF = F @ s.R0['foreArm' + S].T
            h = s.d['hands'][S]; a0, p0 = V(*h['axis']), V(*h['palm'])
            if 'palm' in A: # world palm direction (and optional finger axis)
                pm = nrm(V(*A['palm'])); fx = nrm(V(*A['axis'])) if 'axis' in A else nrm(nrm(Wr - E) - pm * (nrm(Wr - E) @ pm) * A.get('flat', .5)); DH = fr(fx, pm) @ fr(a0, p0).T
            else: DH = DF @ axang(a0, math.radians(k * A.get('tw', 0))) @ axang(np.cross(a0, p0), math.radians(A.get('fx', 0)))
            q = DF.T @ DH; tw = twist_angle(q, a0); W['foreArmTwist' + S] = (DF @ axang(a0, tw * .6) @ s.R0['foreArmTwist' + S], (E + Wr) / 2); W['hand' + S] = (DH @ s.R0['hand' + S], Wr); W['grip' + S] = (DH, Wr + DH @ V(*h['grip']))
            B = p['foot' + S]; hip = off('thigh' + S, 'pelvis'); an = V(*B['at']); FT = B['R'] if 'R' in B else eul(*B.get('rot', (0, 0, 0))); toe = FT @ V(0, 0, 1); kp = B.get('knee'); kp = V(*kp) if kp is not None else toe * .9 + FT @ V(k * .12, 0, 0) + .25 * (P @ V(0, 0, 1))
            Kn, An = s.ik(hip, an, s.L['thigh'], s.L['shin'], kp); W['thigh' + S] = (fr(Kn - hip, kp), hip); W['shin' + S] = (fr(An - Kn, kp), Kn); r0 = k * math.radians(0); FT0 = eul(0, 0, 0); W['foot' + S] = (FT @ s.R0['foot' + S], An); W['sole' + S] = (FT, An)
            W['err' + S] = (np.linalg.norm(An - an), np.linalg.norm(Wr - T), math.degrees(math.acos(np.clip(nrm(Kn - hip) @ nrm(An - Kn), -1, 1))), math.degrees(math.acos(np.clip(nrm(E - sp_) @ nrm(Wr - E), -1, 1))))
        G = p.get('root')
        if G is not None:
            Rg, piv = eul(*G['rot']), V(*G.get('pivot', (0, 0, 0))); tr = V(*G.get('move', (0, 0, 0)))
            for b in list(W):
                if b[:3] != 'err': W[b] = (Rg @ W[b][0], piv + tr + Rg @ (W[b][1] - piv))
            W['root'] = (Rg, piv + tr - Rg @ piv)
        else: W['root'] = (np.eye(3), V(0, 0, 0))
        return W

def rest_pose(r):
    H = r.H; a = {}
    for S, k in (('L', 1), ('R', -1)): a['hand' + S] = dict(at=(k * .30, H['pelvis'][1] - .06, .06), pole=(.35, 0, -1), palm=(-k, -.15, -.25), axis=(.0, -1, .12)); a['foot' + S] = dict(at=tuple(H['foot' + S] - V(k * .03, 0, 0)), rot=(0, 0, 0), knee=(0, 0, 1))
    return dict(pelvis=tuple(H['pelvis'] - V(0, .012, 0)), chest=(0, 2, 0), head=(0, 0, 0), **a)

def apply(arm, r, W):
    mw = np.array(arm.matrix_world); bl = arm.data.bones
    for b in ('pelvis', 'spine', 'chest', 'neck', 'head') + tuple(x + S for S in 'LR' for x in ('clavicle', 'upperArm', 'foreArm', 'foreArmTwist', 'hand', 'thigh', 'shin', 'foot')):
        R, t = W[b]; D = np.eye(4); D[:3, :3] = R @ r.R0[b].T; D[:3, 3] = t - D[:3, :3] @ r.H[b]; Db = C.T @ D @ C      # deformation, Blender space
        arm.pose.bones[b].matrix = Matrix(np.linalg.inv(mw) @ Db @ mw @ np.array(bl[b].matrix_local)); bpy.context.view_layer.update()

# ------------------------------------------------------------------ stand-ins (preview only)
def solid(name, v, f, col, line=.004):
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(C[:3, :3].T @ V(*x)) for x in v], [], f); me.update(); o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); me.materials.append(cel.cel_material(name, tuple(cel_lin(col)))); cel.outline(o, line); return o
def cel_lin(h): c = np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)]) / 255; return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)
def plank(name, L, prof, th, col, up=((.0, .0),), z0=0.):
    """flat board along z; prof: (z, half-width), up: (z, height)"""
    z = np.array([p[0] for p in prof]); w = np.array([p[1] for p in prof]); y = np.interp(z, [u[0] for u in up], [u[1] for u in up]); n = len(z); v = []
    for t in (0, -th): v += [(-w[i], y[i] + t, z[i] + z0) for i in range(n)] + [(w[i], y[i] + t, z[i] + z0) for i in range(n)]
    f = []
    for i in range(n - 1): a, b, c, d = i, n + i, 2 * n + i, 3 * n + i; f += [(a, a + 1, b + 1, b), (c, d, d + 1, c + 1), (b, b + 1, d + 1, d), (a, c, c + 1, a + 1)]
    f += [(0, n, 3 * n, 2 * n), (n - 1, 3 * n - 1, 4 * n - 1, 2 * n - 1)]; return solid(name, v, f, col)
def rod(name, l0, l1, r, col, line=.003):
    a = np.linspace(0, 2 * np.pi, 8, endpoint=False); v = [(r * np.cos(t), y, r * np.sin(t)) for y in (l0, l1) for t in a] + [(0, l0, 0), (0, l1, 0)]; f = [(i, 8 + i, 8 + (i + 1) % 8, (i + 1) % 8) for i in range(8)] + [(16, i, (i + 1) % 8) for i in range(8)] + [(17, 8 + (i + 1) % 8, 8 + i) for i in range(8)]; return solid(name, v, f, col, line)
def place(o, R, t): M = np.eye(4); M[:3, :3] = R; M[:3, 3] = t; o.matrix_world = Matrix(C.T @ M @ C)
def gear(name):
    g = {}
    if name == 'skier':
        for S in 'LR':
            pr = [(-.80, .030), (-.78, .044), (-.4, .040), (0, .036), (.45, .042), (.78, .052), (.90, .044), (.97, .022)]; up = ((-.80, .02), (-.70, 0), (.62, 0), (.80, .025), (.97, .12)); g['ski' + S] = [plank('ski', 0, pr, .014, '#ffcb1f', up), plank('skib', 0, [(-.17, .040), (.22, .040)], .034, '#1c2350', ((0, .022), (.1, .022)))]
            g['pole' + S] = [rod('pole', -.98, .10, .0075, '#ff3d5a'), rod('grip', -.035, .115, .0135, '#1c2350'), rod('basket', -.93, -.915, .035, '#1c2350')]
    else:
        pr = [(-.78, .04), (-.765, .075), (-.72, .115), (-.62, .143), (-.3, .128), (0, .122), (.3, .128), (.62, .143), (.72, .115), (.765, .075), (.78, .04)]; up = ((-.78, .075), (-.70, .035), (-.58, 0), (.58, 0), (.70, .035), (.78, .075)); g['board'] = [plank('board', 0, pr, .013, '#6a3df0', up), plank('stripe', 0, [(-.52, .121), (-.36, .118)], .021, '#27e0d0', ((0, .006), (.1, .006))), plank('stripe', 0, [(.36, .118), (.52, .121)], .021, '#27e0d0', ((0, .006), (.1, .006)))]
    return g
def pose_gear(name, g, W, p, r):
    ah = r.d['ankleHeight']
    if name == 'skier':
        for S in 'LR':
            R, a = W['sole' + S]
            for o in g['ski' + S]: place(o, R, a + R @ V(0, -ah - .034, .045))
            DH, gp = W['grip' + S]; h = r.d['hands'][S]; ax, pm = V(*h['axis']), V(*h['palm']); gr = nrm(np.cross(ax, pm)) * (1 if S == 'L' else -1); gr = gr if gr[2] > 0 else -gr   # grip axis: thumb side up
            y = DH @ gr; M = fr(y, DH @ pm)
            if 'poleDir' in p: y = -nrm(W['root'][0] @ (V(*p['poleDir']) * V(1 if S == 'L' else -1, 1, 1))); M = fr(y, DH @ pm)
            for o in g['pole' + S]: place(o, M, gp)
    else:
        a, b = W['soleL'], W['soleR']; R = p['_board']; R = W['root'][0] @ R; m = (a[1] + b[1]) / 2 - R @ V(0, ah, 0)
        for o in g['board']: place(o, R, m - R @ V(0, .004, 0))

# ------------------------------------------------------------------ poses
def ski_feet(sep=.13, stag=0., y=.118, roll=0., z=0., pitch=0., splay=0.):
    return {'foot' + S: dict(at=(k * sep, y + (.0), z + k * stag), rot=(k * splay, pitch, roll)) for S, k in (('L', 1), ('R', -1))}
def skier_poses(r):
    P = {}; h = lambda S, at, **k: {'hand' + S: dict(at=at, **k)}
    pole = (.55, -.55, -.55)
    P['Relaxed carve'] = dict(pelvis=(.0, .80, -.16), rot=(0, 24, 0), spine=(0, 8, -4), chest=(0, 10, -6), head=(0, 6, 0), **ski_feet(.135, .05, roll=0), **h('L', (.37, .93, .27), pole=pole, palm=(-.75, -.35, -.1), axis=(-.25, -.05, 1)), **h('R', (-.37, .95, .25), pole=pole, palm=(.75, -.35, -.1), axis=(.25, -.05, 1)), root=dict(rot=(0, 0, 16)), poleDir=(.22, -.62, -.75))
    P['Deep tuck'] = dict(pelvis=(0, .565, -.27), rot=(0, 50, 0), spine=(0, 14, 0), chest=(0, 10, 0), head=(0, 2, 0), **ski_feet(.14), **h('L', (.080, .70, .47), pole=(.75, -.7, .1), palm=(-1, -.1, 0), axis=(-.1, .10, 1)), **h('R', (-.080, .70, .47), pole=(.75, -.7, .1), palm=(1, -.1, 0), axis=(.1, .10, 1)), poleDir=(.30, -.10, -1))
    P['Big lean'] = dict(pelvis=(.10, .66, -.20), rot=(-8, 30, 10), spine=(-4, 8, -14), chest=(-6, 10, -16), head=(0, 4, -22), footL=dict(at=(.15, .118, -.04), rot=(0, 0, 0)), footR=dict(at=(-.13, .20, .10), rot=(0, 0, 0)), **h('L', (.52, .86, .22), pole=pole, palm=(-.7, -.5, 0), axis=(.1, -.1, 1)), **h('R', (-.42, .60, .26), pole=(.6, .1, -.8), palm=(.7, -.6, 0), axis=(-.15, -.2, 1)), root=dict(rot=(0, 0, 44), move=(0, -.02, 0)), poleDir=(.35, -.35, -.9))
    air = lambda y: dict(rot=(0, 0, 0), move=(0, y, 0))
    fl = dict(at=(.11, .20, .14), rot=(-13, -18, 6)); frr = dict(at=(-.10, .17, .10), rot=(13, -14, -6))
    P['Mute grab'] = dict(pelvis=(0, .60, -.18), rot=(4, 34, 0), spine=(8, 14, 0), chest=(16, 16, 0), head=(4, 6, 0), footL=fl, footR=frr, **h('R', (.10, .235, .40), pole=(.5, .15, .9), palm=(-.2, -.9, -.3), axis=(.7, -.55, .25)), **h('L', (.60, .98, -.12), pole=(.3, -.8, -.5), palm=(-.2, -1, 0), axis=(.9, .25, .1)), root=dict(rot=(-14, -8, -10), pivot=(0, .6, 0), move=(0, .25, 0)), poleDir=(.35, .1, -.9))
    P['Safety grab'] = dict(pelvis=(.02, .55, -.16), rot=(0, 34, 6), spine=(-6, 14, 10), chest=(-10, 14, 14), head=(6, 4, 0), footL=dict(at=(.14, .20, .12), rot=(4, -12, 0)), footR=dict(at=(-.13, .26, .05), rot=(-4, -12, 0)), **h('R', (-.245, .275, .04), pole=(.95, .3, -.5), palm=(.8, -.5, 0), axis=(.2, -1, .1)), **h('L', (.54, 1.00, .10), pole=(.5, -.8, -.3), palm=(-.3, -1, 0), axis=(.8, .5, .2)), root=dict(rot=(18, -4, -8), pivot=(0, .6, 0), move=(0, .25, 0)), poleDir=(.25, -.1, -.95))
    P['Backflip tuck'] = dict(az=70, el=4, pelvis=(0, .56, -.10), rot=(0, 26, 0), spine=(0, 20, 0), chest=(0, 22, 0), head=(0, 30, 0), footL=dict(at=(.13, .28, .16), rot=(0, 8, 0)), footR=dict(at=(-.13, .28, .16), rot=(0, 8, 0)), **h('L', (.27, .66, .36), pole=(.8, -.1, -.6), palm=(-.9, -.3, 0), axis=(-.1, -.5, 1)), **h('R', (-.27, .66, .36), pole=(.8, -.1, -.6), palm=(.9, -.3, 0), axis=(.1, -.5, 1)), root=dict(rot=(0, -148, 0), pivot=(0, .62, 0), move=(0, .28, 0)), poleDir=(.25, .1, -1))
    P['Landing absorb'] = dict(pelvis=(0, .50, -.26), rot=(0, 36, 0), spine=(0, 12, 0), chest=(0, 12, 0), head=(0, 8, 0), **ski_feet(.17, .02), **h('L', (.47, .78, .30), pole=(.6, -.3, -.7), palm=(-.4, -.9, 0), axis=(-.05, .1, 1)), **h('R', (-.47, .78, .30), pole=(.6, -.3, -.7), palm=(.4, -.9, 0), axis=(.05, .1, 1)), poleDir=(.45, -.45, -.8))
    return P

def on_board(yaw=0, pitch=0, roll=0, y=0., st=.255, front=15, back=-8, ah=.108):
    """feet from the board transform: nose = +z, toe edge = -x, regular stance (left foot in front)"""
    B = eul(yaw, pitch, roll); c = V(0, y, 0); d = {'_board': B}
    for S, z, a in (('L', st, front), ('R', -st, back)): F = B @ Ry(-90 + a); d['foot' + S] = dict(at=tuple(c + B @ V(0.02, ah, z)), R=F, knee=tuple(F @ V(0, 0, 1) + B @ V(0, .25, .22 * np.sign(z))))
    return d
def boarder_poses(r):
    ah = r.d['ankleHeight']; P = {}; ob = lambda **k: on_board(ah=ah, **k)
    # body frame: yaw -90 = chest to the toe side; more = opens towards the nose
    P['Relaxed regular'] = dict(pelvis=(.055, .715, -.015), rot=(-80, 13, 0), spine=(8, 6, 0), chest=(14, 8, 0), head=(-12, 4, 0), **ob(), handL=dict(at=(-.10, .84, .50), pole=(.35, -.75, .1), mir=False, palm=(.1, -1, -.1), axis=(-.12, -.18, 1)), handR=dict(at=(-.17, .80, -.36), pole=(.65, -.45, -.65), mir=False, palm=(.25, -.7, .6), axis=(-.55, -.45, -.35)))
    P['Toeside carve'] = dict(pelvis=(.03, .755, -.01), rot=(-76, 10, 0), spine=(8, 4, 0), chest=(12, 6, 0), head=(-14, 6, -10), **ob(), handL=dict(at=(-.22, .84, .47), pole=(.6, -.6, .1), mir=False, palm=(-.1, -1, 0), axis=(-.35, -.15, 1)), handR=dict(at=(-.05, .90, -.49), pole=(.75, -.6, -.2), mir=False, palm=(-.1, -1, -.1), axis=(-.1, .05, -1)), root=dict(rot=(0, 0, 28)))
    P['Heelside carve'] = dict(pelvis=(.20, .52, -.02), rot=(-72, 26, 0), spine=(10, 12, 0), chest=(16, 12, 0), head=(-6, 2, 10), **ob(), handL=dict(at=(-.12, .72, .50), pole=(.4, -.75, .1), mir=False, palm=(.0, -1, 0), axis=(-.2, .0, 1)), handR=dict(at=(-.28, .74, -.38), pole=(.55, -.5, -.6), mir=False, palm=(.1, -1, .1), axis=(-.8, .1, -.5)), root=dict(rot=(0, 0, -34)))
    P['Tuck'] = dict(pelvis=(.12, .46, -.05), rot=(-66, 40, 0), spine=(12, 14, 0), chest=(18, 14, 0), head=(-4, 10, 0), **ob(), handL=dict(at=(-.16, .56, .42), pole=(.3, -.7, .4), mir=False, palm=(.2, -1, 0), axis=(-.1, .05, 1)), handR=dict(at=(-.30, .52, .04), pole=(.5, .4, -.8), mir=False, palm=(.5, -.8, 0), axis=(-.35, -.1, 1)))
    g = lambda rot, y=.35: dict(rot=rot, pivot=(0, .5, 0), move=(0, y, 0))
    P['Indy grab'] = dict(pelvis=(.10, .47, -.03), rot=(-86, 34, 0), spine=(4, 18, 0), chest=(6, 18, 0), head=(-14, 2, 0), **ob(y=.05), handR=dict(at=(-.215, .115, -.02), pole=(-.5, .3, -.9), mir=False, palm=(.7, -.7, 0), axis=(.3, -1, .0)), handL=dict(at=(-.05, 1.05, .56), pole=(.3, -.8, .1), mir=False, palm=(-.2, -1, 0), axis=(.0, .5, 1)), root=g((14, -14, -16)))
    tb = ob(y=.05, pitch=22); P['Tail grab'] = dict(pelvis=(.10, .56, -.13), rot=(-78, 18, 14), spine=(2, 14, 12), chest=(4, 14, 14), head=(-14, 6, 0), **tb, handR=dict(at=(.02, .415, -.70), pole=(.8, .3, -.3), mir=False, palm=(.0, -.45, .9), axis=(-.1, -.9, -.45)), handL=dict(at=(-.12, 1.16, .42), pole=(.3, -.8, .1), mir=False, palm=(-.2, -1, 0), axis=(.0, .55, 1)), root=g((8, -6, -6), .35))
    P['Landing absorb'] = dict(pelvis=(.17, .40, -.02), rot=(-80, 32, 0), spine=(8, 12, 0), chest=(12, 10, 0), head=(-10, 4, 0), **ob(), handL=dict(at=(-.18, .68, .54), pole=(.45, -.5, .2), mir=False, palm=(.0, -1, 0), axis=(-.2, .15, 1)), handR=dict(at=(-.20, .70, -.54), pole=(.45, -.5, -.3), mir=False, palm=(.0, -1, 0), axis=(-.3, .15, -1)))
    return P
def test_poses(r, name):
    q = rest_pose(r); hy = r.H['upperArmL'][1]; w = r.H['upperArmL'][0]; o = {}
    up = dict(q, handL=dict(at=(w + .14, hy + .48, .02), pole=(1, 0, -.2), palm=(-1, 0, 0), axis=(0, 1, 0)), handR=dict(at=(-w - .14, hy + .48, .02), pole=(1, 0, -.2), palm=(1, 0, 0), axis=(0, 1, 0))); o['Arms raised'] = up
    o['Arms across'] = dict(q, handL=dict(at=(-.12, hy - .10, .23), pole=(.7, -.6, .4), palm=(0, 0, -1), axis=(-1, .1, .05)), handR=dict(at=(.12, hy - .20, .23), pole=(.7, -.6, .4), palm=(0, 0, -1), axis=(1, .1, .05)))
    f = r.L['foreArm']; o['Elbows 120'] = dict(q, handL=dict(at=(w + .10, hy - .10, .26), pole=(.15, -.9, -.1), palm=(-1, 0, 0), axis=(0, 1, .3)), handR=dict(at=(-w - .10, hy - .10, .26), pole=(.15, -.9, -.1), palm=(1, 0, 0), axis=(0, 1, .3)))
    o['Knees 120'] = dict(q, pelvis=(0, r.d['ankleHeight'] + .43, -.12), rot=(0, 45, 0), spine=(0, 10, 0), handL=dict(at=(.3, .55, .4), pole=(.5, -.5, -.5)), handR=dict(at=(-.3, .55, .4), pole=(.5, -.5, -.5)), footL=dict(at=(.15, r.d['ankleHeight'], 0), rot=(0, 0, 0)), footR=dict(at=(-.15, r.d['ankleHeight'], 0), rot=(0, 0, 0)))
    return o

def main(name, modes):
    for o in list(bpy.data.objects): bpy.data.objects.remove(o)
    sfx = '-low' if 'low' in modes else ''; cam = cel.setup(); bpy.ops.import_scene.gltf(filepath=os.path.join(MODELS, name + sfx + '.glb'))
    arm = [o for o in bpy.data.objects if o.type == 'ARMATURE'][0]
    for o in list(bpy.data.objects):
        if o.type == 'MESH' and o.vertex_groups: cel.dress(o)
        elif o.type == 'MESH': bpy.data.objects.remove(o)
    r = Rig(name); G = gear(name); allg = [o for x in G.values() for o in x]; res = (480, 480); tmp = os.path.join(SHOTS, '_%s.png' % name); os.makedirs(SHOTS, exist_ok=True); b = lambda v: tuple(C[:3, :3].T @ V(*v))
    def view(az, el, c, dist=5.2, lens=70): a, e = math.radians(az), math.radians(el); aim(cam, b(V(*c) + dist * V(math.sin(a) * math.cos(e), math.sin(e), math.cos(a) * math.cos(e))), b(c), lens)
    def do(p, gear_on=True):
        W = r.solve(p); apply(arm, r, W); [setattr(o, 'hide_render', not gear_on) for o in allg]
        if gear_on: pose_gear(name, G, W, p, r)
        return W
    if 'turn' in modes:
        H = r.d['height']; do(rest_pose(r), False); T = []; rs = (480, 860)
        for i in range(8): view(i * 45, 4, (0, H / 2 - .01, 0), 7, 128); label(cam, ['Front', 'Front left', 'Left', 'Back left', 'Back', 'Back right', 'Right', 'Front right'][i], rs); T.append(shot(tmp, rs))
        sheet(T, 4, os.path.join(SHOTS, name + '-turn%s.png' % sfx))
    for mode, table, out in (('poses', skier_poses if name == 'skier' else boarder_poses, 'poses'), ('test', lambda r: test_poses(r, name), 'test')):
        if mode not in modes: continue
        T = []; only = [m[2:] for m in modes if m.startswith('p=')]; res = (960, 960) if only else res; big = 2.0 if only else 1.
        for k, p in table(r).items():
            if only and not any(x.lower() in k.lower() for x in only): continue
            W = do(p, mode == 'poses'); print(k, {s: [round(float(x), 3) for x in W['err' + s]] for s in 'LR'}); c = (W['pelvis'][1] + W['chest'][1] + W['soleL'][1] * .5 + W['soleR'][1] * .5) / 3 if mode == 'poses' else V(0, r.d['height'] / 2, 0)
            views = ((p.get('az', -42 if name == 'boarder' else 38), p.get('el', 8)), (180, 24)) if mode == 'poses' else ((25, 5), (160, 15))
            if 'side' in modes: views = views + ((-90, 5), (90, 10))
            for az, el in views: view(az, el, c, 5.0, big ** .5 * p.get('lens', 76 if name == 'skier' else 82) if mode == 'poses' else 72); label(cam, k + ('' if az != 180 else ' - chase camera'), res); T.append(shot(tmp, res))
        if mode == 'poses' and not only: view_tests = test_poses(r, name); do(view_tests['Arms raised'], False); view(25, 5, (0, r.d['height'] / 2 + .12, 0), 5, 66); label(cam, 'Range check - arms raised', res); T.append(shot(tmp, res)); do(view_tests['Arms across'], False); view(25, 5, (0, r.d['height'] / 2 + .05, 0), 5, 72); label(cam, 'Range check - arms across', res); T.append(shot(tmp, res))
        sheet(T, 2 if only else 4, os.path.join(SHOTS, ('_zoom-' if only else '') + name + '-%s%s.png' % (out, sfx)))
    os.path.exists(tmp) and os.remove(tmp)
if __name__ == '__main__':
    a = sys.argv[sys.argv.index('--') + 1:]; main(a[0], a[1:] or ['turn', 'poses'])
