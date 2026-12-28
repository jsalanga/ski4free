"""Mesh kit for the world models: numpy parts in glTF space (y up, metres, front is +z), ambient occlusion, GLB writer, index.json.
   uv are metres on the surface, v running down (as in glTF). Every part takes a material index (materials.json) and a tint."""
import numpy as np, json, struct, os, math
P, GALV, RUB, GLASS, PLANK, BARK, STONE, SNOW, FAB, LIT, ROOF, CONC, ROCK, END, POL, BEAM = range(16)
TILE = [1.5, .8, .5, 1, 1.8, 1.2, 2.4, 2, .4, 1, 3, 2.7, 2.7, .7, .6, 1.]
BOOST = {PLANK: 1.6, BARK: 1.6, STONE: 1.5, BEAM: 1.6}   # these textures are stored brighter, so tints up to 1.6 still fit in 0..1
MINB = 0.   # boxes thinner than this get no chamfer
OUT = 'public/art'; WOOD = (PLANK, BARK, BEAM); W = (1., 1., 1.)
def hexc(h): a = np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)]) / 255; return tuple(np.where(a <= .04045, a / 12.92, ((a + .055) / 1.055) ** 2.4))
nrm = lambda a: a / np.maximum(np.linalg.norm(a, axis=-1, keepdims=True), 1e-12)
V = lambda *a: np.array(a, float)
try: import mathutils; DRY = False
except ImportError: DRY = True   # plain Python (py.sh): checks shapes and triangle counts, bakes and writes nothing
LV = 0   # level of detail being built: 0 near, 1 mid, 2 far
def lod(*a): return a[min(LV, len(a) - 1)]
_r = np.random.default_rng(1)
def seed(n): global _r; _r = np.random.default_rng(n)
def rnd(a=0., b=1.): return float(_r.random() * (b - a) + a)
def rotm(ax, deg):
    a = math.radians(deg); c, s = math.cos(a), math.sin(a); return np.array({'x': [[1, 0, 0], [0, c, -s], [0, s, c]], 'y': [[c, 0, s], [0, 1, 0], [-s, 0, c]], 'z': [[c, -s, 0], [s, c, 0], [0, 0, 1]]}[ax], float)
class G:
    def __init__(s): s.v = np.zeros((0, 3)); s.n = np.zeros((0, 3)); s.uv = np.zeros((0, 2)); s.c = np.zeros((0, 3)); s.a = np.zeros(0); s.m = np.zeros(0, int); s.t = np.zeros((0, 3), int)
    def raw(s, v, n, uv, t, mat, col=W, a=1.):
        v = np.asarray(v, float); k = len(v); s.t = np.r_[s.t, np.asarray(t, int).reshape(-1, 3) + len(s.v)]; s.v = np.r_[s.v, v]; s.n = np.r_[s.n, nrm(np.asarray(n, float))]; s.uv = np.r_[s.uv, np.asarray(uv, float)]
        s.c = np.r_[s.c, np.broadcast_to(np.asarray(col, float), (k, 3))]; s.a = np.r_[s.a, np.broadcast_to(a, k)]; s.m = np.r_[s.m, np.broadcast_to(mat, k)]; return s
    def __iadd__(s, o): return s.raw(o.v, o.n, o.uv, o.t, o.m, o.c, o.a)
    def copy(s): g = G(); g += s; return g
    def move(s, x=0, y=0, z=0): s.v = s.v + V(x, y, z); return s
    def rot(s, ax, deg): R = rotm(ax, deg); s.v = s.v @ R.T; s.n = s.n @ R.T; return s
    def scale(s, x, y=None, z=None):
        k = V(x, x if y is None else y, x if z is None else z); s.v = s.v * k; s.n = nrm(s.n / k)
        if np.prod(k) < 0: s.t = s.t[:, ::-1]
        return s
    def along(s, a, b, up=(0, 1, 0)):   # +y of the part goes to b - a, starting at a
        a, b = V(*a), V(*b); y = nrm(b - a); r = V(*up) if abs(y @ nrm(V(*up))) < .98 else V(0, 0, 1); x = nrm(np.cross(r, y)); z = np.cross(x, y); R = np.stack([x, y, z], 1); s.v = s.v @ R.T + a; s.n = s.n @ R.T; return s
    def tint(s, c): s.c = s.c * np.asarray(c); return s
    def tris(s): return len(s.t)
    def bend(s, f): # f(v) -> v, normals rebuilt from a small step
        e = 1e-3; u = nrm(np.cross(s.n, np.where(np.abs(s.n[:, :1]) > .9, V(0, 1, 0), V(1, 0, 0)))); w = np.cross(s.n, u); p = f(s.v); s.n = nrm(np.cross(f(s.v + u * e) - p, f(s.v + w * e) - p)); s.v = p; return s
    def weld(s):
        k = np.c_[s.v.round(4), s.n.round(2), s.uv.round(3), s.c.round(3), s.a.round(2), s.m]; _, i, inv = np.unique(k, axis=0, return_index=True, return_inverse=True); t = inv.ravel()[s.t]; t = t[(t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 0] != t[:, 2])]
        a = np.linalg.norm(np.cross(s.v[i][t[:, 1]] - s.v[i][t[:, 0]], s.v[i][t[:, 2]] - s.v[i][t[:, 0]]), axis=1); t = t[a > 1e-9]; o = np.unique(t); mp = np.zeros(len(i), int); mp[o] = np.arange(len(o)); j = i[o]; s.v, s.n, s.uv, s.c, s.a, s.m, s.t = s.v[j], s.n[j], s.uv[j], s.c[j], s.a[j], s.m[j], mp[t]; return s
