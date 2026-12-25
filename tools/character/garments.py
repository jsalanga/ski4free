"""Jacket and trousers: clean quad shells grown from MPFB's tights helper, draped, folded and colour-cut."""
import numpy as np
from mathutils import Vector
from base import BONES, BI, V, nrm, sm
from geom import M, Part, subdiv, decimate, find_loop, loops, ring_strip, bvh, nearest_normals

ARM = lambda s: [BI[b + s] for b in ('upperArm', 'foreArm', 'foreArmTwist', 'hand')]
LEG = lambda s: [BI[b + s] for b in ('thigh', 'shin', 'foot')]

class Co:
    """rest-pose coordinates used for draping, folds and colour borders (mirrored: x >= 0)"""
    def __init__(s, v, w, J):
        s.x = np.abs(v[:, 0]); s.sx = v[:, 0]; s.y = v[:, 1]; s.z = v[:, 2]; s.v = v; p = np.c_[s.x, s.y, s.z]
        s.arm = w[:, ARM('L') + ARM('R')].sum(1); s.leg = w[:, LEG('L') + LEG('R')].sum(1)
        a, e, h = J['upperArmL'], J['foreArmL'], J['handL']; d = nrm(h - a); s.Lu = np.linalg.norm(e - a); s.La = np.linalg.norm(h - a)
        q = p - a; s.s = q @ d; up = V(-d[2], 0, d[0]); s.af = -q[:, 1]; s.au = q @ up; s.ath = np.arctan2(s.au, s.af); s.ar = np.hypot(s.af, s.au); s.ad = d; s.aup = up; s.a0 = a
        t, k, f = J['thighL'], J['shinL'], J['footL']; s.lz = t[2] - s.z; s.Lt = t[2] - k[2]; s.Ll = t[2] - f[2]
        u = np.clip((t[2] - s.z) / (t[2] - k[2]), 0, None); u2 = np.clip((k[2] - s.z) / (k[2] - f[2]), 0, None)
        c = np.where((s.z > k[2])[:, None], t + (k - t) * u[:, None], k + (f - k) * u2[:, None]); s.lc = c
        s.lf = -(s.y - c[:, 1]); s.lo = s.x - c[:, 0]; s.lth = np.arctan2(s.lo, s.lf); s.lr = np.hypot(s.lf, s.lo)

def stroke(a, b, pts, w, d, ridge=.6):
    """crease along a polyline in an unwrapped (a, b) plane: valley with a soft ridge beside it"""
    P = np.array(pts, float); seg = P[1:] - P[:-1]; L = np.r_[0, np.cumsum(np.linalg.norm(seg, axis=1))]; best = np.full(len(a), 1e9); sd = np.zeros(len(a)); tt = np.zeros(len(a)); q = np.c_[a, b]
    for i, s in enumerate(seg):
        l = np.linalg.norm(s); u = s / l; r = q - P[i]; t = np.clip(r @ u, 0, l); e = r - t[:, None] * u; di = np.linalg.norm(e, axis=1); c = di < best
        best[c] = di[c]; sd[c] = (np.sign(u[0] * r[:, 1] - u[1] * r[:, 0]) * di)[c]; tt[c] = ((L[i] + t) / L[-1])[c]
    amp = np.clip(np.sin(np.pi * np.clip(tt * .92 + .04, 0, 1)), 0, 1) ** .7; x = sd / w
    return d * amp * (-np.exp(-x ** 2) + ridge * np.exp(-((x - 1.9) / 1.2) ** 2) + .35 * np.exp(-((x + 1.8) / 1.1) ** 2))

def component(m, loop_sets, seed):
    """faces reachable from the face nearest `seed` without crossing the given edge loops"""
    bad = set()
    for L in loop_sets:
        for i in range(len(L)): a, b = L[i], L[(i + 1) % len(L)]; bad.add((min(a, b), max(a, b)))
    ef = {}; cen = np.array([m.v[list(x)].mean(0) for x in m.f])
    for i, x in enumerate(m.f):
        for j in range(len(x)): a, b = x[j], x[(j + 1) % len(x)]; ef.setdefault((min(a, b), max(a, b)), []).append(i)
    st = [int(np.argmin(((cen - seed) ** 2).sum(1)))]; seen = set(st)
    while st:
        x = m.f[st.pop()]
        for j in range(len(x)):
            k = (min(x[j], x[(j + 1) % len(x)]), max(x[j], x[(j + 1) % len(x)]))
            if k in bad: continue
            for g in ef[k]:
                if g not in seen: seen.add(g); st.append(g)
    return np.array([i in seen for i in range(len(m.f))])

