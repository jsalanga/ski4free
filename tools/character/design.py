"""Folds, panel lines and colour borders of each outfit. Colours are slot names; palettes.py says what they look like."""
import numpy as np
from base import V, sm
from garments import stroke

def g(x, w): return np.exp(-(x / w) ** 2)

def sleeve_folds(c, A, w=.010):
    """creases gathered at the inner elbow, wrapping round to the outside; a few drag lines and a stacked cuff"""
    Lu, La = c.Lu, c.La; s = c.s; a = c.ath * .055; d = np.zeros(len(s))
    for p, k, ww in ((((Lu - .002, -.075), (Lu + .003, 0), (Lu - .004, .075)), 1.15, 1.1), (((Lu - .012, .02), (Lu - .034, .07), (Lu - .040, .135)), .9, 1), (((Lu - .014, -.02), (Lu - .040, -.07), (Lu - .050, -.13)), .9, 1),
                     (((Lu + .014, .015), (Lu + .036, .07), (Lu + .040, .13)), .9, 1), (((Lu + .014, -.02), (Lu + .034, -.075), (Lu + .042, -.135)), .8, 1), (((Lu + .055, -.06), (Lu + .068, .0), (Lu + .058, .06)), .6, 1.1),
                     (((Lu - .068, -.05), (Lu - .080, .01), (Lu - .070, .06)), .6, 1.1), (((Lu * .34, -.02), (Lu * .50, .07), (Lu * .56, .14)), .55, 1.3),
                     (((La - .075, -.10), (La - .062, -.01), (La - .070, .09)), .75, 1), (((La - .045, .0), (La - .036, .09), (La - .044, .165)), .75, 1), (((La - .045, -.165), (La - .038, -.08), (La - .048, -.03)), .6, 1)):
        d += stroke(s, a, p, w * ww, A * k)
    return d * sm(.35, .75, c.arm)

def torso_folds(c, n, A, zh, zw, w=.012):
    """front and back: pulls from the armpit, soft breaks above the hem"""
    x, z = c.x, c.z; d = np.zeros(len(x)); fr = sm(-.1, .5, -n[:, 1]); bk = sm(-.1, .5, n[:, 1]); si = sm(.35, .85, np.abs(n[:, 0])); sx = c.sx; zs = c.a0[2]
    for p, k in ((((.155, zs - .075), (.115, zs - .115), (.060, zs - .125)), .8), (((.160, zs - .105), (.130, zs - .150), (.090, zs - .175)), .6)): d += fr * stroke(x, z, p, w, A * k)
    for p, k in ((((.150, zs - .06), (.110, zs - .10), (.055, zs - .120)), .8), (((.155, zs - .10), (.120, zs - .155), (.085, zs - .185)), .7), (((-.01, zw + .02), (.06, zw + .012), (.125, zw + .035)), .7), (((.02, zw - .03), (.08, zw - .034), (.14, zw - .01)), .7)): d += .6 * bk * stroke(x, z, p, w * 1.25, A * k)
    for p, k in ((((.150, zw + .030), (.100, zw + .006), (.050, zw + .008)), .9), (((.150, zw - .012), (.105, zw - .034), (.040, zw - .030)), .8), (((.165, zw - .055), (.12, zw - .066), (.075, zw - .060)), .5)): d += fr * stroke(x, z, p, w, A * k)
    y = c.y
    for p, k in ((((-.07, zw + .035), (0, zw + .022), (.07, zw + .035)), 1.), (((-.08, zw - .012), (0, zw - .022), (.075, zw - .006)), 1.)): d += si * stroke(y, z, p, w, A * k)
    return d * (1 - sm(.15, .5, c.arm))

