"""The yeti: mesh, skeleton and animation, built from numbers only (no random state, no downloads).

    blender -b --python tools/character/yeti.py -- build          writes public/models/yeti.bin, yeti-low.bin, yeti-clips.bin
    blender -b --python tools/character/yeti.py -- build sheet    also renders the review sheet to shots/yeti/

Space: glTF, metres, +y up, +z forward, +x the yeti's left, ground at y = 0.
Rest rotations are identity: a bone's rotation is written directly in body axes. Unlike the riders there is no rig.json entry."""
import sys, os, json, struct, math; HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE); sys.dont_write_bytecode = True
import numpy as np
OUT = os.path.join(HERE, '..', '..', 'public', 'models'); SHOTS = os.path.join(HERE, '..', '..', 'shots', 'yeti')
V = lambda *a: np.array(a, float)
def nrm(a): a = np.asarray(a, float); return a / np.maximum(np.linalg.norm(a, axis=-1, keepdims=True), 1e-12)
def ss(x, a=0., b=1.): t = np.clip((np.asarray(x, float) - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def lin(h): c = np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)]) / 255; return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)

# ---------------------------------------------------------------- skeleton
JOINTS = [  # name, parent, head
    ('pelvis', None, (0, 1.30, 0)), ('spine', 'pelvis', (0, 1.52, -.02)), ('chest', 'spine', (0, 2.00, -.04)), ('head', 'chest', (0, 2.58, .08)), ('jaw', 'head', (0, 2.72, .20)), ('belly', 'spine', (0, 1.62, .30)),
    ('upperArmL', 'chest', (.66, 2.40, -.04)), ('foreArmL', 'upperArmL', (1.00, 1.74, -.12)), ('handL', 'foreArmL', (1.16, 1.06, .06)), ('fingersL', 'handL', (1.20, .80, .10)),
    ('thighL', 'pelvis', (.30, 1.24, 0)), ('shinL', 'thighL', (.36, .70, .08)), ('footL', 'shinL', (.38, .20, -.02)),
    ('upperArmR', 'chest', (-.66, 2.40, -.04)), ('foreArmR', 'upperArmR', (-1.00, 1.74, -.12)), ('handR', 'foreArmR', (-1.16, 1.06, .06)), ('fingersR', 'handR', (-1.20, .80, .10)),
    ('thighR', 'pelvis', (-.30, 1.24, 0)), ('shinR', 'thighR', (-.36, .70, .08)), ('footR', 'shinR', (-.38, .20, -.02)),
    ('ski', None, (0, 0, 0))]
BONES = [j[0] for j in JOINTS]; BI = {b: i for i, b in enumerate(BONES)}; PARENT = [BI[j[1]] if j[1] else -1 for j in JOINTS]; HEAD = np.array([j[2] for j in JOINTS], float); NB = len(BONES)
def W(**k): w = np.zeros(NB); [w.__setitem__(BI[b], x) for b, x in k.items()]; return w

# ---------------------------------------------------------------- mesh toolbox
class Mesh:
    """v, n (shading normals), c (linear colours), w (bone weights), t (triangles)"""
    def __init__(s): s.v, s.n, s.c, s.w, s.t = [], [], [], [], []; s.k = 0; s.groups = {}
    def add(s, v, t, c, w, n=None, tag='body'):
        v = np.asarray(v, float); t = np.asarray(t, int); m = len(v); c = np.broadcast_to(c, (m, 3)); w = np.broadcast_to(w, (m, NB))
        s.v.append(v); s.n.append(face_normals(v, t) if n is None else n); s.c.append(c); s.w.append(w); s.t.append(t + s.k); s.k += m; s.groups[tag] = s.groups.get(tag, 0) + len(t)
    def done(s): s.v, s.n, s.c, s.w = (np.concatenate(x) for x in (s.v, s.n, s.c, s.w)); s.t = np.concatenate(s.t); s.w = trim(s.w); return s
def trim(w):
    q = np.argsort(-w, 1)[:, 4:]; w = w.copy(); np.put_along_axis(w, q, 0, 1); return w / w.sum(1, keepdims=True)
def face_normals(v, t):
    a, b, c = v[t[:, 0]], v[t[:, 1]], v[t[:, 2]]; f = np.cross(b - a, c - a); n = np.zeros_like(v)
    for i in range(3): np.add.at(n, t[:, i], f)
    return nrm(n)
def outward(v, t): a, b, c = v[t[:, 0]], v[t[:, 1]], v[t[:, 2]]; o = v.mean(0); return t if ((np.cross(b - a, c - a)) * ((a + b + c) / 3 - o)).sum() > 0 else t[:, ::-1]
def spline(K, u):
    """Catmull-Rom through the rows of K, u in 0..1"""
    K = np.asarray(K, float); n = len(K) - 1; x = np.clip(np.asarray(u, float), 0, 1) * n; i = np.minimum(x.astype(int), n - 1); f = (x - i)[..., None]
    p = lambda j: K[np.clip(i + j, 0, n)]; a, b, c, d = p(-1), p(0), p(1), p(2)
    return .5 * (2 * b + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f ** 2 + (3 * b - 3 * c + d - a) * f ** 3)
class Loft:
    """tube through keys (x, y, z, half width, half depth); angle 0 = front, 90 = the yeti's left"""
    def __init__(s, keys, front=(0, 0, 1)): s.K = np.asarray(keys, float); s.F = nrm(V(*front))
    def at(s, u, th):
        u, th = np.broadcast_arrays(np.asarray(u, float), np.asarray(th, float)); k = spline(s.K, u); e = 1e-3; T = nrm(spline(s.K[:, :3], u + e) - spline(s.K[:, :3], u - e))
        F = nrm(s.F - T * (T @ s.F)[..., None]); U = np.cross(F, T); U = U * np.where(U[..., :1] < 0, -1, 1) if abs(s.F[0]) < .5 else U
        return k[..., :3] + F * (np.cos(th) * k[..., 4])[..., None] + U * (np.sin(th) * k[..., 3])[..., None]
    def normal(s, u, th):
        e = 2e-3; u = np.clip(np.asarray(u, float), .01, .99); n = nrm(np.cross(s.at(u, th + e) - s.at(u, th - e), s.at(u + e, th) - s.at(u - e, th))); c = spline(s.K[:, :3], u); return n * np.sign(((s.at(u, th) - c) * n).sum(-1, keepdims=True))
    def mesh(s, nu, nt, cap=True):
        u = np.repeat(np.linspace(0, 1, nu), nt); th = np.tile(np.arange(nt) / nt * 2 * np.pi, nu); v = s.at(u, th); t = []
        for i in range(nu - 1):
            for j in range(nt): a, b = i * nt + j, i * nt + (j + 1) % nt; t += [(a, b, a + nt), (b, b + nt, a + nt)]
        if cap:
            for i, q in ((0, 0), (nu - 1, 1)): v = np.r_[v, [spline(s.K[:, :3], q)]]; k = len(v) - 1; r = [(k, i * nt + (j + 1) % nt, i * nt + j) for j in range(nt)]; t += r if i == 0 else [x[::-1] for x in r]
            u = np.r_[u, 0, 1]
        t = np.array(t); return v, outward(v, t), u
def ball(c, r, nu=6, nt=8, rot=None):
    c, r = V(*c), np.broadcast_to(np.asarray(r, float), 3); v = [(0, 1, 0)]; t = []
    for i in range(1, nu):
        a = math.pi * i / nu; v += [(math.sin(a) * math.sin(b), math.cos(a), math.sin(a) * math.cos(b)) for b in np.arange(nt) / nt * 2 * np.pi]
    v.append((0, -1, 0)); L = len(v) - 1
    for j in range(nt):
        k = (j + 1) % nt; t += [(0, 1 + j, 1 + k), (L, L - nt + k, L - nt + j)]
        for i in range(nu - 2): a = 1 + i * nt; t += [(a + j, a + nt + j, a + k), (a + k, a + nt + j, a + nt + k)]
    v = np.array(v) * r; v = v if rot is None else v @ rot.T; v = v + c; t = np.array(t); return v, outward(v, t)
