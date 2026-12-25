"""Head, face, hair and headwear. The head is our own clean cel shape; eyes, brows and mouth are thin flat patches laid on it.
Numbers named `ref` are for a head 238 mm tall with the chin at 0; `face.s` scales them."""
import numpy as np
from mathutils import Vector
from base import BI, V, nrm, sm
from geom import M, Part, subdiv, decimate, voxel, bvh, nearest_normals, loft, weld
from design import pick, band, neg, cols

# front height, back height, half width, depth to the front, depth to the back, roundness
REF = np.array([(.2370, .2340, .020, .024, .030, 2.0), (.2280, .2220, .046, .054, .062, 2.0), (.2080, .2000, .067, .080, .088, 2.1), (.1800, .1700, .0790, .0960, .1030, 2.15), (.1520, .1400, .0830, .1015, .1070, 2.2),
                (.1280, .1160, .0830, .1010, .1060, 2.25), (.1060, .0980, .0815, .0990, .1000, 2.25), (.0860, .0860, .0790, .0985, .0900, 2.2), (.0660, .0780, .0745, .0985, .0790, 2.1), (.0460, .0720, .0670, .0980, .0690, 2.0),
                (.0270, .0670, .0560, .0965, .0610, 1.95), (.0110, .0630, .0440, .0925, .0550, 1.9), (.0010, .0600, .0330, .0840, .0500, 1.9), (.0010, .0600, .0240, .0640, .0440, 2.0), (.0060, .0620, .0160, .0400, .0380, 2.0)])
wrap = lambda az: np.abs((az + np.pi) % (2 * np.pi) - np.pi)          # angle away from the front, 0..pi
def outward(m, c):
    t = m.tris(); a, b, d = m.v[t[:, 0]], m.v[t[:, 1]], m.v[t[:, 2]]
    if ((np.cross(b - a, d - a)) * ((a + b + d) / 3 - c)).sum() < 0: m.f = [x[::-1] for x in m.f]
    m._a = None; return m
def grid(P, close=False):
    from geom import ring_strip
    r, c = P.shape[:2]; return M(P.reshape(-1, 3), ring_strip([list(range(i * c, i * c + c)) for i in range(r)], close))
def ball(c, r, na=10, nr=6, R=None):
    az = np.linspace(0, 2 * np.pi, na, endpoint=False); r = np.broadcast_to(np.asarray(r, float), (3,)); rows = []
    for ph in np.linspace(0, np.pi, nr + 1)[1:-1]: rows.append(np.stack([np.sin(ph) * np.cos(az), np.sin(ph) * np.sin(az), 0 * az + np.cos(ph)], 1) * r)
    m = loft(rows, cap0=True, cap1=True); k = len(rows) * na; m.v[k] = V(0, 0, r[2]); m.v[k + 1] = V(0, 0, -r[2])
    if R is not None: m.v = m.v @ np.asarray(R).T
    m.v = m.v + np.asarray(c, float); return outward(m, np.asarray(c, float))
def join(ms):
    r = ms[0]
    for m in ms[1:]: r = r + m
    return r
def hash1(i, k=0): x = np.sin(i * 12.9898 + k * 78.233 + 1.7) * 43758.5453; return x - np.floor(x)

class Head:
    def __init__(s, c, b):
        k = c['face']; J = b['J']; sc = s.sc = k.get('s', 1.10); s.k = k; s.chin = J['head'][2] - k.get('drop', .082) * sc; cy = s.cy = J['head'][1] - .004; T = REF.copy()
        low = sm(.10, .02, T[:, 0]); T[:, 2] *= 1 + (k.get('jaw', 1.) - 1) * low; T[:, 2] *= k.get('wide', 1.); T[:, 2] *= np.interp(T[:, 0], (.0, .027, .046, .0745, .106, .18), k.get('shape', (1.,) * 6)); T[:, 5] += k.get('square', 0.) * sm(.075, .03, T[:, 0]); T[:, 0] -= k.get('chinLen', 0.) * sm(.05, .0, T[:, 0]); s.T = T
        t = np.linspace(0, 2 * np.pi, 24, endpoint=False); a = t - .5 * np.sin(t); sx, cx = np.sin(a), np.cos(a); rows = []
        for zf, zb, w, yf, yb, p in T: yd = np.where(cx > 0, yf, yb); r = (np.abs(sx / w) ** p + np.abs(cx / yd) ** p) ** (-1 / p); rows.append(np.stack([sx * r, -cx * r, zb + (zf - zb) * ((1 + cx) / 2) ** 1.2], 1) * sc + V(0, cy, s.chin))
        m = subdiv(outward(loft(rows, cap0=True), V(0, cy, s.chin + .13)), 2); m.bone(head=1); s.smooth = m.copy(); x, z = m.v[:, 0] / sc, (m.v[:, 2] - s.chin) / sc; fr = m.v[:, 1] < cy - .04; nz = k.get('nose', 1.)
        d = .0105 * nz * np.clip((.104 - z) / .034, 0, 1) ** 1.15 * sm(.0585, .0675, z) * np.exp(-(x / (.0052 + .0030 * sm(.100, .070, z))) ** 2) * fr; d -= .0022 * np.exp(-((np.abs(x) - .034) / .016) ** 2 - ((z - .111) / .014) ** 2) * fr
        d += .0016 * np.exp(-(x / .013) ** 2 - ((z - .034) / .005) ** 2) * fr; m.v[:, 1] -= d * sc; s.nmask = np.clip(d / .004, 0, 1); s.m = m; s.bv = bvh(m); s.sb = None
        s.eye = V(0, cy, s.chin + .111 * sc); s.mz = s.chin + (.043 + k.get('mouthUp', 0.)) * sc; s.top = m.v[:, 2].max(); s.hw = np.abs(m.v[:, 0]).max(); s.y0, s.y1 = m.v[m.v[:, 2] > s.eye[2] + .02][:, 1].min(), m.v[:, 1].max(); s.brow = s.y0; s.C = V(0, (s.y0 + s.y1) / 2, s.eye[2] + .012)
        w = c['wear']; s.a, s.b, s.h = s.hw + w[0], (s.y1 - s.y0) / 2 + w[1], s.top - s.C[2] + w[2]; s.p = 2.3; s.hz = c.get('wearLow', .19)
        print('head: top %.3f eye %.3f mouth %.3f chin %.3f half-width %.3f y %.3f..%.3f' % (s.top, s.eye[2], s.mz, s.chin, s.hw, s.y0, s.y1))
    def light(s, N, v):
        """face normals turned towards the front, so the shadow stays at the edge of the face instead of cutting down the cheek"""
        f = sm(.0, -.05, v[:, 1] - s.cy); return nrm(N * np.stack([1 - .55 * f, 0 * f + 1, 1 - .25 * f], 1) + np.outer(.30 * f * sm(-.75, -.2, N[:, 2]), V(0, 0, 1)))
    def surf(s, az, ph, off=0.):
        """outside of the headwear from azimuth (0 = front, + = left) and angle from the top"""
        az, ph = np.broadcast_arrays(np.asarray(az, float), np.asarray(ph, float)); d = np.stack([np.sin(ph) * np.sin(az), -np.sin(ph) * np.cos(az), np.cos(ph)], -1); h = np.where(d[..., 2] > 0, s.h, s.hz); r = (np.abs(d[..., 0] / s.a) ** s.p + np.abs(d[..., 1] / s.b) ** s.p + np.abs(d[..., 2] / h) ** s.p) ** (-1 / s.p); return s.C + d * (r + off)[..., None]
    def ph_at(s, az, z):
        az = np.asarray(az, float); a, b = np.zeros_like(az) + .02, np.zeros_like(az) + 2.7
        for _ in range(40): m = (a + b) / 2; q = s.surf(az, m)[..., 2] > z; a = np.where(q, m, a); b = np.where(q, b, m)
        return (a + b) / 2
    def cast(s, az, z):
        """distance from the head's upright axis to the skin"""
        az, z = np.broadcast_arrays(np.asarray(az, float), np.asarray(z, float)); o = np.zeros(az.shape)
        for i in np.ndindex(o.shape): d = V(np.sin(az[i]), -np.cos(az[i]), 0); h = s.bv.ray_cast(Vector(V(0, s.C[1], z[i]) + d * .3), Vector(-d)); o[i] = .3 - h[3] if h[0] is not None else 0
        return o
    def front(s, x, z, off):
        """points on the face seen from straight ahead"""
        P = np.zeros((len(x), 3))
        for i, (a, b) in enumerate(zip(x, z)):
            h = s.bv.ray_cast(Vector((a, s.cy - .4, b)), Vector((0, 1, 0))); P[i] = np.array(h[0]) + np.array(h[1]) * off * V(.6, 1, .6) if h[0] is not None else V(a, s.cy - .03, b)
        return P