def leg_folds(c, A, w=.012, stack=1.):
    lz, a, Lt, Ll = c.lz, c.lth * .075, c.Lt, c.Ll; bk = np.where(c.lth > 0, c.lth - np.pi, c.lth + np.pi) * .075; d = np.zeros(len(a)); fr = g(c.lth, 1.7); br = 1 - fr
    f = lambda p, k, ww=1: stroke(lz, a, p, w * ww, A * k) * sm(.0, .25, fr)
    b = lambda p, k, ww=1: stroke(lz, bk, p, w * ww, A * k) * sm(.0, .25, br)
    d += b(((Lt + .004, -.12), (Lt + .012, 0), (Lt + .004, .12)), 1.1) + b(((Lt - .035, -.11), (Lt - .022, 0), (Lt - .035, .11)), .9) + b(((Lt + .045, -.10), (Lt + .040, .01), (Lt + .050, .10)), .8) + b(((Lt - .085, -.10), (Lt - .062, -.03), (Lt - .070, .05)), .5)
    d += f(((Lt + .058, -.10), (Lt + .070, 0), (Lt + .058, .10)), .8) + f(((Lt - .075, .11), (Lt - .066, .03), (Lt - .078, -.04)), .55)
    d += f(((.03, -.10), (.075, -.02), (.085, .08)), .8) + f(((.075, -.12), (.125, -.04), (.140, .05)), .6)            # pulls from the crotch
    d += b(((.09, -.03), (.12, .05), (.115, .13)), .7)
    for k, z0 in enumerate((.075, .045, .018)):
        z = Ll - z0 - .055; d += stack * (f(((z + .006, -.15 + .05 * k), (z - .006, 0), (z + .008, .10 + .03 * k)), .8) + b(((z - .010, -.13), (z + .004, .02), (z - .006, .14)), .8))
    return d * sm(.02, .07, lz + .03) * sm(.25, .7, c.leg)

def rect(u, v, a, b): return np.maximum(np.abs(u) - a, np.abs(v) - b)
class Col(np.ndarray): pass
class Cols(np.ndarray): pass
_gid = [0]
def cols(xs):
    """stack colour-cut columns, remembering which ones form one patch"""
    r = np.stack([np.asarray(x, float) for x in xs], 1).view(Cols); r.groups = [getattr(x, 'g', None) for x in xs]; return r
def strips(u, v, a, b, on):
    """four half-planes of a small patch |u|<a, |v|<b (exact even when triangles are bigger than it)"""
    _gid[0] += 1; out = []
    for x in (u - a, -u - a, v - b, -v - b): y = np.where(on, x, .06).view(Col); y.g = _gid[0]; out.append(y)
    return out
def band(u, a): return [u - a, -u - a]
neg = lambda S, *k: np.all(S[:, list(k)] < 0, 1)
def pick(*rules):
    """rules: (condition, colour) first match wins"""
    n = len(rules[0][0]); out = np.empty(n, object); done = np.zeros(n, bool)
    for q, col in rules: k = q & ~done; out[k] = col; done |= k
    return out

class Design:
    thin = ()                  # details too small to keep on the phone model
    low = False
    """base for the newer outfits: named colour fields, so rules can say q('belt') instead of counting columns"""
    A, W = .006, .013          # depth and width of the folds
    def __init__(s, c, J): s.c, s.J = c, J; s.hz = J['thighL'][2]; s.zw = c['waist'] - .015; s.arm = .5
    def lay(s, *named):
        """(name, list of columns) pairs -> columns; a name is true where all its columns are negative"""
        s.ix, cs = {}, []
        for n, k in named:
            if s.low and n in s.thin: k = [0 * x + 1. for x in k]
            s.ix[n] = list(range(len(cs), len(cs) + len(k))); cs += k
        return cols(cs)
    def q(s, S): return lambda n: neg(S, *s.ix[n])
    def hemz(s, c): j = s.c['jacket']; return c.z - (s.hz + j['hem'] - j['tail'] * (1 + np.clip(c.y / .11, -1, 1)) / 2)
    def flat(s, m, *k): return 1 - .999 * np.clip(sum(m.t[:, i] for i in k) - .25, 0, 1)
    def lfields(s, m, e): x, z = m.v[:, 0], m.v[:, 2] - e; u = x + z * .9; return cols([z + .004 + .10 * x, z + .018 + .10 * x] + band(u - .034, .007) + band(u - .050, .003))
    def lcol(s, S, p, n): return pick((neg(S, 2, 3) | neg(S, 4, 5), 'glint'), (S[:, 0] > 0, 'lens'), (S[:, 1] > 0, 'lens2'), (S[:, 0] < 9, 'lens3'))
    def hatf(s, m, H, n): return s.lay(('cuff', [.985 - m.t[:, 0]]))
    def hatc(s, S, p, n): q = s.q(S); return pick((q('cuff'), 'hat2'), (S[:, 0] < 9, 'hat'))