def eul(y, p, r):
    """yaw about y, then pitch about x, then roll about z, in degrees"""
    y, p, r = np.radians((y, p, r)); cy, sy, cp, sp, cr, sr = math.cos(y), math.sin(y), math.cos(p), math.sin(p), math.cos(r), math.sin(r)
    return np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]]) @ np.array([[1, 0, 0], [0, cp, -sp], [0, sp, cp]]) @ np.array([[cr, -sr, 0], [sr, cr, 0], [0, 0, 1]])
def noise(i, k=0): return (math.sin(i * 127.1 + k * 311.7 + 17.3) * 43758.5453) % 1  # fixed scatter

# ---------------------------------------------------------------- colours
C = {k: lin(v) for k, v in dict(root='#7c9bd6', mid='#d3e2f8', tip='#fbfcff', lowroot='#5f7dbd', lowmid='#b6ccf0', lowtip='#eef3fe', skin='#3d4c78', skin2='#2c375c', palm='#55679a', belly='#7389bb', belly2='#93a9d6',
                                gum='#a3283a', mouth='#6d1230', tongue='#ff6f61', lip='#27304f', tooth='#fffbea', eye='#ffe873', pupil='#15122a', horn='#43345c', horn2='#f2b04c', claw='#e9e2cf', ski='#ffcb1f', ski2='#ff3d5a', brow='#ffffff').items()}
def fur(y): k = ss(y, .5, 2.1); return [C['low' + a] * (1 - k) + C[a] * k for a in ('root', 'mid', 'tip')]

# ---------------------------------------------------------------- the yeti
HC, HR = V(0, 2.86, .30), V(.56, .53, .50)   # head centre and radii
def sph(az, el, k=1.):
    a, e = np.radians(az), np.radians(el); return HC + np.asarray(k)[..., None] * HR * np.stack([np.sin(a) * np.cos(e), np.sin(e) * np.ones_like(a), np.cos(a) * np.cos(e)], -1)
MOUTH_AZ = 68
def lip_up(az): return -8 + 24 * (np.asarray(az, float) / MOUTH_AZ) ** 2
def lip_lo(az): return lip_up(az) - 27 * np.clip(1 - np.abs(np.asarray(az, float) / MOUTH_AZ) ** 2.4, 0, 1)
MOUTH = V(0, 2.70, .74)

def tuft(m, p, n, d, L, wd, w, cols, lift=.25, flick=.1, thick=.35, rings=2, shade=.55, tag='fur'):
    """one chunky lock: a curved three-sided spike lying on the coat"""
    n = nrm(n); d = nrm(d - n * (d @ n)); s = np.cross(n, d); us = {2: (0, .48), 3: (0, .34, .7)}[rings]; pr = {2: (1, .86), 3: (.9, 1, .62)}[rings]; v, c = [], []
    ctr = lambda u: p - n * .035 + d * L * u + n * L * (lift * u * (1 - .35 * u) + flick * u * u)
    grad = lambda u: cols[0] * (1 - ss(u, 0, .5)) + cols[1] * ss(u, 0, .5) if u < .5 else cols[1] * (1 - ss(u, .4, .8)) + cols[2] * ss(u, .4, .8)
    for u, r in zip(us, pr): q = ctr(u); h = thick * wd * r; v += [q - s * wd / 2 * r, q + n * h, q + s * wd / 2 * r]; k = grad(u * 1.05); c += [k * .86, k, k * .86]
    v.append(ctr(1.)); c.append(cols[2]); v = np.array(v); t = []
    for i in range(len(us) - 1):
        for j in range(3): a, b = i * 3 + j, i * 3 + (j + 1) % 3; t += [(a, b, a + 3), (b, b + 3, a + 3)]
    q = (len(us) - 1) * 3; k = len(v) - 1; t += [(q, q + 1, k), (q + 1, q + 2, k), (q + 2, q, k)]; t = outward(v, np.array(t)); g = face_normals(v, t); m.add(v, t, np.array(c), w, nrm(g * (1 - shade) + n * shade), tag)

def coat(m, loft, us, count, L, wd, wf, flow=1, skip=None, seed=0, lift=.25, flick=.12, rings=2, sag=0., size=1., cols=None):
    """rows of locks over a loft; `skip(p, n)` leaves bald patches; tips point along +u (flow 1) or -u"""
    for r, u in enumerate(us):
        k = max(3, int(round(count(u) if callable(count) else count)))
        for j in range(k):
            i = seed * 1000 + r * 50 + j; th = (j + .5 * (r % 2) + .5 * (noise(i) - .5)) / k * 2 * np.pi; uu = float(np.clip(u + (noise(i, 1) - .5) * .05, 0, 1)); p = loft.at(uu, th); n = loft.normal(uu, th)
            if skip is not None and skip(p, n): continue
            e = .02; d = (loft.at(min(uu + e, 1), th) - loft.at(max(uu - e, 0), th)) * flow; d = nrm(d) + V(0, -1, 0) * sag + np.cross(n, nrm(d)) * (noise(i, 2) - .5) * .5; l = (L(u) if callable(L) else L) * (.82 + .4 * noise(i, 3)) * size
            tuft(m, p, n, d, l, wd * size * (.88 + .28 * noise(i, 4)), wf(p), cols or fur(p[1] - .5 * l), lift, flick, rings=rings)

TORSO = Loft([(0, 1.02, 0, .26, .24), (0, 1.16, .01, .47, .42), (0, 1.42, .05, .60, .54), (0, 1.72, .07, .66, .58), (0, 2.02, .03, .70, .55), (0, 2.30, -.03, .75, .50), (0, 2.54, -.06, .66, .44), (0, 2.76, -.03, .44, .36), (0, 2.90, .02, .22, .22)])
def torso_w(p):
    p = np.atleast_2d(p); y = p[:, 1]; a, b = ss(y, 1.25, 1.62), ss(y, 1.75, 2.2); w = np.zeros((len(p), NB)); w[:, 0] = 1 - a; w[:, 1] = a * (1 - b); w[:, 2] = b
    k = ss(p[:, 2], .15, .5) * np.exp(-((y - 1.62) / .30) ** 2) * .9; w *= (1 - k)[:, None]; w[:, BI['belly']] += k; return w[0] if len(w) == 1 else w
def limb_w(keys, soft):
    """weights along a limb: (bone, joint) from the top, closed by (None, end point)"""
    def f(p):
        P = np.atleast_2d(p); w = np.zeros((len(P), NB)); left = np.ones(len(P))
        for i in range(len(keys) - 1):
            b, j = keys[i]; k = 0 if i == len(keys) - 2 else ss((P - keys[i + 1][1]) @ nrm(keys[i + 2][1] - j), -soft, soft); w[:, BI[b]] += left * (1 - k); left = left * k
        return w[0] if np.ndim(p) == 1 else w
    return f

