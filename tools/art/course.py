"""Course kit: gates, finish arch, markers, flags, nets, pads, snow gun, sign, rail, box, log.   sh tools/art/bl.sh tools/art/course.py [names]"""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *; import kit
RED, BLUE, NAVY, WHT, BLK, YEL, ORG, ALU = hexc('#c8271f'), hexc('#1f5fc4'), hexc('#14243f'), hexc('#eef0ee'), (.022,) * 3, hexc('#f0b41c'), hexc('#ef6a1f'), (1.15,) * 3
ALU = (1., 1., 1.)
# Stroke font on a 4 x 6 grid, sheared like race lettering
FONT = {'S': [[(4, 5), (3, 6), (1, 6), (0, 5), (0, 4), (1, 3), (3, 3), (4, 2), (4, 1), (3, 0), (1, 0), (0, 1)]], 'K': [[(0, 0), (0, 6)], [(4, 6), (0, 2.6)], [(1.5, 3.8), (4, 0)]], 'I': [[(0, 0), (0, 6)]], '4': [[(3, 0), (3, 6), (0, 2), (4.2, 2)]], 'F': [[(0, 0), (0, 6), (4, 6)], [(0, 3.2), (3.2, 3.2)]], 'R': [[(0, 0), (0, 6), (3, 6), (4, 5), (4, 4), (3, 3), (0, 3)], [(2, 3), (4, 0)]], 'E': [[(4, 6), (0, 6), (0, 0), (4, 0)], [(0, 3.1), (3.2, 3.1)]], 'T': [[(0, 6), (4, 6)], [(2, 6), (2, 0)]], 'A': [[(0, 0), (0, 4.6), (1.4, 6), (2.6, 6), (4, 4.6), (4, 0)], [(0, 2.3), (4, 2.3)]], 'N': [[(0, 0), (0, 6), (4, 0), (4, 6)]], 'H': [[(0, 0), (0, 6)], [(4, 0), (4, 6)], [(0, 3), (4, 3)]], '0': [[(1, 0), (3, 0), (4, 1), (4, 5), (3, 6), (1, 6), (0, 5), (0, 1), (1, 0)]], ':': [[(0, 1.4), (0, 2)], [(0, 4), (0, 4.6)]], '.': [[(0, 0), (0, .5)]]}
def text(s, h, col, mat=FAB, w=1.05, shear=.16, gap=1.9):
    """Flat lettering in the xy plane facing +z, centred"""
    g = G(); x = 0; u = h / 6
    for ch in s:
        if ch == ' ': x += 3; continue
        wd = max(max(p[0] for q in FONT[ch] for p in q), .01)
        for q in FONT[ch]:
            q = np.array(q, float) + [x, 0]; e = np.diff(q, axis=0); n = nrm(np.c_[-e[:, 1], e[:, 0]])
            m = np.r_[n[:1], (n[:-1] + n[1:]) / np.maximum(1 + (n[:-1] * n[1:]).sum(1), .5)[:, None], n[-1:]] * w / 2; q[0] -= nrm(e[0]) * (w / 2 if len(q) < 13 else 0) * 0; a, b = q + m, q - m
            for i in range(len(q) - 1): v = np.array([a[i], b[i], b[i + 1], a[i + 1]]) * u; v[:, 0] += v[:, 1] * shear; v = np.c_[v, np.zeros(4)]; c = np.cross(v[1] - v[0], v[2] - v[0])[2]; g.raw(v, [[0, 0, 1]] * 4, v[:, :2] * [1, -1], [(0, 1, 2), (0, 2, 3)] if c > 0 else [(2, 1, 0), (3, 2, 0)], mat, col)
        x += wd + gap
    g.move(-(x - gap) * u / 2 - h * shear / 2, -h / 2, 0); return g
