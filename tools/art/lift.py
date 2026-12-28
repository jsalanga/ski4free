"""Lift set: tower, 4-seat chair, 8-seat gondola cabin, drive station.   sh tools/art/bl.sh tools/art/lift.py [names]"""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *; import kit
RED, BLK, YEL, NAVY, WHT, GRY = hexc('#b3392b'), (.028,) * 3, hexc('#e8ab1c'), hexc('#24344f'), hexc('#e4e6e6'), hexc('#6d747b')
CY, CX = 11.15, 2.45   # rope height and half gauge
def ring_bolts(r, y, n, s=.028, h=.05):
    g = G()
    for i in range(n): a = 360 / n * i; g += cyl(s, s, h, 6, GALV, (.75,) * 3, cap=(0, 1)).move(r, y, 0).rot('y', a)
    return g
def wheel(r=.205, w=.09):   # sheave: rubber tyre, alloy web, hub. Axis along x
    n = lod(20, 10, 6); g = G()
    if kit.LV == 0:
        g += lathe([(r * .8, -w / 2), (r - .012, -w / 2), (r, -w / 2 + .012), (r - .01, 0), (r, w / 2 - .012), (r - .012, w / 2), (r * .8, w / 2)], n, RUB, BLK, 40); g += lathe([(0, w * .55), (r * .26, w * .55), (r * .3, w * .2), (r * .72, w * .2), (r * .8, w * .5)], n, GALV, (.95,) * 3); g += lathe([(r * .8, -w * .5), (r * .72, -w * .2), (r * .3, -w * .2), (r * .26, -w * .55), (0, -w * .55)], n, GALV, (.95,) * 3)
    else: g += cyl(r, r, w, n, RUB, BLK).move(0, -w / 2, 0); g += lathe([(r * .7, w * .56), (0, w * .56)], n, GALV) if kit.LV == 1 else G()
    return g.rot('z', -90)
def train(side):
    """Six sheaves under the rope on rocking beams"""
    g = G(); y = CY - .035 - .205; x = side * CX
    for i in range(6 if kit.LV < 2 else 0): g += wheel().move(x, y, (i - 2.5) * .45)
    if kit.LV == 2: g += boxat(.1, .36, 2.6, x, y, 0, RUB, (.08,) * 3); g += boxat(.12, .16, 1.9, x - side * .1, y - .2, 0, P, RED); return g
    for sx in ((-1, 1) if kit.LV == 0 else (-side,)):
        for i in range(3):   # a pair of wheels on each small beam
            z = (i - 1) * .9; q = [(-.27, .035), (.27, .035), (.29, 0), (.25, -.05), (.07, -.16), (-.07, -.16), (-.25, -.05), (-.29, 0)]; g += extrude([(a, b) for a, b in q], .014, P, RED, .003).rot('y', 90).move(x + sx * .075, y, z)
        g += extrude([(-.98, -.06), (.98, -.06), (.98, -.15), (.2, -.3), (-.2, -.3), (-.98, -.15)], .016, P, RED, .003).rot('y', 90).move(x + sx * .098, y, 0)
    if kit.LV == 0:
        for i in range(6): g += rod((x - .13, y, (i - 2.5) * .45), (x + .13, y, (i - 2.5) * .45), .022, 6, GALV, cap=True)
        for z in (-.9, 0, .9): g += rod((x - .125, y - .1, z), (x + .125, y - .1, z), .028, 6, GALV, cap=True)
        for z in (-1.42, 1.42): g += extrude([(-.05, -.1), (.07, -.1), (.09, .3), (.05, .34), (.03, .06), (-.05, .02)], .05, P, YEL, .004).rot('y', 0 if z > 0 else 180).move(x - side * .02, y, z)   # rope catcher
    g += boxat(.3, .1, .2, x - side * .17, y - .24, 0, P, RED); return g