only = lambda on, x: np.where(on, x, .06)      # keep a border off everything outside `on`

class Moss(Design):
    """long, heavy parka over broad shoulders"""
    thin = ('waist', 'pk2', 'flap2', 'line')
    def jf(s, c, m, n):
        d = sleeve_folds(c, .0100, .017) + .8 * torso_folds(c, n, .0085, s.hz, s.zw, .023); fr = sm(0, .4, -n[:, 1]); z = c.z - s.zw - .004; d -= .008 * g(z, .013) * (1 - sm(.2, .5, c.arm)); d += .004 * sm(-.004, .004, s.yoke(c)); d -= .005 * g(c.sx, .007) * fr
        for p in s.pk(c): d += .007 * sm(.006, -.003, p) * fr
        return d * s.flat(m, 1, 2) * (1 - .6 * np.clip(m.t[:, 0], 0, 1))
    def yoke(s, c): return np.minimum(c.z - (s.c['chest'] + .115 - .10 * c.x), .150 - c.s)
    def pk(s, c): return [rect(c.x - .118, c.z - (s.hz - .055), .058, .062) + 9 * (c.arm > .3), rect(c.x - .095, c.z - (s.c['chest'] + .035), .040, .040) + 9 * (c.arm > .3)]
    def jfields(s, c, m, n):
        t = c.arm < .3; on = (n[:, 1] < .2) & t; z0, z1 = s.hz - .055, s.c['chest'] + .035; L = c.La
        return s.lay(('yoke', [-s.yoke(c)]), ('zip', band(c.sx, .0075)), ('pk', strips(c.x - .118, c.z - z0, .058, .062, on)), ('flap', strips(c.x - .118, c.z - (z0 + .046), .062, .018, on)), ('pk2', strips(c.x - .095, c.z - z1, .040, .040, on)), ('flap2', strips(c.x - .095, c.z - (z1 + .030), .044, .013, on)), ('waist', [only(t, x) for x in band(c.z - s.zw - .004, .006)]), ('hem', [only(t, s.hemz(c) - .034)]), ('cuff', [only(c.arm > .4, L - .030 - c.s)]))
    def jcol(s, S, p, n):
        q = s.q(S); fr = p[:, 1] < 0; return pick((q('zip') & fr & (p[:, 2] < s.c['neck'] + .06), 'trim'), (q('flap') | q('flap2'), 'main2'), (q('pk') | q('pk2'), 'main3'), (q('cuff'), 'main2'), (q('waist'), 'main2'), (q('hem'), 'main2'), (q('yoke'), 'main2'), (S[:, 0] < 9, 'main'))
    def tf(s, c, m, n): return leg_folds(c, .0085, .016, 1.2) * s.flat(m, 0)
    def tfields(s, c, m, n): return s.lay(('knee', strips(c.lth * .10, c.lz - c.Lt - .005, .064, .090, np.abs(c.lth) < 2)), ('hem', [c.z - s.c['trousers']['hemZ'] - .040]))
    def tcol(s, S, p, n): q = s.q(S); return pick((q('knee'), 'pants2'), (q('hem'), 'pants2'), (S[:, 0] < 9, 'pants'))
    def hatf(s, m, H, n):
        az = np.arctan2(m.v[:, 0], -(m.v[:, 1] - H.C[1])); t = m.t[:, 0]; z = .055 * np.abs(((az * 11 / np.pi) % 2) - 1); return s.lay(('cuff', [.985 - t]), ('zig', [np.where(t < .95, x, .06) for x in band((t - .70 - z) * .5, .020)]), ('line', [np.where(t < .95, x, .06) for x in band((t - .52) * .5, .011)]))
    def hatc(s, S, p, n): q = s.q(S); return pick((q('cuff'), 'hat2'), (q('zig') | q('line'), 'hat3'), (S[:, 0] < 9, 'hat'))

