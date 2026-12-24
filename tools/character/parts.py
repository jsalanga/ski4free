"""Everything that is not cloth shell: head, helmet, goggles, gaiter, gloves, boots, hood."""
import numpy as np
from mathutils import Vector
from base import BONES, BI, V, nrm, sm, frame
from geom import M, Part, subdiv, decimate, voxel, bvh, nearest_normals, loft, ring_strip, weld
from garments import Co, bloops, extend
from design import pick, rect, g, strips, band, neg, cols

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

class Head:
    def __init__(s, c, b):
        v, w = b['v'], b['w']; body = np.zeros(len(v), bool); body[b['g']['body']] = 1; ears = np.zeros(len(v), bool); ears[b['g']['ears']] = 1
        k = body & (w[:, BI['head']] + w[:, BI['neck']] > .5); fs = [f for f in b['f'] if all(k[i] and not ears[i] for i in f)]; s.m = M(v, fs, w).sub([True] * len(fs)); s.bv = bvh(s.m)
        sc = v[b['g']['scalp']]; hv = v[k & ~ears & (w[:, BI['head']] > .9)]; s.top = hv[:, 2].max(); s.eye = v[b['g']['helper-l-eye']].mean(0); s.hw = np.abs(sc[:, 0]).max(); up = hv[hv[:, 2] > s.eye[2] + .02]
        s.y0, s.y1 = up[:, 1].min(), up[:, 1].max(); s.nose = hv[:, 1].min(); s.C = V(0, (s.y0 + s.y1) / 2, s.eye[2] + .012); lip = v[b['g']['lips']]; s.mouth = lip[np.argmin(np.abs(lip[:, 0]))]; s.mz = lip[:, 2].mean(); s.brow = s.y0
        fr = hv[(np.abs(hv[:, 0]) < .012) & (hv[:, 1] < s.y0 + .05)]; s.chin = fr[:, 2].min(); print('head: top %.3f eye %.3f mouth %.3f chin %.3f half-width %.3f y %.3f..%.3f nose %.3f' % (s.top, s.eye[2], s.mz, s.chin, s.hw, s.y0, s.y1, s.nose))
        t = c['helmet']; s.a, s.b, s.h = s.hw + t[0], (s.y1 - s.y0) / 2 + t[1], s.top - s.C[2] + t[2]; s.p = 2.3
    def surf(s, az, ph, off=0.):
        """helmet surface point from azimuth (0 = front, + = left) and angle from the top"""
        d = np.stack([np.sin(ph) * np.sin(az), -np.sin(ph) * np.cos(az), np.cos(ph)], -1); h = np.where(d[..., 2] > 0, s.h, .19); r = (np.abs(d[..., 0] / s.a) ** s.p + np.abs(d[..., 1] / s.b) ** s.p + np.abs(d[..., 2] / h) ** s.p) ** (-1 / s.p); return s.C + d * (r + off)[..., None]
    def ph_at(s, az, z):
        a, b = np.zeros_like(az) + .3, np.zeros_like(az) + 2.7
        for _ in range(40): m = (a + b) / 2; q = s.surf(az, m)[..., 2] > z; a = np.where(q, m, a); b = np.where(q, b, m)
        return (a + b) / 2
    def cast(s, az, z, tilt=0):
        o = np.zeros(np.shape(az))
        for i in np.ndindex(o.shape):
            d = V(np.sin(az[i]), -np.cos(az[i]), 0); c0 = V(0, s.C[1], z[i]); h = s.bv.ray_cast(Vector(c0 + d * .3), Vector(-d)); o[i] = .3 - h[3] if h[0] is not None else 0
        return o