def rail(pts, h, post=1.1, r=.018, mid=True):   # handrail along a path of floor points
    g = G(); P3 = [V(*p) for p in pts]; n = lod(6, 4, 3)
    for y in ([h, h * .55] if mid else [h]): g += pipe([p + V(0, y, 0) for p in P3], r, n, GALV, W, .06, 2, cap=False)
    for a, b in zip(P3, P3[1:]):
        L = np.linalg.norm(b - a); k = max(1, round(L / post))
        for i in range(k + 1): q = a + (b - a) * i / k; g += rod(q, q + V(0, h, 0), r, n, GALV)
    return g
def tower():
    g = G(); n = lod(28, 14, 7); r = lambda y: .56 - (.56 - .38) * y / 10.9
    g += lathe([(1.0, -2.6), (1.0, .42), (.95, .47), (.62, .5)], lod(28, 12, 6), CONC, W, 40)
    g += mound(2.5, .52, 1.9, lod(28, 14, 6), lod(8, 4, 2), .5, 2.) .move(0, .16, 0)
    g += cyl(.8, .8, .05, n, GALV, cap=(0, 1)).move(0, .48, 0); g += ring_bolts(.7, .53, lod(16, 8, 1), .032, .09) if kit.LV < 2 else G()
    g += lathe([(r(0), .5), (r(5.5), 5.55), (r(10.9), 10.9)], n, GALV)
    if kit.LV < 2:
        for a in range(8 if kit.LV == 0 else 0): g += extrude([(0, 0), (.2, 0), (.03, .34), (0, .34)], .018, GALV, W, .003).move(r(0) - .01, .52, 0).rot('y', a * 45 + 22)
        g += lathe([(r(5.5), 5.49), (r(5.5) + .1, 5.49), (r(5.5) + .1, 5.545), (r(5.5) + .1, 5.6), (r(5.5), 5.6)], n, GALV, (.85,) * 3); g += ring_bolts(r(5.5) + .06, 5.6, 18, .02, .03) if kit.LV == 0 else G()
        g += cyl(.44, .44, .03, n, GALV, cap=(1, 1)).move(0, 10.9, 0)
    # Crossarm: tapered box beam with end plates
    q = [(-2.28, 10.42), (-2.28, 10.70), (-.5, 10.92), (.5, 10.92), (2.28, 10.70), (2.28, 10.42), (.55, 10.34), (-.55, 10.34)]; g += extrude(q, .34, GALV, (.92,) * 3, .012)
    if kit.LV == 0:
        for s in (-1, 1):
            g += extrude([(a * s, b) for a, b in ((.36, 10.36), (1.0, 10.40), (.36, 9.75))], .02, GALV, W, .003); g += boxat(.03, .42, .5, s * 2.28, 10.56, 0, GALV)
            for z in (-.19, .19):
                for y in (10.42, 10.7): g += rod((s * 2.29, y, z), (s * 2.33, y, z), .022, 6, GALV, cap=True)
    for s in (-1, 1): g += train(s)
    if kit.LV < 2:   # catwalks beside the sheaves, on the inside where the hangers do not pass
        for s in (-1, 1):
            x = s * 1.78; y = 10.0; g += boxat(.55, .03, 2.9, x, y, 0, GALV, (.55,) * 3, .004)
            for e in (-1, 1): g += boxat(.045, .1, 2.94, x + e * .28, y, 0, GALV, W, .006)
            if kit.LV == 0:
                for z in np.arange(-1.3, 1.31, .2): g += boxat(.5, .012, .03, x, y + .021, z, GALV, W, 0)
            for z in (-.5, .5): g += rod((x, y, z), (x, 10.5, z * .3), .03, 6, GALV)
            g += rail([(x - s * .27, y, -1.45), (x - s * .27, y, 1.45)], 1.0, 1.45); g += rail([(x - s * .27, y, 1.45), (x + s * .1, y, 1.45)], 1.0) if kit.LV == 0 else G(); g += rail([(x - s * .27, y, -1.45), (x + s * .1, y, -1.45)], 1.0) if kit.LV == 0 else G()
        for s in (-1, 1): g += pipe([(s * .62, 10.8, 0), (s * .62, 12.25, 0), (s * .9, 12.42, 0), (s * 2.62, 12.42, 0)], .06, lod(8, 5), GALV, W, .2, 3); g += rod((s * .62, 11.6, 0), (s * 1.6, 12.4, 0), .04, 6, GALV)
        g += rod((-.62, 12.1, 0), (.62, 12.1, 0), .045, 6, GALV)
        # Ladder up the back, with a safety rail
        z = -.78; lx = .2; top = 10.6
        for s in (-1, 1): g += rod((s * lx, 1.9, z - .02), (s * lx, top + .5, z + .1), .022, lod(6, 4), GALV)
        for y in np.arange(2.1, top, lod(.3, .6)): zz = z - .02 + .12 * (y - 1.9) / (top - 1.4); g += rod((-lx, y, zz), (lx, y, zz), .013, lod(5, 3), GALV)
        for y in (2.6, 5.2, 7.8, 10.2):
            for s in (-1, 1): g += rod((s * lx, y, z + .03), (s * .16, y, -r(y) + .03), .018, 5, GALV)
        g += pipe([(-.05, 10.2, z - .02), (-.05, 1.9, z - .08)], .009, 4, POL) if kit.LV == 0 else G()
        g += pipe([(.33, 10.4, -.3), (.42, 5.5, -.34), (.47, .6, -.36)], .028, lod(6, 4), RUB, (.05,) * 3)   # cable duct
        g += boxat(.34, .5, .2, .54, 1.75, -.2, P, GRY, .012) if kit.LV == 0 else G()
    g += boxat(.56, .78, .02, 0, 3.4, r(3.4) + .035, P, YEL, .006); g += boxat(.44, .3, .006, 0, 3.55, r(3.4) + .047, P, BLK, 0) if kit.LV < 2 else G()   # tower number plate, left blank
    for s in (-1, 1): g += cap(.36, 1.5, .11, over=.02, e=.1, noise=.3, sd=s * 3).rot('y', 90).rot('z', -s * 7).move(s * 1.4, 10.8, 0) if kit.LV < 2 else G()
    g += cap(.6, .5, .16, over=.05, sd=4).move(0, 10.93, 0) if kit.LV < 2 else G(); return g