def skin(c, H, J, D, hi, lo):
    """face and neck; shaded with the plain head shape, so only the nose and jaw make shadows"""
    m = H.m; N0, N1 = H.light(nearest_normals(H.smooth, H.smooth.v, 2), m.v), m.normals(); N = nrm(N0 * (1 - .75 * H.nmask[:, None]) + N1 * .75 * H.nmask[:, None]); cut = H.eye[2] + c['face'].get('cut', .075); keep = [m.v[list(f), 2].min() < cut for f in m.f]; L = M(m.v, m.f, m.w); L.t[:, :3] = N * .5 + .5; L = L.sub(keep)
    for lst, n in ((hi, 1100), (lo, 190)):
        q = decimate(L, n, keep=.15 + .85 * np.exp(-(L.v[:, 0] / .02) ** 2 - ((L.v[:, 2] - H.eye[2] + .04) / .035) ** 2) * (L.v[:, 1] < H.cy)); qn = nrm(nearest_normals(M(m.v, m.f), q.v) * .001 + nearN(m.v, N, q.v)); lst.append(Part('skin', q, normals=qn, colour='skin'))
    # neck, with an optional neck warmer round it
    k = c['neck_']; nz = J['neck'][2]; top = H.chin + .045; zs = np.linspace(nz + .026, top, 9); az = np.linspace(0, 2 * np.pi, 20, endpoint=False); rows, ws = [], []; yb, yt = J['neck'][1] - .031, H.cy + .008
    for z in zs:
        u = (z - zs[0]) / (top - zs[0]); r = k['r'] * (1 + .04 * (1 - u) ** 2); g = k.get('warm') is not None and z < H.chin + k['warm']; r += .008 * (z < H.chin + k.get('warm', -9)) ; rows.append(np.stack([np.sin(az) * r, -np.cos(az) * r * 1.05 + yb + (yt - yb) * u, 0 * az + z], 1)); w = np.zeros(len(BI)); q = sm(.35, .95, u); w[BI['head']] = q; w[BI['chest']] = .55 * (1 - sm(0, .4, u)); w[BI['neck']] = 1 - w.sum(); ws.append(w)
    m = outward(loft(rows, w=ws), V(0, yb, (nz + top) / 2)); f = None if 'warm' not in k else (lambda mm, n: cols([mm.v[:, 2] - H.chin - k['warm'], mm.v[:, 2] - H.chin - k['warm'] + .006]))
    for lst, q in ((hi, subdiv(m, 1)), (lo, m)): lst.append(Part('skin', q, normals=nearest_normals(m, q.v), fields=f, colour='skin' if f is None else (lambda S, p, n: pick((S[:, 0] > 0, 'skin'), (S[:, 1] > 0, 'warm2'), (S[:, 0] < 9, 'warm')))))
def nearN(v, N, p):
    from mathutils.kdtree import KDTree
    kd = KDTree(len(v)); [kd.insert(Vector(x), i) for i, x in enumerate(v)]; kd.balance(); out = np.zeros((len(p), 3))
    for i, x in enumerate(p):
        for _, j, d in kd.find_n(Vector(x), 3): out[i] += N[j] / (d + 1e-4)
    return nrm(out)