def truss(L, s, r=.025, col=ALU, bay=None):
    """Square lattice mast along +y"""
    g = G(); n = lod(8, 5, 3); h = s / 2; bay = bay or s * lod(1.15, 1.6, 9); k = max(1, round(L / bay)); c = [(-h, -h), (h, -h), (h, h), (-h, h)]
    for x, z in c: g += rod((x, 0, z), (x, L, z), r, n, GALV, col)
    if kit.LV < 2:
        for i in range(k + 1):
            y = min(max(i * L / k, r), L - r)
            for a, b in zip(c, c[1:] + c[:1]):
                if kit.LV == 0 or i in (0, k): g += rod((a[0], y, a[1]), (b[0], y, b[1]), r * .55, lod(6, 4), GALV, col)
                if i < k: y2 = (i + 1) * L / k; p, q = (a, b) if i % 2 else (b, a); g += rod((p[0], y, p[1]), (q[0], y2, q[1]), r * .55, lod(6, 3), GALV, col)
    return g
def cloth(w, h, col, sd=0., wave=.02, nu=None, nv=None, ties=True):
    """Tensioned banner in the xy plane, both faces, softly rippled"""
    nu, nv = nu or lod(16, 6, 1), nv or lod(5, 2, 1); f = lambda s: (lambda u, v: np.stack([(u - .5) * w, (v - .5) * h - .012 * np.sin(u * np.pi) * h * (v < .01), s * .004 + wave * np.sin(u * w * 2.6 + sd + v * 1.8) * np.sin(v * np.pi * .9 + .2) + wave * .4 * np.sin(u * w * 7 + sd * 2)], -1)); uv = lambda u, v: np.stack([u * w, -v * h], -1); g = grid(f(1), nu, nv, FAB, col, uv); g += grid(f(-1), nu, nv, FAB, col, uv, flip=True); return g
def foot(r=.5, h=.16, drop=.5): return mound(r, h, drop, lod(16, 9, 5), lod(5, 3, 2), .0, rnd(0, 6))
def start():
    g = G(); H = 4.4
    for s in (-1, 1):
        g += truss(5.2, .34).move(s * 3.4, -.4, 0); g += boxat(.8, .06, .8, s * 3.4, .05, 0, GALV, (.7,) * 3) if kit.LV < 2 else G(); g += foot(1.0, .2, .6).move(s * 3.4, 0, 0); g += cloth(.62, 2.7, RED if s < 0 else BLUE, s, .012).move(s * 3.4, 2.15, .19); g += rod((s * 3.4, 3.4, -.17), (s * 3.4, -.3, -1.9), .022, lod(6, 4), GALV) if kit.LV < 2 else G()
        if kit.LV < 2: g += cloth(.62, 2.7, RED if s < 0 else BLUE, s, .012).move(s * 3.4, 2.15, -.19)
    g += truss(8.4, .34).move(0, -4.2, 0).rot('z', 90).move(0, H + .22, 0); f = cloth(6.3, .98, NAVY, 2., .012); g += f.copy().move(0, H + .22, .215); g += f.move(0, H + .22, -.215)
    for z, r in ((.245, 0), (-.245, 180)): g += text('START', .5, WHT).move(0, H + .22, 0).move(0, 0, abs(z)).rot('y', r) if kit.LV < 2 else G()
    for z in (-.235, .235):
        for y in (.44, -.44): g += boxat(6.3, .07, .012, 0, H + .22 + y, z, FAB, YEL, 0) if kit.LV < 2 else G()
    g += cap(8.3, .32, .11, nu=lod(26, 10, 4), nv=lod(7, 4, 3), over=.0, e=.12).move(0, H + .4, 0)
    if kit.LV == 0:   # start clock and beacon
        g += boxat(.5, .28, .12, 2.55, 3.72, .1, P, BLK, .015); g += text('0:00', .13, (1, .28, .03), LIT, 1., 0).move(2.55, 3.72, .165); g += rod((2.55, 3.86, .1), (2.55, 4.2, .1), .015, 6, GALV)
        for s in (-1, 1): g += cyl(.05, .04, .1, 10, LIT, (1, .35, .05), .01).move(s * 3.4, 4.8, 0)
    return g