def bloops(m):
    """ordered boundary loops, each running with the face orientation"""
    d = {}
    for x in m.f:
        for i in range(len(x)): d[(x[i], x[(i + 1) % len(x)])] = 1
    nx = {a: b for (a, b) in d if (b, a) not in d}; out = []
    while nx:
        a = next(iter(nx)); L = [a]; b = nx.pop(a)
        while b != a: L.append(b); b = nx.pop(b)
        out.append(L)
    return out

def extend(m, loop, rings, w=None, tag=None):
    """grow quads from a boundary loop through a list of vertex rings"""
    n = len(loop); idx = [loop]
    for i, r in enumerate(rings):
        k = len(m.v); m.v = np.r_[m.v, r]; m.w = np.r_[m.w, m.w[loop] if w is None else (w[i] if np.ndim(w[i]) == 2 else np.repeat(w[i][None], n, 0))]
        t = m.t[loop].copy()
        if tag is not None: t[:, tag] = 1
        m.t = np.r_[m.t, t]; idx.append(list(range(k, k + n)))
    m.f += ring_strip(idx, True, True); m._a = None; return idx

def tights(b):
    k = np.zeros(len(b['v']), bool); k[b['g']['helper-tights']] = 1; m = M(b['v'], b['f'], b['w'])
    return m.sub([all(k[i] for i in x) for x in m.f])

def torso_loop(T, z, xmax=9, xmin=.15):
    c = np.nonzero((np.abs(T.v[:, 0]) < .004) & (np.abs(T.v[:, 2] - z) < .09))[0]
    def sc(p):
        ex = np.ptp(p[:, 0])
        return abs(p[:, 2].mean() - z) + np.ptp(p[:, 2]) * .15 + (9 if ex > xmax or ex < xmin or np.ptp(p[:, 1]) < .05 else 0)
    return find_loop(T, c, sc)

def relax_limb(m, co, mask, axis_pt, d, prof, k):
    """pull limb cross-sections towards a round cloth profile so muscles do not print through"""

