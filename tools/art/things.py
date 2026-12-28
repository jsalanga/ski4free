"""Things around the lodges: ski rack, bench, lamp, snowmobile, groomer.   sh tools/art/bl.sh tools/art/things.py [names]"""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *; import kit
from course import foot, RED, BLUE, NAVY, WHT, BLK, YEL, ORG
IRON = (.05, .05, .055); SK = [hexc(c) for c in ('#c9352b', '#2a6fc9', '#e7e4da', '#1b1d22', '#e79a1e', '#2f9a78', '#7a4bb0')]
def ski(col, L=1.72):
    g = G(); z = [(0, -.012), (.2, 0), (L * .5, .012), (L - .22, .0), (L - .08, .03), (L, .085)]; w = [.045, .052, .04, .055, .045, .008]; n = lod(3, 2, 1); z = np.array(z)
    def f(u, v): y = np.interp(u, np.linspace(0, 1, 6), z[:, 0]); return np.stack([(v * 2 - 1) * np.interp(u, np.linspace(0, 1, 6), w), y, np.interp(u, np.linspace(0, 1, 6), z[:, 1])], -1)
    m = lod(10, 5, 3); uv = lambda u, v: np.stack([v * .1, -u * L], -1); g += grid(f, m, 1, P, col, uv); q = grid(f, m, 1, P, (.05,) * 3, uv, flip=True); g += q.move(0, 0, -.014); g += boxat(.055, .32, .05, 0, L * .46, .03, RUB, BLK, .01) if kit.LV < 2 else G(); return g
def rack():
    """Timber rack, 2.6 m, with skis, poles and two boards"""
    g = G()
    for s in (-1, 1): g += box(.12, 1.5, .12, BEAM).move(0, .75, 0).rot('x', 12).move(s * 1.25, -.1, .22); g += box(.12, 1.5, .12, BEAM).move(0, .75, 0).rot('x', -14).move(s * 1.25, -.1, -.3); g += boxat(.1, .1, .8, s * 1.25, .16, -.04, BEAM)
    g += boxat(2.8, .13, .10, 0, 1.18, .02, BEAM); g += boxat(2.8, .10, .24, 0, .20, .24, BEAM); g += cap(2.8, .1, .06, lod(16, 8, 3), 4, over=.01, e=.05, noise=.5).move(0, 1.245, .02)
    if kit.LV == 0: g += sum_([rod((-1.2 + i * .16, 1.2, .06), (-1.2 + i * .16, 1.24, .17), .012, 5, POL) for i in range(16)])
    x = -1.1; r = np.random.default_rng(6)
    for i in range(9):
        c = SK[int(r.integers(7))]; L = r.uniform(1.58, 1.85)
        if i in (3, 7): b = grid(lambda u, v, L=L: np.stack([(v * 2 - 1) * (.148 - .018 * np.sin(u * np.pi)) * np.clip(1 - np.abs(np.cos(u * np.pi)) ** 14, 0, 1) ** .55, (.5 - .5 * np.cos(u * np.pi)) * 1.55, .05 * np.abs(np.cos(u * np.pi)) ** 8], -1), lod(20, 10, 5), lod(4, 2, 1), P, c, lambda u, v: np.stack([v * .3, -u * 1.55], -1)); q = b.copy(); q.t = q.t[:, ::-1]; q.n = -q.n; q.c = q.c * .3; b += q.move(0, 0, -.012); g += b.rot('x', -8).move(x + .1, .22, .30); x += .36; continue
        for s in (-1, 1): g += ski(c, L).rot('z', s * .8).rot('x', -8 + s * .4).move(x + s * .045, .22, .29)
        if kit.LV < 2 and i % 2 == 0: px = x + .12; g += rod((px, .1, .36), (px + .02, 1.32, .16), .008, 5, P, SK[int(r.integers(7))]); g += cyl(.016, .014, .13, 6, RUB, BLK).move(px + .02, 1.3, .16)
        x += .23
    g += foot(.4, .12, .2).move(-1.25, 0, 0); g += foot(.45, .14, .2).move(1.25, 0, .05); return g