class Rio(Design):
    """belted 80s one-piece with big chevrons"""
    thin = ('b2', 'side2', 'cuff2')
    def v(s, c): return np.minimum(c.z - (s.c['chest'] + .030 + .62 * c.x), 9), c.s
    def jf(s, c, m, n): fr = sm(0, .4, -n[:, 1]); return (sleeve_folds(c, .0075, .012) + torso_folds(c, n, .0065, s.hz, s.zw, .015) - .004 * g(c.sx, .005) * fr) * s.flat(m, 1, 2) * (1 - .8 * np.clip(m.t[:, 0], 0, 1))
    def jfields(s, c, m, n):
        z, a = s.v(c); t = c.arm < .5; w = np.where(c.arm < .5, z, .165 - a); L = c.La
        return s.lay(('top', [-w]), ('b1', band(w + .024, .012)), ('b2', band(w + .062, .012)), ('zip', band(c.sx, .0055)), ('belt', [only(t, c.z - (s.hz + .098))]), ('cuff', [only(~t, L - .040 - a)]), ('cuff2', [only(~t, L - .062 - a)]))
    def jcol(s, S, p, n): q = s.q(S); return pick((q('belt'), 'belt'), (q('zip') & (p[:, 1] < 0) & (p[:, 2] < s.c['neck'] + .05), 'zip'), (q('cuff'), 'trim'), (q('cuff2'), 'top'), (q('top'), 'top'), (q('b1'), 'trim'), (q('b2'), 'top'), (S[:, 0] < 9, 'main'))
    def tf(s, c, m, n): return leg_folds(c, .0060, .012) * s.flat(m, 0)
    def tfields(s, c, m, n):
        u = (c.lth - np.pi / 2) * .085; on = np.abs(u) < .07; w = .010 + .030 * sm(.0, .75, c.lz); zh = c.z - s.c['trousers']['hemZ']
        return s.lay(('side', [only(on, u - w), only(on, -u - w)]), ('side2', [only(on, u - w - .009), only(on, -u - w - .009)]), ('hem', [zh - .030]))
    def tcol(s, S, p, n): q = s.q(S); return pick((q('hem'), 'top'), (q('side'), 'top'), (q('side2'), 'trim'), (S[:, 0] < 9, 'main'))