def chair():
    """Hang point (rope centre) at the origin, riders face +z. The hanger steps outwards (+x) to pass the sheaves"""
    g = G(); n = lod(10, 6, 4); blk = (.04,) * 3
    g += boxat(.13, .16, .34, .03, .0, 0, GALV, (.8,) * 3, .02); g += boxat(.09, .1, .16, .1, -.05, 0, P, blk, .01) if kit.LV < 2 else G()
    g += pipe([(.06, -.03, 0), (.25, -.08, 0), (.28, -.62, 0), (.02, -1.15, 0), (0, -1.98, 0)] if kit.LV < 2 else [(.05, 0, 0), (.27, -.5, 0), (0, -1.98, 0)], .038 if kit.LV < 2 else .045, n, GALV, W, .16, 4)
    if kit.LV < 2: g += lathe([(.05, -2.12), (.062, -2.08), (.062, -1.92), (.05, -1.88)], n, P, blk)
    top = -2.05; seat = -3.15; w = 1.2
    # One bent tube makes the top bar, sides and arm rests
    for s in (-1, 1):
        g += pipe([(0, top, -.12), (s * w, top, -.12), (s * w, -2.75, -.30), (s * w, seat - .02, -.24), (s * w, seat - .06, .3)], .032, n, GALV, W, .22, 5)
        g += pipe([(s * w, -2.72, -.28), (s * (w + .0), -2.74, .26), (s * w, seat - .06, .3)], .026, n, GALV, W, .1, 3) if kit.LV < 2 else G(); g += pipe([(s * w, -2.725, -.16), (s * w, -2.735, .2)], .04, lod(8, 5), RUB, BLK) if kit.LV < 2 else G()
    if kit.LV < 2:
        for y, z in ((seat - .05, -.18), (seat - .06, .26), (-2.52, -.29)): g += rod((-w, y, z), (w, y, z), .024, n, GALV)
    m = 4 if kit.LV < 2 else 1
    for i in range(m):   # padded seats
        cw = 2.32 / m; x = (i - (m - 1) / 2) * cw; pad = lambda pts, L: extrude(pts, L, RUB, (.045, .05, .06), .018 if kit.LV == 0 else .008, crease=50).rot('y', -90)
        g += pad([(-.22, .0), (.10, .015), (.24, .04), (.285, .01), (.27, -.05), (-.2, -.055)] if kit.LV < 2 else [(-.22, 0), (.28, .02), (.27, -.05), (-.2, -.05)], cw - .025).scale(-1, 1, 1).move(x, seat + .05, 0)
        g += extrude([(0, 0), (.045, .02), (.055, .5), (.03, .56), (-.01, .56), (-.03, .5)] if kit.LV < 2 else [(0, 0), (.04, 0), (.04, .56), (0, .56)], cw - .025, RUB, (.045, .05, .06), .014 if kit.LV == 0 else .006, crease=50).rot('y', -90).scale(-1, 1, 1).rot('x', -9).move(x, seat + .12, -.24)
    g += boxat(2.3, .5, .02, 0, -2.76, -.335, P, NAVY, .006).rot('x', 0) if kit.LV < 2 else G()   # painted back shell
    if kit.LV < 2:   # safety bar, lowered, with foot rests
        g += pipe([(-w + .02, -2.4, -.2), (-w + .02, -2.52, .42), (w - .02, -2.52, .42), (w - .02, -2.4, -.2)], .022, n, GALV, W, .12, 3)
        for x in (-.58, .58): g += pipe([(x, -2.52, .42), (x, -3.0, .56), (x, -3.5, .42)], .018, lod(8, 5), GALV, W, .15, 3); g += pipe([(x - .42, -3.5, .42), (x + .42, -3.5, .42)], .024, lod(8, 5), RUB, BLK)
        g += cap(2.2, .1, .035, over=.01, e=.05).move(0, top + .03, -.12) if kit.LV == 0 else G()
    return g