def sum_(l):
    g = G()
    for x in l: g += x
    return g
def bench():
    g = G()
    for i in range(3): g += boxat(1.8, .05, .13, 0, .46, -.02 + i * .145, PLANK, (1.35, 1.2, 1.05), .01, grain=(1, 0, 0))
    for i in range(2): g += box(1.8, .13, .04, PLANK, (1.35, 1.2, 1.05), .01, grain=(1, 0, 0)).rot('x', -10).move(0, .68 + i * .17, -.13 - i * .03)
    for s in (-1, 1): g += pipe([(s * .7, -.1, .3), (s * .7, .43, .3), (s * .7, .43, -.06), (s * .7, .95, -.17)], .025, lod(8, 5, 3), P, IRON, .06, 3); g += rod((s * .7, .43, -.04), (s * .7, -.1, -.2), .025, lod(8, 5, 3), P, IRON)
    g += cap(1.78, .42, .13, lod(14, 7, 3), lod(8, 5, 4), over=.0, e=.16, noise=.4).move(0, .485, .12); g += drift_(1.5); return g
def drift_(w): return mound(w * .5, .10, .12, lod(16, 9, 5), 3, 0, 1).scale(1, 1, .45).move(0, 0, -.1)
def lamp():
    """Village lamp, 3.6 m"""
    g = cyl(.10, .085, .5, lod(12, 8, 5), P, IRON, .015).move(0, -.02, 0); g += cyl(.045, .035, 2.7, lod(12, 7, 4), P, IRON).move(0, .45, 0); g += lathe([(.036, 3.1), (.07, 3.13), (.07, 3.16), (.03, 3.2)], lod(12, 7, 4), P, IRON); g += cyl(.085, .125, .34, lod(6, 6, 4), LIT, (1, .70, .34)).move(0, 3.2, 0)
    if kit.LV < 2:
        for i in range(6): a = i * math.pi / 3; g += rod((math.sin(a) * .087, 3.2, math.cos(a) * .087), (math.sin(a) * .128, 3.54, math.cos(a) * .128), .008, 4, P, IRON)
        g += foot(.45, .16, .25)
    g += lathe([(.17, 3.54), (.05, 3.68), (0, 3.70)], 6, P, IRON); g += lathe([(.175, 3.56), (.15, 3.66), (.06, 3.75), (0, 3.77)], lod(12, 8, 5), SNOW, W, 180); return g
def loft(rows, mat, col, seg=None, closed=True, crease=None):
    """Smooth body through cross-sections: list of (z, half width, bottom y, top y, roundness)"""
    m = seg or lod(16, 8, 5); R = np.array(rows, float); e = R[[0, -1]].copy(); y = (e[:, 2] + e[:, 3]) / 2; e[:, 1] = .002; e[:, 2] = y - .001; e[:, 3] = y + .001; R = np.r_[e[:1], R, e[1:]]
    def f(u, v):
        t = u * (len(R) - 1); k = lambda i: np.interp(t, np.arange(len(R)), R[:, i]); a = v * 2 * np.pi; p = 2 / k(4); c, s = np.sin(a), np.cos(a); return np.stack([np.sign(c) * np.abs(c) ** p * k(1), (k(2) + k(3)) / 2 + np.sign(s) * np.abs(s) ** p * (k(3) - k(2)) / 2, k(0)], -1)
    n = lod((len(R) - 1) * 3, (len(R) - 1) * 2, len(R) - 1); return grid(f, n, m, mat, col, lambda u, v: np.stack([v * 2, u * 3], -1), flip=True)