def leg():
    g = truss(7.7, 1.05, .04, bay=lod(1.1, 1.9, 9)).move(0, -.4, 0); g += foot(1.7, .3, .9).move(0, 0, 0)
    for i, (y0, y1, c) in enumerate(((.55, 2.55, RED), (2.55, 3.25, WHT), (3.25, 5.65, RED))):
        for a in range(4): g += cloth(1.12, y1 - y0, c, a + i, .010, lod(6, 3, 1), lod(4, 1, 1)).move(0, (y0 + y1) / 2, .565).rot('y', a * 90)
    if kit.LV < 2:
        for a in range(4): g += rod((0, 4.6, .56), (0, -.35, 2.2), .018, 5, GALV).rot('y', a * 90 + 45) if a in (1, 2) else G()
        for x in (-.52, .52): g += boxat(.55, .32, .55, x * .0 + x, .1, 0, RUB, (.05,) * 3, .05)   # ballast
    return g
def checks(w, h, n):
    g = G(); s = w / n; v, nn, uv, t = [], [], [], []; k = 0
    for i in range(n):
        for j in range(2):
            if (i + j) % 2: continue
            x, y = (i - n / 2) * s, (j - 1) * h / 2; q = [[x, y, 0], [x + s, y, 0], [x + s, y + h / 2, 0], [x, y + h / 2, 0]]; v += q; nn += [[0, 0, 1]] * 4; uv += [[a, -b] for a, b, _ in q]; t += [(k, k + 1, k + 2), (k, k + 2, k + 3)]; k += 4
    return g.raw(v, nn, uv, t, FAB, BLK)
def beam():
    L = 12.; g = truss(L, .9, .035, bay=lod(1., 1.5, 9)).move(0, -L / 2, 0).rot('z', 90).move(0, 6.6, 0)
    for z, r in ((.5, 0), (.5, 180)):
        q = cloth(L, 1.55, NAVY, 1., .012, lod(22, 8, 1)).move(0, 6.72, z)
        if kit.LV < 2: q += text('SKI4FREE', .78, WHT, w=1.25).move(0, 6.84, z + .03)
        q += cloth(L, .34, WHT, 0, .004, lod(8, 4, 1), 1).move(0, 5.80, z + .012); q += checks(L, .34, 48 if kit.LV < 2 else 12).move(0, 5.80, z + .024); g += q.rot('y', r)
    g += cap(L, .95, .26, nu=lod(34, 14, 5), nv=lod(9, 5, 3), over=.0, e=.3).move(0, 7.13, 0)
    if kit.LV < 2:   # timing board, hung under the beam and readable from uphill (-z) and below
        for x in (-1.3, 1.3): g += rod((x, 5.0, 0), (x, 6.2, 0), .025, 6, GALV)
        g += boxat(3.5, .92, .26, 0, 5.12, 0, P, BLK, .03); g += boxat(3.6, .05, .34, 0, 5.61, 0, GALV, W, .01)
        for r in (0, 180): g += text('0:00.00', .54, (1, .42, .06), LIT, 1.0, .08, 1.7).move(0, 5.12, .138).rot('y', r)
        for x in (-4.6, 4.6):
            for z in (-.55, .55): g += boxat(.34, .24, .16, x, 5.45, z, P, BLK, .02).copy() if kit.LV == 0 else G(); g += boxat(.28, .18, .01, x, 5.45, z + (.085 if z > 0 else -.085), LIT, (1, .93, .8), 0) if kit.LV == 0 else G()
    return g
def span():
    g = truss(2., .9, .035, bay=lod(1., 2., 9)).move(0, -1, 0).rot('z', 90).move(0, 6.6, 0)
    for r in (0, 180): q = cloth(2., 1.55, NAVY, 1., .0, 2, 1).move(0, 6.72, .5); q += cloth(2., .34, WHT, 0, .0, 1, 1).move(0, 5.80, .512); q += checks(2., .34, 8).move(0, 5.80, .524); g += q.rot('y', r)
    def f(u, v): z = np.sin((v - .5) * np.pi) * .5; return np.stack([(u - .5) * 2, np.sqrt(np.clip(1 - (z / .5) ** 2, 0, 1)) ** .7 * .24 - .02, z], -1)
    g += grid(f, 3, lod(8, 5, 3), flip=True).move(0, 7.13, 0); return g