class Sable(Design):
    """second-skin race suit: speed lines instead of folds"""
    thin = ('s2', 'a2', 'knee')
    def ln(s, c): return (c.x - (.010 + .31 * np.clip(c.z - s.zw + .05, 0, 1))) * .955
    def jf(s, c, m, n): fr = sm(0, .4, -n[:, 1]); return (sleeve_folds(c, .0032, .008) + .7 * torso_folds(c, n, .0032, s.hz, s.zw, .012) - .003 * g(c.sx, .0045) * fr) * s.flat(m, 1, 2) * (1 - .8 * np.clip(m.t[:, 0], 0, 1))
    def jfields(s, c, m, n):
        t = c.arm < .5; l = np.where(t, s.ln(c), .06); u = ((c.ath + np.pi / 2) % (2 * np.pi) - np.pi) * .055; w = .017 if s.low else .013; L = c.La; arm = lambda a: [np.where(c.arm > .2, x, .06) for x in band(u, a)]; end = s.J['upperArmL'][2] - .085 - .25 * (.14 - c.x)
        return s.lay(('s1', [only(t, -l), only(t, l - .036), only(t, c.z - end)]), ('s2', [only(t, .046 - l), only(t, l - .056), only(t, c.z - end)]), ('a1', arm(w)), ('a2', arm(w + .011)), ('zip', band(c.sx, .0038)), ('cuff', [only(~t, L - .028 - c.s)]))
    def jcol(s, S, p, n): q = s.q(S); return pick((q('zip') & (p[:, 1] < 0) & (p[:, 2] < s.c['neck'] + .06), 'trim'), (q('cuff'), 'silver'), (q('s1'), 'silver'), (q('s2'), 'trim'), (q('a1'), 'silver'), (q('a2'), 'trim'), (S[:, 0] < 9, 'main'))
    def tf(s, c, m, n): return leg_folds(c, .0030, .009, .5) * s.flat(m, 0)
    def tfields(s, c, m, n):
        u = (c.lth - np.pi / 2) * .070; on = np.abs(u) < .068; w = .034 - .026 * sm(.02, .62, c.lz); return s.lay(('s1', [only(on, u - w), only(on, -u - w)]), ('s2', [only(on, u - w - .008), only(on, -u - w - .008)]), ('knee', strips(c.lth * .075, c.lz - c.Lt, .040, .075, np.abs(c.lth) < 2)), ('hem', [c.z - s.c['trousers']['hemZ'] - .018]))
    def tcol(s, S, p, n): q = s.q(S); return pick((q('hem'), 'trim'), (q('s1'), 'silver'), (q('s2'), 'trim'), (q('knee'), 'main2'), (S[:, 0] < 9, 'main'))
    def hfields(s, m, H, n):
        p = m.v - H.C; x = np.abs(p[:, 0]); y = p[:, 1]; ang = np.arctan2(-y, p[:, 2]); e = H.eye[2]; w = .012 + .020 * sm(1.2, -1.4, ang); on = (p[:, 2] > .0) | (y > 0); d = only(on, x - w - .020); return s.lay(('low', [only(y > -.045, m.v[:, 2] - e - .002)]), ('rim', [(.945 - m.t[:, 0]) * .3]), ('s1', band(d, .010)), ('s2', band(d - .019, .0032)))
    def hcol(s, S, p, n): q = s.q(S); return pick((q('low'), 'hatDark'), (q('s1'), 'hat2'), (q('s2'), 'hat3'), (S[:, 0] < 9, 'hat'))

