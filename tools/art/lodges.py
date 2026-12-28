"""Six original lodges, one a mountain. Front (deck) faces +z.   sh tools/art/bl.sh tools/art/lodges.py [names]"""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *; import kit
kit.MINB = .3
RUST, IRON = hexc('#8a4a2b'), (.05, .05, .055)
def sheet(p, nu, nv, mat, col, out, horiz=False):
    """Flat panel from p(u, v) -> points, facing `out`, uv in metres. horiz lays boards sideways"""
    u, v = np.meshgrid(np.linspace(0, 1, nu + 1), np.linspace(0, 1, nv + 1), indexing='ij'); P3 = p(u, v).reshape(-1, 3); o = nrm(V(*out)); up = V(0, 1, 0) if abs(o[1]) < .9 else V(0, 0, 1); y = nrm(up - o * (up @ o)); x = np.cross(y, o); a, b = P3 @ x, -(P3 @ y); uv = np.c_[b, a] * .62 if horiz else np.c_[a, b]
    i, j = np.meshgrid(np.arange(nu), np.arange(nv), indexing='ij'); k = nv + 1; q = (i * k + j).ravel(); t = np.r_[np.c_[q, q + k, q + k + 1], np.c_[q, q + k + 1, q + 1]]; f = np.cross(P3[t[0][1]] - P3[t[0][0]], P3[t[0][2]] - P3[t[0][0]]) @ o; t = t if f > 0 else t[:, ::-1]; return G().raw(P3, np.tile(o, (len(P3), 1)), uv + V(rnd(0, 9), rnd(0, 9)), t, mat, col)
def cells(L, near=1.6, mid=4., far=7): return max(1, int(round(L / lod(near, mid, far))))
def wall(a, b, y0, top, mat, col=W, horiz=False, ny=None):
    """Upright wall from a to b (x, z), outside on the left-hand side going a to b seen from above. top: height or function of 0..1"""
    a, b = V(*a), V(*b); L = np.linalg.norm(b - a); T = top if callable(top) else (lambda s: np.full_like(s, top)); h = float(np.max(T(np.linspace(0, 1, 9)))) - y0; nu = cells(L); nu += nu % 2 if callable(top) else 0; d = (b - a) / L; return sheet(lambda u, v: np.stack([a[0] + (b[0] - a[0]) * u, y0 + v * (T(u) - y0), a[1] + (b[1] - a[1]) * u], -1), nu, ny or cells(h), mat, col, (-d[1], 0, d[0]), horiz)
def slab(p00, p10, p01, th, mat, col=W, under=PLANK, ucol=W, horiz=False):
    """Thick panel: corner, along (ridge) corner, down corner. Top faces up"""
    a, b, c = V(*p00), V(*p10), V(*p01); n = nrm(np.cross(c - a, b - a)); n = n if n[1] > 0 else -n; f = lambda u, v: a + (b - a) * u[..., None] + (c - a) * v[..., None]; nu, nv = cells(np.linalg.norm(b - a), 1.5), cells(np.linalg.norm(c - a), 1.5); g = sheet(f, nu, nv, mat, col, n, horiz); g += sheet(lambda u, v: f(u, v) - n * th, nu, nv, under, ucol, -n, True); return g
def beam(a, b, w=.22, h=None, mat=BEAM, col=W):
    a, b = V(*a), V(*b); L = np.linalg.norm(b - a); return box(w, L, h or w, mat, col, .015).move(0, L / 2, 0).along(a, b)
WARM = [(1., .60, .24), (1., .52, .18), (1., .68, .34), (.62, .30, .10), (.95, .55, .22)]
def window(w, h, nx=2, ny=2, frame=(.32, .22, .15), lit=True, sill=True, deep=.10, top=None):
    """Facing +z on z = 0, centred in x, bottom at y = 0. top(x) may slope the head"""
    g = G(); fm = P if max(frame) > .5 or max(frame) < .1 else BEAM; fc = frame if fm == P else W; T = top or (lambda x: h); f = .09 if w > .9 else .07
    for i in range(nx):
        for j in range(ny if kit.LV < 2 else 1):
            jn = ny if kit.LV < 2 else 1; x0, x1 = -w / 2 + w * i / nx, -w / 2 + w * (i + 1) / nx; on = lit and rnd() < .86; c = V(*WARM[int(rnd(0, 4.99))]); y = lambda x, k: T(x) * k / jn; v = [[x0, y(x0, j), .03], [x1, y(x1, j), .03], [x1, y(x1, j + 1), .03], [x0, y(x0, j + 1), .03]]
            if on: k0, k1 = .42 + .3 * j / jn, .55 + .45 * (j + 1) / jn; cc = np.array([c * k0, c * k0, c * k1, c * k1]) * rnd(.75, 1); g.raw(v, [[0, 0, 1]] * 4, np.array(v)[:, :2], [(0, 1, 2), (0, 2, 3)], LIT, W); g.c[-4:] = cc
            else: g.raw(v, [[0, 0, 1]] * 4, np.array(v)[:, :2], [(0, 1, 2), (0, 2, 3)], GLASS, (.03, .04, .05))
    if kit.LV == 2: g += boxat(w + 2 * f, f * 1.4, deep, 0, h if top is None else .0, deep / 2, fm, fc, 0) if top is None else G(); return g
    for i in range(nx + 1): x = -w / 2 + w * i / nx; e = i in (0, nx); q = f if e else .05; g += boxat(q, T(x) + (f if e else 0), deep if e else deep * .6, x, (T(x) + 0) / 2, (deep if e else deep * .6) / 2, fm, fc, .008)
    for j in range(ny + 1):
        e = j in (0, ny); q = f * 1.15 if e else .045
        if top is None: g += boxat(w + (f if e else 0), q, deep * (1.1 if e else .55), 0, h * j / ny, deep * (1.1 if e else .55) / 2, fm, fc, .008)
        else: m = 2 if nx > 1 else 1; g += sum_([beam((-w / 2 + w * i / m, T(-w / 2 + w * i / m) * j / ny, deep / 2), (-w / 2 + w * (i + 1) / m, T(-w / 2 + w * (i + 1) / m) * j / ny, deep / 2), q, deep * .9, fm, fc) for i in range(m)])
    if sill and top is None: g += boxat(w + .3, .06, .2, 0, -.05, .1, fm, fc, .01); g += cap(w + .24, .15, .07, lod(8, 4), 4, over=.01, e=.06).move(0, -.02, .12) if kit.LV == 0 else G()
    return g
def sum_(l):
    g = G()
    for x in l: g += x
    return g