def track(L, r, w, z0=0., y0=0.):   # endless belt with cleats, running along z
    g = G(); n = lod(8, 5, 2); path = [(z0 + L / 2 + r * math.sin(a), y0 + r + r * math.cos(a)) for a in np.linspace(0, math.pi, n + 1)] + [(z0 - L / 2 - r * math.sin(a), y0 + r - r * math.cos(a)) for a in np.linspace(0, math.pi, n + 1)]; q = np.array(path); g += extrude([(a, b) for a, b in q], w, RUB, BLK, .01, crease=60).rot('y', -90)
    if kit.LV < 2:
        P2 = np.r_[q, q[:1]]; s = np.r_[0, np.cumsum(np.hypot(*np.diff(P2, axis=0).T))]; k = int(s[-1] / lod(.16, .4))
        for i in range(k): d = (i + .5) * s[-1] / k; z, y = np.interp(d, s, P2[:, 0]), np.interp(d, s, P2[:, 1]); z2, y2 = np.interp(d + .02, s, P2[:, 0]), np.interp(d + .02, s, P2[:, 1]); g += box(w * .98, .035, .05, RUB, (.045,) * 3, 0).rot('x', math.degrees(math.atan2(y2 - y, -(z2 - z)))).move(0, y, z)
    return g
def sled():
    """Patrol snowmobile, front to +z"""
    g = track(1.35, .17, .40, -.45, .0); g += loft([(-1.25, .20, .42, .60, 3), (-.9, .23, .40, .66, 3), (-.3, .24, .38, .68, 3), (.05, .22, .36, .74, 3)], RUB, (.045, .045, .05)); g += loft([(-.15, .24, .32, .72, 3), (.15, .36, .26, .92, 3), (.5, .42, .24, .92, 2.6), (.85, .36, .25, .74, 2.6), (1.12, .22, .28, .54, 2.4), (1.2, .08, .32, .44, 2.2)], P, RED); g += loft([(.42, .24, .8, 1.0, 2.2), (.62, .22, .8, .99, 2.2), (.86, .10, .74, .82, 2.2)], P, BLK)
    g += grid(lambda u, v: np.stack([(u * 2 - 1) * (.27 - .10 * v), .92 + v * .30, .62 - v * .20 - .10 * (u * 2 - 1) ** 2], -1), lod(8, 4, 2), 2, GLASS, (.05, .07, .09), flip=True); q = grid(lambda u, v: np.stack([(u * 2 - 1) * (.27 - .10 * v), .92 + v * .30, .615 - v * .20 - .10 * (u * 2 - 1) ** 2], -1), lod(8, 4, 2), 2, GLASS, (.05, .07, .09)); g += q
    for s in (-1, 1):
        g += boxat(.30, .05, 1.35, s * .36, .24, -.35, RUB, (.05,) * 3, .01)   # running boards
        g += grid(lambda u, v, s=s: np.stack([s * .46 + (v - .5) * .13, .02 + .16 * np.clip((u - .72) / .28, 0, 1) ** 2, .15 + u * 1.15], -1), lod(9, 5, 3), 1, RUB, BLK, flip=True); g += grid(lambda u, v, s=s: np.stack([s * .46 + (v - .5) * .13, -.0 + .16 * np.clip((u - .72) / .28, 0, 1) ** 2, .15 + u * 1.15], -1), lod(9, 5, 3), 1, RUB, BLK)
        if kit.LV < 2: g += pipe([(s * .46, .03, .55), (s * .46, .16, .72), (s * .46, .03, .9)], .014, 5, P, IRON); g += rod((s * .46, .1, .7), (s * .28, .55, .5), .03, lod(8, 5), P, IRON); g += rod((s * .46, .12, .72), (s * .2, .34, .72), .018, 5, P, IRON); g += pipe([(0, .95, .28), (s * .16, 1.04, .22), (s * .36, 1.05, .12)], .015, 6, P, IRON); g += pipe([(s * .25, 1.045, .18), (s * .38, 1.05, .11)], .021, 7, RUB, BLK); g += boxat(.13, .06, .03, s * .15, .70, .99, LIT, (1, .96, .85), .01).rot('y', 0)
    g += pipe([(-.18, .58, -1.2), (-.18, .78, -1.32), (.18, .78, -1.32), (.18, .58, -1.2)], .016, 6, P, IRON, .06, 3) if kit.LV < 2 else G(); g += boxat(.34, .12, .03, 0, .5, -1.27, P, RED, .01); g += cap(.42, .85, .05, lod(8, 5, 4), lod(10, 6, 4), over=0, e=.16, noise=.6).move(0, .665, -.65); return g