def build(low=False):
    m = Mesh(); q = (lambda a, b: b if low else a); Z = q(1., 1.28); near = V(0, 0, 1)
    bald = lambda p, n: ((p[0] / .43) ** 2 + ((p[1] - 1.66) / .50) ** 2 < 1) and n[2] > .25
    # Torso: bald blue-grey belly, coat everywhere else
    v, t, u = TORSO.mesh(q(13, 8), q(18, 11)); n = face_normals(v, t); b = ss(1.25 - np.sqrt((v[:, 0] / .46) ** 2 + ((v[:, 1] - 1.66) / .54) ** 2), 0, .35) * ss(n[:, 2], .05, .3); r = (C['root'] * .8 + C['mid'] * .2) * (.45 + .55 * ss(v[:, 1], 1.0, 1.5))[:, None]; k = ss(v[:, 1], 1.3, 2.0)[:, None]
    m.add(v, t, (r * (1 - b[:, None]) + (C['belly'] * (1 - k) + C['belly2'] * k) * b[:, None]), torso_w(v), n)
    coat(m, TORSO, q((.14, .25, .36, .47, .57, .67, .76), (.17, .36, .55, .73)), lambda u: q(17, 9) * (.72 + .5 * math.sin(math.pi * min(u, .75))), lambda u: .34 + .10 * u, .235, torso_w, -1, bald, 1, .24, .16, q(3, 2), size=Z)
    # Mane: long locks over the shoulders and around the neck
    coat(m, TORSO, q((.84, .93), (.86,)), q(15, 11), q(.56, .60), .27, torso_w, -1, lambda p, n: n[2] > .55, 2, .42, .10, q(3, 2), size=q(1, 1.15))
    for sd, x in (('L', 1), ('R', -1)):
        X = V(x, 1, 1); J = lambda b: HEAD[BI[b + sd]]; sh, el, wr, hd = J('upperArm'), J('foreArm'), J('hand'), J('fingers'); fd = nrm(hd - wr)
        # Arms: heavy forearms, long cuffs
        A = [np.r_[sh + V(-.10 * x, .10, 0), .16, .20], np.r_[sh + V(.03 * x, .0, 0), .27, .29], np.r_[sh * .5 + el * .5, .235, .25], np.r_[el, .20, .215], np.r_[el * .55 + wr * .45, .235, .25], np.r_[el * .12 + wr * .88, .20, .20], np.r_[wr + fd * .05, .13, .11]]
        arm = Loft(A); f = limb_w([('chest', sh + V(-.24 * x, .05, 0)), ('upperArm' + sd, sh + V(-.10 * x, .04, 0)), ('foreArm' + sd, el), ('hand' + sd, wr), (None, hd)], .13); v, t, u = arm.mesh(q(10, 7), q(10, 7)); m.add(v, t, C['root'] * .8 + C['mid'] * .2, f(v), tag='body')
        coat(m, arm, (.0,), q(8, 5), .36, .25, f, 1, lambda p, n: x * n[0] < -.1, 8 + (x < 0), .20, .10, size=Z)
        coat(m, arm, q((.10, .20, .31, .42, .53, .64, .74), (.12, .34, .55, .73)), q(8, 5), lambda u: .30 + .17 * ss(u, .35, .7), .215, f, 1, None, 3 + (x < 0), .22, .16, q(2, 2), .12, size=Z)
        hand0 = len(m.v)
        # Hands: dark mitts with three fat fingers, a thumb and short claws
        side = nrm(np.cross(fd, V(1, 0, 0)) * x); palmn = V(-x, 0, 0) - fd * (-x * fd[0]); palmn = nrm(palmn); R = np.stack([palmn, -fd, np.cross(palmn, -fd)], 1); H = W(**{'hand' + sd: 1.}); G = W(**{'fingers' + sd: 1.})
        v, t = ball(wr + fd * .15, (.115, .215, .20), q(6, 5), q(10, 7), R); cc = C['skin'] * (1 - ss((v - wr) @ palmn, .0, .09)[:, None]) + C['palm'] * ss((v - wr) @ palmn, .0, .09)[:, None]; k = ss((v - hd) @ fd, -.08, .1)[:, None]; m.add(v, t, cc, H * (1 - k) + G * k)
        fr = np.cross(palmn, fd); fr = fr * np.sign(fr[2])
        for i, z in enumerate((-.125, .005, .135)):
            b0 = hd + fr * z + fd * .0; dr = nrm(fd + fr * z * 1.7); l = (.30, .34, .31)[i]; F = Loft([np.r_[b0 - dr * .06, .07, .07], np.r_[b0 + dr * .08, .078, .08], np.r_[b0 + dr * l * .62 + palmn * .025, .075, .078], np.r_[b0 + dr * l * .92 + palmn * .075, .06, .06], np.r_[b0 + dr * l + palmn * .10, .03, .03]]); v, t, u = F.mesh(q(5, 3), q(7, 5)); k = ss((v - hd) @ fd, -.05, .06)[:, None]; m.add(v, t, C['skin'], H * (1 - k) + G * k, tag='hand')
            e = b0 + dr * l * .93 + palmn * .085; claw(m, e, nrm(dr + palmn * .7), .13, .042, G)
        b0 = wr + fd * .10 + fr * .15 + palmn * .03; dr = nrm(fr * .8 + fd * .7 + palmn * .5); F = Loft([np.r_[b0 - dr * .06, .065, .07], np.r_[b0 + dr * .10, .072, .075], np.r_[b0 + dr * .23 + palmn * .02, .055, .055], np.r_[b0 + dr * .27 + palmn * .03, .03, .03]], front=(0, 1, 0)); v, t, u = F.mesh(q(5, 4), q(7, 5)); m.add(v, t, C['skin'], H, tag='hand'); claw(m, b0 + dr * .25 + palmn * .03, nrm(dr + fd * .4), .11, .04, H)
        for a in m.v[hand0:]: a[:] = wr + (a - wr) * 1.24
        # Legs: short, wide, bell-bottomed
        th, kn, an = J('thigh'), J('shin'), J('foot'); leg = Loft([np.r_[th + V(-.04 * x, .14, 0), .22, .25], np.r_[th + V(.01 * x, -.05, 0), .31, .33], np.r_[th * .4 + kn * .6, .27, .29], np.r_[kn, .235, .25], np.r_[kn * .5 + an * .5, .22, .235], np.r_[an + V(0, .02, 0), .17, .18]])
        f = limb_w([('pelvis', th + V(0, .26, 0)), ('thigh' + sd, th + V(0, .10, 0)), ('shin' + sd, kn), ('foot' + sd, an), (None, an + V(0, -.3, 0))], .11); v, t, u = leg.mesh(q(8, 6), q(11, 8)); m.add(v, t, (C['lowroot'] + C['lowmid']) / 2, f(v))
        coat(m, leg, q((.16, .30, .44, .58, .72), (.18, .42, .66)), q(9, 6), lambda u: .30 + .04 * u, .235, f, 1, None, 5 + (x < 0), .22, .16, 2, size=Z)
        # Feet: big dark snowshoes with round toes
        fw = W(**{'foot' + sd: 1.}); Fk = [(an[0], .15, -.24, .09, .08), (an[0], .15, -.17, .16, .13), (an[0], .15, 0, .19, .15), (an[0] + .01 * x, .135, .18, .225, .13), (an[0] + .015 * x, .12, .34, .235, .105), (an[0] + .015 * x, .11, .42, .16, .07)]; ft = Loft(Fk, front=(0, 1, 0)); v, t, u = ft.mesh(q(8, 5), q(12, 8)); v[:, 1] = np.maximum(v[:, 1], 0.0); m.add(v, t, C['skin'], fw, tag='foot')
        for i, (dx, z, rr) in enumerate(((-.155, .40, .098), (0., .455, .105), (.16, .40, .092))): c = V(an[0] + dx + .015 * x, rr * .92, z); v, t = ball(c, (rr, rr * .92, rr * 1.15), q(5, 4), q(8, 6)); m.add(v, t, C['skin'], fw, tag='foot'); claw(m, c + V(0, .0, rr * .9), V(dx * .5, -.25, 1), .12, .045, fw)
    head(m, low, q, Z)
    # The ski it spits out. Hidden (scale 0) except in the gobble
    sk = W(ski=1.); Ls = 1.72; prof = [(-.5, .03, 0), (-.47, .05, 0), (0, .046, 0), (.36, .058, 0), (.44, .055, .03), (.48, .035, .075), (.5, .012, .10)]; v = []; t = []
    for i, (z, w, y) in enumerate(prof): v += [(-w, y, z * Ls), (w, y, z * Ls), (w, y + .028, z * Ls), (-w, y + .028, z * Ls)]; t += [] if i == 0 else [x for j in range(4) for x in ((i * 4 - 4 + j, i * 4 - 4 + (j + 1) % 4, i * 4 + j), (i * 4 - 4 + (j + 1) % 4, i * 4 + (j + 1) % 4, i * 4 + j))]
    t += [(0, 2, 1), (0, 3, 2)]; v = np.array(v); t = outward(v, np.array(t)); m.add(v, t, np.array([C['ski2'] if abs(p[2]) > .5 else C['ski'] for p in v]), sk, tag='ski'); v, t = ball((0, .06, 0), (.045, .05, .16), q(4, 3), q(5, 4)); m.add(v, t, C['pupil'], sk, tag='ski')
    return m.done()