def cabin():
    """Hang point at the origin. Doors on +x"""
    g = G(); LAMP = hexc('#d8dbdc'); n = lod(10, 6, 4); HX, HZ = 1.0, 1.12; y0, y1 = -3.78, -1.66
    g += boxat(.13, .18, .5, .03, 0, 0, GALV, (.8,) * 3, .02); g += pipe([(.06, -.03, 0), (.27, -.1, 0), (.29, -.7, 0), (.04, -1.15, 0), (0, -1.6, 0)], .05, n, GALV, W, .16, 4); g += boxat(.7, .07, 1.5, 0, -1.6, 0, P, BLK, .02)
    per = lod(9, 3, 1); prof = [(-3.78, .80), (-3.70, .90), (-3.45, .955), (-3.02, .985), (-2.98, .985), (-2.6, .985), (-2.2, .955), (-1.98, .92), (-1.94, .91), (-1.80, .83), (-1.70, .70), (-1.66, .5)] if kit.LV < 2 else [(-3.78, .85), (-3.02, .98), (-1.98, .92), (-1.68, .6)]
    def outline(k):   # rounded rectangle, one row per corner angle. Returns points, normals and whether a stretch may be glazed
        R = .26; p, nn = [], []
        for cx, cz, a0 in ((1, 1, 0), (1, -1, 90), (-1, -1, 180), (-1, 1, 270)):
            for i in range(per + 1): a = math.radians(a0 + 90 * i / per); d = V(math.sin(a), math.cos(a)); p.append(V(cx * (HX * k - R), cz * (HZ * k - R)) + d * R); nn.append(d)
        return np.array(p), np.array(nn)
    rows = [outline(k) for _, k in prof]; N = len(rows[0][0]); glaze = (-2.98, -1.98) if kit.LV < 2 else (-3.02, -1.98)
    for i in range(len(prof) - 1):
        ya, yb = prof[i][0], prof[i + 1][0]; win = ya >= glaze[0] - .01 and yb <= glaze[1] + .01
        for j in range(N):
            k = (j + 1) % N; a, b, c, d = [V(rows[q][0][e][0], prof[q][0], rows[q][0][e][1]) for q, e in ((i, j), (i, k), (i + 1, k), (i + 1, j))]; slope = -(prof[i + 1][1] - prof[i][1]) / (yb - ya); sl0 = -(prof[min(i + 1, len(prof) - 1)][1] - prof[max(i - 1, 0)][1]) / (prof[min(i + 1, len(prof) - 1)][0] - prof[max(i - 1, 0)][0]); sl1 = -(prof[min(i + 2, len(prof) - 1)][1] - prof[i][1]) / (prof[min(i + 2, len(prof) - 1)][0] - prof[i][0]); f = lambda q, e, s: V(rows[q][1][e][0], s, rows[q][1][e][1])
            glass = win; col = LAMP if ya > -2.0 or ya < -3.6 else RED if ya < -3.0 else (.02, .025, .03); nn = [f(i, j, sl0), f(i, k, sl0), f(i + 1, k, sl1), f(i + 1, j, sl1)]; v = np.array([a, b, c, d]); L = np.linalg.norm(b - a)
            if L < 1e-6: continue
            g.raw(v, nn, np.c_[[j * .08, j * .08 + L, j * .08 + L, j * .08], [-ya, -ya, -yb, -yb]], [(0, 1, 2), (0, 2, 3)] , GLASS if glass else P, (.035, .05, .065) if glass else col)
    o, _ = outline(.5); yy = prof[-1][0]; oo, _ = outline(prof[-1][1]); g.raw(np.c_[oo[:, 0], np.full(N, yy), oo[:, 1]], np.tile(V(0, 1, 0), (N, 1)), oo, [(0, i, i + 1) for i in range(1, N - 1)], P, LAMP); oo, _ = outline(prof[0][1]); g.raw(np.c_[oo[:, 0], np.full(N, y0), oo[:, 1]], np.tile(V(0, -1, 0), (N, 1)), oo, [(0, i + 1, i) for i in range(1, N - 1)], P, GRY)
    kx = lambda y: HX * np.interp(y, [p[0] for p in prof], [p[1] for p in prof]); kz = lambda y: HZ * np.interp(y, [p[0] for p in prof], [p[1] for p in prof])
    if kit.LV < 2:   # window posts, belt line, door seams, ski racks
        ys = [-3.0, -2.6, -2.2, -1.94]; F = (.05, .055, .06)
        for s in (-1, 1):
            for z in (-.80, 0, .80) : g += pipe([(s * (kx(y) + .004), y, z) for y in ys], .02 if z else .026, lod(6, 4), RUB, F)
            for x in (-.68, .68) if kit.LV == 0 else (): g += pipe([(x, y, s * (kz(y) + .004)) for y in ys], .02, 6, RUB, F)
            for y in (-3.0, -1.96): g += pipe([(*(lambda q: (q[0] * 1.0, y, q[1]))(p),) for p in outline(np.interp(y, [q[0] for q in prof], [q[1] for q in prof]) + .004)[0]] , .016, lod(6, 4), RUB, F, closed=False) if s > 0 else G()
        if kit.LV == 0:
            for z in (-.42, .42): g += pipe([(kx(y) + .003, y, z) for y in (-3.7, -3.45, -3.0, -2.6, -2.2, -1.94)], .008, 4, RUB, F)
            g += boxat(.03, .06, 1.7, kx(-1.9) + .02, -1.9, 0, GALV, W, .008)
        for x in (1, -1) if kit.LV == 0 else (1,):   # outside ski racks
            for z in (-.66, .66):
                g += boxat(.09, .05, .4, x * (kx(-3.35) + .06), -3.42, z, GALV, W, .01); g += boxat(.09, .05, .4, x * (kx(-2.7) + .06), -2.72, z, GALV, W, .01)
                for i in range(3): g += boxat(.018, 1.55, .075, x * (kx(-3) + .07), -2.72, z + (i - 1) * .11, P, [hexc('#2f6fb5'), hexc('#d98f1f'), hexc('#d6d8d5')][i], .006).rot('x', 0)
    g += cap(1.42, 1.66, .13, over=.0, sag=.09, e=.45, noise=.3, sd=2.).move(0, -1.675, 0) if kit.LV < 2 else G(); return g