def marker(col):
    def b():
        g = rod((0, -.5, 0), (0, 2.12, 0), .017, lod(8, 5, 3), P, hexc('#d8a657'), True); d = cyl(.19, .19, .02, lod(28, 14, 8), P, col, .006).move(0, -.01, 0).rot('x', 90).move(0, 1.98, 0); g += d
        if kit.LV < 2: g += cyl(.125, .125, .023, lod(24, 12), P, WHT, .003).move(0, -.0115, 0).rot('x', 90).move(0, 1.98, 0); g += cyl(.075, .075, .026, lod(18, 10), P, col, .003).move(0, -.013, 0).rot('x', 90).move(0, 1.98, 0); g += cyl(.022, .022, .24, 8, FAB, col).move(0, 1.42, 0); g += boxat(.05, .06, .05, 0, 1.78, 0, RUB, BLK, .01); g += foot(.24, .07, .14)
        return g
    return b
def gate(col):   # giant slalom panel
    def b():
        g = G()
        for s in (-1, 1): g += rod((s * .38, -.4, 0), (s * .38, 1.95, 0), .0135, lod(8, 5, 3), P, col, True); g += cyl(.03, .024, .16, 8, RUB, BLK).move(s * .38, .02, 0) if kit.LV == 0 else G(); g += foot(.2, .05, .12).move(s * .38, 0, 0) if kit.LV < 2 else G()
        g += cloth(.74, .52, col, 1.3, .016, lod(10, 4, 1), lod(5, 2, 1)).move(0, 1.42, 0)
        for z, r in ((.03, 0), (.03, 180)): g += text('4', .3, WHT, w=1.1).move(0, 1.42, z).rot('y', r) if kit.LV == 0 else G()
        return g
    return b
def pole(col):   # hinged slalom pole
    def b(): g = cyl(.0165, .015, 1.85, lod(10, 6, 3), P, col).move(0, 0, 0); g += rod((0, -.4, 0), (0, .02, 0), .02, 6, RUB, BLK); g += lathe([(.02, .02), (.027, .05), (.027, .15), (.018, .18)], lod(10, 5, 3), RUB, BLK); g += cyl(.018, .018, .10, lod(10, 6, 3), P, WHT).move(0, 1.35, 0); g += foot(.18, .04, .1) if kit.LV < 2 else G(); return g
    return b
def jumpflag(col):
    def b():
        g = rod((0, -.5, 0), (0, 3.0, 0), .022, lod(8, 5, 3), P, WHT, True); g += lathe([(.0, 3.07), (.035, 3.035), (0, 3.0)], 8, P, YEL) if kit.LV < 2 else G(); w, h = 1.05, .72; S = lambda s: (lambda u, v: np.stack([.02 + u * w * (1 - .03 * np.sin(u * 3)), 2.94 - h * (1 - v) * (1 - .28 * u) - .13 * u ** 1.4 - .02 * np.sin(u * 7), s * .003 + (.09 * u + .02) * np.sin(u * 6.6 + v * 1.2)], -1)); uv = lambda u, v: np.stack([u * w, -v * h], -1); n = lod((16, 6), (7, 3), (2, 1)); g += grid(S(1), *n, FAB, col, uv); g += grid(S(-1), *n, FAB, col, uv, flip=True)
        if kit.LV < 2: g += foot(.3, .09, .2)
        for y in (2.88, 2.3): g += cyl(.03, .03, .03, 8, RUB, BLK).move(0, y, 0) if kit.LV == 0 else G()
        return g
    return b