class Pip(Design):
    """hoodie three sizes too big"""
    thin = ('edge', 'tab', 'flap')
    def jf(s, c, m, n):
        d = sleeve_folds(c, .0120, .018) + torso_folds(c, n, .0115, s.hz, s.zw, .024); fr = sm(0, .4, -n[:, 1]); L = c.La; u = np.clip(c.s - (L - .17), 0, None) * (c.arm > .5); d += .006 * np.sin(u / .034 * 2 * np.pi) * sm(0, .03, u) * sm(L, L - .02, c.s); d += .008 * sm(.006, -.003, s.pkt(c)) * fr; d *= 1 - np.exp(-(c.x / .06) ** 4) * (c.arm < .3) * sm(0, .02, c.y); return d * s.flat(m, 1, 2) * (1 - .8 * np.clip(m.t[:, 0], 0, 1))
    def pkt(s, c): z = c.z - (s.hz + .035); return np.maximum(np.abs(z) - .062, c.x - .125 + .55 * np.clip(z + .01, 0, 1)) + 9 * (c.arm > .3)
    def jfields(s, c, m, n):
        t = c.arm < .3; fr = t & (n[:, 1] < .15); bk = t & (n[:, 1] > -.05); L = c.La; z = c.z - (s.hz + .035); zc = s.c['chest'] + .020; r = lambda x, y, R: only(bk, np.hypot(c.sx - x, c.z - zc - y) - R)
        return s.lay(('hem', [only(t, s.hemz(c) - .046)]), ('cuff', [only(c.arm > .4, L - .048 - c.s)]), ('pkt', [only(fr, x) for x in (z - .062, -z - .062, c.x - .125 + .55 * np.clip(z + .01, 0, 1))]), ('edge', [only(fr, x) for x in (z - .062, -z - .062, c.x - .125 + .55 * np.clip(z + .01, 0, 1), .110 - c.x - .55 * np.clip(z + .01, 0, 1))]), ('moon', [r(0, 0, .086)]), ('bite', [r(.040, .030, .070)]), ('st1', [only(c.arm > .5, x) for x in band(c.s - .205, .014)]), ('st2', [only(c.arm > .5, x) for x in band(c.s - .250, .014)]))
    def jcol(s, S, p, n): q = s.q(S); return pick((q('hem') | q('cuff'), 'main2'), (q('edge'), 'main2'), (q('pkt'), 'main3'), (q('moon') & ~q('bite'), 'trim'), (q('st1') | q('st2'), 'trim'), (S[:, 0] < 9, 'main'))
    def tpk(s, c): return rect((c.lth - np.pi / 2) * .10, c.lz - .255, .062, .075)
    def tf(s, c, m, n): return (leg_folds(c, .0105, .017, 1.6) + .009 * sm(.006, -.002, s.tpk(c))) * s.flat(m, 0)
    def tfields(s, c, m, n):
        on = (c.leg > .3) & (np.abs(c.lth - np.pi / 2) < 1.4); u = (c.lth - np.pi / 2) * .10; return s.lay(('pk', strips(u, c.lz - .255, .062, .075, on)), ('flap', strips(u, c.lz - .198, .066, .020, on)), ('tab', strips(u, c.lz - .212, .010, .016, on)), ('hem', [c.z - s.c['trousers']['hemZ'] - .030]))
    def tcol(s, S, p, n): q = s.q(S); return pick((q('tab'), 'trim'), (q('flap'), 'pants3'), (q('pk'), 'pants2'), (q('hem'), 'pants2'), (S[:, 0] < 9, 'pants'))