def bullwheel(R=2.45):
    n = lod(56, 26, 12); g = lathe([(R - .16, .1), (R - .02, .11), (R - .05, .03), (R - .05, -.03), (R - .02, -.11), (R - .16, -.1), (R - .2, 0), (R - .16, .1)], n, P, YEL, 30); g += lathe([(R - .047, .03), (R - .085, 0), (R - .047, -.03)], n, RUB, BLK) if kit.LV == 0 else G(); g += lathe([(0, .26), (.3, .26), (.34, .2), (.34, -.3), (.3, -.36), (0, -.36)], lod(20, 10, 6), P, GRY)
    for i in range(lod(8, 8, 4)): g += extrude([(.3, .17), (R - .17, .09), (R - .17, -.09), (.3, -.24)], .05 if kit.LV < 2 else .1, P, YEL, .008).rot('y', i * 360 / lod(8, 8, 4))
    return g
def station():
    """Fixed-grip drive terminal, 7 x 9 m, ropes enter both ends at y 11.15. Mostly seen from below, so the underside is open and shows the bullwheel and machinery"""
    g = G(); W2, L2 = 3.5, 4.5; HULL, BAND = hexc('#d9dcdb'), RED; n = lod(16, 10, 6)
    # Hood: rounded section swept along z, open underneath
    k = lod(7, 3, 1); sec = []
    for sx in (1, -1):
        c = [(W2 - .55 + .55 * math.sin(a), 11.95 + .55 * math.cos(a)) for a in np.linspace(math.pi / 2, 0, k + 1)]; c = [(W2, 10.62), (W2, 11.22), (W2, 11.24)] + c if kit.LV < 2 else [(W2, 10.62)] + c; sec = c if sx > 0 else sec + [(-x, y) for x, y in c[::-1]]
    sec = np.array(sec); zs = [(-L2, .90, -.1), (-L2 + .12, .955, -.05), (-L2 + .5, 1, 0), (L2 - .5, 1, 0), (L2 - .12, .955, -.05), (L2, .90, -.1)] if kit.LV < 2 else [(-L2, .95, -.05), (L2, .95, -.05)]
    # The last rows of the hood pull in towards both ends
    ring = lambda q: np.c_[sec[:, 0] * q[1], np.where(sec[:, 1] > 11.3, sec[:, 1] + q[2], sec[:, 1]), np.full(len(sec), q[0])]
    d = np.gradient(sec, axis=0); sn = nrm(np.c_[-d[:, 1], d[:, 0]]); sn = sn if sn[0][0] > 0 else -sn
    for inner in (0, 1):
        for a, b in zip(zs, zs[1:]):
            A, B = ring(a), ring(b); s = -(b[1] - a[1]) / (b[0] - a[0]) * W2
            for i in range(len(sec) - 1):
                v = np.array([A[i], A[i + 1], B[i + 1], B[i]]); w = np.array([[*sn[i], s], [*sn[i + 1], s], [*sn[i + 1], s], [*sn[i], s]]); low = max(sec[i][1], sec[i + 1][1]) < 11.23 and abs(sec[i][0]) > 3; q = V(sn[i][0], sn[i][1], 0) * .06; v = v - q if inner else v; t = [(0, 1, 2), (0, 2, 3)]; f = np.cross(v[1] - v[0], v[2] - v[0]) @ w.sum(0) > 0; t = t if f != bool(inner) else [x[::-1] for x in t]
                g.raw(v, -w if inner else w, np.c_[v[:, 2], -v[:, 1] - np.abs(v[:, 0])], t, P, GRY if inner else BAND if low else HULL)
    for e in (-1, 1):   # end walls above the rope slots
        q = ring(zs[0] if e < 0 else zs[-1])[:, :2]; pts = [tuple(p) for p in q if p[1] > 11.3]; pts = [(W2 * .9, 11.42)] + pts + [(-W2 * .9, 11.42)]; g += extrude(pts, .06, P, HULL, .01).move(0, 0, e * (L2 - .03))
        if kit.LV < 2: g += boxat(2.6, .55, .05, 0, 11.82, e * L2, P, NAVY, .015)
        for s in (-1, 1): g += boxat(.5 if s else 0, .8, .06, s * 3.0, 11.02, e * (L2 - .06), P, BAND, .01) if kit.LV < 2 else G()
    g += bullwheel().move(0, CY, 0)
    # Steel frame, gearbox and motor on top of the main beam
    B = GRY
    for s in (-1, 1): g += boxat(.22, .34, 8.4, s * 1.25, 10.42, 0, P, B, .012); 
    if kit.LV < 2:
        for z in (-3.9, -2.5, 2.5, 3.9): g += boxat(6.6, .24, .16, 0, 10.52, z, P, B, .01)
        for s in (-1, 1): g += boxat(.12, .2, 8.4, s * 3.3, 10.52, 0, P, B, .01)
        g += cyl(.46, .4, .5, lod(24, 12), P, hexc('#2c6b4f'), .03).move(0, 9.9, 0); g += cyl(.6, .6, .1, lod(24, 12), GALV, W, .01).move(0, 10.38, 0); g += boxat(.75, .5, .9, 0, 10.02, .78, P, hexc('#2c6b4f'), .05); g += cyl(.28, .28, 1.15, lod(20, 10), P, hexc('#2f4f7f'), .02).rot('x', 90).move(0, 10.02, 1.25)
        if kit.LV == 0:
            for a in range(14): g += boxat(.012, .05, 1.0, 0, .3, 0, P, hexc('#2f4f7f'), 0).rot('z', a * 360 / 14).move(0, 10.02, 1.84)
            g += lathe([(.12, 0), (.3, 0), (.3, .05), (.12, .05)], 20, POL).rot('x', 90).move(0, 10.02, 1.2)
        for s in (-1, 1):
            for z in (-3.3, -3.75, -4.2, 3.3, 3.75, 4.2): g += wheel(.19).move(s * CX, CY - .225, z)
            for z in (-3.75, 3.75): g += boxat(.05, .1, 1.2, s * (CX - .1), CY - .27, z, P, RED, .008); g += boxat(.9, .08, .12, s * (CX - .55), CY - .33, z, P, B, .008)
    # Columns, braces, footings
    col = G(); col += lathe([(.56, .5), (.42, 9.7)], lod(28, 14, 7), GALV); col += extrude([(-1.7, 0), (1.7, 0), (1.7, -.16), (.5, -.62), (-.5, -.62), (-1.7, -.16)], .5, GALV, (.92,) * 3, .012).move(0, 10.26, 0)
    col += cyl(.85, .85, .05, lod(24, 12, 6), GALV, cap=(0, 1)).move(0, .48, 0); col += ring_bolts(.74, .53, lod(16, 8, 1), .034, .09) if kit.LV < 2 else G(); col += lathe([(1.15, -3), (1.15, .42), (1.1, .48), (.6, .5)], lod(28, 12, 6), CONC, W, 40)
    return g, col, HULL