def planar(v, n, mat, grain=None, off=None):
    """uv in metres for flat parts. Wood grain (v) follows `grain`, else v is downhill on the face"""
    off = (rnd(0, 9), rnd(0, 9)) if off is None else off; n = nrm(np.asarray(n, float)); g = V(*grain) if grain is not None else V(0, 1, 0); g = np.broadcast_to(g, n.shape); f = np.abs((g * n).sum(1)) > .95; g = np.where(f[:, None], V(0, 0, 1) if abs(g[0][2]) < .9 else V(1, 0, 0), g); y = nrm(g - n * (g * n).sum(1)[:, None]); x = np.cross(y, n); return np.c_[(v * x).sum(1) + off[0], -(v * y).sum(1) + off[1]]
def box(w, h, d, mat=P, col=W, b=.01, grain='auto', off=None):
    """Chamfered box centred on the origin. Only the flat faces own normals, so the chamfers shade as rounded edges"""
    g = G(); H = V(w, h, d) / 2; b = min(b, H.min() * .6) if LV < 2 and (not MINB or (LV == 0 and np.sort(H)[1] * 2 >= MINB)) else 0
    if grain == 'auto': grain = np.eye(3)[int(np.argmax(H))] if mat in WOOD else None
    vs, ns, id = [], [], {}
    for ax in range(3):
        for s in (1, -1):
            n = np.zeros(3); n[ax] = s; a, c = (ax + 1) % 3, (ax + 2) % 3
            for sa, sc in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                p = np.zeros(3); p[ax] = s * H[ax]; p[a] = sa * (H[a] - b); p[c] = sc * (H[c] - b); q = [0, 0, 0]; q[ax] = s; q[a] = sa; q[c] = sc; id[(ax, *q)] = len(vs); vs.append(p); ns.append(n)
    t = []
    for f in range(6): o = f * 4; q = [o, o + 1, o + 2, o + 3]; q = q if f % 2 == 0 else q[::-1]; t += [(q[0], q[1], q[2]), (q[0], q[2], q[3])]
    vs, ns = np.array(vs), np.array(ns)
    if b > 0:
        def face(*q):
            q = list(q); m = np.cross(vs[q[1]] - vs[q[0]], vs[q[2]] - vs[q[0]]); return q if m @ ns[q].sum(0) > 0 else q[::-1]
        for ax in range(3):   # edges along ax
            a, c = (ax + 1) % 3, (ax + 2) % 3
            for sa in (1, -1):
                for sc in (1, -1):
                    k = lambda f, s: id[(f, *[{ax: s, a: sa, c: sc}[i] for i in range(3)])]; q = face(k(a, -1), k(a, 1), k(c, 1), k(c, -1)); t += [(q[0], q[1], q[2]), (q[0], q[2], q[3])]
        for x in (1, -1):
            for y in (1, -1):
                for z in (1, -1): t.append(tuple(face(id[(0, x, y, z)], id[(1, x, y, z)], id[(2, x, y, z)])))
    return g.raw(vs, ns, planar(vs, ns, mat, grain, off), t, mat, col)