def door(w=1.9, h=2.3, col=(.55, .4, .3), leaves=2):
    g = G()
    for i in range(leaves):
        x = (i - (leaves - 1) / 2) * w / leaves; g += boxat(w / leaves - .02, h, .06, x, h / 2, .03, PLANK, col, .008, grain=(0, 1, 0)); g += boxat(w / leaves * .55, h * .36, .02, x, h * .7, .065, LIT, (.8, .45, .17), 0)
        if kit.LV < 2: g += rod((x + (.28 if i == 0 else -.28) * (leaves > 1), .95, .11), (x + (.28 if i == 0 else -.28) * (leaves > 1), 1.35, .11), .016, 6, POL)
    for s in (-1, 1): g += boxat(.14, h + .14, .14, s * (w / 2 + .06), h / 2, .05, BEAM, W, .01)
    g += boxat(w + .4, .18, .18, 0, h + .09, .06, BEAM, W, .012); return g
def lantern():
    g = G()
    if kit.LV == 2: return g
    g += boxat(.05, .05, .2, 0, .28, .1, P, IRON, .008); g += boxat(.13, .2, .13, 0, .12, .2, LIT, (1, .7, .32), .02); g += boxat(.17, .03, .17, 0, .24, .2, P, IRON, .008); g += boxat(.15, .025, .15, 0, .01, .2, P, IRON, .006); return g
def roofsnow(w, h, d, pitch, eo, go, t, sd, one=False, cover=(0, 1)):
    """One blanket over both slopes (ridge along z at x = 0), rolled over the eaves"""
    X = w / 2 + eo; Z = d / 2 + go; nx = lod(26, 12, 6); nz = max(3, cells(2 * Z, .9, 2.4, 6))
    def f(u, v):
        s = u * 2 - 1; x = np.sign(s) * (1 - (1 - np.abs(s)) ** 1.5) * (X + .10); q = v * 2 - 1; z = np.sign(q) * (1 - (1 - np.abs(q)) ** 1.5) * (Z + .06); e = np.minimum((X + .10 - np.abs(x)) / .42, (Z + .06 - np.abs(z)) / .34); e = np.clip(e, 0, 1); r = np.sqrt(np.clip(1 - (1 - e) ** 2, 0, 1)); base = h + pitch * (w / 2 - np.minimum(np.abs(x), X)); soft = -pitch * (np.sqrt(x * x + .22) - np.abs(x)) * .8
        return np.stack([x, base + soft + r * t * (1 + .22 * wav(x * .55 + sd, z * .5, sd) + .10 * wav(x * 1.6, z * 1.5, sd + 3)) - (1 - r) * .10 + .05, z], -1)
    return grid(f, nx, nz, SNOW, flip=True)
def gable(w, d, h, pitch=.7, base=1.3, mat=PLANK, col=W, horiz=True, eo=1., go=1.2, roof=ROOF, rcol=W, snow=.5, sd=1., truss=True, stone=STONE, scol=W, upper=None, under=-6., trim=W):
    """House with its ridge along z. Walls, stone foot, roof with rafters and snow"""
    g = G(); hw, hd = w / 2, d / 2; ph = h + pitch * hw; T = lambda s: h + pitch * (hw - np.abs(s - .5) * w)
    for a, b, t in (((-hw, hd), (hw, hd), T), ((hw, hd), (hw, -hd), h), ((hw, -hd), (-hw, -hd), T), ((-hw, -hd), (-hw, hd), h)):
        q = [V(*a), V(*b)]
        if base > under: o = .14; s = V(*a) * (1 + o / hw * 0) ; g += wall(*(np.array([a, b]) * [1 + o / hw, 1 + o / hd]), under, base, stone, scol, ny=lod(5, 2, 1))
        if upper and callable(t): g += wall(a, b, base, h, mat, col, horiz); g += wall(a, b, h, t, upper[0], upper[1], False)
        else: g += wall(a, b, base, t, mat, col, horiz)
    if base > under and kit.LV < 2:   # stone sill
        for s in (-1, 1): g += boxat(w + .42, .12, .24, 0, base + .03, s * (hd + .10), CONC, (.8,) * 3, .02); g += boxat(.24, .12, d + .42, s * (hw + .10), base + .03, 0, CONC, (.8,) * 3, .02)
    if kit.LV < 2:   # corner posts
        for x in (-1, 1):
            for z in (-1, 1): g += boxat(.26, h - base, .26, x * hw, (h + base) / 2, z * hd, BEAM, trim, .015)
    X, Z, th = hw + eo, hd + go, .2; ye = h - pitch * eo
    for s in (-1, 1):
        g += slab((0, ph + .12, -Z), (0, ph + .12, Z), (s * X, ye + .12, -Z), th, roof, rcol)
        g += beam((s * X, ye - .0, -Z), (s * X, ye - .0, Z), .07, .30, BEAM, trim)   # eaves board
        for z in (-1, 1): g += beam((0, ph + .02, z * Z), (s * (X + .02), ye + .02, z * Z), .34, .08, BEAM, trim)   # barge board
        if kit.LV == 0:
            n = max(2, int(2 * Z / 1.3))
            for i in range(n): z = -Z + .4 + (2 * Z - .8) * i / (n - 1); g += beam((s * (hw - .05), h - .06, z), (s * (X - .06), ye - .06, z), .11, .16, BEAM, trim)
        if kit.LV == 0 and snow:   # icicles
            for i in range(int(Z * 2.4)):
                if rnd() < .55: L = rnd(.12, .55); z = rnd(-Z + .2, Z - .2); g += lathe([(0, 0), (.022, L)], 5, GLASS, (.62, .72, .80)).move(s * (X + .03), ye - .10 - L, z)
    if truss and kit.LV < 2:
        for z in (1, -1) if kit.LV == 0 else (1,):
            zz = z * (Z - .12); yc = h + (ph - h) * .42; xc = (ph - yc) / pitch; g += beam((-xc, yc, zz), (xc, yc, zz), .24, .2, BEAM, trim); g += beam((0, yc, zz), (0, ph - .1, zz), .2, .2, BEAM, trim)
            for s in (-1, 1): g += beam((0, yc + .1, zz), (s * xc * .55, ph - pitch * xc * .55 - .12, zz), .16, .16, BEAM, trim); g += beam((s * (hw - .05), h - 1.2, z * hd), (s * (hw - .05), h + .05, zz), .16, .16, BEAM, trim)
            for s in (-1, 0, 1): g += beam((s * hw * (.96 if s else 0), (h if s else ph) - .22, z * (hd - .1)), (s * hw * (.96 if s else 0), (h if s else ph) - .22, z * (Z + .1)), .24, .26, BEAM, trim)
    if snow: g += roofsnow(w, h + .12, d, pitch, eo, go, snow, sd)
    return g