def claw(m, p, d, L, r, w):
    d = nrm(d); a = nrm(np.cross(d, V(.3, 1, .2))); b = np.cross(d, a); v = [p - d * .02 + (a * math.cos(k) + b * math.sin(k)) * r for k in np.arange(4) * math.pi / 2] + [p + d * L]; t = np.array([(i, (i + 1) % 4, 4) for i in range(4)]); v = np.array(v); m.add(v, outward(v, t), C['claw'], w, tag='claw')

def patch(az, el, k):
    """grid on the head: az (nu), el and k (nv, nu)"""
    nv, nu = el.shape; v = sph(np.broadcast_to(az, el.shape), el, k).reshape(-1, 3); t = []
    for i in range(nv - 1):
        for j in range(nu - 1): a = i * nu + j; t += [(a, a + 1, a + nu), (a + 1, a + nu + 1, a + nu)]
    t = np.array(t); a, b, c = v[t[:, 0]], v[t[:, 1]], v[t[:, 2]]; o = np.cross(b - a, c - a); return v, (t if (o * ((a + b + c) / 3 - HC)).sum() > 0 else t[:, ::-1])

def head(m, low, q, Z):
    H, Jw = W(head=1.), W(jaw=1.)
    # Dark red inside, seen through the grin
    v, t = ball(HC - V(0, .02, .02), HR * .80, q(8, 6), q(12, 8)); d = ss(v[:, 2], HC[2] + .20, HC[2] + .38)[:, None]; f = (d > 0) * 1.; m.add(v, t, C['skin2'] * (1 - f) + (C['mouth'] * (1 - d * .5) + C['gum'] * d * .5) * f, H, tag='mouth')
    # Upper face with a muzzle bulge, then the jaw as its own piece
    nu = q(17, 11); az = np.linspace(-80, 80, nu); s = np.r_[0, np.linspace(0, 1, q(6, 4))]; up = lip_up(az); el = up[None] + (62 - up)[None] * s[:, None]; k = 1 + .07 * np.exp(-((el + 2) / 15) ** 2) * np.exp(-(az / 45) ** 2); k[0] = .80
    v, t = patch(az, el, k); c = np.tile(C['skin'], (len(v), 1)); c[:nu] = C['gum']; c[nu:2 * nu] = C['lip']; m.add(v, t, c, H, tag='face')
    s = np.r_[0, np.linspace(0, 1, q(5, 4))]; lo = lip_lo(az); el = lo[None] + (-78 - lo)[None] * s[:, None]; k = 1.03 + .05 * np.exp(-((el + 45) / 18) ** 2) * np.exp(-(az / 40) ** 2); k[0] = .80
    v, t = patch(az, el, k); c = np.tile(C['skin'], (len(v), 1)); c[:nu] = C['gum']; c[nu:2 * nu] = C['lip']; m.add(v, t, c, Jw, tag='face')
    v, t = ball(sph(np.array(0.), np.array(-33.), np.array(.74)), (.24, .06, .20), q(5, 4), q(8, 6)); m.add(v, t, C['tongue'], Jw, tag='mouth')
    # Big uneven teeth, one missing
    def tooth(a, top, L, wd):
        e = float(lip_up(a) + 1.5 if top else lip_lo(a) - 1.5); p = sph(np.array(float(a)), np.array(e), np.array(.97 if top else 1.0)); o = nrm((p - HC) * V(1, 0, 1)); sd = np.cross(V(0, 1, 0), o); d = V(0, -1 if top else 1, 0) + o * .06; r = []
        for l, f in ((0, 1.), (.55, .92), (1., .34)): c = p + d * L * l; w = wd / 2 * f; r += [c - sd * w - o * .028, c + sd * w - o * .028, c + sd * w * .8 + o * .022, c - sd * w * .8 + o * .022]
        t = [x for i in range(2) for j in range(4) for x in ((i * 4 + j, i * 4 + (j + 1) % 4, i * 4 + 4 + j), (i * 4 + (j + 1) % 4, i * 4 + 4 + (j + 1) % 4, i * 4 + 4 + j))] + [(8, 9, 10), (8, 10, 11)]; r = np.array(r); m.add(r, outward(r, np.array(t)), C['tooth'], H if top else Jw, tag='teeth')
    for a, L, wd in ((-55, .075, .08), (-42, .11, .10), (-28, .185, .115), (-13, .115, .12), (2, .125, .125), (17, .105, .115), (31, .175, .115), (45, .105, .10), (57, .07, .08)): tooth(a, True, L, wd * q(1, 1.0))
    for a, L, wd in ((-49, .07, .085), (-36, .10, .10), (-21, .085, .11), (9, .09, .115), (24, .125, .11), (38, .09, .10), (50, .065, .08))[low:7 - low]: tooth(a, False, L, wd)
    # Eyes: round, a little mismatched, tiny pupils
    for x, r in ((1, .135), (-1, .118)):
        p = sph(np.array(20. * x), np.array(17.), np.array(.99)); v, t = ball(p, (r, r * 1.08, r * .8), q(6, 5), q(10, 6)); m.add(v, t, C['eye'], H, tag='eye'); o = nrm(V(-.10 * x, -.05, 1)); v, t = ball(p + o * r * .70, (r * .36, r * .40, r * .22), 4, q(7, 5)); m.add(v, t, C['pupil'], H, tag='eye')
        # Scowling brow ridge with bright eyebrow locks
        a = np.array([4., 14, 27, 40, 52]) * x; e = np.array([23., 31, 38, 41, 38]); P = sph(a, e, np.array([1.05, 1.09, 1.09, 1.05, .98])); br = Loft(np.c_[P, [.05, .075, .08, .065, .04], [.05, .085, .09, .07, .04]], front=(0, 1, 0)); v, t, u = br.mesh(q(7, 5), q(7, 5)); m.add(v, t, C['skin2'], H, tag='face')
        for i, (aa, ee, L) in enumerate(((9, 31, .26), (24, 40, .32), (38, 44, .32))[low:]): p = sph(np.array(aa * 1. * x), np.array(ee * 1.), np.array(1.10)); tuft(m, p, nrm(p - HC), V(x, .55, -.1), L, .15, H, [C['mid'], C['brow'], C['brow']], .22, .35, rings=q(3, 2))
    v, t = ball(sph(np.array(0.), np.array(6.), np.array(1.08)), (.115, .07, .075), q(5, 4), q(8, 6)); m.add(v, t, C['skin2'], H, tag='face')
    # Horns
    for x in (1, -1):
        P = HC + V(x, 1, 1) * np.array([(.33, .34, -.04), (.47, .46, -.05), (.60, .60, -.04), (.62, .76, .0), (.53, .88, .06)]); hn = Loft(np.c_[P, [.11, .10, .08, .052, .008], [.11, .10, .08, .052, .008]]); v, t, u = hn.mesh(q(8, 5), q(8, 6)); k = ss(u, .45, .8)[:, None]; m.add(v, t, C['horn'] * (1 - k) + C['horn2'] * k, H, tag='horn')
    # Furry back of the head, a ruff framing the face, a beard and a swept crest
    S = Loft([np.r_[HC + V(0, y, -.04), a, b] for y, a, b in ((-.46, .24, .2), (-.36, .40, .34), (-.16, .53, .42), (.08, .56, .43), (.30, .46, .38), (.44, .30, .26), (.52, .08, .08))]); v, t, u = S.mesh(q(8, 6), q(14, 9)); inside = (v[:, 2] > HC[2]) & (v[:, 1] < HC[1] + .30); v[inside, 2] = HC[2] + .0; m.add(v, t, (C['root'] + C['mid']) / 2, H)
    f = fur(3.)
    N = q(19, 13)
    for i in range(N):  # ruff: from ear to ear over the top
        a = -118 + 236 * i / (N - 1); r = np.radians(a); p = HC + V(math.sin(r) * .55, math.cos(r) * .50, .10); o = nrm(V(math.sin(r) * 1., math.cos(r), 0)); L = (.30 + .08 * noise(i, 9)) * q(1, 1.1); tuft(m, p, nrm(o * .6 + V(0, 0, .8)), o + V(0, -.25, -.35), L, q(.215, .28), H, f, .05, .10, rings=q(3, 2))
    N = q(9, 6)
    for i in range(N):  # beard hangs from the jaw
        a = -66 + 132 * i / (N - 1); p = sph(np.array(a), np.array(-52. + 26 * (a / 66) ** 2), np.array(1.07)); tuft(m, p, nrm(p - HC + V(0, .1, .1)), V(.25 * math.sin(math.radians(a)), -1, .05), .30 - .06 * abs(a) / 66, q(.19, .25), Jw, f, .12, .22, rings=q(3, 2))
    for r, (e, cnt) in enumerate(q(((70, 5), (40, 7), (8, 7), (-22, 6)), ((64, 4), (20, 6)))):  # back
        for j in range(cnt): a = 180 + (j - (cnt - 1) / 2) * (210 / cnt) ; p = sph(np.array(a), np.array(e * 1.), np.array(.93)); tuft(m, p, nrm(p - HC), V(0, -.8, -.5), .40, q(.25, .33), H, f, .28, .16)
    for j, (x, z, L, a) in enumerate(((0, .26, .36, 0), (.13, .22, .30, .5), (-.13, .22, .31, -.5), (.05, .08, .36, .2), (-.08, .06, .34, -.3))): tuft(m, HC + V(x, .47 - abs(x) * .25, z - .05), V(a * .4, .7, .55), V(a * .6, 1, -.75), L, .20, H, f, .30, .10, rings=q(3, 2))