def net():
    """B-net, 4 m long: repeat along x. Leans downhill (+z)"""
    L, H = 4., 1.9; g = G(); c = hexc('#d8261c'); sp = lod(.14, .28, .95); v, n, uv, t = [], [], [], []
    def rib(a, b, w):
        a, b = V(*a), V(*b); d = nrm(b - a); s = V(-d[1], d[0], 0) * w / 2; i = len(v); v.extend([a - s, b - s, b + s, a + s]); n.extend([[0, .1, 1]] * 4); uv.extend([[0, 0], [0, 1], [.02, 1], [.02, 0]]); t.extend([(i, i + 1, i + 2), (i, i + 2, i + 3)])
    if kit.LV < 2:
        k = int(round(L / sp)); w = lod(.0085, .015)
        for i in range(-int(H / sp) - 1, k + 1):
            for s in (0, 1):
                x0 = i * sp; pts = [(x0, 0.), (x0 + H, H)]; lo = max(0, -x0); hi = min(H, L - x0)
                if hi - lo > .02: a, b = (x0 + lo, lo), (x0 + hi, hi); f = (lambda q: (q[0] - L / 2, q[1], 0)) if s == 0 else (lambda q: (L / 2 - q[0], q[1], 0)); rib(f(a), f(b), w)
    else:
        for y in np.linspace(.1, H - .1, 6): rib((-L / 2, y, 0), (L / 2, y, 0), .05)
    for y in (0.02, H - .02): rib((-L / 2, y, .001), (L / 2, y, .001), .03 if kit.LV < 2 else .05)
    v = np.array(v); v[:, 2] += .10 * np.sin(v[:, 1] / H * np.pi) + 0 * v[:, 0]; g.raw(v, n, uv, t, FAB, c); g.move(0, .06, .02)
    for x in (-1., 1.): g += rod((x, -.5, 0), (x, 2.05, 0), .017, lod(8, 5, 3), P, YEL, True); g += foot(.2, .06, .12).move(x, 0, 0) if kit.LV < 2 else G()
    return g.rot('x', 6)
def pad():
    """Crash mat round a lift tower: fits a 0.60 m radius, 2.2 m high"""
    g = G(); n = lod(10, 10, 6); R0, R1, H = .6, .84, 2.2; q = lod(5, 2, 1)
    for i in range(n):
        a0, a1 = [(i + e) / n * 2 * np.pi for e in (.03, .97)]; am = (a0 + a1) / 2
        def f(u, v, a0=a0, a1=a1):   # stuffed cushion
            b = (np.abs(np.sin(u * np.pi)) ** .35) * (np.abs(np.sin(np.clip(v, .001, .999) * np.pi)) ** .22); a = a0 + (a1 - a0) * u; r = R0 + .06 + (R1 - R0 - .06) * b + .008 * np.sin(v * 22) * b; return np.stack([np.sin(a) * r, .12 + v * H, np.cos(a) * r], -1)
        g += grid(f, lod(7, 4, 1), lod(12, 5, 1), FAB, BLUE if i % 2 else WHT, lambda u, v: np.stack([u * .5, -v * H], -1))
    g += lathe([(R1 - .08, .12 + H - .01), (R0 - .1, .12 + H)], lod(30, 14, 8), FAB, BLUE)
    for y in (.6, 1.25, 1.9): g += lathe([(R1 + .004, y - .03), (R1 + .012, y), (R1 + .004, y + .03)], lod(30, 14, 8), RUB, BLK) if kit.LV < 2 else G()
    g += lathe([(R1 - .05, 2.3), (R0 + .12, 2.42), (R0 - .1, 2.44)], lod(26, 12, 6), SNOW, W, 180); g += mound(1.6, .42, 1.1, lod(24, 12, 6), lod(7, 4, 2), .5, 1.); return g