def put(g, item, x, y, z, side='+z'): g += item.rot('y', {'+z': 0, '+x': 90, '-z': 180, '-x': -90}[side]).move(x, y, z); return g
def chimney(w, d, y0, y1, scol=W):
    g = G()
    for a, b in (((-1, 1), (1, 1)), ((1, 1), (1, -1)), ((1, -1), (-1, -1)), ((-1, -1), (-1, 1))): g += wall((a[0] * w / 2, a[1] * d / 2), (b[0] * w / 2, b[1] * d / 2), y0, y1, STONE, scol)
    g += boxat(w + .3, .2, d + .3, 0, y1 + .06, 0, CONC, (.8,) * 3, .03); g += boxat(w * .5, .5, d * .5, 0, y1 + .35, 0, P, IRON, .02); g += cap(w + .3, d + .3, .30, 7, 7, over=.04, e=.3).move(0, y1 + .16, 0) if kit.LV < 2 else boxat(w + .3, .3, d + .3, 0, y1 + .3, 0, SNOW, W, 0); return g
def deck(w, d, y, stairs=(0., 3.), rail='x', skip=(), under=-5.):
    """Terrace in front of a wall on z = 0, reaching to z = d"""
    g = G(); g += sheet(lambda u, v: np.stack([(u - .5) * w, np.full_like(u, y), v * d], -1), cells(w, 1.4), cells(d, 1.2), PLANK, (1.15, 1.1, 1.05), (0, 1, 0)); g += boxat(w, .3, .1, 0, y - .16, d, BEAM, W, .012)
    for s in (-1, 1): g += boxat(.1, .3, d, s * w / 2, y - .16, d / 2, BEAM, W, .012)
    n = max(2, int(w / 3.4))
    for i in range(n): x = -w / 2 + .25 + (w - .5) * i / (n - 1); g += boxat(.28, y - under, .28, x, (y + under) / 2 - .1, d - .3, BEAM, W, .015); g += boxat(.6, 1.1, .6, x, -.35, d - .3, STONE, W, .03) if kit.LV < 2 else G()
    g += sheet(lambda u, v: np.stack([(u - .5) * w, under + v * (y - under - .3), np.full_like(u, d - .9)], -1), cells(w, 3), 2, PLANK, (.32,) * 3, (0, 0, 1)) if kit.LV < 2 else G()   # shadowy skirting
    sx, sw = stairs if stairs else (0, 0); runs = [((-w / 2, 0), (-w / 2, d)), ((w / 2, 0), (w / 2, d))]
    if stairs: runs += [((-w / 2, d), (sx - sw / 2, d)), ((sx + sw / 2, d), (w / 2, d))]
    else: runs += [((-w / 2, d), (w / 2, d))]
    for a, b in runs:
        a, b = V(a[0], y, a[1]), V(b[0], y, b[1]); L = np.linalg.norm(b - a); k = max(1, int(round(L / 2.)))
        if L < .3: continue
        g += beam(a + V(0, 1.06, 0), b + V(0, 1.06, 0), .09, .14, BEAM)
        if kit.LV == 2: g += beam(a + V(0, .55, 0), b + V(0, .55, 0), .05, .5, BEAM, (.6,) * 3); continue
        g += beam(a + V(0, .16, 0), b + V(0, .16, 0), .07, .07, BEAM); g += cap(L, .13, .08, lod(int(L * 2.2), 6), 4, over=.01, e=.05, noise=.6).rot('y', math.degrees(math.atan2(-(b - a)[2], (b - a)[0]))).move(*((a + b) / 2 + V(0, 1.12, 0)))
        for i in range(k + 1): p = a + (b - a) * i / k; g += boxat(.14, 1.12, .14, *(p + V(0, .5, 0)), BEAM, W, .012)
        for i in range(k):
            p, q = a + (b - a) * i / k, a + (b - a) * (i + 1) / k
            if rail == 'x': g += beam(p + V(0, .2, 0), q + V(0, 1., 0), .06, .06); g += beam(p + V(0, 1., 0), q + V(0, .2, 0), .06, .06)
            elif rail == 'cable': g += sum_([rod(p + V(0, yy, 0), q + V(0, yy, 0), .012, 4, POL) for yy in ((.32, .5, .68, .86) if kit.LV == 0 else (.45, .75))])
            else: m = lod(9, 4); g += sum_([boxat(.045, .84, .045, *(p + (q - p) * (e + .5) / m + V(0, .6, 0)), BEAM, W, 0) for e in range(m)])
    if stairs:
        n = int(round(y / .17)) + 3
        for i in range(n if kit.LV < 2 else 0): g += boxat(sw, .06, .36, sx, y - .17 * (i + 1), d + .17 + i * .31, PLANK, (1.1, 1.05, 1), .01, grain=(1, 0, 0)); g += cap(sw * .9, .3, .05, 7, 4, over=0, e=.12, noise=.8).move(sx, y - .17 * (i + 1) + .02, d + .17 + i * .31) if kit.LV == 0 and i % 3 == 2 else G()
        for s in (-1, 1): a, b = V(sx + s * sw / 2, y, d), V(sx + s * sw / 2, y - .17 * n, d + .31 * n); g += beam(a - V(0, .12, 0), b - V(0, .12, 0), .07, .28); g += beam(a + V(0, 1.0, 0), b + V(0, 1.0, 0), .08, .1) if kit.LV < 2 else G(); g += boxat(.13, 1.5, .13, b[0], b[1] + .4, b[2] - .1, BEAM, W, .01) if kit.LV < 2 else G()
    if kit.LV < 2:   # swept snow left in the corners
        for x, z, a, b in ((-w / 2 + 1.1, d - .75, 1.9, 1.1), (w / 2 - 1.0, d - .6, 1.7, .8)): g += cap(a, b, .28, 9, 7, over=0, sag=.02, e=.5, noise=.5).move(x, y + .02, z)
    return g
def drift(L, w=1.6, h=.7, sd=0.):   # snow banked against a wall on z = 0, running along x
    def f(u, v): x = (u - .5) * L; k = 1 + .35 * wav(x * .45, 0, sd); e = np.clip(np.minimum(u, 1 - u) * L / 1.2, 0, 1) ** .5; return np.stack([x, (h * k * (1 - v) ** 1.7 * (.4 + .6 * e)) - .5 * v ** 2 - .15 * (v > .99), -.12 + v * w * k], -1)
    return grid(f, cells(L, .8, 2.4, 6), lod(6, 3, 1), SNOW, flip=False)
def drifts(hw, hd, under=0, front=True, sd=0.):
    g = G()
    for s, L, a in ((hw, 2 * hd, 90), (-hw, 2 * hd, -90)): g += drift(L, sd=sd + a).rot('y', a).move(s, 0, 0)
    g += drift(2 * hw, h=.9, w=2., sd=sd).rot('y', 180).move(0, 0, -hd); g += drift(2 * hw, sd=sd + 5).move(0, 0, hd) if front else G(); return g
def gwall(w, h0, pitch, cols, frame, base, rows=3):   # glazed gable: bays that follow the roof line
    g = G(); bw = w / cols
    for i in range(cols):
        xc = (i - (cols - 1) / 2) * bw; T = lambda x, xc=xc: h0 + pitch * (w / 2 - abs(xc + x)) - .75; g += window(bw - .12, 0, 1 if bw < 1.7 else 2, rows, frame, True, False, .14, T).move(xc, 0, 0)
    return g.move(0, base, 0)