# ---------------------------------------------------------------- posing
ARM = {s: (HEAD[BI['upperArm' + s]], HEAD[BI['foreArm' + s]], HEAD[BI['hand' + s]]) for s in 'LR'}; LEG = {s: (HEAD[BI['thigh' + s]], HEAD[BI['shin' + s]], HEAD[BI['foot' + s]]) for s in 'LR'}
def basis(d, h): y = nrm(d); x = nrm(h - y * (h @ y)); return np.stack([x, y, np.cross(x, y)], 1)
def axis_rot(a, deg): a = nrm(a); t = math.radians(deg); K = np.array([[0, -a[2], a[1]], [a[2], 0, -a[0]], [-a[1], a[0], 0]]); return np.eye(3) + math.sin(t) * K + (1 - math.cos(t)) * K @ K
def two_bone(rest, S, T, pole):
    """rotations of the upper and lower bone so the end reaches T, the middle joint pointing along pole"""
    a, b, c = rest; A, B = np.linalg.norm(b - a), np.linalg.norm(c - b); D = T - S; d = np.linalg.norm(D); r = np.clip(d, abs(A - B) + .05, (A + B) * .995); D = D / max(d, 1e-9); x = (A * A - B * B + r * r) / (2 * r); h = math.sqrt(max(A * A - x * x, 1e-9)); P = nrm(pole - D * (pole @ D)); E = S + D * x + P * h; T = S + D * r
    h0, h1 = np.cross(b - a, c - b), np.cross(E - S, T - E); return basis(E - S, h1) @ basis(b - a, h0).T, basis(T - E, h1) @ basis(c - b, h0).T, E, T
REST = dict(pel=(0, 1.22, 0), pelR=(0, 4, 0), spR=(0, 5, 0), chR=(0, 6, 0), hdR=(0, -8, 0), jaw=(0, 0), belly=(0, 0, 0), hL=(1.15, 1.02, .28), hR=(-1.15, 1.02, .28), pL=(.6, -.1, -1), pR=(-.6, -.1, -1), tL=(0, 0), tR=(0, 0), gL=15, gR=15, fL=(.40, .20, .05), fR=(-.40, .20, -.05), aL=(10, 0, 0), aR=(-10, 0, 0), ski=(0, 1, 0), skiR=(0, 0, 0), skiS=0., grip=0.)
"""pel/pelR root position and yaw, pitch, roll; spR, chR, hdR add to the parent; jaw = open, sideways; h/p hands and elbow directions; t = palm twist, wrist bend; g = finger curl; f/a ankles and foot angles; ski: root space, or in the fist while grip = 1"""
def solve(p):
    p = {k: np.asarray(p.get(k, v), float) for k, v in REST.items()}; G = [None] * NB; X = np.zeros((NB, 3)); Q = lambda n: BI[n]
    def child(n, R, off=0): i = Q(n); q = PARENT[i]; X[i] = X[q] + G[q] @ (HEAD[i] - HEAD[q] + off); G[i] = R
    G[0] = eul(*p['pelR']); X[0] = p['pel']; child('spine', G[0] @ eul(*p['spR'])); child('chest', G[1] @ eul(*p['chR'])); child('head', G[2] @ eul(*p['hdR'])); child('jaw', G[3] @ eul(p['jaw'][1], p['jaw'][0], 0)); child('belly', G[1], p['belly'])
    for s, x in (('L', 1), ('R', -1)):
        i = Q('upperArm' + s); S = X[2] + G[2] @ (HEAD[i] - HEAD[2]); a, b, E, T = two_bone(ARM[s], S, p['h' + s], p['p' + s]); child('upperArm' + s, a); child('foreArm' + s, b)
        w, k = HEAD[Q('hand' + s)], HEAD[Q('fingers' + s)]; fd = nrm(k - w); pn = nrm(V(-x, 0, 0) - fd * (-x * fd[0])); h = np.cross(fd, pn); tw, bend = p['t' + s]; child('hand' + s, b @ axis_rot(fd, tw * x) @ axis_rot(h, bend)); child('fingers' + s, G[Q('hand' + s)] @ axis_rot(h, p['g' + s].ravel()[0]))
        i = Q('thigh' + s); S = X[0] + G[0] @ (HEAD[i] - HEAD[0]); R = eul(*p['a' + s]); a, b, E, T = two_bone(LEG[s], S, p['f' + s], R @ V(.12 * x, .25, 1)); child('thigh' + s, a); child('shin' + s, b); child('foot' + s, R)
    i, h = Q('ski'), Q('handR'); g = float(p['grip']); w = HEAD[h]; fd = nrm(HEAD[Q('fingersR')] - w); pn = nrm(V(1, 0, 0) - fd * fd[0]); hold = np.stack([pn, -fd, np.cross(pn, -fd)], 1)  # the plank runs across the palm
    R0 = eul(*p['skiR']); X[i] = X[h] + G[h] @ (fd * .27 + pn * .10) + G[h] @ hold @ V(0, 0, 1) * .42 if g > .5 else p['ski']; G[i] = G[h] @ hold if g > .5 else R0
    return G, X, float(p['skiS'])
