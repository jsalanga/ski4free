"""Folds, panel lines and colours of each outfit."""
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

class Skier:
    P = dict(white='#fff6ea', main='#ff4b2e', dark='#1c2350', dark2='#2c3777', yel='#ffc22e', grey='#c9cfe0')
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
        P = s.P; fr = p[:, 1] < 0
        return pick((neg(S, 5, 6, 7, 8) & fr, P['yel']), (neg(S, 3, 4) & fr & (p[:, 2] < s.c['neck'] + .06), P['dark']), (S[:, 0] > 0, P['white']), (S[:, 1] > 0, P['yel']), (S[:, 2] < 0, P['dark']), (S[:, 0] < 9, P['main']))
    def tf(s, c, m, n):
        q = np.hypot(c.lth * .075, (c.lz - c.Lt) * .75); d = leg_folds(c, .0050) + .003 * sm(.060, .050, q) * g(c.lth, 1.4); return d * (1 - .999 * np.clip(m.t[:, 0], 0, 1))
    def tfields(s, c, m, n):
        su = (c.lth - np.pi / 2 * 1.02) * .075; sw = .0065 + .007 * sm(.05, .75, c.lz); on = np.abs(su) < .06; st = [np.where(on, su - sw, .06), np.where(on, -su - sw, .06)]; q = np.hypot(c.lth * .075, (c.lz - c.Lt) * .75) - .056; q = np.where(np.abs(c.lth) < 2, q, .06)
        zh = c.z - s.c['trousers']['hemZ']; return cols(st + [q, zh - .030, zh - .040])
    def tcol(s, S, p, n): P = s.P; return pick((S[:, 3] < 0, P['dark2']), (S[:, 4] < 0, P['yel']), (neg(S, 0, 1), P['yel']), (S[:, 2] < 0, P['dark2']), (S[:, 0] < 9, P['dark']))

    # helmet: raised centre spine with side vents
    def helmet_off(s, az, ph, pe, H): return 0.
    def hfields(s, m, H, n):
        p = m.v - H.C; r = np.maximum(np.linalg.norm(p, axis=1), 1e-6); x = np.abs(p[:, 0]); y = p[:, 1] - 0; e = H.eye[2]; ang = np.arctan2(-y, p[:, 2])  # 0 = top, + = front
        up = p[:, 2] > .02; va = strips(x - .046 - .010 * np.cos(ang), (np.abs(ang + .12) - .50) * .11, .0068, .034, up); st = np.where(up | (y > 0), x - .013 - .008 * sm(-1.4, 1.2, ang), .06)
        inner = (np.hypot(p[:, 0] / H.a, p[:, 1] / H.b) + 0) ; pad = m.v[:, 2] - (e + .000); return cols([st, st - .005, np.where(y > -.045, pad, .06)] + va)
    def hcol(s, S, p, n): P = s.P; return pick((S[:, 2] < 0, P['dark']), (S[:, 0] < 0, P['main']), (S[:, 1] < 0, P['yel']), (neg(S, 3, 4, 5, 6), P['dark']), (S[:, 0] < 9, P['white']))
    def lfields(s, m, e): x, z = m.v[:, 0], m.v[:, 2] - e; u = x + z * .9; return cols([z + .004 + .10 * x, z + .018 + .10 * x] + band(u - .034, .007) + band(u - .050, .003))
    def lcol(s, S, p, n): return pick((neg(S, 2, 3) | neg(S, 4, 5), '#f3f4ff'), (S[:, 0] > 0, '#37d5ff'), (S[:, 1] > 0, '#a08cff'), (S[:, 0] < 9, '#ff5fb0'))