class Kit:
    def __init__(s, c, J): s.c, s.J = c, J; s.hz = J['thighL'][2]; s.zw = c['waist'] - .01
    def yoke(s, c): return np.minimum(c.z - (1.262 - .30 * c.x), .155 - c.s)
    def pocket(s, c): u, v = c.sx - .080, c.z - 1.185; q = .30; return u * np.cos(q) + v * np.sin(q), -u * np.sin(q) + v * np.cos(q)
    def jf(s, c, m, n):
        d = sleeve_folds(c, .0055, .011) + torso_folds(c, n, .0055, s.hz, s.zw, .016)
        y = s.yoke(c); d += .0025 * sm(-.004, .004, y) - .003 * g(y + .012, .004); fr = sm(0, .4, -n[:, 1]) * (1 - m.t[:, 1] * .0)
        d -= .004 * g(c.sx, .005) * fr; k = 1 - np.clip(m.t[:, 0] * 2, 0, 1); return d * (1 - .999 * np.clip(m.t[:, 0] + m.t[:, 1] - .25, 0, 1))
    def jfields(s, c, m, n):
        zh = c.z - (s.hz + s.c['jacket']['hem'] - s.c['jacket']['tail'] * (1 + np.clip(c.y / .11, -1, 1)) / 2); s_ = np.where(c.arm > .5, c.s, 0)
        pu, pv = s.pocket(c)
        return cols([s.yoke(c), s.yoke(c) + .013, np.where(c.arm < .5, zh - .030, .06)] + band(c.sx, .0045) + strips(pu, pv, .038, .005, n[:, 1] < 0))
    def jcol(s, S, p, n):
        fr = p[:, 1] < 0
        return pick((neg(S, 5, 6, 7, 8) & fr, 'trim'), (neg(S, 3, 4) & fr & (p[:, 2] < s.c['neck'] + .06), 'pants'), (S[:, 0] > 0, 'top'), (S[:, 1] > 0, 'trim'), (S[:, 2] < 0, 'pants'), (S[:, 0] < 9, 'main'))
    def tf(s, c, m, n):
        q = np.hypot(c.lth * .075, (c.lz - c.Lt) * .75); d = leg_folds(c, .0050) + .003 * sm(.060, .050, q) * g(c.lth, 1.4); return d * (1 - .999 * np.clip(m.t[:, 0], 0, 1))
    def tfields(s, c, m, n):
        su = (c.lth - np.pi / 2 * 1.02) * .075; sw = .0065 + .007 * sm(.05, .75, c.lz); on = np.abs(su) < .06; st = [np.where(on, su - sw, .06), np.where(on, -su - sw, .06)]; q = np.hypot(c.lth * .075, (c.lz - c.Lt) * .75) - .056; q = np.where(np.abs(c.lth) < 2, q, .06)
        zh = c.z - s.c['trousers']['hemZ']; return cols(st + [q, zh - .030, zh - .040])
    def tcol(s, S, p, n): return pick((S[:, 3] < 0, 'pants2'), (S[:, 4] < 0, 'trim'), (neg(S, 0, 1), 'trim'), (S[:, 2] < 0, 'pants2'), (S[:, 0] < 9, 'pants'))

    # helmet: raised centre spine with side vents
    def hfields(s, m, H, n):
        p = m.v - H.C; r = np.maximum(np.linalg.norm(p, axis=1), 1e-6); x = np.abs(p[:, 0]); y = p[:, 1] - 0; e = H.eye[2]; ang = np.arctan2(-y, p[:, 2])  # 0 = top, + = front
        up = p[:, 2] > .02; va = strips(x - .046 - .010 * np.cos(ang), (np.abs(ang + .12) - .50) * .11, .0068, .034, up); st = np.where(up | (y > 0), x - .013 - .008 * sm(-1.4, 1.2, ang), .06)
        inner = (np.hypot(p[:, 0] / H.a, p[:, 1] / H.b) + 0) ; pad = m.v[:, 2] - (e + .000); return cols([st, st - .005, np.where(y > -.045, pad, .06)] + va)
    def hcol(s, S, p, n): return pick((S[:, 2] < 0, 'hatDark'), (S[:, 0] < 0, 'hat2'), (S[:, 1] < 0, 'hat3'), (neg(S, 3, 4, 5, 6), 'hatDark'), (S[:, 0] < 9, 'hat'))
    def lfields(s, m, e): x, z = m.v[:, 0], m.v[:, 2] - e; u = x + z * .9; return cols([z + .004 + .10 * x, z + .018 + .10 * x] + band(u - .034, .007) + band(u - .050, .003))
    def lcol(s, S, p, n): return pick((neg(S, 2, 3) | neg(S, 4, 5), 'glint'), (S[:, 0] > 0, 'lens'), (S[:, 1] > 0, 'lens2'), (S[:, 0] < 9, 'lens3'))

