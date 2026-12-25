"""Gloves, boots (one pair for skis, one for the board), hood and small extras. The head is in head.py."""
import numpy as np
from mathutils import Vector
from base import BONES, BI, V, nrm, sm, frame
from geom import M, Part, subdiv, decimate, voxel, bvh, nearest_normals, loft, ring_strip, weld
from garments import Co, bloops, extend
from design import pick, rect, g, strips, band, neg, cols
from head import ball, join, put, lock, hash1

W = lambda **k: np.array([k.get(b, 0.) for b in BONES])
def add_both(hi, lo, mat, H, nt, nl, fields=None, colour=None, mirror=False, low_m=None, drop=()):
    """decimate a finished high mesh to both budgets and shade it with its own normals"""
    for lst, n, src in ((hi, nt, H), (lo, nl, low_m or H)):
        m = decimate(src, n) if n and n < len(src.tris()) else src
        for q, s in (((m, 1), (m.mirror(), -1)) if mirror else ((m, 1),)):
            N = nearest_normals(H if s > 0 else H.mirror(), q.v); ff = fields if fields is None or lst is hi or not drop else (lambda mm, nn: np.where(np.isin(np.arange(np.shape(fields(mm, nn))[1]), drop), 1., np.asarray(fields(mm, nn)))); lst.append(Part(mat, q, normals=N, fields=ff, colour=colour))
def gridm(P, close=False, flip=False, w=None):
    """rows x cols x 3 points -> mesh"""
    r, c = P.shape[:2]; idx = [list(range(i * c, i * c + c)) for i in range(r)]; m = M(P.reshape(-1, 3), ring_strip(idx, close, flip))
    if w is not None: m.w[:] = w
    return m
def outward(m, c):
    t = m.tris(); a, b, d = m.v[t[:, 0]], m.v[t[:, 1]], m.v[t[:, 2]]
    if ((np.cross(b - a, d - a)) * ((a + b + d) / 3 - c)).sum() < 0: m.f = [x[::-1] for x in m.f]
    return m

def gloves(c, b, J, D, hi, lo):
    k = c['gloves']; v, w = b['v'], b['w']; wr, d = J['handL'], nrm(J['handL'] - J['foreArmL']); s = (v - wr) @ d; body = np.zeros(len(v), bool); body[b['g']['body']] = 1; arm = w[:, [BI['handL'], BI['foreArmTwistL']]].sum(1)
    q = body & (arm > .5) & (s > -.045); m = M(v, b['f'], w); m = m.sub([all(q[i] for i in f) for f in m.f]); m.smooth(2, .5); hnd = sm(.0, .05, (m.v - wr) @ d); m.v += m.normals() * (k['fat'] * (.6 + .4 * hnd))[:, None]; m.smooth(1, .4)
    fw = np.zeros(len(BONES)); t = sm(-.03, .012, (m.v - wr) @ d); m.w[:] = 0; m.w[:, BI['handL']] = t; m.w[:, BI['foreArmTwistL']] = 1 - t
    pn = b['palm']['L']; sd = np.cross(d, pn); F = b['fingers']; grip = np.mean([F['finger%d-1L' % i][0] for i in (2, 3, 4, 5)] + [F['finger%d-3L' % i][1] for i in (2, 3, 4, 5)] + [F['finger1-3L'][0]] * 2, 0); D.grip = grip; D.grip_axis = nrm(F['finger2-2L'][0] - F['finger5-2L'][0])
    def fl(mm, n):
        x = mm.v * V(np.sign(mm.v[:, 0].mean()), 1, 1) - wr; a, p, o = x @ d, x @ pn, x @ sd; return cols(band(a - k['strap'], .0075))
    add_both(hi, lo, 'gloves', m, 1400, 230, fl, lambda S, p, n: pick((neg(S, 0, 1), 'glove2'), (S[:, 0] < 9, 'glove')), mirror=True)
    if k.get('gaunt'):
        n1 = 28; a = np.linspace(0, 2 * np.pi, n1, endpoint=False); rows, ws = [], []
        for x, r1, r2 in k['gaunt']: rows.append(wr + d * x + np.outer(np.cos(a), pn) * r1 + np.outer(np.sin(a), sd) * r2); t = sm(-.05, .015, x); ws.append(W(handL=t, foreArmTwistL=1 - t))
        g1 = loft(rows, w=ws); outward(g1, wr - d * .03); h = subdiv(g1, 1); add_both(hi, lo, 'gloves', h, 340, 70, lambda mm, n: np.c_[(mm.v * V(np.sign(mm.v[:, 0].mean()), 1, 1) - wr) @ d + k['trim']], lambda S, p, n: pick((S[:, 0] < 0, 'glove2'), (S[:, 0] < 9, 'glove')), mirror=True)