def quat(R):
    m = R; t = np.trace(m); q = np.array([m[2, 1] - m[1, 2], m[0, 2] - m[2, 0], m[1, 0] - m[0, 1], 0]); k = int(np.argmax([m[0, 0], m[1, 1], m[2, 2], t]))
    if k == 3: q[3] = 1 + t
    else: i, j, l = k, (k + 1) % 3, (k + 2) % 3; q = np.zeros(4); q[i] = 1 + 2 * m[i, i] - t; q[j] = m[j, i] + m[i, j]; q[l] = m[l, i] + m[i, l]; q[3] = m[l, j] - m[j, l]
    return q / np.linalg.norm(q)
def skin(m, G, X, sc):
    v = np.zeros_like(m.v); n = np.zeros_like(m.v)
    for i in range(NB):
        w = m.w[:, i:i + 1]; k = sc if BONES[i] == 'ski' else 1.
        if w.any(): v += w * ((m.v - HEAD[i]) * k @ G[i].T + X[i]); n += w * (m.n @ G[i].T)
    return v, nrm(n)

def keys(ks, t):
    """keyframes [(time, value)], smooth and without overshoot (monotone cubic)"""
    T = np.array([k[0] for k in ks], float); A = np.array([np.atleast_1d(k[1]) for k in ks], float)
    if len(T) == 1: return A[0]
    t = min(max(t, T[0]), T[-1]); i = min(int(np.searchsorted(T, t, 'right')) - 1, len(T) - 2); h = np.diff(T)[:, None]; d = np.diff(A, axis=0) / h; m = np.zeros_like(A)
    if len(T) > 2: a, b = d[:-1], d[1:]; h0, h1 = h[:-1], h[1:]; s = a + b; m[1:-1] = np.where(a * b > 0, 3 * (h0 + h1) * a * b / np.where(a * b > 0, (2 * h1 + h0) * b + (h1 + 2 * h0) * a, 1), 0)
    H = h[i]; f = (t - T[i]) / H; return A[i] * (1 + 2 * f) * (1 - f) ** 2 + H * m[i] * f * (1 - f) ** 2 + A[i + 1] * f * f * (3 - 2 * f) + H * m[i + 1] * f * f * (f - 1)
def ring(ks, f):
    """evenly spaced periodic keys"""
    K = np.asarray(ks, float); n = len(K); x = (f % 1) * n; i = int(x); f = x - i; a, b, c, d = (K[(i + j) % n] for j in (-1, 0, 1, 2)); return .5 * (2 * b + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f ** 2 + (3 * b - 3 * c + d - a) * f ** 3)

# ---------------------------------------------------------------- animation
STRIDE, DUTY = 5.4, .23   # metres per full cycle (both feet); share of it each foot is planted
TOE = .40                 # distance from ankle to the ball of the foot
def run_foot(f):
    """ankle z, y and pitch for one foot; planted (moving back at exactly ground speed) while f < DUTY"""
    f %= 1; z0 = .52
    def planted(f): toe = z0 + TOE - STRIDE * f; a = 42 * ss(f, DUTY * .45, DUTY); r = math.radians(a); return V(toe - TOE * math.cos(r) + .16 * math.sin(r), .04 + .16 * math.cos(r) + TOE * math.sin(r), a)
    if f < DUTY: return planted(f)
    e, s = planted(DUTY), planted(0); u = (f - DUTY) / (1 - DUTY); return V(*[float(keys([(0, e[i]), (.22, k0), (.5, k1), (.78, k2), (1, s[i])], u)[0]) for i, (k0, k1, k2) in enumerate(((-.98, -.15, .72), (.72, .74, .52), (78, 34, -16)))])
ARM_RUN = [  # out, up, forward; starts when the same-side foot lands
    (1.02, .72, -.62), (1.28, 1.35, -.72), (1.42, 2.20, -.25), (1.42, 2.85, .55), (1.30, 2.45, 1.45), (1.02, 1.35, 1.62), (.92, .60, 1.05), (.92, .42, .15)]
def run(f):
    p = {}; c, s = math.cos(2 * math.pi * f), math.sin(2 * math.pi * f); b = math.cos(4 * math.pi * (f - .115)); lag = math.cos(4 * math.pi * (f - .2))
    p['pel'] = (.05 * s, 1.17 - .14 * b, -.02); p['pelR'] = (-11 * c, 16 + 3 * b, 4 * s); p['spR'] = (6 * c, 9 + 3 * b, -2 * s); p['chR'] = (17 * c, 10 + 3 * lag, -5 * s); p['hdR'] = (-12 * c, -27 - 6 * lag, 4 * s); p['jaw'] = (13 + 7 * lag, 0); p['belly'] = (0, .05 * lag, .02)
    for sd, x, o in (('L', 1, 0), ('R', -1, .5)):
        z, y, a = run_foot(f + o); p['f' + sd] = (.30 * x, y, z); p['a' + sd] = (8 * x, a, 0); h = ring(ARM_RUN, f + o); p['h' + sd] = h * V(x, 1, 1); up = ss(h[1], 1.2, 2.4); p['p' + sd] = (x, -.2, -.6); p['g' + sd] = float(ring([55, 40, 15, -8, -12, 20, 60, 65], f + o)); p['t' + sd] = (50 * up, float(ring([20, 10, -10, -28, -20, 10, 25, 25], f + o)))
    return p
def track(tr, t): return {k: keys(v, t) if isinstance(v, list) else v for k, v in tr.items()}
def lunge(t):
    return track(dict(pel=[(0, (0, 1.12, 0)), (.17, (0, .98, -.18)), (.40, (0, 1.10, .62)), (.52, (0, 1.02, .60)), (.70, (0, 1.16, .20))], pelR=[(0, (0, 14, 0)), (.17, (0, -2, 0)), (.40, (0, 30, 0)), (.70, (0, 6, 0))], spR=[(0, (0, 9, 0)), (.17, (0, -6, 0)), (.40, (0, 16, 0)), (.70, (0, 5, 0))], chR=[(0, (0, 10, 0)), (.17, (0, -10, 0)), (.40, (0, 16, 0)), (.70, (6, 5, 0))], hdR=[(0, (0, -25, 0)), (.17, (0, 0, 0)), (.40, (0, -40, 0)), (.70, (-8, -4, 0))],
        jaw=[(0, (14, 0)), (.20, (34, 0)), (.44, (30, 0)), (.54, (0, 0)), (.70, (2, 0))], belly=[(0, (0, 0, 0)), (.3, (0, .04, -.03)), (.5, (0, -.05, .05)), (.7, (0, 0, 0))],
        hL=[(0, (1.1, 1.3, .3)), (.17, (1.38, 2.75, -.25)), (.34, (1.05, 2.05, 1.75)), (.44, (.42, 1.25, 2.75)), (.54, (.26, 1.15, 2.30)), (.70, (.85, 1.35, .95))], hR=[(0, (-1.1, 1.3, .3)), (.17, (-1.38, 2.75, -.25)), (.34, (-1.05, 2.05, 1.75)), (.44, (-.42, 1.25, 2.75)), (.54, (-.26, 1.15, 2.30)), (.70, (-.50, 1.75, 1.10))],
        pL=[(0, (.8, 0, -1)), (.17, (1, .3, -.5)), (.42, (1, .2, 0)), (.7, (1, -.5, -.4))], pR=[(0, (-.8, 0, -1)), (.17, (-1, .3, -.5)), (.42, (-1, .2, 0)), (.7, (-1, -.6, -.4))], tL=[(0, (0, 0)), (.2, (50, -25)), (.46, (15, 10)), (.7, (0, 10))], tR=[(0, (0, 0)), (.2, (50, -25)), (.46, (15, 10)), (.7, (20, 0))], gL=[(0, 20), (.2, -15), (.42, -8), (.50, 70), (.7, 40)], gR=[(0, 20), (.2, -15), (.42, -8), (.50, 110), (.7, 125)],
        fL=[(0, (.36, .2, .1)), (.14, (.40, .2, .12)), (.28, (.42, .42, .62)), (.42, (.44, .2, .98)), (.54, (.44, .2, .96)), (.70, (.44, .2, .34))], aL=[(0, (8, 0, 0)), (.28, (8, -14, 0)), (.42, (8, 0, 0)), (.7, (12, 0, 0))], fR=[(0, (-.38, .2, -.1)), (.3, (-.40, .27, -.12)), (.42, (-.40, .42, -.20)), (.70, (-.44, .2, .0))], aR=[(0, (-10, 0, 0)), (.3, (-10, 16, 0)), (.42, (-10, 40, 0)), (.7, (-12, 0, 0))]), t)