def station_full():
    out, col, HULL = station()
    for z in (-2.5, 2.5): out += col.copy().move(0, 0, z); out += mound(2.7, .5, 2.2, lod(28, 14, 6), lod(8, 4, 2), .5, z).move(0, .16, z)
    if kit.LV < 2:
        out += boxat(.16, .16, 4.2, 0, 7.2, 0, GALV, W, .01)
        for s in (-1, 1): out += rod((0, 7.2, s * .3), (0, 9.75, s * 2.1), .07, lod(10, 6), GALV)
        # Service deck under the motor, ladder and handrail
        out += boxat(2.9, .05, 3.1, 0, 9.02, 0, GALV, (.5,) * 3, .006); out += rail([(-1.42, 9.04, -1.5), (-1.42, 9.04, 1.5), (1.42, 9.04, 1.5), (1.42, 9.04, -1.5), (-1.42, 9.04, -1.5)], 1.05, 1.5)
        for s in (-1, 1): out += boxat(.12, .16, 3.1, s * 1.3, 8.92, 0, GALV, W, .01)
        for s in (-1, 1): out += rod((s * .2, 1.2, 1.75), (s * .2, 10.0, 1.75), .022, 6, GALV)
        for q in np.arange(1.4, 9.9, lod(.3, .6)): out += rod((-.2, q, 1.75), (.2, q, 1.75), .013, lod(5, 3), GALV)
        out += boxat(.6, .95, .3, .72, 1.75, -2.5, P, GRY, .015); out += pipe([(.6, 2.2, -2.5), (.5, 9.4, -2.4)], .03, 6, RUB, BLK)
    out += cap(5.7, 8.3, .42, nu=lod(26, 12, 4), nv=lod(32, 14, 5), over=.0, sag=.0, e=.7, noise=.2, sd=5.).move(0, 12.49, 0); return out