def section(n, hw, z0, z1, p):
    t = np.linspace(0, 2 * np.pi, n, endpoint=False) + np.pi / n; f = lambda x: np.sign(x) * np.abs(x) ** (2 / p); return f(np.cos(t)) * hw, (z0 + z1) / 2 + f(np.sin(t)) * (z1 - z0) / 2
def boots(c, k, J, D, hi, lo):
    mat = 'boots' + ('Ski' if k['kind'] == 'ski' else 'Board'); so_k = k.get('scale', 1.); an = J['footL']; t = np.radians(c.get('toeOut', 6)); f = V(np.sin(t), -np.cos(t), 0); o = V(np.cos(t), np.sin(t), 0); O = V(an[0], an[1], 0); up = V(0, 0, 1)
    def body(n, st, p): rows = [O + f * a * so_k + np.outer(section(n, hw * so_k, z0, z1, p)[0], o) + np.outer(section(n, hw, z0, z1, p)[1], up) for a, hw, z0, z1 in st]; return loft(rows, cap0=True, cap1=True)
    def shaft(n, st, p):
        rows = []
        for z, ro, rf, cf in st:
            x, y = section(n, ro, -rf, rf, p); line = J['footL'] + (J['shinL'] - J['footL']) * ((z - an[2]) / (J['shinL'][2] - an[2])); rows.append(line * V(1, 1, 0) + up * z + f * cf + np.outer(x, o) + np.outer(y, f))
        return loft(rows, cap0=True, cap1=True)
    loc = lambda mm: (mm.v * V(np.sign(mm.v[:, 0].mean()), 1, 1) - O)
    cen = O + up * .06
    if k['kind'] == 'ski':
        sh = subdiv(outward(body(16, k['shell'], 3.0), cen), 1); sh.bone(footL=1); so = outward(body(12, k['sole'], 6), O + up * .01); so.bone(footL=1); cf = subdiv(outward(shaft(16, k['cuff'], 2.5), O + up * .2), 1); cf.bone(shinL=1)
        def fs(mm, n): q = loc(mm); a, z = q @ f, q[:, 2]; return cols(band(a - .052 - .35 * (z - .1), .007) + band(a - .104 - .35 * (z - .08), .007) + [a - .150, z - .036])
        add_both(hi, lo, mat, sh, 800, 140, fs, lambda S, p, n: pick(((neg(S, 0, 1) | neg(S, 2, 3)) & (S[:, 5] > 0), 'boot3'), (S[:, 4] > 0, 'boot2'), (S[:, 5] < 0, 'boot2'), (S[:, 0] < 9, 'boot1')), mirror=True, drop=(2, 3))
        add_both(hi, lo, mat, cf, 280, 60, lambda mm, n: cols(band(mm.v[:, 2] - .160, .007)), lambda S, p, n: pick((neg(S, 0, 1), 'boot3'), (S[:, 0] < 9, 'boot2')), mirror=True)
        for lst in (hi, lo):
            for m in (so, so.mirror()): lst.append(Part(mat, m, colour='sole'))
        # buckle levers on the outside of the shell
        for a, z, l, bn in ((.062, .098, .017, 'footL'), (.110, .074, .015, 'footL'), (.012, .160, .018, 'shinL')):
            x, y, zz = l, .0045, .0055; cb = [(-1, -1, -1), (1, -1, -1), (1, 1, -1), (-1, 1, -1), (-1, -1, 1), (1, -1, 1), (1, 1, 1), (-1, 1, 1)]; bx = M([(p[0] * x, p[1] * y, p[2] * zz) for p in cb], [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)])
            src = sh if bn == 'footL' else cf; bb = bvh(src); base = O + f * a + up * z; h = bb.ray_cast(Vector(base + o * .2), Vector(-o)); nr = np.array(h[1]); ax = nrm(f - nr * (f @ nr) + up * .0); R = np.stack([ax, nr, np.cross(ax, nr)], 1); bx.v = np.array(h[0]) + nr * .003 + bx.v @ R.T; outward(bx, np.array(h[0]) + nr * .003); bx.bone(**{bn: 1})
            for q in (bx, bx.mirror()): hi.append(Part(mat, q, colour='metal'))
    else:
        u = body(18, k['shell'], 2.5) + shaft(18, k['cuff'], 2.3); u = voxel(u, .005, 7); u.v[:, 2] = np.maximum(u.v[:, 2], .016); outward(u, cen); q = sm(.075, .165, u.v[:, 2]); u.w[:] = 0; u.w[:, BI['shinL']] = q; u.w[:, BI['footL']] = 1 - q
        def fs(mm, n):
            x = loc(mm); a, z, l = x @ f, x[:, 2], x @ o; on = a > .005; q = lambda y: np.where(on, y, .06); h = a * .75 + (.17 - z) * .65; F = [z - .036, a - .148 - .3 * (z - .05), q(l - .024), q(-l - .024)]
            for h0 in (.036, .066, .096): F += strips(l, h - h0, .024, .0045, on)[2:]
            return cols(F + band(z - .150, .010))
        add_both(hi, lo, mat, u, 950, 210, fs, lambda S, p, n: pick((S[:, 0] < 0, 'boot5'), (S[:, 1] > 0, 'boot5'), (neg(S, 2, 3) & (neg(S, 4, 5) | neg(S, 6, 7) | neg(S, 8, 9)), 'boot3'), (neg(S, 2, 3), 'boot5'), (neg(S, 10, 11), 'boot3'), (S[:, 0] < 9, 'boot4')), mirror=True, drop=(2, 3, 4, 5, 6, 7, 8, 9))
        so = outward(body(12, k['sole'], 5), O + up * .01); so.bone(footL=1)
        for lst in (hi, lo):
            for m in (so, so.mirror()): lst.append(Part(mat, m, colour='sole2'))