def table():
    g = G()
    if kit.LV == 2: return g
    g += boxat(1.9, .06, .8, 0, .74, 0, PLANK, (1.2, 1.1, 1), .012, grain=(1, 0, 0)); g += cap(1.8, .7, .16, 8, 6, over=0, e=.25).move(0, .77, 0)
    for s in (-1, 1): g += boxat(1.9, .05, .28, 0, .44, s * .72, PLANK, (1.2, 1.1, 1), .012, grain=(1, 0, 0)); g += beam((s * .7, 0, -.7), (s * .7, .74, .25), .08); g += beam((s * .7, 0, .7), (s * .7, .74, -.25), .08); g += cap(1.8, .24, .1, 7, 4, over=0, e=.1).move(0, .465, s * .72)
    return g
def logpost(x, y0, y1, z, r=.24): return cyl(r * 1.08, r * .92, y1 - y0, lod(14, 8, 5), BARK, (1.35, 1.15, 1.), .03).move(x, y0, z)
def lamps(g, pts):
    for x, y, z in pts: put(g, lantern(), x, y, z)
    return g
FR, DK = (.32, .22, .15), (.045, .045, .05)
def mammoth():
    """Sierra: tall timber hall with a glazed gable between long stone-footed wings, log columns, river-stone chimney"""
    g = gable(15, 16, 7.2, .72, 1.6, sd=1, snow=.55, eo=1.3, go=2.2); put(g, gwall(12.4, 5.2, .72, 7, FR, 2.0), 0, 0, 8.02); wood = (.82, .74, .68)
    for s, w, d, h, x in ((-1, 15, 11, 5.2, -14.2), (1, 13, 11, 4.6, 13.4)):
        q = gable(d, w, h, .66, 1.6, col=wood, sd=3 + s, snow=.5, truss=False).rot('y', 90); g += q.move(x, 0, -1.5); n = 5 if s < 0 else 4
        for i in range(n): xx = x + (i - (n - 1) / 2) * 2.55 - s * .6; put(g, window(1.5, 1.55, 2, 2), xx, 2.35, 4.02) if abs(xx + 9.6) > 2.1 else G()
        put(g, window(2.2, 1.6, 3, 2), x + s * w / 2, 2.4, -1.5, '+x' if s > 0 else '-x'); put(g, window(1.6, 1.3, 2, 2), x + s * w / 2, 5.3, -1.5, '+x' if s > 0 else '-x')
        for i in range(3): put(g, window(1.3, 1.4, 2, 2), x + (i - 1) * 3.4, 2.4, -7.02, '-z')
        q = gable(3.2, 1.6, 2.1, .7, -1, sd=8 + s, snow=.34, eo=.4, go=.5, truss=False, under=-1).move(x - s * 1., h + .6, 1.6); g += q; put(g, window(1.5, 1.3, 2, 2), x - s * 1., h + 1.0, 2.42)   # dormer
        g += drift(w, sd=s).move(x, 0, 4.0).move(0, 0, 0) if s > 0 else drift(w, sd=s).move(x, 0, 4.0)
    for x in (-6.6, -2.4, 2.4, 6.6): g += logpost(x, .95, 7.0 + .72 * (7.5 - abs(x)) - .35, 9.7, .30); g += boxat(.95, 1.7, .95, x, 1.6, 9.7, STONE, W, .04)
    g += chimney(2.3, 1.7, 3, 15.2).move(4.1, 0, -3); g += deck(30, 8.2, 1.35, (0., 5.), 'x').move(0, 0, 8.0 - .1 + .1); put(g, door(2.4, 2.4), -9.6, 1.4, 4.05); put(g, door(2.4, 2.4), 0, 1.45, 8.22); lamps(g, [(-1.9, 3.1, 8.2), (1.9, 3.1, 8.2), (-11.3, 3.2, 4.02), (-7.9, 3.2, 4.02)])
    g += sheet(lambda u, v: np.stack([(u - .5) * 30, np.full_like(u, 1.35), 3.9 + v * 4.2], -1), cells(30, 1.6), 3, PLANK, (1.1, 1.05, 1), (0, 1, 0))
    for x, z in ((-11, 13), (-7, 12.2), (7.4, 13), (11.4, 12.4)): g += table().rot('y', x * 9).move(x, 1.36, z)
    return g + drift(28, 2., .9, 3).rot('y', 180).move(0, 0, -7) if False else g, {'smoke': [4.1, 15.9, -3]}
def aframe(w, d, H, glass=6, snow=.5, sd=2.):
    """Roof down to the ground, ridge along z"""
    p = H / (w / 2); g = gable(w - .9, d, .45, (H - .45) / ((w - .9) / 2), .3, eo=.55, go=1.7, snow=0, truss=False, horiz=False, col=(.72, .62, .55)); X = w / 2 + .1; nx, nz = lod(28, 12, 6), cells(d + 3.4, .9, 2.4, 6)
    def f(u, v):   # steep: snow holds as a thin upper coat, thicker towards the foot
        s = u * 2 - 1; x = np.sign(s) * np.abs(s) ** .9 * X; Z = d / 2 + 1.7; q = v * 2 - 1; z = np.sign(q) * (1 - (1 - np.abs(q)) ** 1.5) * (Z + .05); e = np.clip((Z + .05 - np.abs(z)) / .3, 0, 1); r = np.sqrt(np.clip(1 - (1 - e) ** 2, 0, 1)); a = np.abs(x) / X; t = snow * (.30 + 1.0 * a ** 2) * (1 + .25 * wav(x + sd, z * .5, sd)); n = nrm(V(p, 1)); return np.stack([x + np.sign(x) * t * r * n[0] * np.clip(a * 6, 0, 1), H + .12 - p * np.sqrt(x * x + .02) + t * r * (n[1] + (1 - np.clip(a * 6, 0, 1)) * .5) - (1 - r) * .08, z], -1)
    g += grid(f, nx, nz, SNOW, flip=True); T = lambda x: 0; put(g, gwall(w - 3.2, .1, p, glass, FR, 1.0, 5), 0, 0, d / 2 + .02); return g