def helmet(c, H, D, hi, lo):
    k = c['helmet']; e = H.eye[2]; T = np.radians([0, 38, 55, 66, 77, 95, 120, 150, 180]); Z = np.array(k[3])
    def edge(az): a = np.abs((az + np.pi) % (2 * np.pi) - np.pi); return e + np.interp(a, T, Z)
    def make(na, nr):
        az = np.linspace(0, 2 * np.pi, na, endpoint=False); ez = edge(az)
        for _ in range(3): ez = .5 * ez + .25 * (np.roll(ez, 1) + np.roll(ez, -1))
        pe = H.ph_at(az, ez); rows = [];
        fr = 1 - sm(.45, 1.35, np.abs((az + np.pi) % (2 * np.pi) - np.pi))
        for u in np.linspace(.09, 1, nr):
            ph = pe * u; off = np.zeros(na) + D.helmet_off(az, ph, pe, H); off = off + k[4] * fr * sm(.58, 1.0, u) + .003 * sm(.86, .94, u); rows.append(H.surf(az, ph, off))
        d = nrm((rows[-1] - H.C) * V(1, 1, 0)); L = rows[-1]; up = V(0, 0, 1); rows += [L - up * .004 - d * .002, L - up * .005 - d * .009, L - d * .013 + up * .001, L - d * .022 + up * .006]
        m = loft(rows, flip=False, cap0=True); m.t[:nr * na, 0] = np.repeat(np.linspace(.09, 1, nr), na); m.t[nr * na:-1, 0] = 1; outward(m, H.C); m.bone(head=1); return m
    a = make(72, 26); b = make(56, 15); l = make(20, 6)
    for lst, m in ((hi, b), (lo, l)): lst.append(Part('helmet', m, normals=nearest_normals(a, m.v), fields=lambda mm, n: D.hfields(mm, H, n), colour=D.hcol))

def goggles(c, H, D, hi, lo):
    k = c['goggles']; e = H.eye[2] + k['dz']; yF = H.brow - k['front']; A = np.radians(k['span']); hw = (H.hw + k['wide']) / np.sin(A) * .995; n = 3.4
    def pt(u, v, d):
        """u -1..1 across, v -1..1 up, d = depth outwards"""
        a = u * A; nose = np.exp(-(u / .20) ** 2); zt = k['up'] - .004 * np.abs(u) ** 3; zb = -k['down'] + k['notch'] * nose; z = np.where(v > 0, v * zt, -v * zb); bend = k['depth']
        nx, ny = np.sin(a) * bend / hw, -np.cos(a); l = np.hypot(nx, ny); return np.stack([hw * np.sin(a) + nx / l * d, yF + bend * (1 - np.cos(a)) + ny / l * d + .06 * z, e + z], -1)
    def ring(s, d, na):
        t = np.linspace(0, 2 * np.pi, na, endpoint=False); f = lambda x: np.sign(x) * np.abs(x) ** (2 / n); u, v = f(np.cos(t)), f(np.sin(t)); ins = 1 - s
        if s < 1e-6: v = v * 0; u = np.round(u, 9)
        return pt(u * (1 - ins * .45), v * s, d)
    def make(na, low):
        fr = loft([ring(*x, na) for x in (((1.0, -.030), (1.06, -.004), (1.04, .006), (.90, .0085), (.84, .003)) if low else ((.98, -.034), (1.05, -.014), (1.07, -.002), (1.055, .005), (.99, .0085), (.90, .0085), (.855, .006), (.85, .001)))]); outward(fr, V(0, yF + .06, e)); fr.bone(head=1)
        ls = loft([ring(*x, na) for x in (((.87, .002), (.50, .011), (0., .0145)) if low else ((.87, .001), (.80, .0055), (.62, .0100), (.40, .0130), (.20, .0145), (0., .0150)))]); ls = weld(ls); outward(ls, V(0, yF + .06, e)); ls.bone(head=1); return fr, ls
    f1, l1 = make(56, False); f0, l0 = make(20, True); 
    for lst, f, l in ((hi, f1, l1), (lo, f0, l0)): lst.append(Part('strap', f, hi=f1, colour=D.P[k['frame']])); lst.append(Part('lens', l, hi=l1, fields=lambda mm, n: D.lfields(mm, e), colour=D.lcol))
    # strap: hugs the helmet from one side of the frame to the other
    side = pt(np.array(1.), np.array(0.), 0.); az0 = np.arctan2(side[0], -(side[1] - H.C[1])) - .10
    for lst, na in ((hi, 36), (lo, 11)):
        az = np.linspace(az0, 2 * np.pi - az0, na); zc = e + .010 * sm(0, 1, np.sin((az - az0) / (2 * np.pi - 2 * az0) * np.pi)); rows = []; hh = .0165
        for dz, off in ((hh, -.004), (hh, .0055), (hh * .55, .0075), (-hh * .55, .0075), (-hh, .0055), (-hh, -.004)): rows.append(H.surf(az, H.ph_at(az, zc + dz), off + .003))
        m = gridm(np.array(rows)); outward(m, H.C); m.bone(head=1); lst.append(Part('strap', m, fields=lambda mm, n: cols(band(mm.v[:, 2] - e - .008, .004)), colour=lambda S, p, n: pick((neg(S, 0, 1), D.P[k['strap2']]), (S[:, 0] < 9, D.P[k['strap']]))))