# ------------------------------------------------------------------ face patches
class Ink:
    """flat patches on the face, in ref millimetres-as-metres; x is measured from the middle"""
    def __init__(s, H, hi, lo): s.H, s.hi, s.lo = H, hi, lo
    def patch(s, x, lo, hi, slot, layer, nz=3, both=True, low=True):
        """area between two curves"""
        H = s.H
        for lst, st in ((s.hi, 1), (s.lo, 2)):
            if lst is s.lo and not low: continue
            i = np.unique(np.r_[np.arange(0, len(x), st), len(x) - 1]); X, A, B = np.asarray(x)[i], np.asarray(lo)[i], np.maximum(np.asarray(hi), lo)[i]; n = max(1, nz // st); u = np.linspace(0, 1, n + 1)[:, None]; Z = A * (1 - u) + B * u; XX = np.broadcast_to(X, Z.shape)
            P = H.front(XX.ravel() * H.sc, H.chin + Z.ravel() * H.sc, .0002 + .00035 * layer); N = H.light(nearest_normals(H.smooth, P), P); m = grid(P.reshape(n + 1, len(X), 3)); m.bone(head=1); t = m.tris(); fn = np.cross(m.v[t[:, 1]] - m.v[t[:, 0]], m.v[t[:, 2]] - m.v[t[:, 0]]).sum(0)
            if fn[1] > 0: m.f = [q[::-1] for q in m.f]
            lst.append(Part('face', m, normals=N, colour=slot))
            if both: lst.append(Part('face', m.mirror(), normals=N * V(-1, 1, 1), colour=slot))
    def disc(s, cx, cz, rx, rz, slot, layer, lo=None, hi=None, both=True, n=15, low=True, tilt=0.):
        t = np.linspace(-1, 1, n); t = np.sin(t * np.pi / 2); x = cx + rx * t; h = rz * np.sqrt(np.maximum(1 - t * t, 0)); a, b = cz + tilt * t * rx - h, cz + tilt * t * rx + h
        if hi is not None: b = np.minimum(b, hi(x)); a = np.minimum(a, b)
        if lo is not None: a = np.maximum(a, lo(x)); b = np.maximum(a, b)
        s.patch(x, a, b, slot, layer, 4, both, low)

def features(c, H, D, hi, lo):
    k = c['face']; I = Ink(H, hi, lo); e = k['eye']; g = k.get('eyes', 1.18); cx, hw, up, dn, tilt, wing, lid = e['x'] + .0008, e['w'] * g, e['up'] * g, e['dn'] * g, e.get('tilt', .0), e.get('wing', .0), e.get('lid', 9.) * g; ez = .111 + e.get('dz', 0.)
    U = lambda x: (x - cx) / hw
    def top(x): u = np.clip(U(x), -1, 1); return ez + np.minimum(up * (1 - np.abs(u + .06 * (1 - u * u)) ** 2.4) ** .62, lid + .0008 * u) + tilt * u
    def bot(x): u = np.clip(U(x), -1, 1); return np.minimum(ez - dn * (1 - np.abs(u) ** 2.6) ** .7 + tilt * u, top(x))
    x = cx + hw * np.sin(np.linspace(-1, 1, 21) * np.pi / 2); I.patch(x, bot(x), top(x), 'white', 0, 5)
    ix, iz, rx, rz = cx - .0012, ez + e.get('look', .0006), e.get('rx', .0088) * g, e.get('rz', .0112) * g
    I.disc(ix, iz, rx, rz, 'irisD', 1, bot, top, n=19); I.disc(ix, iz - .0010, rx * .80, rz * .80, 'iris', 2, lambda q: np.maximum(bot(q), iz - rz * .88), lambda q: np.minimum(top(q), iz + rz * .22), n=17); I.disc(ix, iz, rx * .46, rz * .50, 'lash', 3, bot, top, n=11)
    for sg in (1, -1): I.disc(sg * ix - .0030, iz + rz * .42, .0033, .0038, 'shine', 4, None, (lambda q, sg=sg: top(sg * q) - .0004), both=False, n=9); I.disc(sg * ix + .0034, iz - rz * .48, .0017, .0018, 'shine', 4, None, None, both=False, n=7, low=False)
    # upper lashes, lid fold, lower lashes
    u = np.linspace(-1.03, 1.06 + .55 * wing / .004 * .3, 25); x = cx + hw * u; th = e.get('lash', .0026) * 1.12 * (.35 + .65 * sm(-1, .7, u)) * sm(-1.05, -.8, u) * (1 - sm(1.0, u[-1], u) * .95); z = top(x) + wing * np.clip((u - .75) / .5, 0, 1.4) ** 1.3; I.patch(x, z - .0007 - th * .15, z + th, 'lash', 5, 2)
    u = np.linspace(-.75, .95, 13); x = cx + hw * u; z = top(x) + e.get('fold', .0050) - .0010 * u; t = .0007 * np.sin(np.linspace(0, np.pi, 13)) ** .6; I.patch(x, z - t, z + t, 'skin2', 1, 1, low=False)
    u = np.linspace(-.15, .92, 11); x = cx + hw * u; z = bot(x); t = e.get('under', .0006) * np.sin(np.linspace(.2, np.pi - .1, 11)); I.patch(x, z - 2 * t, z + .0002, 'lash', 5, 1, low=False)
    b = k['brow']; u = np.linspace(-1, 1, 17); x = b.get('x', cx + .0005) + b['w'] * u; t = b['t'] * 1.15 * (.95 - .55 * sm(.1, 1, u)) * np.sqrt(np.clip(1 - np.abs(u) ** 6, 0, 1))
    for sg in (1, -1): z = ez + b['z'] + b.get('slope', 0.) * u - b['arch'] * u ** 2 + (b.get('cock', 0.) if sg < 0 else 0); I.patch(sg * x, z - t, z + t, 'brow', 2, 2, both=False)
    # nose shadow and mouth
    x = np.linspace(-.0058, .0058, 9); z = .0615 + 30 * x * x; I.patch(x, z - .0011 * np.cos(x / .0058 * 1.5), z + .0004, 'skin2', 1, 1, both=False)
    q = k['mouth']; mz = (H.mz - H.chin) / H.sc; w = q['w']; x = np.linspace(-1, 1, 21) * w; sml, sk = q.get('smile', .3), q.get('skew', 0.); mid = lambda x: mz + sml * w * ((x / w) ** 2 - .35) + sk * x
    if q.get('open'):
        o = q['open']; f = np.sqrt(np.clip(1 - np.abs(x / w) ** 2.2, 0, 1)); hiL = mid(x) ; loL = hiL - o * f; I.patch(x, loL - .0011, hiL + .0010, 'lip', 1, 3, both=False); I.patch(x * .95, loL, hiL, 'mouth', 2, 3, both=False); I.patch(x * .93, np.maximum(hiL - o * .42 * f ** .5, loL), hiL - .0002, 'white', 3, 2, both=False)
        y = np.linspace(-.5, .5, 9) * w; ff = np.interp(y, x, loL); I.patch(y, ff + .0004, ff + o * .28 * np.cos(y / w * np.pi), 'tongue', 3, 1, both=False, low=False)
    else:
        t = q.get('t', .0012) * (1 - .75 * np.abs(x / w) ** 2); I.patch(x, mid(x) - t, mid(x) + t * .8, 'lip', 1, 1, both=False)
        y = np.linspace(-1, 1, 9) * w * .30; I.patch(y, 0 * y + mz - .0092 - .0006 * np.cos(y / w * 5), 0 * y + mz - .0084, 'skin2', 1, 1, both=False, low=False)
    if k.get('blush'): I.disc(.0480, ez - .0265, .0105, .0046, 'blush', 0, n=13, low=False)
    for i, (fx, fz) in enumerate(k.get('freckles', ())): I.disc(fx, fz, .0011, .0010, 'skin2', 1, n=5, low=False)

# ------------------------------------------------------------------ hair
def put(hi, lo, mat, m, nl, colour, fields=None, nt=None, N=None):
    """full mesh for desktop, thinned mesh for phones, both shaded with the full one"""
    if not m.w.any(): m.bone(head=1)
    n = nearest_normals(m, m.v) if N is None else N
    for lst, k in ((hi, nt), (lo, nl)):
        q = decimate(m, k) if k and k < len(m.tris()) else m; lst.append(Part(mat, q, normals=nearest_normals(m, q.v) if q is not m else n, fields=fields, colour=colour))
def curtain(H, a0, a1, top, bottom, lobes, tip, off=.006, flare=.0, keep=.99, thick=.009, bulge=.006, nv=7, per=6, taper=0., rmin=None):
    """hanging hair or beard: `lobes` pointed locks side by side from azimuth a0 to a1 (degrees)"""
    na = lobes * per + 1; f = np.linspace(0, 1, na); az = np.radians(a0 + (a1 - a0) * f); q = (lobes * f) % 1; q[-1] = 0; t = np.abs(q * 2 - 1); lob = np.sqrt(np.maximum(1 - t ** 2, 0)); ix = np.minimum((lobes * f).astype(int), lobes - 1); zt = top(az); zb = bottom(az) + tip * t ** 1.5 + tip * .7 * (hash1(ix) - .5) * lob; R0, Z = [], []; pr = None
    for v in np.linspace(0, 1, nv):
        z = zt + (zb - zt) * v; r = H.cast(az, np.maximum(z, H.chin + .004)); r = np.maximum(r, .05 if rmin is None else rmin); r = r if pr is None else np.maximum(r, pr * keep); pr = r; R0.append(r); Z.append(z)
    R0, Z = np.array(R0), np.array(Z)
    for _ in range(3): R0[:, 1:-1] = .5 * R0[:, 1:-1] + .25 * (R0[:, 2:] + R0[:, :-2])
    vv = np.linspace(0, 1, nv)[:, None]; d = np.stack([np.sin(az), -np.cos(az), 0 * az], 1); O = R0 + off + bulge * lob * (.35 + .65 * vv) + flare * vv ** 2 - taper * vv ** 4; I = O - thick * (1 - .9 * vv ** 3) * (.35 + .65 * lob)
    P = lambda R, Z: V(0, H.C[1], 0) + d * R[:, None] + np.outer(Z, V(0, 0, 1)); rows = [P(O[i], Z[i]) for i in range(nv)] + [P(I[i], Z[i] + .001) for i in range(nv - 1, -1, -1)]; m = grid(np.array(rows)); t_ = m.tris(); a, b, e = (m.v[t_[:, i]] for i in range(3)); n = np.cross(b - a, e - a); half = (nv - 1) * (na - 1) * 2; cen = (a + b + e) / 3 - V(0, H.C[1], 0); cen[:, 2] = 0
    if (n[:half] * cen[:half]).sum() < 0: m.f = [x[::-1] for x in m.f]
    m._a = None; m.bone(head=1); return m
def lock(P, w, th, out, nr=8, base=.55, nc=6):
    """one tapered lock along a Bezier curve; `out` = direction its flat side faces"""
    P = np.asarray(P, float); u = np.linspace(0, 1, nr)[:, None]; n = len(P) - 1; from_ = [1] * (n + 1)
    from math import comb
    C = sum(comb(n, i) * u ** i * (1 - u) ** (n - i) * P[i] for i in range(n + 1)); T = nrm(np.gradient(C, axis=0)); a = np.linspace(0, 2 * np.pi, nc, endpoint=False); rows = []
    for i in range(nr):
        x = u[i, 0]; f = (base + (1 - base) * np.sin(min(x / .45, 1) * np.pi / 2)) * (1 - max(0, (x - .45) / .55) ** 1.8) + .02; o = nrm(out - T[i] * (T[i] @ out)); s = np.cross(T[i], o); rows.append(C[i] + np.outer(np.cos(a) * w * f, s) + np.outer(np.sin(a) * th * f, o))
    m = loft(rows, cap0=True, cap1=True); q = np.repeat(C, nc, 0); nn = m.normals()[:nr * nc]
    if ((m.v[:nr * nc] - q) * nn).sum() < 0: m.f = [x[::-1] for x in m.f]
    m._a = None; m.bone(head=1); return m
def at(H, az, z, off=.0): az = np.radians(az); r = float(H.cast(az, z)) + off; return V(np.sin(az) * r, H.C[1] - np.cos(az) * r, z)

def hair(c, H, J, D, JH, hi, lo):
    k = c['hair']; e = H.eye[2]; ch = H.chin; st = k['style']; ramp = lambda *p: (lambda az: np.interp(np.degrees(wrap(az)), [q[0] for q in p], [q[1] for q in p]))
    def flicks():            # loose locks flicking out below the headwear
        rs = []
        for a, z0, dz, dr, w in k['locks']: A = np.radians(a); o = V(np.sin(A), -np.cos(A), 0); p = at(H, a, e + z0, .004); rs.append(lock([p, p + o * dr * .55 + V(0, 0, dz * .5), p + o * dr * .6 + V(0, 0, dz * .9), p + o * dr * 1.5 + V(0, 0, dz)], w, .0062, o, 8))
        return join(rs)
    if st == 'short':        # cropped back and sideburns below a helmet or hat
        m = curtain(H, 74, 286, ramp((70, e + .020), (180, e + .000)), ramp((74, e - .034), (96, e - .020), (118, e - .070), (180, e - .088)), k.get('lobes', 13), k.get('tip', .016), off=.003, bulge=.005, nv=5, per=4, flare=.004); put(hi, lo, 'hair', m, 150, 'hair')
        if k.get('locks'): put(hi, lo, 'hair', flicks(), 300, 'hair')
        if k.get('fringe'):
            ms = [lock([at(H, a, e + .058, .004), at(H, a + b * .5, e + .040, .010), at(H, a + b, e + z, .004)], .0095, .004, V(np.sin(np.radians(a)), -np.cos(np.radians(a)), .2), 6) for a, b, z, _ in k['fringe']]; put(hi, lo, 'hair', join(ms), 60, 'hair')
    if st == 'bob':          # chin-length bob swinging out under the helmet
        m = curtain(H, 58, 302, ramp((58, e + .030), (180, e + .000)), ramp((58, ch - .002), (80, ch - .024), (120, ch - .020), (180, ch - .006)), 10, .036, off=.009, bulge=.010, nv=8, per=6, flare=.026, keep=1.0, thick=.012, taper=.012, rmin=.078); f = lambda mm, n: cols([mm.v[:, 2] - (ch + .012)]); put(hi, lo, 'hair', m, 330, lambda S, p, n: pick((S[:, 0] < 0, 'hair2'), (S[:, 0] < 9, 'hair')), f)
        ms = [lock([at(H, a, e + .060, .003), at(H, a + b * .4, e + .046, .011), at(H, a + b, e + z, .005)], w, .004, V(np.sin(np.radians(a)), -np.cos(np.radians(a)), .2), 7) for a, b, z, w in k['fringe']]; put(hi, lo, 'hair', join(ms), 90, 'hair')
    if st == 'curls':
        ms, cc = [], V(0, H.C[1] + .030, e + .024); R = k['R']; n = k.get('n', 110); gold = np.pi * (3 - 5 ** .5)
        for i in range(n):
            zz = 1 - 2 * (i + .5) / n; rr = np.sqrt(1 - zz * zz); th = i * gold; d = V(np.cos(th) * rr, np.sin(th) * rr, zz); r = k['r'][0] + (k['r'][1] - k['r'][0]) * hash1(i); q = cc + d * (np.array(R) - r * .8) * (.97 + .08 * hash1(i, 3)); az = np.degrees(np.arctan2(abs(q[0]), -(q[1] - H.C[1])))
            if az < 66 + 10 * (q[2] < e - .02) and q[2] < e + .134: continue
            if q[2] < ch - .012: continue
            ms.append(ball(q, r, 12, 8))
        ms.append(ball(V(0, H.C[1] + .038, e + .040), (H.hw + .030, .105, .115), 20, 12)); m = voxel(join(ms), .0062, 1); m.bone(head=1); c0 = V(0, H.C[1], 0)
        for a, b, z, w in k['fringe']: ms = lock([at(H, a, e + .135, .012), at(H, a + b * .4, e + .11, .03), at(H, a + b, e + z, .012)], w, .011, V(np.sin(np.radians(a)), -np.cos(np.radians(a)), .2), 7, nc=8); put(hi, lo, 'hair', ms, 20, 'hair')
        put(hi, lo, 'hair', m, 900, 'hair', None, 4200)
        # corkscrew ringlets falling round the edge
        rs = []
        for i, a in enumerate(k['ringlets']):
            A = np.radians(a); r0 = .118 + .012 * hash1(i, 5); p0 = V(np.sin(A) * r0, H.C[1] + .022 - np.cos(A) * r0, e - .035); L = .085 + .035 * hash1(i, 7); nt = 20; rows = []; az = np.linspace(0, 2 * np.pi, 6, endpoint=False)
            for j in range(nt): u = j / (nt - 1); th = u * 2 * np.pi * 3.0 + i; o = V(np.cos(th), np.sin(th), 0) * .0085 * (1 - .5 * u); cen = p0 - V(0, 0, L * u) + o + V(np.sin(A), -np.cos(A), 0) * .012 * u; rad = .0105 * (1 - .6 * u ** 2); rows.append(cen + np.stack([np.cos(az) * rad, np.sin(az) * rad, np.sin(az + th) * rad * .5], 1))
            m = outward(loft(rows, cap0=True, cap1=True), p0 - V(0, 0, L / 2)); m.bone(head=1); rs.append(m)
        if rs: put(hi, lo, 'hair', join(rs), 260, 'hair')
    if st == 'braid':
        m = curtain(H, 80, 280, ramp((70, e + .020), (180, e + .0)), ramp((80, e - .030), (100, e - .028), (130, e - .068), (180, e - .080)), 9, .006, off=.004, bulge=.004, nv=5, per=5); put(hi, lo, 'hair', m, 110, 'hair')
        ms = [lock([at(H, s * 70, e + .022, .004), at(H, s * 74, e - .02, .014), at(H, s * 66, e - .064, .012), at(H, s * 72, ch - .002, .016)], .0085, .005, V(s, -.3, 0), 9) for s in (1, -1)]; put(hi, lo, 'hair', join(ms), 70, 'hair')
        bv = bvh(JH); z0, z1 = e - .066, J['spine'][2] + k.get('end', -.02); n = k.get('n', 13); zs = np.linspace(z0, z1, 60); y = np.array([(lambda h: h[0][1] if h[0] is not None else -9)(bv.ray_cast(Vector((0, .6, z)), Vector((0, -1, 0)))) for z in zs]); y0 = H.y1 - .020
        r = lambda u: .0255 * (1 - .45 * u) * k.get('fat', 1.); y = np.maximum(y, -9); y[0] = y0; yy = np.maximum(y + np.array([r(u) * .80 + .004 for u in np.linspace(0, 1, 60)]), y0 - .08 * np.linspace(0, 1, 60))
        for _ in range(8): yy[1:-1] = np.maximum(yy[1:-1], .5 * (yy[2:] + yy[:-2]))
        for _ in range(4): yy[1:-1] = .5 * yy[1:-1] + .25 * (yy[2:] + yy[:-2])
        path = lambda u: V(0, np.interp(u, np.linspace(0, 1, 60), yy), z0 + (z1 - z0) * u); segs = []; from base import rot
        for i in range(2 * n):
            u = (i + .5) / (2 * n) * .93; s = 1 if i % 2 else -1; p = path(u); tg = nrm(path(min(1, u + .02)) - path(max(0, u - .02))); q = r(u); Rm = rot(V(0, 1, 0), s * np.radians(38)); sl = rot(V(1, 0, 0), np.arctan2(tg[1], -tg[2])); segs.append(ball(p + sl @ V(s * q * .50, 0, 0), (q * .66, q * .78, q * 1.25), 10, 6, sl @ Rm))
        end = path(.93); tail = [lock([end, end + V(x * .4, .006, -.03), end + V(x, .000, -.085 - .02 * abs(x) * 30)], .011, .009, V(0, 1, 0), 7) for x in (-.014, 0, .014)]; m = join(segs + tail); tie = ball(end + V(0, .001, .004), (.0165, .0165, .012), 12, 6)
        from mathutils.kdtree import KDTree
        kd = KDTree(len(JH.v)); [kd.insert(Vector(x), i) for i, x in enumerate(JH.v)]; kd.balance()
        for q in (m, tie):
            W = np.zeros((len(q.v), len(BI)))
            for i, x in enumerate(q.v): p = path(np.clip((z0 - x[2]) / (z0 - z1), 0, 1)); nn = kd.find_n(Vector((0, p[1], p[2])), 12); W[i] = np.mean([JH.w[j] for _, j, _ in nn], 0)
            t = sm(J['neck'][2] - .035, J['neck'][2] + .045, q.v[:, 2]); h = sm(J['neck'][2] + .05, z0 - .012, q.v[:, 2]); W *= (1 - t)[:, None]; W[:, BI['neck']] += t * (1 - h); W[:, BI['head']] += t * h; q.w = W
        put(hi, lo, 'hair', m, 360, 'hair', None, 2300); put(hi, lo, 'hair', tie, 40, 'tie')
    if st == 'shaggy':       # short, flicked-out locks escaping a beanie
        m = curtain(H, 78, 282, ramp((70, e + .020), (180, e + .0)), ramp((78, e - .040), (110, e - .050), (180, e - .078)), 11, .014, off=.004, bulge=.006, nv=5, per=4, flare=.006); put(hi, lo, 'hair', m, 120, 'hair'); put(hi, lo, 'hair', flicks(), 330, 'hair')
        ms = [lock([at(H, a, e + .062, .004), at(H, a + b * .35, e + .048, .014), at(H, a + b, e + z, .006)], w, .0048, V(np.sin(np.radians(a)), -np.cos(np.radians(a)), .2), 7) for a, b, z, w in k['fringe']]; put(hi, lo, 'hair', join(ms), 90, 'hair')
    if k.get('beard'):
        B = k['beard']; mz = H.mz
        m = curtain(H, -80, 80, ramp((0, mz - .0145), (11, mz - .0125), (20, mz + .004), (34, mz + .012), (56, e - .034), (80, e + .010)), ramp((0, ch - B), (30, ch - B * .78), (55, ch - .012), (80, e - .050)), 9, .016, off=.004, bulge=.008, nv=9, per=6, keep=.985, flare=.040, thick=.016, taper=.010, rmin=.082); put(hi, lo, 'hair', m, 330, 'beard')
        ms = [lock([V(s * .001, 0, 0) + at(H, s * 1, mz + .0150, .003), at(H, s * 9, mz + .0165, .013), at(H, s * 19, mz + .004, .012), at(H, s * 27, mz - .010, .010)], .0082, .0065, V(s * .3, -1, .2), 9, base=.7) for s in (1, -1)]; put(hi, lo, 'hair', join(ms), 80, 'beard2')

# ------------------------------------------------------------------ headwear
def helmet(c, H, D, hi, lo):
    k = c['helmet']; e = H.eye[2]; T = np.radians([0, 38, 55, 66, 77, 95, 120, 150, 180]); Z = np.array(k['edge']); edge = lambda az: e + np.interp(wrap(az), T, Z)
    def make(na, nr):
        az = np.linspace(0, 2 * np.pi, na, endpoint=False); ez = edge(az)
        for _ in range(3): ez = .5 * ez + .25 * (np.roll(ez, 1) + np.roll(ez, -1))
        pe = H.ph_at(az, ez); rows = []; fr = 1 - sm(.45, 1.35, wrap(az)); bk = np.exp(-((np.pi - wrap(az)) / .62) ** 2)
        for u in np.linspace(.09, 1, nr): rows.append(H.surf(az, pe * u, k['brim'] * fr * sm(.58, 1.0, u) + .003 * sm(.86, .94, u) + k.get('tail', 0.) * bk * sm(.25, .72, u) * (1 - .35 * sm(.8, 1, u))))
        d = nrm((rows[-1] - H.C) * V(1, 1, 0)); L = rows[-1]; up = V(0, 0, 1); rows += [L - up * .004 - d * .002, L - up * .005 - d * .009, L - d * .013 + up * .001, L - d * .022 + up * .006]
        m = loft(rows, cap0=True); m.t[:nr * na, 0] = np.repeat(np.linspace(.09, 1, nr), na); m.t[nr * na:-1, 0] = 1; outward(m, H.C); m.bone(head=1); return m
    a = make(72, 26)
    for lst, m in ((hi, make(56, 15)), (lo, make(20, 6))): lst.append(Part('helmet', m, normals=nearest_normals(a, m.v), fields=lambda mm, n: D.hfields(mm, H, n), colour=D.hcol))

def fin(c, H, D, hi, lo):
    """thin racing fin along the middle of the helmet, from the crown to the back"""
    k = c['helmet']; e = H.eye[2]; pe = float(H.ph_at(np.pi, e + k['edge'][8])); up = V(0, 0, 1); p1 = float(H.ph_at(np.pi, e + .052))
    def make(n):
        rows = []
        for u in np.linspace(0, 1, n):
            ph = -.30 + (p1 + .30) * u; q = ph / pe; off = k.get('tail', 0.) * sm(.25, .72, q) * (1 - .35 * sm(.8, 1, q)); az = np.pi if ph > 0 else 0.; h = k['fin'] * sm(0, .72, u) * (1 - .92 * sm(.76, 1, u)); a, b = H.surf(az, abs(ph), off - .008), H.surf(az, abs(ph), off + h + .0005); w = .0105
            rows.append([a + V(w, 0, 0), a + (b - a) * .6 + V(w * .7, 0, 0), b + V(w * .22, 0, 0), b - V(w * .22, 0, 0), a + (b - a) * .6 - V(w * .7, 0, 0), a - V(w, 0, 0)])
        m = loft(np.array(rows), cap0=True, cap1=True); outward(m, H.C + up * .05); m.bone(head=1); return m
    a = make(16)
    for lst, m in ((hi, a), (lo, make(6))): lst.append(Part('helmet', m, normals=nearest_normals(a, m.v), colour='hat3'))

def beanie(c, H, D, hi, lo):
    """knitted hat with a ribbed, turned-up cuff"""
    k = c['beanie']; e = H.eye[2]; T = np.radians([0, 45, 80, 120, 180]); edge = lambda az: e + np.interp(wrap(az), T, k['edge']); up = V(0, 0, 1)
    def make(na, nr, rib):
        az = np.linspace(0, 2 * np.pi, na, endpoint=False); ez = edge(az)
        for _ in range(4): ez = .5 * ez + .25 * (np.roll(ez, 1) + np.roll(ez, -1))
        p0, p1 = H.ph_at(az, ez), H.ph_at(az, ez + k['cuff']); rb = rib * np.cos(k['ribs'] * az); rows, tg = [], []
        for u, off, r_, t in ((0, -.016, 0, 1), (0, -.004, 1, 1), (.10, .002, 1, 1), (.5, .0035, 1, 1), (.90, .002, 1, 1), (1., -.003, 1, 1), (1.02, -.009, 0, .999)): rows.append(H.surf(az, p0 + (p1 - p0) * u, off + rb * r_)); tg.append(t)
        for u in np.linspace(.06, .95, nr): sh = V(0, k['slouch'][0], k['slouch'][1]) * u ** 1.6; rows.append(H.surf(az, p1 * (1 - u), -.008 + k['puff'] * np.sin(np.pi * min(1, u * 1.15)) ** .8 + rb * .45 * (1 - u)) + sh); tg.append((1 - u) * .9)
        m = loft(rows, cap1=True); m.t[:-1, 0] = np.repeat(tg, na); outward(m, H.C + up * .05); m.bone(head=1); m.v[-1] = np.mean(rows[-1], 0) + up * .002; D.hatTop = np.mean(rows[-1], 0); return m
    n = k['ribs'] * 4
    for lst, m in ((hi, make(n, 11, .0016)), (lo, make(20, 4, 0.))): lst.append(Part('hat', m, fields=lambda mm, n: D.hatf(mm, H, n), colour=D.hatc))
    if k.get('pom'):
        r = k['pom']; ct = D.hatTop + V(0, 0, r * .78); g_ = np.pi * (3 - 5 ** .5); ms = [ball(ct, r * .84, 16, 10)]
        for i in range(64):  # soft woollen tufts, shaded as one round ball
            z = 1 - 2 * (i + .5) / 64; w = np.sqrt(1 - z * z); d = V(np.cos(i * g_) * w, np.sin(i * g_) * w, z); t = nrm(np.cross(d, V(.3, .2, 1))) * r * .10 * (hash1(i, 4) - .3); ms.append(lock([ct + d * r * .60, ct + d * r * .92, ct + d * r * (1.10 + .16 * hash1(i)) + t], r * .25, r * .25, nrm(np.cross(d, V(.31, .22, .93))), 5, base=1.))
        q = voxel(join(ms), .0046); q.bone(head=1)
        for lst, n in ((hi, 900), (lo, 130)): x = decimate(q, n); lst.append(Part('hat', x, normals=nrm(nrm(x.v - ct) + .45 * nearest_normals(q, x.v)), colour='pom'))

def headband(c, H, D, hi, lo):
    k = c['headband']; e = H.eye[2]; edge = lambda az, q: e + np.interp(wrap(az), np.radians([0, 60, 110, 180]), k[q])
    for lst, na in ((hi, 48), (lo, 16)):
        az = np.linspace(0, 2 * np.pi, na, endpoint=False); a, b = H.ph_at(az, edge(az, 'lo')), H.ph_at(az, edge(az, 'hi')); rows = [H.surf(az, a + (b - a) * u, o) for u, o in ((0, -.012), (0, -.002), (.12, .0015), (.5, .003), (.88, .0015), (1, -.002), (1, -.012))]; m = outward(loft(rows), H.C); m.bone(head=1); m.t[:, 0] = np.repeat([0, 0, .12, .5, .88, 1, 1], na); lst.append(Part('hat', m, fields=lambda mm, n: cols(band(mm.t[:, 0] * .044 - .022, .0085) + band(mm.t[:, 0] * .044 - .022, .0035)), colour=lambda S, p, n: pick((neg(S, 2, 3), 'band3'), (neg(S, 0, 1), 'band2'), (S[:, 0] < 9, 'band'))))

# ------------------------------------------------------------------ goggles: one copy over the eyes, one pushed up onto the headwear
def goggles(c, H, D, hi, lo):
    k = c['goggles']; e = H.eye[2] + k.get('dz', .002); yF = H.brow - k['front']; A = np.radians(k['span']); hw = (H.hw + k['wide']) / np.sin(A) * .995; n = 3.4; zu = H.eye[2] + k['rest']; Rm = .5 * (H.b + H.h)
    def flat(u, v): nose = np.exp(-(u / .20) ** 2); zt = k['up'] - .004 * np.abs(u) ** 3; zb = -k['down'] + k['notch'] * nose; return np.where(v > 0, v * zt, -v * zb)
    def down(u, v, d):
        a = u * A; z = flat(u, v); bend = k['depth']; nx, ny = np.sin(a) * bend / hw, -np.cos(a); l = np.hypot(nx, ny); return np.stack([hw * np.sin(a) + nx / l * d, yF + bend * (1 - np.cos(a)) + ny / l * d + .06 * z, e + z], -1)
    def mid(az): return H.ph_at(az, zu - .012 * (1 - np.cos(az)))
    def up(u, v, d): a = u * A * k.get('upWide', .88); pc = mid(a); ph = pc - flat(u, v) * .88 / Rm; return H.surf(a * (np.sin(pc) / np.sin(ph)) ** .75, ph, d * .9 + k['lift'])
    def ring(pt, s, d, na):
        t = np.linspace(0, 2 * np.pi, na, endpoint=False); f = lambda x: np.sign(x) * np.abs(x) ** (2 / n); u, v = f(np.cos(t)), f(np.sin(t)); ins = 1 - s
        if s < 1e-6: v = v * 0; u = np.round(u, 9)
        return pt(u * (1 - ins * .45), v * s, d)
    for pt, sfx, ct in ((down, '', V(0, yF + .06, e)), (up, 'Up', H.C)):
        def make(na, low):
            fr = loft([ring(pt, *x, na) for x in (((1.0, -.030), (1.06, -.004), (1.04, .006), (.90, .0085), (.84, .003)) if low else ((.98, -.034), (1.05, -.014), (1.07, -.002), (1.055, .005), (.99, .0085), (.90, .0085), (.855, .006), (.85, .001)))]); outward(fr, ct); fr.bone(head=1)
            ls = loft([ring(pt, *x, na) for x in (((.87, .002), (.50, .011), (0., .0145)) if low else ((.87, .001), (.80, .0055), (.62, .0100), (.40, .0130), (.20, .0145), (0., .0150)))]); ls = weld(ls); outward(ls, ct); ls.bone(head=1); return fr, ls
        f1, l1 = make(40, False); f0, l0 = make(18, True)
        def lf(mm, nn, sfx=sfx):
            q = mm.copy() if hasattr(mm, 'copy') else mm
            if sfx: d = mm.v - H.C; ph = np.arccos(np.clip(d[:, 2] / np.linalg.norm(d, axis=1), -1, 1)); q = M(np.c_[mm.v[:, 0], mm.v[:, 1], e + (mid(np.zeros(len(ph))) - ph) * Rm], [])
            return D.lfields(q, e)
        for lst, f, l in ((hi, f1, l1), (lo, f0, l0)): lst.append(Part('goggles' + sfx, f, hi=f1, colour='frame')); lst.append(Part('lens' + sfx, l, hi=l1, fields=lf, colour=D.lcol))
        side = pt(np.array(1.), np.array(0.), 0.); az0 = np.arctan2(side[0], -(side[1] - H.C[1])) - .10
        for lst, na in ((hi, 36), (lo, 11)):
            az = np.linspace(az0, 2 * np.pi - az0, na); s = sm(0, 1, np.sin((az - az0) / (2 * np.pi - 2 * az0) * np.pi)); rows = []; hh = k.get('strap', .0165)
            for dz, off in ((hh, -.004), (hh, .0055), (hh * .55, .0075), (-hh * .55, .0075), (-hh, .0055), (-hh, -.004)):
                ph = H.ph_at(az, e + .010 * s + dz)
                if sfx: q = sm(0, .85, s); ph = (mid(np.full_like(az, az0)) - dz / Rm) * (1 - q) + H.ph_at(az, e + k.get('back', .016) + dz) * q
                rows.append(H.surf(az, ph, off + .003))
            m = grid(np.array(rows)); outward(m, H.C); m.bone(head=1); m.t[:, 0] = np.repeat([1, 1, .775, .225, 0, 0], na); lst.append(Part('goggles' + sfx, m, fields=lambda mm, n: cols(band(mm.t[:, 0] * .03 - .015, .0040)), colour=lambda S, p, n: pick((neg(S, 0, 1), 'strap2'), (S[:, 0] < 9, 'strap'))))

def add(c, b, D, JH, hi, lo):
    J = b['J']; H = Head(c, b); D.H = H; skin(c, H, J, D, hi, lo); features(c, H, D, hi, lo); hair(c, H, J, D, JH, hi, lo)
    if 'helmet' in c: helmet(c, H, D, hi, lo)
    if c.get('helmet', {}).get('fin'): fin(c, H, D, hi, lo)
    if 'beanie' in c: beanie(c, H, D, hi, lo)
    if 'headband' in c: headband(c, H, D, hi, lo)
    goggles(c, H, D, hi, lo); return H