def snow_summit():
    """Southern California mountain style: a soaring A-frame beside a long low lodge with a sun deck"""
    g = aframe(14.5, 16, 12.6, 7, .42); wood = (1.02, .82, .66)
    for s in (-1, 1): g += beam((s * 6.9, .2, 9.6), (0, 12.75, 9.6), .30, .34); 
    g += beam((-3.6, 5.6, 9.6), (3.6, 5.6, 9.6), .28, .3); put(g, door(2.2, 2.3, (.75, .32, .22)), 0, 1.15, 8.2)
    q = gable(11, 21, 4.3, .42, 1.0, col=wood, sd=5, snow=.5, eo=1.6, go=1.2, truss=False).rot('y', 90); g += q.move(15.6, 0, -1.5)
    for i in range(7): put(g, window(2.1, 1.9, 2, 1, FR), 8.6 + i * 2.55, 1.75, 4.02) if i != 2 else put(g, door(1.9, 2.3, (.75, .32, .22)), 8.6 + i * 2.55, 1.15, 4.05)
    for i in range(4): put(g, window(1.5, 1.2, 2, 1, FR), 9.5 + i * 4, 2.2, -7.02, '-z')
    put(g, window(3., 1.8, 3, 1, FR), 26.1, 1.8, -1.5, '+x'); q = gable(8, 9, 3.4, .55, .8, col=wood, sd=9, snow=.42, truss=False).rot('y', 0); g += q.move(-10.2, 0, -2.5)
    for x in (-11.8, -8.8): put(g, window(1.4, 1.4, 2, 2, FR), x, 1.6, 2.02)
    put(g, window(1.4, 1.4, 2, 2, FR), -14.2, 1.6, -2.5, '-x'); g += chimney(1.7, 1.5, 2, 9.4).move(12.4, 0, -2.2); g += deck(28, 7.4, 1.05, (0, 4.2), 'bal').move(10.2, 0, 8.0); g += sheet(lambda u, v: np.stack([6.9 + u * 17.3, np.full_like(u, 1.05), 3.9 + v * 4.2], -1), cells(17, 1.6), 3, PLANK, (1.1, 1.05, 1), (0, 1, 0))
    for x, z in ((7.5, 12), (11.4, 13), (15.5, 12.4), (19.6, 13)): g += table().rot('y', x * 11).move(x, 1.06, z)
    lamps(g, [(12.4, 2.7, 4.02), (15., 2.7, 4.02)]); return g, {'smoke': [12.4, 10.1, -2.2]}
def shed(w, d, h0, h1, mat, col, base=1., snow=.45, sd=1., roof=P, rcol=(.10, .11, .12), horiz=True, eo=.9):
    """Single-slope roof: h1 at the front (+z), h0 at the back"""
    g = G(); hw, hd = w / 2, d / 2; T = lambda s: h1 + (h0 - h1) * s
    for a, b, t in (((-hw, hd), (hw, hd), h1), ((hw, hd), (hw, -hd), T), ((hw, -hd), (-hw, -hd), h0), ((-hw, -hd), (-hw, hd), lambda s: h0 + (h1 - h0) * s)): g += wall(*(np.array([a, b]) * [1 + .12 / hw, 1 + .12 / hd]), -6, base, CONC if mat == GALV else STONE, W, ny=lod(5, 2, 1)); g += wall(a, b, base, t, mat, col, horiz)
    k = (h1 - h0) / d; X, Z = hw + .7, hd + eo; y = lambda z: h1 - (hd - z) * k + .12; g += slab((-X, y(-Z), -Z), (X, y(-Z), -Z), (-X, y(Z), Z), .24, roof, rcol)
    g += beam((-X, y(Z) - .1, Z), (X, y(Z) - .1, Z), .08, .34, P, DK); g += beam((-X, y(-Z) - .1, -Z), (X, y(-Z) - .1, -Z), .08, .34, P, DK)
    for s in (-1, 1): g += beam((s * X, y(-Z) - .1, -Z), (s * X, y(Z) - .1, Z), .34, .08, P, DK)
    if kit.LV < 2:
        for i in range(int(w / 2.6) + 1): x = -hw + .3 + (w - .6) * i / int(w / 2.6); g += beam((x, y(hd - .4) - .34, hd - .4), (x, y(Z) - .30, Z - .1), .14, .22)
    q = cap(2 * X - .12, 2 * Z * math.hypot(1, k) - .12, snow, cells(2 * X, .9, 2.4, 6) + 4, lod(16, 8, 5), over=0, sag=.10, e=.42, noise=.10, sd=sd).rot('x', -math.degrees(math.atan(k))).move(0, y(0) + .09, 0); g += q; return g
def ribs(w, h, x, y, z, side='+z', step=.38):   # standing seams on metal cladding
    g = G()
    if kit.LV == 0: g = sum_([boxat(.035, h, .035, -w / 2 + step * (i + .5), h / 2, .017, GALV, (.75,) * 3, 0) for i in range(int(w / step))])
    return put(G(), g, x, y, z, side)
def bear_mountain():
    """Park lodge: dark shed roofs, steel and board, long glass front and a big deck for watching the park"""
    dark = (.42, .40, .42); wood = (1.25, 1.0, .82); g = shed(20, 13, 4.6, 8.0, PLANK, dark, sd=1, horiz=False); g += shed(15, 11, 3.8, 5.6, PLANK, wood, sd=4).move(-16.6, 0, -.6); g += shed(11, 10, 3.6, 5.2, GALV, (.55, .56, .6), sd=7).move(15.2, 0, -1.1); g += ribs(11, 4.1, 15.2, 1., 3.9)
    for i in range(6): put(g, window(2.85, 2.5, 2, 1, DK, True, False), -7.5 + i * 3., 1.35, 6.52); put(g, window(2.85, 1.9, 1, 1, DK, True, False), -7.5 + i * 3., 5.0, 6.52)
    for i in range(7): x = -9 + i * 3.; g += boxat(.22, 7.0, .3, x, 4.5, 6.6, P, DK, .01)
    g += boxat(18.4, .4, .3, 0, 4.42, 6.62, BEAM, W, .02); g += boxat(20.6, .16, 2.6, 0, 4.42, 7.8, P, DK, .02); g += cap(20.4, 2.5, .28, lod(24, 10, 4), 6, over=0, e=.35).move(0, 4.51, 7.8)
    for x in (-9.6, -3.2, 3.2, 9.6): g += rod((x, 4.4, 8.9), (x, 6.6, 6.6), .035, 6, P, DK); 
    for i in range(4): put(g, window(2.3, 2.2, 2, 1, DK), -21.6 + i * 3.3, 1.7, 4.92)
    for i in range(3): put(g, window(1.5, 1.2, 1, 1, DK), 12.2 + i * 3., 2.6, 3.92)
    for i in range(5): put(g, window(1.8, 1.0, 2, 1, DK), -6.8 + i * 3.4, 2.7, -6.52, '-z')
    put(g, window(2.6, 1.6, 2, 1, DK), 20.72, 2.2, -1.1, '+x'); put(g, window(2.6, 1.6, 2, 1, DK), -24.12, 2.2, -.6, '-x')
    g += deck(34, 8.4, 1.05, (-5.6, 6.), 'cable').move(-3., 0, 6.5); put(g, door(2.4, 2.4, (.3, .3, .32)), -1.5 + 0, 1.1, 6.68); lamps(g, [(-13.1, 3.2, 4.92), (-19.7, 3.2, 4.92)])
    for x in (4.6, 5.3): g += cyl(.19, .19, 2.4, lod(14, 8, 5), GALV, (.8,) * 3).move(x, 7., -2.4); g += lathe([(.3, 9.4), (0, 9.62)], lod(14, 8, 5), GALV) .move(x, 0, -2.4)
    for x, z in ((3.5, 11.2), (7.4, 12.4), (11, 11.2), (-12, 11.6), (-16.4, 12.4)): g += table().rot('y', x * 7).move(x, 1.06, z)
    return g, {'smoke': [4.95, 9.7, -2.4]}