def face(c, H, D, hi, lo):
    k = c['face']; az = np.radians(np.linspace(-118, 118, 80)); z = np.linspace(H.eye[2] + .004, H.chin - .030, 44); Z, A = np.meshgrid(z, az, indexing='ij'); R = H.cast(A, Z)
    for i in range(1, len(z)): R[i] = np.where(R[i] <= 0, R[i - 1], R[i])
    P = np.stack([np.sin(A) * R, H.C[1] - np.cos(A) * R, Z], -1); m = gridm(P); outward(m, V(0, H.C[1], H.mz)); q = np.exp(-((m.v[:, 0] / .045) ** 2 + ((m.v[:, 2] - H.mz) / .020) ** 2)); m.smooth(14, .5, q * .9); m.smooth(3, .5, .7)
    low = sm(H.mz + .03, H.chin, m.v[:, 2]); m.v[:, 0] *= 1 - k['taper'] * low; m.v[:, 1] += -.004 * low * (m.v[:, 1] < H.C[1] - .05); m.bone(head=1)
    gt = (H.eye[2] if c['gaiter']['over'] else H.mz) + c['gaiter']['top'][0]; hid = sm(gt - .002, gt - .012, m.v[:, 2] - .034 * (1 - np.clip(-(m.v[:, 1] - H.C[1]) / .10, 0, 1))); rr = m.v - V(0, H.C[1], 0); rr[:, 2] = 0; m.v -= rr * (.16 * hid)[:, None]   # tucked behind the neck gaiter
    m = m.sub([min(hid[i] for i in x) < .98 for x in m.f])
    # simple cel mouth: one soft line with a slight smile
    def F(mm, n):
        x, zz = mm.v[:, 0], mm.v[:, 2] - H.mz + .001; q = zz - 6 * x * x - .002 * x / .02; h = .0014 * np.clip(1.15 - (x / .019) ** 2, .15, 1); on = (mm.v[:, 1] < H.C[1] - .03) & (np.abs(x) < .06) & (np.abs(zz) < .04); return cols(strips(x, q, .019, .0013, on))
    add_both(hi, lo, 'skin', m, 750, 170, F, lambda S, p, n: pick((neg(S, 0, 1, 2, 3), k['lip']), (S[:, 0] < 9, k['skin'])), drop=(0, 1, 2, 3))