def jacket(c, b):
    J, g = b['J'], c['jacket']; T = tights(b); hz = J['thighL'][2]
    hem = torso_loop(T, hz + .075); neck = torso_loop(T, c['neck'] + .012, .24, .08)
    m = T.sub(component(T, [hem, neck], V(0, -.12, c['chest'])))
    co = Co(m.v, m.w, J); tor = 1 - sm(.3, .8, co.arm); m.smooth(8, .5, tor); m.smooth(3, .5)
    co = Co(m.v, m.w, J); n = m.normals(); a = sm(.25, .9, co.arm)
    off = g['off'][0] * (1 - a) + g['off'][1] * a + g['off'][2] * np.exp(-((co.z - (hz + .1)) / .07) ** 2) * (1 - a)
    m.v = m.v + n * off[:, None]
    # sleeves: blend the section towards a round profile
    co = Co(m.v, m.w, J); R = np.interp(co.s, [0, .08, co.Lu - .02, co.Lu + .06, co.La], g['sleeve']); k = g['round'] * sm(.05, .13, co.s) * sm(.6, .95, co.arm); f = 1 + k * (R / np.maximum(co.ar, .01) - 1)
    if g.get('tuck'): u = sm(co.La - .112, co.La - .078, co.s) * sm(.6, .95, co.arm); f = f * (1 - u) + u * g['tuck'] / np.maximum(co.ar, .01)
    q = m.v.copy(); q[:, 0] = co.x; ax = co.a0 + co.s[:, None] * co.ad; q = ax + (q - ax) * f[:, None]; q[:, 0] *= np.sign(m.v[:, 0]) + (m.v[:, 0] == 0); m.v = q
    m.smooth(3, .5, .8 * sm(.0, .5, co.arm) + .3)
    L = bloops(m); zc = [m.v[l].mean(0) for l in L]
    lh = L[int(np.argmin([z[2] + (9 if abs(z[0]) > .05 else 0) for z in zc]))]; ln = L[int(np.argmax([z[2] for z in zc]))]; arms = [l for l in L if l is not lh and l is not ln]
    # --- hem: skirt draped over the hips
    hips = tights(b); hips = hips.sub([hips.w[list(x)][:, ARM('L') + ARM('R') + [BI['clavicleL'], BI['clavicleR']]].sum() < .05 for x in hips.f]); hips.smooth(6, .5); hn = hips.normals(); hips.v += hn * g['hemClear']; bv = bvh(hips); P = m.v[lh]; cx = V(0, P[:, 1].mean() * .5 + .005, 0); P[:, 2] = P[:, 2].mean(); m.v[lh] = P
    dirs = nrm((P - cx) * V(1, 1, 0)); r0 = ((P - cx) * dirs).sum(1); th = np.arctan2(dirs[:, 0], -dirs[:, 1]); back = (1 - np.cos(th)) / 2
    zt = hz + g['hem'] - g['tail'] * back; zs = P[:, 2]; nr = g['hemRings']; rings, ws, prev = [], [], r0
    def ray(z):
        o = []
        for d, zz in zip(dirs, z):
            h = bv.ray_cast(Vector(cx * V(1, 1, 0) + d * .5 + V(0, 0, zz)), Vector(-d)); o.append(.5 - h[3] if h[0] is not None else 0)
        return np.array(o)
    def ringsm(r, it=3):
        for _ in range(it): r = .5 * r + .25 * (np.roll(r, 1) + np.roll(r, -1))
        return r
    def hull(r):
        """cloth hangs straight across hollows"""
        p = dirs[:, :2] * r[:, None]; o = r.copy(); a, b = p[:, None], p[None]; e = b - a
        for k, d in enumerate(dirs[:, :2]):
            den = d[0] * e[..., 1] - d[1] * e[..., 0]; den = np.where(np.abs(den) < 1e-9, 1e-9, den); t = (a[..., 0] * e[..., 1] - a[..., 1] * e[..., 0]) / den; w = (a[..., 0] * d[1] - a[..., 1] * d[0]) / den; o[k] = max(o[k], np.where((w > 0) & (w < 1) & (t > 0), t, 0).max())
        return o
    for i in range(1, nr + 1):
        u = i / nr; z = zs + (zt - zs) * u; r = np.maximum(np.maximum(ray(z), ray(np.minimum(z + .03, zs))), prev * g['hemKeep']); r = np.maximum(ringsm(r), ray(z)); r = np.maximum(r, hull(r) * g.get('hull', 0)); prev = r; rings.append(cx + dirs * (r + g['flare'] * u ** 2)[:, None] + np.outer(z, V(0, 0, 1)) - cx * V(0, 0, 1))
        ws.append(None)
    R1 = rings[-1]
    if g.get('band'): # elastic hem band
        rings[-1] = R1 - dirs * g['band']
    e = rings[-1]; dn = V(0, 0, 1)
    rings += [e - dn * .010, e - dn * .012 - dirs * .008, e + dn * .01 - dirs * .013, e + dn * .035 - dirs * .012]
    side = np.sin(th); lo = nrm(np.c_[P[:, 0], P[:, 1]]);
    for i, r in enumerate(rings):
        z = r[:, 2]; dz = np.clip((hz + .06 - z) / .13, 0, 1); th_amt = g['hemThigh'] * dz * (.75 + .25 * np.cos(2 * th)) * (1 - g.get('stiff', 0) * back ** 2); l = sm(-.055, .055, r[:, 0]); w = np.zeros((len(r), len(BONES)))
        sp = np.clip((z - hz - .05) / .1, 0, .5); w[:, BI['thighL']] = th_amt * l; w[:, BI['thighR']] = th_amt * (1 - l); w[:, BI['pelvis']] = 1 - th_amt - sp; w[:, BI['spine']] = sp; ws[i:i + 1] = [w]
    m.w[lh] = .5 * m.w[lh] + .5 * ws[0]; extend(m, lh, rings, ws, 0)
    # --- collar
    P = m.v[ln]; ct = P.mean(0); H = g['collar']; r = (P - ct) * V(1, 1, 0); rr = np.linalg.norm(r, axis=1); d = r / rr[:, None]; ph = np.arctan2(d[:, 0], -d[:, 1]); fr = (1 + np.cos(ph)) / 2
    tgt = np.sqrt(1 / ((d[:, 0] / g['collarR'][0]) ** 2 + (d[:, 1] / g['collarR'][1]) ** 2)); cr = []; cw = []; wn = np.zeros(len(BONES)); lean = V(0, g['collarLean'], 0)
    hN = np.zeros(len(BONES)); hN[BI['chest']] = 1; z0 = P[:, 2]
    for i, u in enumerate((.3, .62, .9, 1.0)):
        rad = rr + (tgt - rr) * sm(0, .5, np.array(u)) + (.004 if u > .5 else 0); z = z0 * (1 - sm(0, .6, u)) + ct[2] * sm(0, .6, u) + H * u * (1 - g['collarDip'] * fr); cr.append(ct * V(1, 1, 0) + lean * u + d * rad[:, None] + np.outer(z, V(0, 0, 1))); q = hN.copy(); q[BI['chest']] = 1 - .35 * u; q[BI['neck']] = .35 * u; cw.append(q)
    e = cr[-1]; cr += [e - d * .005 + dn * .002, e - d * .010 - dn * .004, cr[1] - d * .013]; cw += [cw[-1]] * 3
    m.w[ln] = .5 * m.w[ln] + .5 * hN; extend(m, ln, cr, cw, 1)
    # --- cuffs
    for l in arms:
        s = np.sign(m.v[l][:, 0].mean()); ax = co.ad * V(s, 1, 1); wr = J['handL'] * V(s, 1, 1); P = m.v[l]; q = P - wr; al = q @ ax; rad = q - np.outer(al, ax); rl = np.linalg.norm(rad, axis=1); rd = rad / rl[:, None]; rg = []
        for a1, k1 in g['cuff']: rg.append(wr + ax * a1 + rd * (k1 if k1 > .02 else rl.mean() + k1))
        S = 'L' if s > 0 else 'R'; w = np.zeros(len(BONES)); w[BI['foreArmTwist' + S]] = 1; extend(m, l, rg, [w] * len(rg), 2)
    if g.get('hull'): # loose cloth spans the hollow down the middle of the seat
        zl = hz + g['hem'] - g['tail']; m.smooth(60, .5, np.exp(-(m.v[:, 0] / .075) ** 4) * sm(.03, .07, m.v[:, 1]) * sm(zl + .015, zl + .05, m.v[:, 2]) * (1 - sm(hz + .16, hz + .24, m.v[:, 2])))
    # weights: soften shoulder/waist, keep limb joints local
    m.smooth_w(3)
    return m