def snow_valley():
    """Old family hill: one wide low gable, carved balcony, painted shutters and a bell"""
    cream, green, red = hexc('#d8cba8'), hexc('#29513e'), hexc('#9c3324'); g = gable(22, 13, 5.4, .40, 2.9, PLANK, (1.0, .78, .6), True, 1.8, 2.4, sd=2, snow=.55, stone=CONC, scol=(1., .94, .8), upper=(PLANK, (.86, .66, .52))); hd = 6.5
    g += boxat(20.4, .2, 1.6, 0, 3.0, hd + .8, PLANK, (1.1, .9, .75), .02, grain=(1, 0, 0))   # balcony
    for i in range(8): x = -9.6 + i * 19.2 / 7; g += beam((x, 2.0, hd), (x, 2.92, hd + 1.4), .16); g += boxat(.13, 1.05, .13, x, 3.6, hd + 1.55, BEAM, W, .012) if kit.LV < 2 else G()
    g += boxat(20.4, .10, .16, 0, 4.12, hd + 1.55, BEAM, W, .015); g += cap(20.2, .14, .09, lod(36, 10, 4), 4, over=.01, e=.05, noise=.5).move(0, 4.17, hd + 1.55); g += boxat(20.4, .08, .1, 0, 3.22, hd + 1.55, BEAM, W, .01)
    for i in range(lod(58, 24, 0)): x = -10 + 20 * (i + .5) / lod(58, 24, 1); g += extrude([(-.12, 0), (.12, 0), (.12, .28), (.05, .36), (.05, .44), (.12, .52), (.12, .8), (-.12, .8), (-.12, .52), (-.05, .44), (-.05, .36), (-.12, .28)], .03, PLANK, (1.1, .85, .65), 0, grain=(0, 1, 0)).move(x, 3.27, hd + 1.55) if kit.LV == 0 else boxat(.3, .8, .03, x, 3.67, hd + 1.55, PLANK, (1.1, .85, .65), 0)
    g += boxat(20, .8, .04, 0, 3.67, hd + 1.55, PLANK, (1.1, .85, .65), 0) if kit.LV == 2 else G()
    for i in range(7):
        x = -8.7 + i * 2.9; put(g, window(1.25, 1.35, 2, 2, hexc('#e9e4d2')), x, 3.55 if i != 3 else 3.5, hd + .02) if i != 3 else put(g, door(1.4, 2.1, (.5, .7, .55), 1), x, 3.1, hd + .03)
        if i != 3 and kit.LV < 2:
            for s in (-1, 1): g += boxat(.42, 1.45, .05, x + s * .93, 4.22, hd + .05, P, green, .012); g += extrude([(0, .08), (.07, 0), (0, -.11), (-.07, 0)], .012, P, cream, 0).move(x + s * .93, 4.3, hd + .08) if kit.LV == 0 else G()
    for i in range(6): x = -8.7 + i * 3.48; put(g, window(2.2, 1.5, 3, 1, hexc('#e9e4d2')), x, .95, hd + .16) if i not in (2, 3) else G()
    put(g, door(2.6, 2.3, (.45, .62, .5)), 0, .1, hd + .18); 
    for x in (-3.2, 0, 3.2): put(g, window(1.5, 1.35, 2, 2, hexc('#e9e4d2')), x, 6.1, hd + .02) if x == 0 else put(g, window(1.1, 1.0, 2, 1, hexc('#e9e4d2')), x, 6.1, hd + .02)
    for s in (-1, 1):
        for z in (-3.6, 0, 3.6): put(g, window(1.3, 1.3, 2, 2, hexc('#e9e4d2')), s * 11.02, 3.6, z, '+x' if s > 0 else '-x')
    for i in range(5): put(g, window(1.3, 1.2, 2, 2, hexc('#e9e4d2')), -8 + i * 4, 3.7, -hd - .02, '-z')
    g += sum_([logpost(x, -.5, 2.95, hd + 1.4, .16) for x in (-9.6, -3.4, 3.4, 9.6)]); g += chimney(1.8, 1.4, 5, 11.2).move(5.2, 0, -2); q = gable(1.5, 1.5, 1.7, .8, -1, col=(.86, .66, .52), sd=6, snow=.22, eo=.3, go=.3, truss=False, under=-1); g += q.move(0, 9.6, 2.4)
    g += lathe([(0, .52), (.10, .5), (.17, .36), (.2, .14), (.28, 0), (.24, .0)], lod(16, 8, 5), P, hexc('#c89a3a')).move(0, 10.3, 3.4); q = gable(9, 9, 3.0, .45, .6, PLANK, (1.0, .78, .6), sd=8, snow=.45, truss=False); g += q.rot('y', 90).move(15.4, 0, -1.2); 
    for i in range(2): put(g, window(1.9, 1.4, 3, 1, hexc('#e9e4d2')), 13.6 + i * 3.4, 1.2, 3.32)
    g += deck(13, 5.6, .75, (0, 3.6), 'bal').move(-12.6, 0, 2.8).move(-3, 0, 0) if False else G()
    for x, z in ((-7.6, 10.6), (-13.4, 9.4), (7.8, 10.8)): g += table().rot('y', x * 8).move(x, .05, z)
    lamps(g, [(-1.9, 1.9, hd + .16), (1.9, 1.9, hd + .16)]); g += drift(6, sd=2).move(-8, 0, hd + .1); return g, {'smoke': [5.2, 11.9, -2]}