def gaiter(c, H, J, D, hi, lo):
    k = c['gaiter']; na = 44; az = np.linspace(0, 2 * np.pi, na, endpoint=False); nz = J['neck'][2]; fr = (1 + np.cos(az)) / 2; rows, ws = [], []; zb = nz + .005; ct = V(0, .004, 0)
    top = k['top'][0] * fr + k['top'][1] * (1 - fr); top = top + (H.eye[2] if k['over'] else H.mz)
    n = 14 if k['over'] else 10; R = []; Z = []
    for u in np.linspace(0, 1, n): z = zb + (top - zb) * u; Z.append(z); R.append(H.cast(az, z))
    R, Z = np.array(R), np.array(Z); st = 2 * np.pi / na
    for i in range(n - 2, -1, -1): R[i] = np.maximum(R[i], R[i + 1] - .75 * (Z[i + 1] - Z[i]))
    def hull(R):
        for q in range(8, 0, -1): a, b2 = np.roll(R, q, 1), np.roll(R, -q, 1); ch = a * b2 * np.sin(2 * q * st) / np.maximum((a + b2) * np.sin(q * st), 1e-6); R = np.maximum(R, R + .8 * (ch - R))
        return R
    R = hull(R)
    for _ in range(4): Rr = .5 * R + .25 * (np.roll(R, 1, 1) + np.roll(R, -1, 1)); R = np.maximum(R * .55 + .45 * Rr, Rr); R[1:-1] = np.maximum(.5 * R[1:-1] + .25 * (R[2:] + R[:-2]), R[1:-1] * .985)
    R = R + (.0055 if k['over'] else .0045); lim = np.array([.064, .068, .074] if not k['over'] else [.066, .069, .073, .080, .088, .098])[:, None]; R[:len(lim)] = np.minimum(R[:len(lim)], lim)
    wr = .0022 * np.sin(np.arange(n) * 2.1)[:, None] * (.4 + .6 * np.sin(az * 2 + np.arange(n)[:, None])); R = R + wr * k['wr']
    d = np.stack([np.sin(az), -np.cos(az), 0 * az], -1); cy = V(0, H.C[1], 0)
    for i in range(n):
        rows.append(cy + d * R[i][:, None] + np.outer(Z[i], V(0, 0, 1))); q = sm(nz + .01, H.chin - .005, Z[i]); w = np.zeros((na, len(BONES))); w[:, BI['head']] = q; w[:, BI['chest']] = .6 * (1 - q) * sm(nz + .05, nz, Z[i]); w[:, BI['neck']] = 1 - w.sum(1); ws.append(w)
    rows += [rows[-1] - d * .005 + V(0, 0, .001), rows[-1] - d * .007 - V(0, 0, .02)]; ws += [ws[-1]] * 2; m = loft(rows); m.w = np.concatenate(ws); outward(m, V(0, H.C[1], (zb + H.eye[2]) / 2)); h = subdiv(m, 1)
    add_both(hi, lo, 'gaiter', h, k['tris'], 200, None, D.P[k['col']])

def gloves(c, b, J, D, hi, lo):
    k = c['gloves']; v, w = b['v'], b['w']; wr, d = J['handL'], nrm(J['handL'] - J['foreArmL']); s = (v - wr) @ d; body = np.zeros(len(v), bool); body[b['g']['body']] = 1; arm = w[:, [BI['handL'], BI['foreArmTwistL']]].sum(1)
    q = body & (arm > .5) & (s > -.045); m = M(v, b['f'], w); m = m.sub([all(q[i] for i in f) for f in m.f]); m.smooth(2, .5); hnd = sm(.0, .05, (m.v - wr) @ d); m.v += m.normals() * (k['fat'] * (.6 + .4 * hnd))[:, None]; m.smooth(1, .4)
    fw = np.zeros(len(BONES)); t = sm(-.03, .012, (m.v - wr) @ d); m.w[:] = 0; m.w[:, BI['handL']] = t; m.w[:, BI['foreArmTwistL']] = 1 - t
    pn = b['palm']['L']; sd = np.cross(d, pn); F = b['fingers']; grip = np.mean([F['finger%d-1L' % i][0] for i in (2, 3, 4, 5)] + [F['finger%d-3L' % i][1] for i in (2, 3, 4, 5)] + [F['finger1-3L'][0]] * 2, 0); D.grip = grip; D.grip_axis = nrm(F['finger2-2L'][0] - F['finger5-2L'][0])
    def fl(mm, n):
        x = mm.v * V(np.sign(mm.v[:, 0].mean()), 1, 1) - wr; a, p, o = x @ d, x @ pn, x @ sd; return cols(band(a - k['strap'], .0075))
    add_both(hi, lo, 'gloves', m, 1550, 310, fl, lambda S, p, n: pick((neg(S, 0, 1), D.P[k['accent']]), (S[:, 0] < 9, D.P[k['col']])), mirror=True)
    if k.get('gaunt'):
        n1 = 28; a = np.linspace(0, 2 * np.pi, n1, endpoint=False); rows, ws = [], []
        for x, r1, r2 in k['gaunt']: rows.append(wr + d * x + np.outer(np.cos(a), pn) * r1 + np.outer(np.sin(a), sd) * r2); t = sm(-.05, .015, x); ws.append(W(handL=t, foreArmTwistL=1 - t))
        g1 = loft(rows, w=ws); outward(g1, wr - d * .03); h = subdiv(g1, 1); add_both(hi, lo, 'gloves', h, 400, 100, lambda mm, n: np.c_[(mm.v * V(np.sign(mm.v[:, 0].mean()), 1, 1) - wr) @ d + k['trim']], lambda S, p, n: pick((S[:, 0] < 0, D.P[k['accent']]), (S[:, 0] < 9, D.P[k['gcol']])), mirror=True)