def boxat(w, h, d, x, y, z, *a, **k): return box(w, h, d, *a, **k).move(x, y, z)
def lathe(prof, seg, mat=P, col=W, crease=35, arc=360., mats=None):
    """Turns (radius, y) points about y. Profile corners sharper than `crease` degrees stay sharp"""
    g = G(); p = np.array(prof, float); d = np.diff(p, axis=0); L = np.hypot(*d.T); nn = np.c_[d[:, 1], -d[:, 0]] / np.maximum(L, 1e-9)[:, None]; full = arc == 360; ang = np.radians(np.linspace(0, arc, seg + 1)); cs, sn = np.sin(ang), np.cos(ang); u0 = rnd(0, 5); s0 = rnd(0, 5); acc = np.r_[0, np.cumsum(L)]
    for i in range(len(d)):
        if L[i] < 1e-6: continue
        f = lambda j: nn[i] if j < 0 or j >= len(d) or L[j] < 1e-6 or nn[i] @ nn[j] < math.cos(math.radians(crease)) else nn[i] * L[i] + nn[j] * L[j]
        n0, n1 = f(i - 1), f(i + 1); r = max(p[i][0], p[i + 1][0]); vs, ns, uv = [], [], []; m = mat if mats is None else mats[i]; flat = abs(d[i][1]) < abs(d[i][0]) * .3
        for (rr, y), n, a in ((p[i], n0, acc[i]), (p[i + 1], n1, acc[i + 1])):
            v = np.c_[cs * rr, np.full(seg + 1, y), sn * rr]; vs.append(v); ns.append(np.c_[cs * n[0], np.full(seg + 1, n[1]), sn * n[0]]); uv.append(v[:, [0, 2]] + (TILE[m] / 2 if m == END else 0) if flat else np.c_[ang * r + u0, np.full(seg + 1, s0 - a)])
        k = seg + 1; a = np.arange(seg); t = []
        if p[i][0] > 1e-6: t.append(np.c_[a, a + 1, a + 1 + k])
        if p[i + 1][0] > 1e-6: t.append(np.c_[a, a + 1 + k, a + k])
        g.raw(np.r_[vs[0], vs[1]], np.r_[ns[0], ns[1]], np.r_[uv[0], uv[1]], np.concatenate(t), m, col)
    return g
def cyl(r0, r1, h, seg=12, mat=P, col=W, b=0., cap=(1, 1), capmat=None, capcol=None):
    """Upright cylinder from y = 0 to h, optional chamfered rims"""
    b = b if LV < 2 else 0; g = lathe([(r0 - b, 0), (r0, b), (r1, h - b), (r1 - b, h)] if b else [(r0, 0), (r1, h)], seg, mat, col, 50)
    cm = mat if capmat is None else capmat; cc = col if capcol is None else capcol
    if cap[1]: g += lathe([(r1 - b, h), (0, h)], seg, cm, cc)
    if cap[0]: g += lathe([(0, 0), (r0 - b, 0)], seg, cm, cc)
    return g