class Juno:
    def __init__(s, c, J): s.c, s.J = c, J; s.hz = J['thighL'][2]; s.zw = c['waist'] - .02
    def yoke(s, c): return np.minimum(c.z - (1.175 + .10 * c.x - .0 * c.y), .175 - c.s)
    def jf(s, c, m, n):
        d = sleeve_folds(c, .0088, .0145) + torso_folds(c, n, .0085, s.hz, s.zw, .021); y = s.yoke(c); d += .003 * sm(-.004, .004, y); fr = sm(0, .4, -n[:, 1])
        d -= .005 * g(c.sx, .006) * fr; d += .005 * sm(.006, -.002, s.pkt(c)) * fr; return d * (1 - .999 * np.clip(m.t[:, 1] + m.t[:, 2] - .25, 0, 1)) * (1 - .7 * m.t[:, 0])
    def pkt(s, c): return rect(c.x - .088, c.z - (s.hz + .012), .044, .052)
    def jfields(s, c, m, n):
        zh = c.z - (s.hz + s.c['jacket']['hem'] - s.c['jacket']['tail'] * (1 + np.clip(c.y / .11, -1, 1)) / 2); La = c.La; on = (n[:, 1] < .1) & (c.arm < .3); r = strips(c.x - .088, c.z - (s.hz + .012), .044, .052, on); return cols([s.yoke(c), np.where(c.arm < .5, zh - .020, .06)] + band(c.sx, .007) + r + [np.where(r[0] < .06, c.z - (s.hz + .040), .06), np.where(c.arm > .4, c.s - (La - .012), -.06)])
    def jcol(s, S, p, n):
        fr = p[:, 1] < 0
        return pick((neg(S, 2, 3) & fr & (p[:, 2] < s.c['neck'] + .05), 'trim'), (S[:, 9] > 0, 'trim'), (S[:, 0] > 0, 'top'), (S[:, 1] < 0, 'top'), (neg(S, 4, 5, 6, 7) & (S[:, 8] > 0), 'trim'), (neg(S, 4, 5, 6, 7), 'main2'), (S[:, 0] < 9, 'main'))
    def tpk(s, c): return rect((c.lth - np.pi / 2) * .095, c.lz - .235, .050, .060)
    def tf(s, c, m, n): return (leg_folds(c, .0085, .015, 1.2) + .006 * sm(.006, -.002, s.tpk(c))) * (1 - .999 * np.clip(m.t[:, 0], 0, 1))
    def tfields(s, c, m, n):
        zh = c.z - s.c['trousers']['hemZ']; r = strips((c.lth - np.pi / 2) * .095, c.lz - .235, .050, .060, (c.leg > .3) & (np.abs(c.lth - np.pi / 2) < 1.4)); k = strips(c.lth * .09, c.lz - c.Lt - .01, .058, .085, np.abs(c.lth) < 2)
        return cols(r + k + [np.where(r[0] < .06, c.lz - .200, .06), zh - .045])
    def tcol(s, S, p, n): return pick((S[:, 9] < 0, 'pants2'), (neg(S, 0, 1, 2, 3) & (S[:, 8] < 0), 'trim'), (neg(S, 0, 1, 2, 3), 'pants2'), (neg(S, 4, 5, 6, 7), 'pants2'), (S[:, 0] < 9, 'pants'))
    def hfields(s, m, H, n):
        p = m.v - H.C; x = np.abs(p[:, 0]); y = p[:, 1]; e = H.eye[2]; ang = np.arctan2(-y, p[:, 2]); up = p[:, 2] > .03; va = strips(x - .030, (np.abs(ang - .05) - .42) * .11, .0065, .024, up); vb = strips(x - .064, (np.abs(ang - .05) - .36) * .11, .0065, .019, up)
        return cols([m.v[:, 2] - (e + .000), (m.t[:, 0] - .945) * .3] + va + vb)
    def hcol(s, S, p, n): return pick((S[:, 1] > 0, 'hat3'), (neg(S, 2, 3, 4, 5) | neg(S, 6, 7, 8, 9), 'hat2'), (S[:, 0] < 0, 'hatDark'), (S[:, 0] < 9, 'hat'))
    def lfields(s, m, e): x, z = m.v[:, 0], m.v[:, 2] - e; u = x + z * .9; return cols([z + .008 + .10 * x] + band(u - .036, .008) + band(u - .054, .003))
    def lcol(s, S, p, n): return pick((neg(S, 1, 2) | neg(S, 3, 4), 'glint'), (S[:, 0] > 0, 'lens'), (S[:, 0] < 9, 'lens3'))
DESIGN = dict(kit=Kit, juno=Juno, moss=Moss, rio=Rio, sable=Sable, pip=Pip)