def section(n, hw, z0, z1, p):
    t = np.linspace(0, 2 * np.pi, n, endpoint=False) + np.pi / n; f = lambda x: np.sign(x) * np.abs(x) ** (2 / p); return f(np.cos(t)) * hw, (z0 + z1) / 2 + f(np.sin(t)) * (z1 - z0) / 2
def boots(c, J, D, hi, lo):
    k = c['boots']; an = J['footL']; t = np.radians(c.get('toeOut', 6)); f = V(np.sin(t), -np.cos(t), 0); o = V(np.cos(t), np.sin(t), 0); O = V(an[0], an[1], 0); up = V(0, 0, 1)
    def body(n, st, p): rows = [O + f * a + np.outer(section(n, hw, z0, z1, p)[0], o) + np.outer(section(n, hw, z0, z1, p)[1], up) for a, hw, z0, z1 in st]; return loft(rows, cap0=True, cap1=True)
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
        add_both(hi, lo, 'boots', sh, 900, 200, fs, lambda S, p, n: pick(((neg(S, 0, 1) | neg(S, 2, 3)) & (S[:, 5] > 0), D.P['yel']), (S[:, 4] > 0, D.P['main']), (S[:, 5] < 0, D.P['main']), (S[:, 0] < 9, D.P['white'])), mirror=True, drop=(2, 3))
        add_both(hi, lo, 'boots', cf, 330, 90, lambda mm, n: cols(band(mm.v[:, 2] - .160, .007)), lambda S, p, n: pick((neg(S, 0, 1), D.P['yel']), (S[:, 0] < 9, D.P['main'])), mirror=True)
        for lst in (hi, lo):
            for m in (so, so.mirror()): lst.append(Part('boots', m, colour=D.P['dark']))
        # buckle levers on the outside of the shell
        for a, z, l, bn in ((.062, .098, .017, 'footL'), (.110, .074, .015, 'footL'), (.012, .160, .018, 'shinL')):
            x, y, zz = l, .0045, .0055; cb = [(-1, -1, -1), (1, -1, -1), (1, 1, -1), (-1, 1, -1), (-1, -1, 1), (1, -1, 1), (1, 1, 1), (-1, 1, 1)]; bx = M([(p[0] * x, p[1] * y, p[2] * zz) for p in cb], [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)])
            src = sh if bn == 'footL' else cf; bb = bvh(src); base = O + f * a + up * z; h = bb.ray_cast(Vector(base + o * .2), Vector(-o)); nr = np.array(h[1]); ax = nrm(f - nr * (f @ nr) + up * .0); R = np.stack([ax, nr, np.cross(ax, nr)], 1); bx.v = np.array(h[0]) + nr * .003 + bx.v @ R.T; outward(bx, np.array(h[0]) + nr * .003); bx.bone(**{bn: 1})
            for q in (bx, bx.mirror()): hi.append(Part('boots', q, colour=D.P['grey']))
    else:
        u = body(18, k['shell'], 2.5) + shaft(18, k['cuff'], 2.3); u = voxel(u, .005, 7); u.v[:, 2] = np.maximum(u.v[:, 2], .016); outward(u, cen); q = sm(.075, .165, u.v[:, 2]); u.w[:] = 0; u.w[:, BI['shinL']] = q; u.w[:, BI['footL']] = 1 - q
        def fs(mm, n):
            x = loc(mm); a, z, l = x @ f, x[:, 2], x @ o; on = a > .005; q = lambda y: np.where(on, y, .06); h = a * .75 + (.17 - z) * .65; F = [z - .036, a - .148 - .3 * (z - .05), q(l - .024), q(-l - .024)]
            for h0 in (.036, .066, .096): F += strips(l, h - h0, .024, .0045, on)[2:]
            return cols(F + band(z - .150, .010))
        add_both(hi, lo, 'boots', u, 1300, 330, fs, lambda S, p, n: pick((S[:, 0] < 0, D.P['navy2']), (S[:, 1] > 0, D.P['navy2']), (neg(S, 2, 3) & (neg(S, 4, 5) | neg(S, 6, 7) | neg(S, 8, 9)), D.P['mag']), (neg(S, 2, 3), D.P['navy']), (neg(S, 10, 11), D.P['mag']), (S[:, 0] < 9, D.P['boot'])), mirror=True, drop=(2, 3, 4, 5, 6, 7, 8, 9))
        so = outward(body(12, k['sole'], 5), O + up * .01); so.bone(footL=1)
        for lst in (hi, lo):
            for m in (so, so.mirror()): lst.append(Part('boots', m, colour=D.P['cream']))