def corr(w, h, x, y, z, side='+z', col=RUST): return ribs(w, h, x, y, z, side, .3).tint(np.array(col) / .5)
def park_city():
    """Utah silver mining: a stepped ore mill in grey boards and rusty iron with a timber headframe"""
    old = (.92, .90, .90); red = (1.1, .62, .48); ir = hexc('#74432c'); g = gable(12, 15, 9.6, .85, 1.2, PLANK, red, False, .7, .9, GALV, ir, .42, 1, stone=STONE); 
    for i, (w, h, x) in enumerate(((9, 7.0, -10.4), (8.5, 4.6, -19.0))): q = gable(11.5 - i, w, h, .62, 1.2, PLANK, old, False, .7, .8, GALV, ir, .42, 3 + i, truss=False).rot('y', 90); g += q.move(x, 0, -.8)
    q = gable(10.5, 13, 5.2, .55, 1.2, PLANK, old, False, .9, .8, GALV, ir, .45, 7, truss=False).rot('y', 90); g += q.move(12.4, 0, -.9)
    for r, y in enumerate((1.9, 5.0, 8.2)):
        for x in (-3.9, -1.3, 1.3, 3.9): put(g, window(1.15, 1.8 if r < 2 else 1.5, 2, 3), x, y, 7.52) if not (r == 0 and abs(x) < 2) else G()
    put(g, window(1.3, 1.3, 2, 2), 0, 11.6, 7.52); put(g, door(2.6, 2.5, (.9, .6, .45)), 0, 1.15, 7.55)
    for x in (-13, -10.4, -7.8): put(g, window(1.1, 1.7, 2, 3), x, 2., 4.97); put(g, window(1.1, 1.3, 2, 2), x, 5., 4.97)
    for x in (-21, -18.8, -16.8): put(g, window(1.1, 1.5, 2, 3), x, 2., 4.47)
    for i in range(5): put(g, window(1.5, 1.9, 2, 3), 8.2 + i * 2.35, 1.9, 4.37) if i != 2 else put(g, door(1.8, 2.4, (.9, .6, .45)), 8.2 + i * 2.35, 1.15, 4.4)
    put(g, window(1.6, 1.6, 2, 3), 18.92, 2.2, -.9, '+x'); put(g, window(1.6, 1.6, 2, 3), -23.27, 2.2, -.8, '-x')
    for i in range(4): put(g, window(1.1, 1.6, 2, 3), -4 + i * 2.7, 4.6, -7.52, '-z')
    # Headframe: four raking legs, bracing and the hoist wheel
    hx, hz, H = 21.6, 3.0, 15.; F = [(-1, -1), (1, -1), (1, 1), (-1, 1)]; at = lambda s, y: V(hx + s[0] * (2.7 - 1.7 * y / H), y, hz + s[1] * (2.7 - 1.7 * y / H) + (0 if s[1] < 0 else (1 - y / H) * 2.6))
    for s in F: g += beam(at(s, -5), at(s, H), .36, .36, BEAM, (1.1, 1.05, 1))
    lv = (1.2, 5.0, 8.6, 11.8, 14.6)
    for k, y in enumerate(lv):
        for a, b in zip(F, F[1:] + F[:1]):
            g += beam(at(a, y), at(b, y), .24, .24, BEAM, (1.1, 1.05, 1))
            if k < 4 and kit.LV < 2: g += beam(at(a, y), at(b, lv[k + 1]), .15, .15, BEAM, (1.1, 1.05, 1)); g += beam(at(b, y), at(a, lv[k + 1]), .15, .15, BEAM, (1.1, 1.05, 1))
    g += boxat(3.1, .16, 3.1, hx, 14.8, hz, PLANK, W, .02); g += cap(3., 3., .3, 9, 9, over=0, e=.4).move(hx, 14.88, hz); n = lod(28, 14, 8); R = 1.25; wheel = pipe([(math.sin(a) * R, math.cos(a) * R, 0) for a in np.linspace(0, 2 * np.pi, n + 1)], .075, lod(7, 4, 3), P, hexc('#5a2f22'), cap=False, closed=True)
    for i in range(8): a = i * math.pi / 4; wheel += rod((0, 0, 0), (math.sin(a) * R, math.cos(a) * R, 0), .035, lod(6, 4, 3), P, hexc('#5a2f22'))
    wheel += cyl(.16, .16, .5, 10, P, IRON).move(0, -.25, 0).rot('x', 90); g += wheel.move(hx, 16.5, hz)
    for z in (-.35, .35): g += beam((hx - .9, 14.8, hz + z), (hx, 16.6, hz + z), .2); g += beam((hx + .9, 14.8, hz + z), (hx, 16.6, hz + z), .2)
    g += rod((hx - 1.2, 16.9, hz), (3., 11.6, 0), .02, 4, P, IRON)
    for x in (-2.6, -1.8): g += cyl(.24, .24, 3.4, lod(14, 8, 5), P, ir).move(x, 11.6, -4.6); g += lathe([(.36, 15.), (0, 15.3)], lod(14, 8, 5), P, ir).move(x, 0, -4.6)
    g += deck(25, 6.4, 1.05, (0, 4.4), 'x').move(5.4, 0, 7.5); g += sheet(lambda u, v: np.stack([6.05 + u * 11.9, np.full_like(u, 1.05), 4.3 + v * 3.3], -1), cells(12, 1.6), 2, PLANK, (1.1, 1.05, 1), (0, 1, 0))
    for x, z in ((8, 11.8), (12.4, 11.2), (-4.6, 11.6)): g += table().rot('y', x * 8).move(x, 1.06, z)
    lamps(g, [(-1.9, 2.9, 7.52), (1.9, 2.9, 7.52), (11.5, 2.9, 4.37), (14.3, 2.9, 4.37)]); g += drift(18, sd=4).move(-14.8, 0, 4.5); return g, {'smoke': [-2.2, 15.4, -4.6]}
def canyons():
    """Red-rock country: sandstone piers, broad copper gables on thick timbers, a square stone tower"""
    sand = (1.5, .98, .72); cop = hexc('#6d4a38'); wood = (1.25, .92, .7); g = gable(17, 15, 5.6, .5, 1.2, PLANK, wood, True, 1.8, 2.8, P, cop, .5, 1, scol=sand); put(g, gwall(13.6, 4.4, .5, 6, DK, 1.5, 2), 0, 0, 7.52)
    for x in (-7.8, 7.8): g += sum_([wall((x + a * .8, 9.6 + b * .8), (x + c * .8, 9.6 + e * .8), -5, 5.0, STONE, sand) for a, b, c, e in ((-1, 1, 1, 1), (1, 1, 1, -1), (1, -1, -1, -1), (-1, -1, -1, 1))]); g += boxat(1.9, .2, 1.9, x, 5.08, 9.6, CONC, sand, .03); g += beam((x, 5.1, 9.6), (x, 6.0, 9.6), .5, .5)
    g += beam((-8.6, 6.0, 9.6), (8.6, 6.0, 9.6), .4, .5)
    for s in (-1, 1): g += beam((s * 7.8, 6.1, 9.6), (0, 9.6, 9.6), .32, .36)
    g += beam((0, 6.1, 9.6), (0, 9.4, 9.6), .32)
    for s, w, x, h in ((-1, 14, -15.2, 4.6), (1, 12, 14.2, 4.6)):
        q = gable(11.5, w, h, .45, 1.2, PLANK, wood, True, 1.4, 1.2, P, cop, .48, 4 + s, scol=sand, truss=False).rot('y', 90); g += q.move(x, 0, -1.2)
        for i in range(4): put(g, window(2., 2.0, 2, 1, DK), x + (i - 1.5) * 2.8 + s * .5, 1.75, 4.57)
        put(g, window(3, 1.9, 3, 1, DK), x + s * (w / 2 + .02), 1.8, -1.2, '+x' if s > 0 else '-x')
        for i in range(3): put(g, window(1.8, 1.3, 2, 1, DK), x + (i - 1) * 3.6, 2.2, -6.97, '-z')
    tx, tz = -9.6, -4.4; g += sum_([wall((tx + a * 2.3, tz + b * 2.3), (tx + c * 2.3, tz + e * 2.3), -5, 11.2, STONE, sand) for a, b, c, e in ((-1, 1, 1, 1), (1, 1, 1, -1), (1, -1, -1, -1), (-1, -1, -1, 1))])
    for side, x, z in (('+z', tx, tz + 2.32), ('+x', tx + 2.32, tz), ('-x', tx - 2.32, tz), ('-z', tx, tz - 2.32)): put(g, window(2.6, 1.5, 3, 1, DK), x, 9.1, z, side)
    q = gable(5.2, 5.2, 0, .5, -1, PLANK, wood, False, .9, .9, P, cop, .42, 9, truss=False, under=-1); g += q.move(tx, 11.2, tz); g += chimney(2.1, 1.6, 4, 12.6, sand).move(5, 0, -3.2); g += deck(32, 8.6, 1.15, (0, 6.), 'cable').move(0, 0, 7.5); g += sheet(lambda u, v: np.stack([(u - .5) * 32, np.full_like(u, 1.15), 4.5 + v * 3.1], -1), cells(32, 1.6), 2, PLANK, (1.1, 1.05, 1), (0, 1, 0)); put(g, door(2.6, 2.5, (.7, .42, .3)), 0, 1.2, 7.72); lamps(g, [(-2.1, 2.9, 7.7), (2.1, 2.9, 7.7), (-11.2, 2.9, 4.57), (12., 2.9, 4.57)])
    for x, z in ((-12.6, 12.4), (-8., 13.4), (8.8, 13.2), (13, 12.2)): g += table().rot('y', x * 8).move(x, 1.16, z)
    return g, {'smoke': [5, 13.3, -3.2]}