class Boarder:
    P = dict(teal='#13b5b1', teal2='#0d8f95', navy='#1b2454', navy2='#2c3777', mag='#ff3f86', sand='#f0d7a6', sand2='#d9b67c', cream='#fff1dc', boot='#4a3f78')
    def __init__(s, c, J): s.c, s.J = c, J; s.hz = J['thighL'][2]; s.zw = c['waist'] - .02
    def yoke(s, c): return np.minimum(c.z - (1.175 + .10 * c.x - .0 * c.y), .175 - c.s)
    def jf(s, c, m, n):
        d = sleeve_folds(c, .0088, .0145) + torso_folds(c, n, .0085, s.hz, s.zw, .021); y = s.yoke(c); d += .003 * sm(-.004, .004, y); fr = sm(0, .4, -n[:, 1])
        d -= .005 * g(c.sx, .006) * fr; d += .005 * sm(.006, -.002, s.pkt(c)) * fr; return d * (1 - .999 * np.clip(m.t[:, 1] + m.t[:, 2] - .25, 0, 1)) * (1 - .7 * m.t[:, 0])
    def pkt(s, c): return rect(c.x - .088, c.z - (s.hz + .012), .044, .052)
    def jfields(s, c, m, n):
        zh = c.z - (s.hz + s.c['jacket']['hem'] - s.c['jacket']['tail'] * (1 + np.clip(c.y / .11, -1, 1)) / 2); La = c.La; on = (n[:, 1] < .1) & (c.arm < .3); r = strips(c.x - .088, c.z - (s.hz + .012), .044, .052, on); return cols([s.yoke(c), np.where(c.arm < .5, zh - .020, .06)] + band(c.sx, .007) + r + [np.where(r[0] < .06, c.z - (s.hz + .040), .06), np.where(c.arm > .4, c.s - (La - .012), -.06)])
    def jcol(s, S, p, n):
        P = s.P; fr = p[:, 1] < 0
        return pick((neg(S, 2, 3) & fr & (p[:, 2] < s.c['neck'] + .05), P['mag']), (S[:, 9] > 0, P['mag']), (S[:, 0] > 0, P['navy']), (S[:, 1] < 0, P['navy']), (neg(S, 4, 5, 6, 7) & (S[:, 8] > 0), P['mag']), (neg(S, 4, 5, 6, 7), P['teal2']), (S[:, 0] < 9, P['teal']))
    def tpk(s, c): return rect((c.lth - np.pi / 2) * .095, c.lz - .235, .050, .060)
    def tf(s, c, m, n): return (leg_folds(c, .0085, .015, 1.2) + .006 * sm(.006, -.002, s.tpk(c))) * (1 - .999 * np.clip(m.t[:, 0], 0, 1))
    def tfields(s, c, m, n):
        zh = c.z - s.c['trousers']['hemZ']; r = strips((c.lth - np.pi / 2) * .095, c.lz - .235, .050, .060, (c.leg > .3) & (np.abs(c.lth - np.pi / 2) < 1.4)); k = strips(c.lth * .09, c.lz - c.Lt - .01, .058, .085, np.abs(c.lth) < 2)
        return cols(r + k + [np.where(r[0] < .06, c.lz - .200, .06), zh - .045])
    def tcol(s, S, p, n): P = s.P; return pick((S[:, 9] < 0, P['sand2']), (neg(S, 0, 1, 2, 3) & (S[:, 8] < 0), P['mag']), (neg(S, 0, 1, 2, 3), P['sand2']), (neg(S, 4, 5, 6, 7), P['sand2']), (S[:, 0] < 9, P['sand']))
    def helmet_off(s, az, ph, pe, H): return 0.
    def hfields(s, m, H, n):
        p = m.v - H.C; x = np.abs(p[:, 0]); y = p[:, 1]; e = H.eye[2]; ang = np.arctan2(-y, p[:, 2]); up = p[:, 2] > .03; va = strips(x - .030, (np.abs(ang - .05) - .42) * .11, .0065, .024, up); vb = strips(x - .064, (np.abs(ang - .05) - .36) * .11, .0065, .019, up)
        return cols([m.v[:, 2] - (e + .000), (m.t[:, 0] - .945) * .3] + va + vb)
    def hcol(s, S, p, n): P = s.P; return pick((S[:, 1] > 0, P['mag']), (neg(S, 2, 3, 4, 5) | neg(S, 6, 7, 8, 9), P['teal']), (S[:, 0] < 0, P['navy2']), (S[:, 0] < 9, P['navy']))
    def lfields(s, m, e): x, z = m.v[:, 0], m.v[:, 2] - e; u = x + z * .9; return cols([z + .008 + .10 * x] + band(u - .036, .008) + band(u - .054, .003))
    def lcol(s, S, p, n): return pick((neg(S, 1, 2) | neg(S, 3, 4), '#fff7e0'), (S[:, 0] > 0, '#ffb42e'), (S[:, 0] < 9, '#ff7a3c'))
DESIGN = dict(skier=Skier, boarder=Boarder)