def rod(a, b, r, seg=6, mat=P, col=W, cap=False): return cyl(r, r, float(np.linalg.norm(V(*b) - V(*a))), seg, mat, col, cap=(cap, cap)).along(a, b)
def fillet(pts, r, k):   # rounds the corners of a path
    pts = [V(*p) for p in pts]; o = [pts[0]]
    for a, p, b in zip(pts, pts[1:], pts[2:]):
        q = min(r, np.linalg.norm(a - p) * .48, np.linalg.norm(b - p) * .48); s, e = p + nrm(a - p) * q, p + nrm(b - p) * q; o += [(1 - t) ** 2 * s + 2 * t * (1 - t) * p + t * t * e for t in np.linspace(0, 1, k + 1)]
    return o + [pts[-1]]
def pipe(pts, r, seg=8, mat=P, col=W, bend=0., k=4, cap=True, closed=False):
    """Tube along a path, corners rounded by `bend`. r may be one number or one a point"""
    k = lod(k, max(1, k // 2), 1); p = np.array(fillet(pts, bend, k) if bend else pts, float); n = len(p); rr = np.broadcast_to(np.asarray(r, float), n) if np.ndim(r) == 0 or len(r) == n else np.interp(np.linspace(0, 1, n), np.linspace(0, 1, len(r)), r)
    T = nrm(np.gradient(p, axis=0)) if n > 2 else np.repeat(nrm(p[1] - p[0])[None], 2, 0)
    if closed: T = nrm(np.roll(p, -1, 0) - np.roll(p, 1, 0)); T[0] = T[-1] = nrm(p[1] - p[-2])
    x = nrm(np.cross(T[0], V(0, 1, 0) if abs(T[0][1]) < .9 else V(1, 0, 0))); g = G(); A = np.linspace(0, 2 * np.pi, seg + 1); vs, ns, uv = [], [], []; s = rnd(0, 5)
    for i in range(n):
        x = nrm(x - T[i] * (x @ T[i])); y = np.cross(T[i], x); d = np.cos(A)[:, None] * x + np.sin(A)[:, None] * y; s += np.linalg.norm(p[i] - p[i - 1]) if i else 0; vs.append(p[i] + d * rr[i]); ns.append(d); uv.append(np.c_[A * rr.max(), np.full(seg + 1, -s)])
    q = seg + 1; i, j = np.meshgrid(np.arange(n - 1), np.arange(seg), indexing='ij'); a = (i * q + j).ravel(); g.raw(np.concatenate(vs), np.concatenate(ns), np.concatenate(uv), np.r_[np.c_[a, a + 1, a + 1 + q], np.c_[a, a + 1 + q, a + q]], mat, col)
    if cap:
        for e, s1 in ((0, -1), (n - 1, 1)): m = len(vs[e]) - 1; f = np.c_[np.zeros(m - 2, int), np.arange(1, m - 1), np.arange(2, m)]; w = vs[e][:-1]; g.raw(w, np.repeat((T[e] * s1)[None], m, 0), planar(w, np.repeat((T[e] * s1)[None], m, 0), mat), f if s1 > 0 else f[:, ::-1], mat, col)
    return g
def tess(poly):
    """Ear clipping for one simple outline"""
    p = np.array(poly, float); area = lambda a, b, c: (p[b][0] - p[a][0]) * (p[c][1] - p[a][1]) - (p[b][1] - p[a][1]) * (p[c][0] - p[a][0]); i = list(range(len(p))); A = np.sum(p[:, 0] * np.roll(p[:, 1], -1) - np.roll(p[:, 0], -1) * p[:, 1]); i = i if A > 0 else i[::-1]; t = []
    while len(i) > 3:
        for k in range(len(i)):
            a, b, c = i[k - 1], i[k], i[(k + 1) % len(i)]
            if area(a, b, c) <= 1e-12: continue
            if any(area(a, b, q) >= 0 and area(b, c, q) >= 0 and area(c, a, q) >= 0 for q in i if q not in (a, b, c)): continue
            t.append((a, b, c)); i.pop(k); break
        else: i.pop(0)
    return t + [tuple(i)]
def extrude(poly, depth, mat=P, col=W, b=.01, grain=None, off=None, crease=30):
    """Outline in x, y (either winding) pushed along z, centred, with chamfered rims"""
    p = np.array(poly, float); b = b if LV < 2 else 0
    if np.sum(p[:, 0] * np.roll(p[:, 1], -1) - np.roll(p[:, 0], -1) * p[:, 1]) < 0: p = p[::-1]
    n = len(p); e = np.roll(p, -1, 0) - p; en = nrm(np.c_[e[:, 1], -e[:, 0]]); pe = np.roll(en, 1, 0); c = 1 + (en * pe).sum(1); mi = (en + pe) / np.maximum(c, .25)[:, None]; q = p - mi * b; z = depth / 2; g = G(); t = tess(q); off = (rnd(0, 9), rnd(0, 9)) if off is None else off
    for s in (1, -1): v = np.c_[q, np.full(n, s * z)]; nn = np.tile(V(0, 0, s), (n, 1)); g.raw(v, nn, planar(v, nn, mat, grain, off), t if s > 0 else [x[::-1] for x in t], mat, col)
    cs = math.cos(math.radians(crease))
    for i in range(n):
        j = (i + 1) % n; a, d = p[i], p[j]; n0 = en[i] + (en[i - 1] if en[i] @ en[i - 1] > cs else 0); n1 = en[i] + (en[j] if en[i] @ en[j] > cs else 0); zz = z - b
        v = np.array([[*a, zz], [*a, -zz], [*d, -zz], [*d, zz]]); nn = np.array([[*n0, 0], [*n0, 0], [*n1, 0], [*n1, 0]]); g.raw(v, nn, planar(v, np.tile([*en[i], 0], (4, 1)), mat, grain, off), [(0, 1, 2), (0, 2, 3)], mat, col)
        if b: # rim chamfers, shaded between the side and the face
            for s in (1, -1): v = np.array([[*a, s * zz], [*d, s * zz], [*q[j], s * z], [*q[i], s * z]]); nn = np.array([[*nrm(n0), 0], [*nrm(n1), 0], [0, 0, s], [0, 0, s]]); g.raw(v, nn, planar(v, np.tile([*en[i], 0], (4, 1)), mat, grain, off), [(0, 1, 2), (0, 2, 3)] if s < 0 else [(2, 1, 0), (3, 2, 0)], mat, col)
    if b:
        f = g.v[g.t]; bad = (np.cross(f[:, 1] - f[:, 0], f[:, 2] - f[:, 0]) * g.n[g.t].sum(1)).sum(1) < 0; g.t[bad] = g.t[bad][:, ::-1]
    return g
def grid(f, nu, nv, mat=SNOW, col=W, uvf=None, flip=False):
    """Smooth sheet: f(u, v arrays 0..1) -> points"""
    u, v = np.meshgrid(np.linspace(0, 1, nu + 1), np.linspace(0, 1, nv + 1), indexing='ij'); p = f(u, v); n = np.cross(np.gradient(p, axis=0), np.gradient(p, axis=1)); n = -n if flip else n; i, j = np.meshgrid(np.arange(nu), np.arange(nv), indexing='ij'); a = (i * (nv + 1) + j).ravel(); k = nv + 1; t = np.r_[np.c_[a, a + k, a + k + 1], np.c_[a, a + k + 1, a + 1]]; t = t[:, ::-1] if flip else t; P3 = p.reshape(-1, 3); uv = np.c_[P3[:, 0], P3[:, 2]] if uvf is None else uvf(u, v).reshape(-1, 2); return G().raw(P3, n.reshape(-1, 3), uv, t, mat, col)
def wav(x, y, s=0):   # cheap smooth noise, about -1 to 1
    return (np.sin(x * 1.7 + s * 2.1 + 1.3 * np.sin(y * 1.1 + s)) + np.sin(y * 2.3 - s * 1.3 + 1.1 * np.sin(x * 1.9 + s * .7)) + .5 * np.sin(x * 4.1 + y * 3.7 + s * 3)) / 2.5
def cap(w, d, h, nu=None, nv=None, over=.03, sag=.03, e=.16, noise=.25, col=W, sd=None):
    """Settled snow on a flat top: full in the middle, rounded and a little overhanging at the rim. Top surface sits on y = 0"""
    nu = nu or max(4, min(lod(16, 8, 4), int(w / lod(.12, .3, .8)) + 3)); nv = nv or max(4, min(lod(16, 8, 4), int(d / lod(.12, .3, .8)) + 3)); sd = rnd(0, 90) if sd is None else sd; e = min(e, w * .45, d * .45)
    def f(u, v):
        s = lambda t, L: (lambda x: np.sign(x) * (1 - (1 - np.abs(x)) ** 1.8))(t * 2 - 1) * L / 2   # more rows at the rim
        x, z = s(u, w + 2 * over), s(v, d + 2 * over); q = np.minimum((w / 2 + over - np.abs(x)) / (e + over), (d / 2 + over - np.abs(z)) / (e + over)); q = np.clip(q, 0, 1); r = np.sqrt(np.clip(1 - (1 - q) ** 2, 0, 1)); y = r * h * (1 + noise * wav(x * 2.2, z * 2.2, sd)) - (1 - r) * sag; o = 1 + .02 * wav(x * 5, z * 5, sd); return np.stack([x * o, y, z * o], -1)
    return grid(f, nu, nv, SNOW, col, flip=True)
def mound(r, h, drop, seg=24, rings=6, hole=0., sd=0, lump=.18):
    """Snow heaped about a base: hugs a post of radius `hole` and falls to -drop at radius r"""
    def f(u, v):
        a = v * 2 * np.pi; k = 1 + lump * np.sin(a * 2 + sd) * u + lump * .6 * np.sin(a * 3 + sd * 2) * u; R = hole + (r * k - hole) * u; y = h * (1 - u ** 1.15) ** 1.6 * (1 + .25 * np.sin(a + sd)) - drop * u ** 2.2; return np.stack([np.sin(a) * R, y, np.cos(a) * R], -1)
    return grid(f, rings, seg, SNOW, W, flip=False)
def bvh(g):
    from mathutils.bvhtree import BVHTree; return BVHTree.FromPolygons(g.v.tolist(), g.t.tolist(), all_triangles=True)
_rng = np.random.default_rng(5); _u = _rng.random((64, 2))
def ao(g, dist=2.5, rays=48, ground=0., power=1., floor=.12, skip=()):
    """Bakes sky cover per vertex: cosine rays, near blockers count most"""
    if DRY: return g
    from mathutils import Vector; T = bvh(g); d = np.stack([np.sqrt(_u[:, 0]) * np.cos(6.2832 * _u[:, 1]), np.sqrt(_u[:, 0]) * np.sin(6.2832 * _u[:, 1]), np.sqrt(1 - _u[:, 0])], 1)[:rays]
    key = np.c_[g.v.round(3), g.n.round(1)]; _, i0, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); out = np.ones(len(i0)); vv, nn = g.v[i0], g.n[i0]; x = nrm(np.cross(nn, np.where(np.abs(nn[:, :1]) > .9, V(0, 1, 0), V(1, 0, 0)))); y = np.cross(nn, x); rc = T.ray_cast
    for i in range(len(i0)):
        D = d @ np.stack([x[i], y[i], nn[i]]); o = Vector(vv[i] + nn[i] * .006); s = 0.
        for k in range(rays):
            h = rc(o, D[k], dist)[3]
            if ground is not None and D[k][1] < -1e-3: t = (vv[i][1] - ground) / -D[k][1]; t = max(t, 0); h = t if t < dist and (h is None or t < h) else h
            if h is not None: s += 1 - (h / dist) ** .8
        out[i] = 1 - s / rays
    g.a = g.a * np.clip(floor + (1 - floor) * np.clip(out[inv.ravel()], 0, 1) ** power, 0, 1); return g
def write(name, lods, notes='', attach=None, batch=0, names=None):
    """GLB with one mesh a LOD (nodes lod0, lod1, ...) and its line in index.json"""
    if DRY:
        for g in lods: g.weld()
        print(f'{name}: tris {[len(g.t) for g in lods]}, bounds {lods[0].v.min(0).round(2)} {lods[0].v.max(0).round(2)}'); return
    buf = bytearray(); views, acc, meshes = [], [], []; info = []
    def add(a, ct, ty, target, mm=False, norm=False, stride=0):
        while len(buf) % 4: buf.append(0)
        views.append({'buffer': 0, 'byteOffset': len(buf), 'byteLength': a.nbytes, 'target': target, **({'byteStride': stride} if stride else {})}); buf.extend(a.tobytes()); d = {'bufferView': len(views) - 1, 'componentType': ct, 'count': len(a), 'type': ty}
        if norm: d['normalized'] = True
        if mm: d['min'] = a.min(0).tolist(); d['max'] = a.max(0).tolist()
        acc.append(d); return len(acc) - 1
    for i, g in enumerate(lods):
        for m, q in BOOST.items(): g.c = np.where((g.m == m)[:, None], g.c / q, g.c)
        g.weld(); k = len(g.v); at = {'POSITION': add(g.v.astype('<f4'), 5126, 'VEC3', 34962, True), 'NORMAL': add(np.c_[np.round(nrm(g.n) * 127), np.zeros(k)].astype('i1'), 5120, 'VEC3', 34962, norm=True, stride=4), 'TEXCOORD_0': add(g.uv.astype('<f4'), 5126, 'VEC2', 34962), 'COLOR_0': add(np.round(np.clip(np.c_[g.c, g.a], 0, 1) * 255).astype('u1'), 5121, 'VEC4', 34962, norm=True), '_MAT': add(g.m.astype('<f4'), 5126, 'SCALAR', 34962)}
        meshes.append({'name': names[i] if names else f'lod{i}', 'primitives': [{'attributes': at, 'indices': add(g.t.ravel().astype('<u2' if k < 65535 else '<u4'), 5123 if k < 65535 else 5125, 'SCALAR', 34963)}]}); info.append(len(g.t))
    js = json.dumps({'asset': {'version': '2.0', 'generator': 'ski4free art'}, 'extensionsUsed': ['KHR_mesh_quantization'], 'extensionsRequired': ['KHR_mesh_quantization'], 'scene': 0, 'scenes': [{'nodes': list(range(len(meshes)))}], 'nodes': [{'mesh': i, 'name': m['name']} for i, m in enumerate(meshes)], 'meshes': meshes, 'accessors': acc, 'bufferViews': views, 'buffers': [{'byteLength': len(buf)}]}, separators=(',', ':')).encode(); js += b' ' * (-len(js) % 4); buf += b'\0' * (-len(buf) % 4)
    os.makedirs(OUT, exist_ok=True); open(f'{OUT}/{name}.glb', 'wb').write(struct.pack('<4sII', b'glTF', 2, 28 + len(js) + len(buf)) + struct.pack('<I4s', len(js), b'JSON') + js + struct.pack('<I4s', len(buf), b'BIN\0') + buf)
    p = f'{OUT}/index.json'; ix = json.load(open(p)) if os.path.exists(p) else {}; g = lods[0]; ix[name] = {'file': f'{name}.glb', 'batch': batch, 'lods': names or [f'lod{i}' for i in range(len(lods))], 'tris': info, 'bounds': [g.v.min(0).round(3).tolist(), g.v.max(0).round(3).tolist()], 'kb': round(os.path.getsize(f'{OUT}/{name}.glb') / 1024), 'materials': sorted(set(int(x) for x in g.m)), 'notes': notes, **({'attach': attach} if attach else {})}; json.dump(dict(sorted(ix.items(), key=lambda q: (q[1]['batch'], q[0]))), open(p, 'w'), indent=1); print(f'{name}: tris {info}, {ix[name]["kb"]} KB, bounds {ix[name]["bounds"]}', flush=True)
def levels(fn, n=3):
    """Runs a builder once a LOD with the same random numbers"""
    global LV; out = []
    for i in range(n): LV = i; seed(7); out.append(fn())
    LV = 0; return out