def gun():
    """Fan snow gun on a post, muzzle to +z"""
    g = G(); n = lod(32, 16, 8); G_ = hexc('#d9a21b'); b = G()
    prof = [(.30, -.55), (.40, -.50), (.43, -.40), (.40, -.28), (.37, -.1), (.36, .45), (.385, .5), (.385, .56), (.335, .56), (.33, .3)]; b += lathe(prof, n, P, G_, 40); b += lathe([(.33, .3), (0, .28)], n, RUB, (.01,) * 3)
    if kit.LV < 2:
        for r, m in ((.405, 0), ): b += lathe([(r + .03, .40), (r + .03, .5), (r - .02, .5), (r - .02, .4), (r + .03, .4)], n, POL, W, 30)
        for i in range(lod(24, 0)): b += cyl(.012, .009, .035, 6, GALV).move(.415, .5, 0).rot('y', i * 15)
        b += cyl(.09, .13, .22, lod(16, 8), RUB, (.03,) * 3, .02).move(0, .3, 0)
        for i in range(lod(9, 5)): b += boxat(.012, .10, .26, .2, 0, 0, GALV, (.8,) * 3, .003).rot('y', 0).move(0, .38, 0).rot('y', i * 360 / lod(9, 5))
        for r in np.linspace(.08, .3, lod(5, 2)): b += lathe([(r, -.555), (r + .006, -.56), (r + .012, -.555)], lod(20, 10), GALV, (.6,) * 3)
        for i in range(lod(8, 4)): b += rod((.05, -.555, 0), (.32, -.555, 0), .006, 4, GALV).rot('y', i * 360 / lod(8, 4))
    b.rot('x', 62).move(0, 3.05, 0); g += b   # muzzle up and forward
    g += lathe([(.13, -1.4), (.10, 2.2)], lod(14, 8, 5), GALV); g += foot(.9, .3, .7)
    if kit.LV < 2:
        g += cyl(.16, .16, .12, 14, P, BLK, .01).move(0, 2.2, 0)
        for s in (-1, 1): g += pipe([(0, 2.34, 0), (s * .3, 2.4, 0), (s * .47, 2.62, 0), (s * .47, 3.05, 0)], .035, lod(8, 5), P, BLK, .12, 3); g += cyl(.06, .06, .06, 10, GALV).rot('z', 90).move(s * .5 + .03, 3.05, 0)
        g += boxat(.42, .55, .26, .0, 1.55, -.24, P, hexc('#c9cccb'), .025); g += boxat(.30, .34, .01, 0, 1.6, -.375, P, BLK, .004); g += pipe([(.1, 1.3, -.2), (.25, .7, -.35), (.22, .02, -.8), (.3, -.1, -1.6)], .04, lod(8, 5), FAB, hexc('#b23a1f'), .15, 4); g += pipe([(-.1, 1.3, -.2), (-.2, .5, -.3), (-.3, -.05, -1.2)], .02, 6, RUB, BLK, .12, 3)
        g += pipe([(.12, 1.8, -.2), (.2, 2.4, -.3), (.2, 2.85, -.35)], .016, 5, RUB, BLK, .1, 3)
        for i in range(lod(9, 0)): g += rod((-.18, .8 + i * .16, .02), (.18, .8 + i * .16, .02), .01, 5, GALV)
        g += cap(.5, .5, .07, nu=8, nv=8, over=0, sag=.08, e=.2).move(0, 3.44, -.1) if kit.LV == 0 else G()
    return g
def sign():
    """Trail sign. The face is blank: the board is 2.0 x 0.62 m, centred at y 1.95, z +0.075"""
    g = G()
    for s in (-1, 1): g += boxat(.15, 3.1, .15, s * .82, 1.05, 0, BEAM, W, .012); g += cap(.15, .15, .07, 6, 6, over=.02, e=.06).move(s * .82, 2.6, 0) if kit.LV < 2 else G()
    g += boxat(2.0, .62, .06, 0, 1.95, .105 - .06, P, hexc('#1d3a2c'), .01); g += foot(.6, .16, .4).move(-.82, 0, 0); g += foot(.6, .16, .4).move(.82, 0, 0); g += cap(2.0, .075, .07, lod(16, 8, 4), 4, over=.02, e=.04).move(0, 2.26, .045)
    if kit.LV < 2:
        for s in (-1, 1):
            g += boxat(2.04, .045, .075, 0, 1.95 + s * .315, .045, BEAM, W, .006); g += boxat(.045, .62, .075, s * 1.0, 1.95, .045, BEAM, W, .006)
            for y in (1.78, 2.12): g += cyl(.016, .016, .012, 8, POL).rot('x', 90).move(s * .82, y, .076) if kit.LV == 0 else G()
        g += boxat(1.7, .09, .07, 0, 1.2, 0, BEAM, W, .01)
    return g