def hood(c, J, D, hi, lo):
    """folded-down hood: a soft crescent lying on the shoulders behind the collar"""
    k = c['hood']; n, r = 26, 14; T = np.linspace(-1, 1, n); a = np.linspace(0, 2 * np.pi, r, endpoint=False); ct = V(0, k['y'], J['neck'][2] + k['z']); rows = []
    for t in T:
        az = np.pi + t * np.radians(k['span']); b = np.cos(t * np.pi / 2) ** .8; R = k['R'][0] + (k['R'][1] - k['R'][0]) * b; d = V(np.sin(az), -np.cos(az), 0); p = ct + d * R + V(0, 0, 1) * (-k['drop'] * b ** 1.6 + .012 * (1 - b)); hh, ww = k['size'][0] * (.32 + .68 * b), k['size'][1] * (.32 + .68 * b)
        tilt = -.12 * b; x, z = np.cos(a), np.sin(a); x2 = x * ww * np.cos(tilt) + z * hh * np.sin(tilt); z2 = -x * ww * np.sin(tilt) + z * hh * np.cos(tilt); sag = 1 + .10 * np.sin(3 * a + 1) * b; rows.append(p + np.outer(x2 * sag, d) + np.outer(z2 * sag, V(0, 0, 1)))
    m = loft(rows, cap0=True, cap1=True); outward(m, ct + V(0, .10, 0)); 
    if ((m.normals()[:n * r] * (m.v[:n * r] - np.repeat(np.array([x.mean(0) for x in rows]), r, 0))).sum(1)).mean() < 0: m.f = [x[::-1] for x in m.f]
    m.bone(chest=.88, neck=.12); h = subdiv(m, 1); add_both(hi, lo, 'jacket', h, 1100, 260, lambda mm, nn: np.c_[np.hypot(mm.v[:, 0], mm.v[:, 1] - k['y']) - k['R'][0] - .004 - .030 * sm(0, .1, mm.v[:, 1]) + .08 * sm(.03, -.03, mm.v[:, 1])], lambda S, p, nn: pick(((S[:, 0] < 0) & (nn[:, 2] > .0), 'hoodIn'), (S[:, 0] < 9, 'hood')))
    if k.get('fur'):
        ms = []
        for i, t in enumerate(np.linspace(-1, 1, k['fur'][1])):
            az = np.pi + t * np.radians(k['span'] * 1.02); b = np.cos(t * np.pi / 2) ** .8; R = k['R'][0] + (k['R'][1] - k['R'][0]) * b; d = V(np.sin(az), -np.cos(az), 0); q = ct + d * (R + k['size'][1] * (.25 + .55 * b)) + V(0, 0, 1) * (-k['drop'] * b ** 1.6 + .012 * (1 - b) + k['size'][0] * (.32 + .68 * b) * .80)
            ms.append(ball(q + d * .006 * (hash1(i) - .5), k['fur'][0] * (.8 + .35 * hash1(i, 2)) * (.7 + .3 * b), 9, 6))
        f = voxel(join(ms), .0065, 1); f.bone(chest=.88, neck=.12); put(hi, lo, 'jacket', f, 240, 'fur', None, 1500)