def groomer():
    """Snow groomer, front to +z: blade, cab, tracks 4.2 m wide, tiller with corduroy comb"""
    body = hexc('#c3271c'); g = G()
    for s in (-1, 1):
        g += track(4.0, .47, 1.35, 0, -.03).move(s * 1.35, 0, 0)
        if kit.LV < 2:
            for i in range(6): g += cyl(.30, .30, .12, lod(18, 9), P, body).rot('z', 90).move(s * 2.05 + .06, .45, -1.7 + i * .68); g += cyl(.1, .1, .15, 8, RUB, BLK).rot('z', 90).move(s * 2.05 + .075, .45, -1.7 + i * .68)
        else: g += boxat(.06, .5, 4., s * 2.04, .45, 0, P, body, 0)
        g += boxat(1.4, .05, 3.9, s * 1.35, 1.1, -.05, P, BLK, .015); g += cap(1.3, 1.6, .14, lod(12, 6, 4), lod(12, 6, 4), over=0, e=.4).move(s * 1.35, 1.125, -1.1)
    g += boxat(1.5, .9, 4.4, 0, .95, -.1, P, (.06,) * 3, .05); g += loft([(-2.25, 1.0, 1.1, 1.85, 5), (-2.1, 1.15, 1.1, 2.0, 5), (-.2, 1.15, 1.1, 2.0, 5), (-.05, 1.1, 1.1, 1.95, 5)], P, body)
    # Cab, leaning forward, glass all round
    rows = [(1.15, 1.02, -.1, 1.72), (1.85, 1.08, -.18, 1.88), (2.95, .98, -.10, 1.62), (3.12, .88, 0, 1.4)]
    for i in range(3):
        (y0, w0, a0, b0), (y1, w1, a1, b1) = rows[i], rows[i + 1]; m, c = ((P, body), (GLASS, (.03, .045, .055)), (P, WHT))[i]
        for v, o in (([[-w0, y0, b0], [w0, y0, b0], [w1, y1, b1], [-w1, y1, b1]], (0, .15, 1)), ([[w0, y0, b0], [w0, y0, a0], [w1, y1, a1], [w1, y1, b1]], (1, .1, 0)), ([[w0, y0, a0], [-w0, y0, a0], [-w1, y1, a1], [w1, y1, a1]], (0, .05, -1)), ([[-w0, y0, a0], [-w0, y0, b0], [-w1, y1, b1], [-w1, y1, a1]], (-1, .1, 0))): v = np.array(v); n = nrm(np.cross(v[1] - v[0], v[2] - v[0])); g.raw(v, [n] * 4, planar(v, [n] * 4, m, off=(0, 0)), [(0, 1, 2), (0, 2, 3)], m, c)
    y, w, a, b = rows[3]; g.raw([[-w, y, a], [-w, y, b], [w, y, b], [w, y, a]], [[0, 1, 0]] * 4, [[0, 0], [0, 1], [1, 1], [1, 0]], [(0, 1, 2), (0, 2, 3)], P, WHT)
    if kit.LV < 2:
        (y0, w0, a0, b0), (y1, w1, a1, b1) = rows[1], rows[2]
        for s in (-1, 1): g += rod((s * w0, y0, b0), (s * w1, y1, b1), .045, 6, P, BLK); g += rod((s * w0, y0, a0), (s * w1, y1, a1), .045, 6, P, BLK); g += rod((s * w0, y0, .75), (s * w1, y1, .75), .04, 6, P, BLK); g += pipe([(s * 1.0, 2.7, 1.55), (s * 1.42, 2.6, 1.7), (s * 1.42, 2.2, 1.7)], .018, 5, P, IRON); g += boxat(.2, .36, .05, s * 1.42, 2.3, 1.72, P, BLK, .015)
        g += boxat(1.7, .12, .1, 0, 3.2, 1.3, P, BLK, .01); g += sum_([boxat(.17, .10, .04, -.66 + i * .33, 3.21, 1.36, LIT, (1, .96, .85), .01) for i in range(5)]); g += cyl(.07, .06, .12, 10, LIT, (1, .42, .05)).move(.5, 3.2, .3)
        for s in (-1, 1): g += boxat(.22, .12, .05, s * .7, 1.42, 1.86, LIT, (1, .96, .85), .015); g += rod((s * .55, .75, 1.9), (s * .75, .55, 3.1), .08, lod(10, 6), P, BLK); g += rod((s * .3, 1.0, 1.9), (s * .5, .95, 3.0), .045, 7, POL)
        g += cyl(.09, .09, 1.1, 10, GALV, (.5,) * 3).move(.85, 1.95, -.6)
        for i in range(lod(6, 0)): g += boxat(1.5, .03, .02, 0, 1.3 + i * .1, -2.28, P, BLK, 0)
    f = lambda u, v: np.stack([(u * 2 - 1) * (2.45 + 0 * v), .08 + v * 1.05, 3.45 - .30 * np.sin(v * np.pi) + .1 * v - .55 * np.clip(np.abs(u * 2 - 1) - .72, 0, 1) * -1.6], -1); uv = lambda u, v: np.stack([u * 5, v], -1); g += grid(f, lod(14, 8, 6), lod(6, 3, 1), P, (.07, .07, .075), uv, flip=True); bk = grid(f, lod(14, 8, 6), lod(6, 3, 1), P, body, uv); g += bk.move(0, 0, -.05); g += boxat(3.4, .12, .12, 0, 1.12, 3.42, P, body, .02)
    # Tiller, hood and comb
    g += boxat(4.9, .34, .55, 0, .48, -3.2, P, body, .06); g += cyl(.2, .2, 4.7, lod(12, 7, 5), P, BLK).rot('z', 90).move(2.35, .25, -3.25)
    for s in (-1, 1): g += rod((s * .5, .9, -2.2), (s * .7, .55, -3.0), .07, lod(8, 5, 3), P, BLK)
    g += grid(lambda u, v: np.stack([(u * 2 - 1) * 2.45, .36 - .34 * v + .02 * np.sin(u * 2 * np.pi * 40) * v * (kit.LV == 0), -3.45 - .75 * v], -1), lod(120, 8, 1), 2, RUB, (.05,) * 3); g += cap(4.7, .5, .12, lod(20, 9, 4), 5, over=0, e=.2).move(0, .65, -3.2); g += cap(1.9, 1.7, .2, lod(14, 7, 4), lod(12, 6, 4), over=0, e=.4).move(0, 1.99, -1.2); g += cap(1.5, .8, .1, 8, 6, over=0, e=.3).move(0, 3.115, .7); return g
DEFS = {'ski-rack': (rack, .8), 'bench': (bench, .8), 'lamp': (lamp, .8), 'snowmobile': (sled, .8), 'groomer': (groomer, 1.6)}
if __name__ == '__main__':
    want = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
    for k, (fn, d) in DEFS.items():
        if want and k not in want: continue
        ls = levels(fn); [ao(g, d, 32, 0.) for g in ls]; write(k, ls, ' '.join((fn.__doc__ or 'Park bench').split()), {'light': [0, 3.37, 0]} if k == 'lamp' else None, 6)