SNACK, SPIT, STICK, GULP = .62, 2.20, 2.62, 1.80   # seconds: hand reaches the mouth, ski leaves it, ski lands in the snow, the gulp
def gobble(t):
    chew = [(.62, (42, 0)), (.76, (-4, 0)), (.90, (22, 3)), (1.02, (-5, -3)), (1.16, (22, -4)), (1.28, (-5, 3)), (1.42, (18, 3)), (1.54, (-5, 0)), (2.10, (-6, 0)), (2.18, (30, 0)), (2.34, (26, 0)), (2.60, (4, 0)), (2.85, (12, 0)), (3.2, (6, 0))]
    p = track(dict(pel=[(0, (0, 1.16, .20)), (.30, (0, 1.20, .12)), (.62, (0, 1.12, .12)), (.76, (0, 1.17, .1)), (.90, (0, 1.12, .1)), (1.02, (0, 1.17, .1)), (1.16, (0, 1.12, .1)), (1.28, (0, 1.17, .1)), (1.42, (0, 1.12, .1)), (1.60, (0, 1.17, .1)), (GULP, (0, 1.24, .08)), (1.95, (0, 1.10, .1)), (2.08, (0, 1.14, .0)), (SPIT, (0, 1.10, .2)), (2.5, (0, 1.17, .1)), (3.2, (0, 1.17, .1))], pelR=[(0, (0, 6, 0)), (.62, (0, 0, 0)), (2.05, (0, -4, 0)), (SPIT, (0, 5, 0)), (2.5, (0, -3, 0)), (3.2, (0, -3, 0))],
        spR=[(0, (0, 5, 0)), (.62, (0, 0, 0)), (GULP, (0, -8, 0)), (2.08, (0, -8, 0)), (SPIT, (0, 9, 0)), (2.55, (0, -6, 0)), (3.2, (0, -6, 0))], chR=[(0, (6, 5, 0)), (.62, (4, 2, 0)), (GULP, (0, -6, 0)), (2.08, (0, -12, 0)), (SPIT, (0, 9, 0)), (2.55, (0, -4, 0)), (3.2, (0, -4, 0))],
        hdR=[(0, (-8, -4, 0)), (.28, (-12, 6, -6)), (.55, (-4, -16, 0)), (.76, (0, 8, 0)), (.90, (3, -3, 4)), (1.02, (0, 7, 0)), (1.16, (-3, -3, -4)), (1.28, (0, 7, 0)), (1.42, (3, -2, 4)), (1.56, (0, 5, 0)), (1.74, (0, -30, 0)), (1.92, (0, 8, 0)), (2.08, (0, -20, 0)), (SPIT, (0, -14, 0)), (2.45, (0, 0, 6)), (2.65, (0, 16, 6)), (2.95, (0, 6, -5)), (3.2, (0, 0, -5))],
        jaw=[(0, (2, 0)), (.30, (20, 0))] + chew, belly=[(0, (0, 0, 0)), (GULP, (0, 0, -.02)), (1.98, (0, -.02, .20)), (2.12, (0, 0, .08)), (2.5, (0, 0, .10)), (2.60, (0, 0, .03)), (2.68, (0, 0, .12)), (2.80, (0, 0, .03)), (2.88, (0, 0, .12)), (3.00, (0, 0, .04)), (3.08, (0, 0, .11)), (3.2, (0, 0, .09))],
        hR=[(0, (-.50, 1.75, 1.10)), (.26, (-.66, 2.30, 1.20)), (SNACK, (-.17, 2.42, 1.12)), (.74, (-.20, 2.40, 1.16)), (.95, (-.80, 1.90, .95)), (1.3, (-.95, 1.50, .72)), (2.25, (-.95, 1.45, .75)), (2.48, (-.66, 1.68, .98)), (2.60, (-.60, 1.60, 0.80)), (2.70, (-.60, 1.60, 0.98)), (2.80, (-.60, 1.60, 0.80)), (2.90, (-.60, 1.60, 0.98)), (3.00, (-.60, 1.60, 0.80)), (3.2, (-.60, 1.60, .82))], pR=[(0, (-1, -.6, -.4)), (.62, (-1, -.5, .1)), (1.0, (-1, -.4, -.5)), (2.4, (-1, -.2, -.5)), (3.2, (-1, -.2, -.5))], tR=[(0, (20, 0)), (.3, (-20, 0)), (.62, (-45, 15)), (1.0, (20, 10)), (2.45, (-12, 30)), (2.6, (-12, 55)), (3.2, (-12, 55))], gR=[(0, 125), (.60, 125), (.74, 30), (1.0, 30), (1.4, 60), (2.3, 50), (2.5, 0), (3.2, 10)],
        hL=[(0, (.85, 1.35, .95)), (.62, (1.05, 1.35, .60)), (.76, (1.05, 1.42, .55)), (1.02, (1.05, 1.42, .55)), (1.6, (1.05, 1.35, .55)), (2.08, (1.15, 1.40, .10)), (SPIT, (1.20, 1.55, -.1)), (2.6, (1.08, 1.15, .35)), (3.2, (1.08, 1.15, .35))], pL=(1, -.2, -.6), tL=(0, 10), gL=[(0, 40), (.8, 70), (2.1, 60), (2.6, 20)], fL=(.46, .2, .30), aL=(16, 0, 0), fR=(-.46, .2, .02), aR=(-18, 0, 0)), t)
    p['skiS'] = float(keys([(0, 1.), (1.62, 1.), (1.72, .02), (2.14, .02), (2.23, 1.)], t)[0]) if t < 2.23 else 1.; p['grip'] = 1. if t < SNACK + .06 else 0.; q = dict(p); G, X, _ = solve(q); mth = X[3] + G[3] @ (MOUTH - HEAD[3])
    if SNACK + .06 <= t < 1.75:  # clenched in the grin, waving with every chomp, then slurped in
        k = ss(t, SNACK + .06, .86); j = float(p['jaw'][0]); s = p['skiS']; R = eul(-62, -8 + 1.1 * j, 0); p['ski'] = mth * 1. + R @ V(0, 0, .52 * s) + V(0, -.02, -.12); p['skiR'] = (-62 * k + -20 * (1 - k), -8 + 1.1 * j, -50)
    elif 1.75 <= t < SPIT - .04: p['ski'] = mth - V(0, 0, .2); p['skiS'] = 0.
    elif t >= SPIT - .04:  # out like a dart, one lazy turn, then upright in the snow
        u = min((t - SPIT + .04) / (STICK - SPIT + .04), 1); a = V(0, 2.55, 1.55); b = V(1.15, .62, 2.35); p['ski'] = a * (1 - u) + b * u + V(0, 1.9 * u * (1 - u), 0); w = 9 * math.exp(-7 * max(0, t - STICK)) * math.sin(34 * max(0, t - STICK)); p['skiR'] = (28, -8 - 250 * ss(u, .2, 1) + (w if u >= 1 else 0), 0)
    return p
