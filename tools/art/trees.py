"""Trees, height 1, base at the origin. uv here are atlas coordinates (0..1, v down), not metres.
   sh tools/art/bl.sh tools/art/trees.py [names]      then: sh tools/art/bl.sh tools/art/impostors.py"""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *; import kit
LEAF, TRUNK = 16, 17
C = {k: v for k, v in json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'cells.json'))).items()} if os.path.exists(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'cells.json')) else {}
def card(g, cell, a, d, up, L, W, segs=2, fold=0., droop=0., side=False, nf=None, sh=(1., 1.), span=.9, tint=.92, mid=True):
    """Branch card from point a along d. Across is sideways, or `up` for side views. nf(points) gives soft normals and occlusion"""
    x0, y0, x1, y1 = C[cell]; d = nrm(V(*d)); s = nrm(np.cross(d, V(*up))); u = np.cross(s, d); cols = [-1, 0, 1] if mid else [-1, 1]; k = len(cols); ts = np.linspace(0, 1, segs + 1); v, uv, n0, dim = [], [], [], []; cx = (x0 + x1) / 2; hw = (x1 - x0) / 2 * span
    for t in ts:
        c = V(*a) + d * t * L - V(0, 1, 0) * droop * t * t * L
        for q in cols:
            if side: v.append(c + u * W * .5 * (q * span + -.12)); dim.append(sh[0] if q < 0 else 1)
            else: v.append(c + s * W * .5 * q * span - u * abs(q) * fold * W * .5); dim.append(sh[1] if q else 1)
            uv.append((cx + q * hw, y1 - .004 - t * (y1 - y0 - .008))); n0.append(s if side else u + s * q * fold)
    v = np.array(v); n, o = nf(v, np.array(n0)); tr = []
    for i in range(segs):
        for j in range(k - 1): p = i * k + j; tr += [(p, p + 1, p + k + 1), (p, p + k + 1, p + k)]
    g.raw(v, n, uv, tr, LEAF, (tint,) * 3, np.clip(o * np.array(dim), .12, 1))