def tuck_under(tr, c, J):
    """trousers thinned where the jacket hides them, so they stay inside it in deep bends"""
    g = c['jacket']; h = J['thighL'][2] + g['hem'] - g['tail'] * (1 + np.clip(tr.v[:, 1] / .11, -1, 1)) / 2; tr.v = tr.v - tr.normals() * (g.get('under', .020) * sm(h + .004, h + .055, tr.v[:, 2]))[:, None]; tr.smooth(2, .5, sm(h, h + .05, tr.v[:, 2]))

def share_weights(jk, tr, J, k, span=(.10, .01), soft=3, stiff=0.):
    """the skirt of the jacket rides on the trousers below it, so deep hip bends do not push the legs through;
    `stiff` keeps the tail with the pelvis, so it covers the seat instead of folding under it"""
    from mathutils.kdtree import KDTree
    t = subdiv(tr, 1); kd = KDTree(len(t.v)); [kd.insert(Vector(x), i) for i, x in enumerate(t.v)]; kd.balance(); hz = J['thighL'][2]; q = k * sm(hz + span[0], hz + span[1], jk.v[:, 2]) * (jk.w[:, ARM('L') + ARM('R')].sum(1) < .1) * (1 - stiff * sm(.0, .09, jk.v[:, 1])); W = jk.w.copy()
    for i in np.nonzero(q > 0)[0]:
        n = kd.find_n(Vector(jk.v[i]), 6); W[i] = np.mean([t.w[j] for _, j, _ in n], 0)
    jk.w = jk.w * (1 - q[:, None]) + W * q[:, None]; jk.smooth_w(soft, q)