DEFS = {'lift-tower': (tower, 2.2, 'Rope centres at x +-2.45, y 11.15, line along z. Snow skirt and footing go 1.7 m and 2.6 m below ground for slopes.', {'ropes': [[2.45, 11.15, 0], [-2.45, 11.15, 0]]}), 'lift-chair': (chair, 1.2, 'Hang point on the rope centre at the origin, seat top at y -3.10, riders face +z. The hanger steps out to +x to clear the tower sheaves, so keep the same yaw rule as today.', {'hang': [0, 0, 0], 'seats': [[-.87, -3.1, .05], [-.29, -3.1, .05], [.29, -3.1, .05], [.87, -3.1, .05]]}), 'lift-cabin': (cabin, 1.5, 'Hang point on the rope centre at the origin, doors on +x, floor at y -3.78.', {'hang': [0, 0, 0]}), 'lift-station': (station_full, 3., 'Rope centres at x +-2.45, y 11.15 at both ends (z +-4.5). Bullwheel 4.9 m across at y 11.15. Same yaw as today.', {'ropes': [[2.45, 11.15, 4.5], [-2.45, 11.15, 4.5], [2.45, 11.15, -4.5], [-2.45, 11.15, -4.5]], 'bullwheel': [0, 11.15, 0]})}
if __name__ == '__main__':
    want = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
    for k, (fn, d, notes, at) in DEFS.items():
        if want and k not in want: continue
        ls = levels(fn); gr = 0. if k in ('lift-tower', 'lift-station') else None
        for i, g in enumerate(ls): ao(g, d, (40, 40, 40)[i], gr)
        write(k, ls, notes, at, 1)