# Park features: modules along z, sliding surface at y = 0 on the centre line
def rail_mid():
    g = pipe([(0, -.045, -.6), (0, -.045, .6)], .045, lod(14, 8, 5), POL, W, cap=False); g.v[:, 0] *= 3.2; g.n = nrm(g.n * [1 / 3.2, 1, 1])   # wide flat-oval bar
    g += boxat(.05, .12, 1.2, 0, -.14, 0, P, hexc('#c02a63'), .004); g += rod((0, -.24, -.6), (0, -.24, .6), .028, lod(8, 5, 3), P, hexc('#c02a63')); return g
def rail_end():   # goes on at +z, bends down into the snow
    g = pipe([(0, -.045, 0), (0, -.05, .25), (0, -.16, .52), (0, -.42, .68), (0, -1.0, .72)], .045, lod(14, 8, 5), POL, W, .12, 4); g.v[:, 0] *= 3.2; g.n = nrm(g.n * [1 / 3.2, 1, 1]); return g
def leg_mod():   # 1 m tall: stretch down in y
    g = boxat(.09, 1., .09, 0, -.5, 0, P, BLK, .008); g += boxat(.42, .03, .3, 0, -.985, 0, GALV, W, .004) if kit.LV < 2 else G(); g += rod((0, -.05, 0), (.0, -.95, .28), .02, 5, P, BLK) if kit.LV == 0 else G(); return g
def box_mid():
    g = boxat(1.0, .022, 1.8, 0, -.011, 0, P, hexc('#e9ecee'), .0); g += boxat(1.02, .36, 1.8, 0, -.215, 0, PLANK, hexc('#8fb4ff'), .0, grain=(0, 0, 1))
    for s in (-1, 1): g += rod((s * .52, -.03, -.9), (s * .52, -.03, .9), .032, lod(10, 6, 4), POL)
    for z in (-.6, 0, .6): g += boxat(1.08, .30, .07, 0, -.23, z, BEAM, W, .008) if kit.LV < 2 else G()
    return g
def box_end():
    g = boxat(1.1, .40, .05, 0, -.22, .025, P, hexc('#1f5fc4'), .012); g += rod((-.55, -.03, .02), (.55, -.03, .02), .034, lod(10, 6, 4), POL, cap=True); return g
def log_mid():   # 2.4 m, both ends match, so it repeats
    L = 2.4; n = lod(20, 10, 6); k = lod(16, 6, 2)
    def f(u, v): a = v * 2 * np.pi; z = u * L; b = 2 * np.pi * u; r = .315 + .012 * np.sin(b + a) + .010 * np.sin(b * 2 + a * 3) + .008 * np.sin(a * 5); return np.stack([np.sin(a) * r, np.cos(a) * r - .315, z - L / 2], -1)
    g = grid(f, k, n, BARK, (1.25, 1.1, 1.), lambda u, v: np.stack([v * 1.98, u * L], -1), flip=True)
    def s(u, v): a = (v - .5) * 1.75; r = .33 + .045 * np.cos((v - .5) * np.pi) ** .6 * (1 + .25 * np.sin(u * 2 * np.pi * 2) * np.sin(v * 6)); r = np.where((v < .01) | (v > .99), .318, r); return np.stack([np.sin(a) * r, np.cos(a) * r - .335, (u - .5) * L], -1)
    g += grid(s, k, lod(8, 5, 3), SNOW, W, flip=True)
    if kit.LV == 0:
        for z, a in ((-.7, 70), (.2, -105), (.85, 95)): g += cyl(.055, .04, .12, 8, BARK, W, capmat=END).move(0, .29, 0).rot('z', a).move(0, -.315, z)
    return g