def trousers(c, b):
    J, g = b['J'], c['trousers']; T = tights(b); hz, kz, az = J['thighL'][2], J['shinL'][2], J['footL'][2]
    waist = torso_loop(T, hz + .085)
    mp = loops(T); cand = np.nonzero((np.abs(T.v[:, 2] - (az + g['cut'])) < .05) & (T.v[:, 0] > 0))[0][:60]
    leg = find_loop(T, cand, lambda p: abs(p[:, 2].mean() - (az + g['cut'])) + np.ptp(p[:, 2]) + (9 if np.ptp(p[:, 0]) > .2 or np.ptp(p[:, 1]) < .04 else 0))
    kd = {tuple(np.round(x * V(-1, 1, 1), 4)): i for i, x in enumerate(T.v)}
    legR = [int(np.argmin(((T.v - T.v[i] * V(-1, 1, 1)) ** 2).sum(1))) for i in leg]
    m = T.sub(component(T, [waist, leg, legR], V(0, -.1, hz + .02))); m.smooth(7, .5); co = Co(m.v, m.w, J); n = m.normals()
    m.v = m.v + n * np.interp(co.z, [az, kz, hz - .1, hz + .0, hz + .06], g['off'])[:, None]
    m.v[:, 1] += .012 * np.exp(-(m.v[:, 0] / .045) ** 2) * sm(hz - .13, hz - .06, co.z) * (n[:, 1] < 0) * -n[:, 1]   # flat fly under the jacket hem
    co = Co(m.v, m.w, J); R = np.interp(co.z, [az + .05, kz - .1, kz, hz - .15], g['leg'][::-1]); k = g['round'] * (1 - sm(hz - .22, hz - .10, co.z)); f = 1 + k * (R / np.maximum(co.lr, .02) - 1)
    q = m.v.copy(); s = np.where(m.v[:, 0] < 0, -1., 1.); q[:, 0] = co.x; q[:, :2] = co.lc[:, :2] + (q - co.lc)[:, :2] * f[:, None]; q[:, 0] *= s; m.v = q; m.smooth(3, .5, .6)
    for l in bloops(m):
        P = m.v[l]; ct = P.mean(0)
        if ct[2] > hz: continue
        s = np.sign(ct[0]); S = 'L' if s > 0 else 'R'; ank = J['foot' + S]; kn = J['shin' + S]; d = nrm((P - ct) * V(1, 1, 0)); zt = g['hemZ']; rg = []; w = np.zeros(len(BONES)); w[BI['shin' + S]] = 1
        for u, rx, ry, cy in g['cuffRings']:
            z = P[:, 2] * (1 - min(1, u * 1.5)) + ct[2] * min(1, u * 1.5); z = z + (zt - ct[2]) * u; cc = kn + (ank - kn) * ((kn[2] - z) / (kn[2] - ank[2]))[:, None]; r = 1 / np.sqrt((d[:, 0] / rx) ** 2 + (d[:, 1] / ry) ** 2); rg.append(np.c_[cc[:, 0] + d[:, 0] * r, cc[:, 1] + cy + d[:, 1] * r, z])
        e = rg[-1]; up = V(0, 0, 1); rg += [e - d * .006 - up * .002, e - d * .008 + up * .03]; extend(m, l, rg, [w] * len(rg), 0); m.t[-len(l):, 3] = 1      # 3 = inside of the cuff
    m.smooth_w(3); m.smooth_w(10, sm(hz - .22, hz - .14, m.v[:, 2])); return m

def folded(m, J, fn, lv):
    """subdivide and displace along the normals by fn(Co, mesh, normals)"""
    h = subdiv(m, lv) if lv else m.copy(); n = h.normals(); h.v = h.v + n * fn(Co(h.v, h.w, J), h, n)[:, None]; return h

def shell(mat, m, J, fn, fields, colour, game_lv, ntri):
    """game mesh sampled from the folded high-resolution surface, shaded with its normals"""
    hi = folded(m, J, fn, 3); lo = subdiv(m, game_lv)
    from mathutils.kdtree import KDTree
    base = subdiv(m, 3); kd = KDTree(len(base.v)); [kd.insert(Vector(x), i) for i, x in enumerate(base.v)]; kd.balance()
    idx = np.array([kd.find(Vector(x))[1] for x in lo.v]); L = M(hi.v[idx], lo.f, lo.w, lo.t)
    if not game_lv and mat == 'trousers': n = L.normals(); L.v = L.v + n * (.004 * np.clip(L.t[:, 0], 0, 1) + .009 * np.clip(L.t[:, 3], 0, 1))[:, None]      # coarse cuffs: a little wider, lining well inside
    L = decimate(L, ntri); N = nearest_normals(hi, L.v, 8); lo = L; co = Co(lo.v, lo.w, J)
    return Part(mat, L, normals=N, fields=lambda mm, nn: fields(co, lo, nn), colour=colour), hi