def cords(c, J, D, JH, hi, lo):
    """hoodie drawstrings lying on the chest"""
    bv = bvh(JH); ms = []
    for s, L in ((1, .125), (-1, .105)):
        P = []
        for u in np.linspace(0, 1, 5): x, z = s * (.030 + .012 * u), J['neck'][2] + .012 - L * u; h = bv.ray_cast(Vector((x, -.6, z)), Vector((0, 1, 0))); P.append(np.array(h[0]) + V(0, -.0045, 0))
        m = lock(P, .0042, .0042, V(0, -1, 0), 8, 1.); ms += [m, ball(P[-1] + V(0, -.001, 0), (.0062, .0062, .0105), 8, 4)]
    m = join(ms); m.bone(chest=1); put(hi, lo, 'jacket', m, 60, 'cord')

def buckle(c, J, D, JH, hi, lo):
    """square belt buckle"""
    k = c['buckle']; bv = bvh(JH); z = J['thighL'][2] + k['z']; h = bv.ray_cast(Vector((0, -.6, z)), Vector((0, 1, 0))); y = h[0][1]; a, b = k['size']; rows = []; t = np.linspace(0, 2 * np.pi, 16, endpoint=False); q = lambda x: np.sign(x) * np.abs(x) ** .4
    for r, d in ((1, .004), (1, -.007), (.9, -.009), (.58, -.009), (.55, -.004), (.0, -.004)): rows.append(np.stack([q(np.cos(t)) * (a - (1 - r) * b), 0 * t + y + d, z + q(np.sin(t)) * b * r], 1))
    m = loft(rows); m.bone(pelvis=.6, spine=.4); from_ = m
    if (m.normals()[16:32] * (m.v[16:32] - V(0, y, z))).sum() < 0: m.f = [x[::-1] for x in m.f]
    put(hi, lo, 'jacket', m, 40, 'buckle')

def add(c, b, D, JH, TH, hi, lo):
    J = b['J']; gloves(c, b, J, D, hi, lo)
    for k in c['boots']: boots(c, k, J, D, hi, lo)
    if 'hood' in c: hood(c, J, D, hi, lo)
    if c.get('cords'): cords(c, J, D, JH, hi, lo)
    if 'buckle' in c: buckle(c, J, D, JH, hi, lo)