HUFF0, HUFF = 2.0, 1.2
def giveup(t):
    k = ss(t, HUFF0, HUFF0 + .15); h = 2 * math.pi * (t - HUFF0) / HUFF; b = (1 - math.cos(h)) / 2 if t > HUFF0 else 0.
    shake = lambda i: (-1.0 + .02 * i, 3.40 - .45 * (i % 2), .28 + .40 * (i % 2)); fist = [(.62 + .13 * i, shake(i)) for i in range(7)]
    p = track(dict(pel=[(0, (0, 1.10, 0)), (.30, (0, .98, -.10)), (.60, (0, 1.24, -.04)), (1.45, (0, 1.24, -.04)), (1.85, (0, 1.00, -.16)), (2, (0, 1.02, -.16))], pelR=[(0, (0, 14, 0)), (.30, (0, -8, 0)), (.60, (0, -4, 0)), (1.45, (0, -2, 0)), (2, (0, 26, 0))], spR=[(0, (0, 9, 0)), (.30, (0, 2, 0)), (.6, (0, -4, 0)), (1.45, (0, 0, 0)), (2, (0, 16, 0))], chR=[(0, (0, 10, 0)), (.30, (0, 8, 0)), (.6, (-8, -6, 0)), (1.45, (-8, 0, 0)), (2, (0, 13, 0))],
        hdR=[(0, (0, -25, 0)), (.30, (0, -6, 0)), (.6, (6, -4, 0))] + [(.75 + .13 * i, (6, -10 + 8 * (i % 2), 5 - 10 * (i % 2))) for i in range(6)] + [(1.65, (0, 8, 0)), (2, (0, -24, 0))], jaw=[(0, (12, 0)), (.30, (4, 0)), (.6, (24, 0))] + [(.75 + .13 * i, (28 - 16 * (i % 2), 0)) for i in range(6)] + [(1.65, (3, 0)), (2, (13, 0))],
        hR=[(0, (-1.1, 1.3, .3)), (.30, (-1.25, 1.2, .35))] + fist + [(1.62, (-1.0, 1.9, .75)), (1.9, (-.66, 1.02, .52)), (2, (-.66, 1.00, .50))], pR=[(0, (-.8, 0, -1)), (.6, (-1, -.5, .2)), (1.4, (-1, -.5, .2)), (1.9, (-1, .3, -.1))], gR=[(0, 20), (.4, 130), (1.5, 130), (1.8, 10)], tR=[(0, (0, 0)), (.6, (50, 0)), (1.4, (50, 0)), (1.9, (70, 35))],
        hL=[(0, (1.1, 1.3, .3)), (.30, (1.30, 1.3, .25)), (.7, (1.05, 1.15, .1)), (1.5, (1.05, 1.15, .1)), (1.9, (.66, 1.02, .52)), (2, (.66, 1.00, .50))], pL=[(0, (.8, 0, -1)), (1.9, (1, .3, -.1))], gL=[(0, 20), (.5, 75), (1.5, 75), (1.8, 10)], tL=[(0, (0, 0)), (1.5, (0, 0)), (1.9, (70, 35))], fL=[(0, (.36, .2, .1)), (.12, (.42, .34, .35)), (.28, (.46, .2, .42)), (2, (.46, .2, .42))], aL=[(0, (8, 0, 0)), (.12, (10, -15, 0)), (.28, (14, 0, 0)), (2, (14, 0, 0))], fR=[(0, (-.38, .2, -.1)), (.24, (-.42, .2, -.1)), (.36, (-.46, .32, .05)), (.48, (-.48, .2, .12)), (2, (-.48, .2, .12))], aR=[(0, (-10, 0, 0)), (.24, (-12, 10, 0)), (.48, (-18, 0, 0)), (2, (-18, 0, 0))]), t)
    p['pel'] = p['pel'] + V(0, .045 * b, 0); p['chR'] = p['chR'] - V(0, 9 * b, 0); p['spR'] = p['spR'] - V(0, 5 * b, 0); p['hdR'] = p['hdR'] + V(0, 6 * b, 0); p['jaw'] = p['jaw'] + V(9 * b, 0); p['belly'] = V(0, 0, .10 * b); return p
CLIPS = dict(run=dict(f=run, n=24, dur=.3, loop=0., stride=STRIDE, duty=DUTY), lunge=dict(f=lunge, n=22, dur=.70, grab=.46), gobble=dict(f=gobble, n=97, dur=3.2, mouth=SNACK, gulp=GULP, spit=SPIT, stick=STICK), giveup=dict(f=giveup, n=97, dur=HUFF0 + HUFF, loop=HUFF0))
"""run is a cycle: n samples without the repeated last one, phase = distance / stride. The others are n samples from 0 to dur; loop = where it repeats from"""
def clip_pose(c, i): d = CLIPS[c]; return d['f'](i / d['n'] if c == 'run' else d['dur'] * i / (d['n'] - 1))

# ---------------------------------------------------------------- files
def pack(path, head, arrays):
    """u32 header length, JSON header (padded to 4), then the arrays back to back, each padded to 4 bytes"""
    off = 0; body = b''; head = dict(head, data={})
    for k, a in arrays.items(): b = a.tobytes(); head['data'][k] = [off, int(a.size), a.dtype.str[1:]]; b += b'\0' * (-len(b) % 4); body += b; off += len(b)
    j = json.dumps(head, separators=(',', ':')).encode(); j += b' ' * (-len(j) % 4); open(path, 'wb').write(struct.pack('<I', len(j)) + j + body); return os.path.getsize(path)
def write_mesh(path, m):
    lo, hi = m.v.min(0), m.v.max(0); pos = np.round((m.v - lo) / (hi - lo) * 65535).astype('<u2'); nr = np.round(m.n * 127).astype('i1'); srgb = np.where(m.c <= .0031308, m.c * 12.92, 1.055 * np.maximum(m.c, 1e-9) ** (1 / 2.4) - .055); col = np.round(np.clip(srgb, 0, 1) * 255).astype('u1')
    j = np.argsort(-m.w, 1)[:, :4]; w = np.take_along_axis(m.w, j, 1); w = np.round(w * 255).astype(int); w[:, 0] += 255 - w.sum(1); j = np.where(w > 0, j, 0)
    return pack(path, dict(verts=len(m.v), tris=len(m.t), min=lo.round(5).tolist(), size=(hi - lo).round(5).tolist()), dict(pos=pos, nor=nr, col=col, joint=j.astype('u1'), weight=w.astype('u1'), index=m.t.astype('<u2')))
def write_clips(path):
    arr = {}; info = {}
    for c, d in CLIPS.items():
        Q = np.zeros((d['n'], NB, 4)); T = np.zeros((d['n'], 10))
        for i in range(d['n']):
            G, X, s = solve(clip_pose(c, i))
            for b in range(NB): Q[i, b] = quat(G[b] if PARENT[b] < 0 else G[PARENT[b]].T @ G[b])
            T[i, :3] = X[0]; b = BI['belly']; T[i, 3:6] = G[1].T @ (X[b] - X[1]) - (HEAD[b] - HEAD[1]); T[i, 6:9] = X[BI['ski']]; T[i, 9] = s
            if i: Q[i] *= np.where((Q[i] * Q[i - 1]).sum(1, keepdims=True) < 0, -1, 1)
        arr[c + 'Q'] = np.round(Q * 32767).astype('<i2'); arr[c + 'T'] = np.round(T * 4096).astype('<i2'); info[c] = {k: v for k, v in d.items() if k != 'f'}
    return pack(path, dict(bones=[dict(name=b, parent=PARENT[i], head=HEAD[i].tolist()) for i, b in enumerate(BONES)], mouth=MOUTH.tolist(), clips=info), arr)

if __name__ == '__main__':
    args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else ['build']
    if 'build' in args:
        for sfx, low in (('', False), ('-low', True)): m = build(low); print('yeti' + sfx, 'tris', len(m.t), 'verts', len(m.v), m.groups, 'bytes', write_mesh(os.path.join(OUT, 'yeti%s.bin' % sfx), m))
        print('clips bytes', write_clips(os.path.join(OUT, 'yeti-clips.bin')))
    if 'sheet' in args: import yeti_sheet; yeti_sheet.main(args)