def hood(c, J, D, hi, lo):
    """folded-down hood: a soft crescent lying on the shoulders behind the collar"""
    k = c['hood']; n, r = 26, 14; T = np.linspace(-1, 1, n); a = np.linspace(0, 2 * np.pi, r, endpoint=False); ct = V(0, k['y'], J['neck'][2] + k['z']); rows = []
    for t in T:
        az = np.pi + t * np.radians(k['span']); b = np.cos(t * np.pi / 2) ** .8; R = k['R'][0] + (k['R'][1] - k['R'][0]) * b; d = V(np.sin(az), -np.cos(az), 0); p = ct + d * R + V(0, 0, 1) * (-k['drop'] * b ** 1.6 + .012 * (1 - b)); hh, ww = k['size'][0] * (.32 + .68 * b), k['size'][1] * (.32 + .68 * b)
        tilt = -.12 * b; x, z = np.cos(a), np.sin(a); x2 = x * ww * np.cos(tilt) + z * hh * np.sin(tilt); z2 = -x * ww * np.sin(tilt) + z * hh * np.cos(tilt); sag = 1 + .10 * np.sin(3 * a + 1) * b; rows.append(p + np.outer(x2 * sag, d) + np.outer(z2 * sag, V(0, 0, 1)))
    m = loft(rows, cap0=True, cap1=True); outward(m, ct + V(0, .10, 0)); 
    if ((m.normals()[:n * r] * (m.v[:n * r] - np.repeat(np.array([x.mean(0) for x in rows]), r, 0))).sum(1)).mean() < 0: m.f = [x[::-1] for x in m.f]
    m.bone(chest=.88, neck=.12); h = subdiv(m, 1); add_both(hi, lo, 'jacket', h, 1100, 260, lambda mm, nn: np.c_[np.hypot(mm.v[:, 0], mm.v[:, 1] - k['y']) - k['R'][0] - .004 - .030 * sm(0, .1, mm.v[:, 1])], lambda S, p, nn: pick(((S[:, 0] < 0) & (nn[:, 2] > .0), D.P['mag']), (S[:, 0] < 9, D.P['navy'])))

def add(name, c, b, D, JH, TH, hi, lo):
    J = b['J']; H = Head(c, b); D.H = H
    helmet(c, H, D, hi, lo); goggles(c, H, D, hi, lo)
    face(c, H, D, hi, lo); gaiter(c, H, J, D, hi, lo); gloves(c, b, J, D, hi, lo); boots(c, J, D, hi, lo)
    if 'hood' in c: hood(c, J, D, hi, lo)