def stem(g, pts, r, seg, cell, ao0=1., v0=0., v1=1., mat=TRUNK):
    x0, y0, x1, y1 = C[cell]; q = pipe([V(*p) for p in pts], r, seg, 0, W, cap=False); m = seg + 1; i = np.arange(len(q.v)); a, h = (i % m) / seg, (i // m) / (len(pts) - 1); q.uv = np.c_[x0 + (x1 - x0) * (.02 + .96 * a), y1 - (y1 - y0) * (v0 + (v1 - v0) * h)]; q.m[:] = mat; q.a = np.clip(ao0 + .0 * h, 0, 1); q.a = np.broadcast_to(q.a, len(q.v)).copy(); g += q
def shade(R, y0=0., cx=lambda y: 0 * y, cz=lambda y: 0 * y, up=.42, k=.34, own=.35):
    """Normals of a soft volume, darkness towards the middle and the bottom of the crown"""
    def f(v, n0):
        x, y, z = v.T; dx, dz = x - cx(y), z - cz(y); r = np.hypot(dx, dz); q = np.clip(r / np.maximum(R(y), .02), 0, 1.2); o = nrm(np.c_[dx, np.full_like(dx, 1e-3), dz]); n = nrm(o * np.clip(q * 1.4, .15, 1)[:, None] + V(0, up, 0) + np.where((n0 @ V(0, 1, 0))[:, None] < 0, -n0, n0) * own); return n, k + (1 - k) * np.clip(q, 0, 1) ** 1.25
    return f
def fir(sd, Rb, top=.8, n0=26, sweep=0., gappy=0.):
    def build():
        g = G(); seed(sd); lv = kit.LV; R = lambda y: Rb * np.clip(1 - y, 0, 1) ** top * (.96 + .06 * np.sin(y * 31 + sd)) + .020 * np.clip((1.02 - y) / .1, .3, 1); nf = shade(R); stem(g, [(0, -.05, 0), (0, .02, 0), (.002, .4, .002), (0, .975, 0)], [.0215, .016, .0088, .001], lod(9, 5), 'bark-fir', .7)
        # Dark heart, so the crown is never see-through
        m = lod(9, 6); x0, y0, x1, y1 = C['fill']; ys = np.linspace(.10, .74, lod(6, 3)); q = [];
        for j, y in enumerate(ys): q.append([(math.sin(a) * R(y) * .27 * (1 + .3 * math.sin(a * 3 + j * 2)), y, math.cos(a) * R(y) * .27 * (1 + .3 * math.sin(a * 3 + j * 2))) for a in np.linspace(0, 2 * np.pi, m + 1)])
        v = np.array(q).reshape(-1, 3); uv = np.array([(x0 + (x1 - x0) * (.03 + .94 * abs(1 - 2 * i / m)), y1 - (y1 - y0) * (.02 + .96 * j / (len(ys) - 1))) for j in range(len(ys)) for i in range(m + 1)]); t = [(a, a + 1, a + m + 2) for j in range(len(ys) - 1) for a in range(j * (m + 1), j * (m + 1) + m)] + [(a, a + m + 2, a + m + 1) for j in range(len(ys) - 1) for a in range(j * (m + 1), j * (m + 1) + m)]; nn = nrm(v * [1, 0, 1] + V(0, .01, 0)); g.raw(v, nn, uv, t, LEAF, (.42,) * 3, .3)
        lev = lod(n0, 13); y = .055; k = 0; rr = np.random.default_rng(sd)
        for i in range(lev):
            f = i / (lev - 1); y = .06 + .885 * (1 - (1 - f) ** 1.12); cnt = int(round(lod(np.interp(f, [0, .6, .85, 1], [16, 13, 11, 9]), np.interp(f, [0, .6, 1], [12, 10, 8])))); a0 = rr.random() * 6.28
            for j in range(cnt):
                a = a0 + (j + rr.uniform(-.28, .28)) / cnt * 6.2832; yy = y + rr.uniform(-.022, .022) * lod(1, 1.2); L = R(yy) * (rr.uniform(.86, 1.18) if j % 3 else rr.uniform(.5, .85)) * lod(1, 1.13)
                if rr.random() < gappy: L *= .6
                el = math.radians(np.interp(yy, [0, .35, .8, 1], [-30, -20, 0, 40]) + rr.uniform(-12, 10)); d = V(math.sin(a) * math.cos(el), math.sin(el), math.cos(a) * math.cos(el)); b = V(math.sin(a), 0, math.cos(a)) * .006 + V(0, yy, 0); dr = np.interp(yy, [0, .7, 1], [.34, .26, .06]) * rr.uniform(.6, 1.4); c = 'ab'[rr.integers(2)]; w = max(L * rr.uniform(.68, .92) * lod(1, 1.4), .052); L *= 1.06; ti = rr.uniform(.82, 1.)
                card(g, 'fir-top-' + c, b, d, (0, 1, 0), L, w, lod(2, 1), .42, dr, nf=nf, sh=(1, .84), span=.86, tint=ti); card(g, 'fir-side-' + c, b, d, (0, 1, 0), L, max(L * .62, .056) * lod(1, 1.25), lod(2, 1), 0, dr, True, nf, (.62, 1), .74, ti, mid=False)
        for r in (0, 90): card(g, 'fir-side-a', (0, .885, 0), (0, 1, 0), rotm('y', r) @ V(1, 0, 0), .118, .05, 1, side=True, nf=nf, span=.8, mid=False)
        return g
    return build
def clump(g, b, d, L, nf, rr, ti=.95, full=True):
    c = 'pine-side-' + 'abc'[rr.integers(3)]; u = V(0, 1, 0) + rr.normal(size=3) * .25; card(g, 'pine-top', b, d, u, L, L, 1, .30, .06, nf=nf, sh=(1, .85), span=.86, tint=ti, mid=full); card(g, c, b, d, u, L, L, 1, 0, .06, True, nf, (.6, 1), .74, ti, mid=False)
    if full: s = nrm(np.cross(d, u)); card(g, 'pine-side-' + 'abc'[rr.integers(3)], b, d, V(0, .75, 0) + s * .8, L * .92, L * .92, 1, 0, .06, True, nf, (.6, 1), .74, ti, mid=False)
def pine(sd, y0, Rf, limbs, per, cl, trunk=.0165, el=(-14, 40), bark='bark-pine', bow=.0):
    def build():
        g = G(); rr = np.random.default_rng(sd); nf = shade(Rf, up=.5, k=.42, own=.3); bx = lambda y: bow * np.sin(np.clip(y, 0, 1) * 3.1); ys = [-.05, .02, .3, .6, .97]; stem(g, [(bx(y), y, 0) for y in ys], [trunk * 1.35, trunk, trunk * .84, trunk * .55, .002], lod(10, 6), bark, .85); m = lod(limbs, int(limbs * .62))
        for i in range(m):
            f = (i + rr.random() * .6) / m; y = y0 + (1 - y0 - .05) * f; a = i * 2.39996 + rr.uniform(-.4, .4); R = float(Rf(V(y))[0]) * rr.uniform(.72, 1.12); e = math.radians(np.interp(f, [0, 1], el) + rr.uniform(-9, 9)); d = V(math.sin(a) * math.cos(e), math.sin(e), math.cos(a) * math.cos(e)); b = V(bx(y), y, 0); tip = b + d * R; q = b + d * R * .5 - V(0, R * .07, 0); stem(g, [b, q, tip] if kit.LV == 0 else [b, tip], [.0052 * (1.2 - f), .0036 * (1.2 - f), .0015] if kit.LV == 0 else [.006 * (1.2 - f), .002], 3, 'wood', .6)
            k = max(1, int(round(per * (R / .16) ** .7))) if kit.LV == 0 else max(1, int(round(per * .5 * (R / .16) ** .7)))
            for j in range(k):
                t = 1 - .72 * j / max(k, 2); s = (-1) ** j; c = b + d * R * t - V(0, R * .07 * (1 - abs(2 * t - 1)), 0); az = a + s * rr.uniform(.35, 1.15) * (0 if j == 0 else 1); e2 = e * .5 + rr.uniform(-.15, .55); D = V(math.sin(az) * math.cos(e2), math.sin(e2), math.cos(az) * math.cos(e2)); LL = cl * rr.uniform(.8, 1.2) * lod(1, 1.45); clump(g, c - D * LL * .42, D, LL, nf, rr, rr.uniform(.82, 1.), kit.LV == 0)
        for j in range(lod(5, 3)): a = j * 2.4; clump(g, V(bx(.93), .925 - .012 * j, 0), nrm(V(math.sin(a) * .5, 1.1, math.cos(a) * .5) if j else V(0, 1, 0)), cl * lod(.85, 1.2), nf, rr, .95, kit.LV == 0)
        return g
    return build
def whitebark():
    """Timberline pine: several leaning stems, the crown combed to +x by the wind"""
    g = G(); rr = np.random.default_rng(31); cx = lambda y: .30 * np.clip(y, 0, 1) ** 1.2; R = lambda y: .30 * np.sqrt(np.clip(1 - ((y - .52) / .52) ** 2, .02, 1)); nf = shade(R, cx=cx, up=.55, k=.36, own=.3); tips = []
    for i, (dx, dz, h, r) in enumerate(((.34, .02, .93, .034), (.20, .22, .72, .026), (.24, -.23, .66, .024), (.52, .05, .52, .02))):
        p = [(0, -.06, 0), (dx * .1, h * .18, dz * .25), (dx * .5, h * .5, dz * .8), (dx, h, dz)]; stem(g, p, [r, r * .85, r * .55, r * .16], lod(7, 4), 'wood', .7)
        for k in range(lod(17, 7)): f = .26 + .74 * (k + rr.random()) / lod(17, 7); tips.append((np.array([np.interp(f, [0, .3, .62, 1], [q[j] for q in p]) for j in range(3)]), f))
    for b, f in tips:
        for j in range(lod(6, 3)):
            a = rr.random() * 6.28; w = (1 - f * .5) * rr.uniform(.05, .21); o = V(math.cos(a) * w + .06 * (math.cos(a) > 0), rr.uniform(-.03, .08), math.sin(a) * w); c = b + o; D = nrm(o + V(.09, .06, 0)); L = rr.uniform(.17, .25) * lod(1, 1.5)
            if j == 0 and kit.LV == 0: stem(g, [b, c], [.007, .003], 3, 'wood', .5)
            clump(g, c - D * L * .4, D, L, nf, rr, rr.uniform(.78, .95), kit.LV == 0)
    return g
def aspen(sd):
    def build():
        g = G(); rr = np.random.default_rng(sd); p = [(0, -.05, 0), (0, .02, 0), (.010, .35, .004), (-.008, .68, .010), (.004, .99, .0)]; on = lambda y: np.array([np.interp(y, [q[1] for q in p], [q[k] for q in p]) for k in range(3)]); stem(g, p, [.0205, .0155, .0125, .0072, .0012], lod(9, 5), 'bark-aspen', 1.); nf = lambda v, n0: (nrm(v * [1, 0, 1] * 4 + V(0, .5, 0) + n0 * .4), np.full(len(v), .95)); n = lod(40, 22)
        for i in range(n):
            y = .34 + .60 * (i + rr.random() * .8) / n; a = i * 2.4 + rr.uniform(-.4, .4); L = rr.uniform(.17, .26) * (1.14 - y) ** .5; e = math.radians(rr.uniform(34, 56)); d = V(math.sin(a) * math.cos(e), math.sin(e), math.cos(a) * math.cos(e)); b = on(y); q = b + d * L * .55; tip = b + d * L + V(0, L * .14, 0); rb = .0062 * (1.25 - y); stem(g, [b, q, tip] if kit.LV == 0 else [b, tip], [rb, rb * .62, rb * .2] if kit.LV == 0 else [rb * 1.2, rb * .4], lod(4, 3), 'bark-aspen', .9, .3, .5)
            for j in range(lod(7, 3)):
                f = lod(.18 + .8 * j / 6, .3 + .33 * j); s = (-1) ** j; c = b + (tip - b) * f; az = a + s * rr.uniform(.2, .9) * (j < lod(6, 2)); e2 = e + rr.uniform(-.1, .3); D = V(math.sin(az) * math.cos(e2), math.sin(e2), math.cos(az) * math.cos(e2)); l2 = L * lod(rr.uniform(.62, .86), 1.05); u = rr.normal(size=3); card(g, 'aspen-' + 'ab'[rr.integers(2)], c, D, u, l2, l2, 1, 0, 0, nf=nf, span=1., tint=.95, mid=False); (kit.LV == 0 and card(g, 'aspen-' + 'ab'[rr.integers(2)], c, D, np.cross(D, u), l2, l2, 1, 0, 0, nf=nf, span=1., tint=.95, mid=False))
        for j in range(3): card(g, 'aspen-a', on(.86 - j * .03), nrm(V(math.sin(j * 2.1) * .35, 1, math.cos(j * 2.1) * .35)), rr.normal(size=3), .17, .17, 1, nf=nf, span=1., mid=False)
        return g
    return build
env = lambda ys, rs: (lambda y: np.interp(y, ys, rs))
DEFS = {'tree-fir-a': (fir(3, .185, .82), 'Red fir, full and narrow. The main tree'), 'tree-fir-b': (fir(8, .150, .72, 24, gappy=.2), 'Slimmer, older fir with gaps'),
        'tree-pine-a': (pine(5, .34, env([.3, .4, .55, .8, 1], [.12, .19, .20, .15, .05]), 46, 6, .125, .0175), 'Jeffrey pine: bare orange trunk, open rounded crown'), 'tree-pine-b': (pine(14, .20, env([.15, .3, .6, .9, 1], [.09, .125, .11, .07, .03]), 74, 4, .092, .0125, (-22, 35), 'bark-fir', .006), 'Lodgepole pine: thin and tall'),
        'tree-whitebark': (whitebark, 'Timberline whitebark pine, combed to +x by the wind: turn it so +x points downwind. For the small kind'), 'tree-aspen': (aspen(7), 'Bare winter aspen')}
def quad(name, B):   # far level: one upright quad to turn to the camera, uv 0..1 inside a view cell
    w, h = B; g = G(); g.raw([[-w, -.02, 0], [w, -.02, 0], [w, h, 0], [-w, h, 0]], [[0, 0, 1]] * 4, [[0, 1], [1, 1], [1, 0], [0, 0]], [(0, 1, 2), (0, 2, 3)], LEAF, W, 1.); return g
HALF = {'tree-fir-a': .24, 'tree-fir-b': .21, 'tree-pine-a': .31, 'tree-pine-b': .21, 'tree-whitebark': .66, 'tree-aspen': .30}
if __name__ == '__main__':
    want = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
    for k, (fn, notes) in DEFS.items():
        if want and k not in want: continue
        ls = levels(fn, 2); hw = max(np.hypot(g.v[:, 0], g.v[:, 2]).max() for g in ls); print(k, 'radius', round(hw, 3), 'top', round(ls[0].v[:, 1].max(), 3)); write(k, ls + [quad(k, (HALF[k], 1.05))], notes + '. Atlas uv. Two-sided, alpha test at 0.5. Normals already point outwards: do not flip them on back faces. lod2 is a camera-facing quad for the impostor atlas.', {'impostor': {'halfWidth': HALF[k], 'y0': -.02, 'y1': 1.05, 'row': list(DEFS).index(k), 'views': 8}}, 2)