def cull(g):
    """Drops triangles nobody can see: sealed in walls, joints and closed rooms. One goes only if rays from 10 points on it all stop within 20 m"""
    try: from mathutils import Vector
    except ImportError: return g   # dry run outside Blender
    T = bvh(g); p = g.v[g.t]; n = nrm(np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]) + 1e-12); u = kit._u[:28]; d = np.stack([np.sqrt(u[:, 0]) * np.cos(6.2832 * u[:, 1]), np.sqrt(u[:, 0]) * np.sin(6.2832 * u[:, 1]), np.sqrt(1 - u[:, 0])], 1); keep = np.zeros(len(g.t), bool)
    B = np.array([(1, 1, 1), (4, 1, 1), (1, 4, 1), (1, 1, 4), (10, 1, 1), (1, 10, 1), (1, 1, 10), (1, 1, .1), (1, .1, 1), (.1, 1, 1)], float); B /= B.sum(1)[:, None]
    for i in range(len(g.t)):
        x = nrm(np.cross(n[i], V(0, 1, 0) if abs(n[i][0]) > .9 else V(1, 0, 0))); D = [Vector(q) for q in d @ np.stack([x, np.cross(n[i], x), n[i]])]
        keep[i] = any(T.ray_cast(o, q, 20.)[3] is None for o in (Vector(b @ p[i] + n[i] * .004) for b in B) for q in D)
    g.t = g.t[keep]; return g.weld()
def bake(g, dist, rays, ground=0.):
    """One-bounce path trace per vertex: sky cover to alpha, light picked up from wood, stone, snow and lit windows as a gentle tint"""
    if kit.DRY: return g
    from mathutils import Vector; mean = [np.array(q['meanAlbedo']) for q in json.load(open(f'{OUT}/materials.json'))['layers']]; lay = [m['layer'] for m in json.load(open(f'{OUT}/materials.json'))['materials']]; T = bvh(g); fc = np.array([mean[lay[m]] / BOOST.get(m, 1) for m in g.m[g.t[:, 0]]]) * g.c[g.t[:, 0]]; lit = g.m[g.t[:, 0]] == LIT; sky = V(.86, .96, 1.16); snow = V(.86, .885, .92) * .85
    d = np.stack([np.sqrt(kit._u[:, 0]) * np.cos(6.2832 * kit._u[:, 1]), np.sqrt(kit._u[:, 0]) * np.sin(6.2832 * kit._u[:, 1]), np.sqrt(1 - kit._u[:, 0])], 1)[:rays]; key = np.c_[g.v.round(2), g.n.round(1)]; _, i0, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); vv, nn = g.v[i0], g.n[i0]; x = nrm(np.cross(nn, np.where(np.abs(nn[:, :1]) > .9, V(0, 1, 0), V(1, 0, 0)))); y = np.cross(nn, x); E = np.zeros((len(i0), 3)); O = np.zeros(len(i0))
    for i in range(len(i0)):
        D = d @ np.stack([x[i], y[i], nn[i]]); o = Vector(vv[i] + nn[i] * .01); e = np.zeros(3); s = 0.
        for k in range(rays):
            _, _, f, h = T.ray_cast(o, D[k], dist * 3)
            if D[k][1] < -1e-3:
                t = max((vv[i][1] - ground) / -D[k][1], 0)
                if h is None or t < h: e += snow * (.45 + .55 * min(t / dist, 1)); s += max(0, 1 - (t / dist) ** .7) if t < dist else 0; continue
            if h is None: e += sky; continue
            s += max(0, 1 - (h / dist) ** .7) if h < dist else 0; e += V(1.6, .95, .42) if lit[f] else fc[f] * .55
        E[i] = e / rays; O[i] = 1 - s / rays
    E = np.maximum(E, .02); L = E @ V(.2126, .7152, .0722); ch = E / L[:, None]; tint = np.clip(1 + (ch - 1) * .35, .75, 1.25); a = np.clip(.12 + .88 * np.clip(.55 * O + .55 * np.clip(L, 0, 1), 0, 1), 0, 1); m = g.m != LIT; j = inv.ravel(); g.c = np.where(m[:, None], np.clip(g.c * tint[j] , 0, None), g.c); g.a = np.where(m, a[j], 1.); return g
DEFS = {'lodge-mammoth': mammoth, 'lodge-snow-summit': snow_summit, 'lodge-bear-mountain': bear_mountain, 'lodge-snow-valley': snow_valley, 'lodge-park-city': park_city, 'lodge-canyons': canyons}
if __name__ == '__main__':
    want = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
    for k, fn in DEFS.items():
        if want and k not in want: continue
        at = []; ls = levels(lambda: (lambda r: (at.append(r[1]), r[0])[1])(fn()))
        n0 = [len(g.t) for g in ls]; ls = [cull(g) for g in ls]; print(k, 'hidden triangles dropped', [a - len(g.t) for a, g in zip(n0, ls)])
        for i, g in enumerate(ls): bake(g, 5., (40, 32, 32)[i])
        write(k, ls, ' '.join(fn.__doc__.split()) + '. Front and deck face +z, stone foot reaches 6 m below ground. Real metres.', at[0], 5)