def log_end():
    n = lod(20, 10, 6); g = lathe([(.315, 0), (.30, .05), (0, .055)], n, BARK, W, 20, mats=[BARK, END]).rot('x', 90).move(0, -.315, 0); return g
def log_leg():
    g = G()
    for s in (-1, 1): g += cyl(.11, .11, 1.25, lod(10, 6, 4), BARK, W, capmat=END).move(0, -.55, 0).rot('z', s * 38).move(0, -.72, 0) if kit.LV < 2 else boxat(.12, 1.1, .2, s * .2, -.75, 0, BARK, W, 0).rot('z', 0)
    return g
def mods(parts):   # several nodes in one file: name.lodN
    out, nm = [], []
    for i in range(3):
        for k, f in parts: kit.LV = i; seed(7); out.append(f()); nm.append(f'{k}.lod{i}')
    kit.LV = 0; return out, nm
DEFS = {'start-gate': (start, 1.2, 0, 'Posts at x +-3.4, clear height 4.0 m, opening faces both ways', {'clock': [2.55, 3.72, .165]}),
        'finish-leg': (leg, 1.6, 0, 'One leg of the finish arch: put at x +-(w)', None), 'finish-beam': (beam, 1.4, None, 'Middle 12 m of the arch at its real height: put at x 0. The clock face is a separate-looking lit text on both sides', {'clock': {'centre': [0, 5.12, .138], 'size': [3.3, .8], 'both': True}}), 'finish-span': (span, 1.2, None, '2 m filler for the beam: repeat from x +-6 outwards to the legs, scaling x a little to fit', None),
        'marker-red': (marker(ORG), .5, 0, 'Course edge pole, faces +-z', None), 'marker-blue': (marker(BLUE), .5, 0, 'Course edge pole, faces +-z', None), 'gate-red': (gate(RED), .6, 0, 'Giant slalom panel', None), 'gate-blue': (gate(BLUE), .6, 0, 'Giant slalom panel', None), 'slalom-red': (pole(RED), .5, 0, 'Slalom pole', None), 'slalom-blue': (pole(BLUE), .5, 0, 'Slalom pole', None),
        'jump-flag': (jumpflag((1., 1., 1.)), .6, 0, 'White cloth: tint per instance for the jump size. Flies to +x', None), 'b-net': (net, .5, 0, 'Safety net, 4 m along x, repeats. Two-sided. Leans to +z', {'length': 4}), 'tower-pad': (pad, 1., 0, 'Crash mat for lift towers near the course: same origin as the tower', None), 'snow-gun': (gun, 1., 0, 'Fan gun on a post', {'muzzle': [0, 3.3, .5]}), 'trail-sign': (sign, .8, 0, 'Blank face for your own lettering', {'face': {'centre': [0, 1.95, .078], 'size': [1.95, .57]}}),
        'rail': ((('mid', rail_mid), ('end', rail_end), ('leg', leg_mod)), .4, None, 'Nodes mid.lodN, end.lodN, leg.lodN. mid is 1.2 m along z (repeat), end goes on at +z (turn for the other end), leg is 1 m tall: scale y. Sliding surface y 0', None), 'box': ((('mid', box_mid), ('end', box_end), ('leg', leg_mod)), .4, None, 'Nodes as rail. mid is 1.8 m along z, 1.1 m wide', None), 'log': ((('mid', log_mid), ('end', log_end), ('leg', log_leg)), .5, None, 'Nodes as rail. mid is 2.4 m along z and repeats, radius 0.315', None)}
if __name__ == '__main__':
    want = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
    for k, (fn, d, gr, notes, at) in DEFS.items():
        if want and k not in want: continue
        ls, nm = mods(fn) if isinstance(fn, tuple) else (levels(fn), None)
        for g in ls: ao(g, d, 32, gr)
        write(k, ls, notes, at, 4, nm)
