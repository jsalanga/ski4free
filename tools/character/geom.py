"""Small mesh toolbox: numpy meshes, subdivision / decimation through Blender, colour-border cutting, GLB writer."""
import bpy, bmesh, json, struct, numpy as np
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree
from mathutils import Vector
from base import BONES, BI, V, nrm, sm, frame

NB = len(BONES)

class M:
    """v (n,3), f list of polygons, w (n,NB) weights, t (n,k) extra 0..1 tags carried through subdivision"""
    def __init__(s, v, f, w=None, t=None):
        s.v = np.asarray(v, float); s.f = [tuple(int(i) for i in x) for x in f]
        s.w = np.zeros((len(s.v), NB)) if w is None else np.asarray(w, float); s.t = np.zeros((len(s.v), 4)) if t is None else np.asarray(t, float)
    def copy(s): return M(s.v.copy(), s.f, s.w.copy(), s.t.copy())
    def sub(s, fmask):
        f = [x for x, k in zip(s.f, fmask) if k]; used = np.unique(np.concatenate([np.array(x) for x in f])); mp = -np.ones(len(s.v), int); mp[used] = np.arange(len(used))
        return M(s.v[used], [tuple(mp[list(x)]) for x in f], s.w[used], s.t[used])
    def __add__(s, o): n = len(s.v); return M(np.r_[s.v, o.v], s.f + [tuple(i + n for i in x) for x in o.f], np.r_[s.w, o.w], np.r_[s.t, o.t])
    def mirror(s):
        w = s.w.copy()
        for i, b in enumerate(BONES):
            if b[-1] == 'L': j = BI[b[:-1] + 'R']; w[:, i], w[:, j] = s.w[:, j], s.w[:, i]
        return M(s.v * V(-1, 1, 1), [x[::-1] for x in s.f], w, s.t.copy())
    def bone(s, **k):
        s.w[:] = 0
        for b, x in k.items(): s.w[:, BI[b]] = x
        return s
    def tris(s):
        out = []
        for x in s.f:
            if len(x) == 4:
                a, b, c, d = x
                if np.sum((s.v[a] - s.v[c]) ** 2) <= np.sum((s.v[b] - s.v[d]) ** 2) * 1.0001: out += [(a, b, c), (a, c, d)]
                else: out += [(a, b, d), (b, c, d)]
            else: out += [(x[0], x[i], x[i + 1]) for i in range(1, len(x) - 1)]
        return np.array(out, int)
    def normals(s):
        n = np.zeros_like(s.v); t = s.tris(); a, b, c = s.v[t[:, 0]], s.v[t[:, 1]], s.v[t[:, 2]]
        e = [nrm(b - a), nrm(c - b), nrm(a - c)]; fn = nrm(np.cross(b - a, c - a))
        for k, (p, q) in enumerate(((e[0], -e[2]), (e[1], -e[0]), (e[2], -e[1]))):
            ang = np.arccos(np.clip((p * q).sum(1), -1, 1)); np.add.at(n, t[:, k], fn * ang[:, None])
        return nrm(n)
    def adj(s):
        if getattr(s, '_a', None) is None:
            e = set()
            for x in s.f:
                for i in range(len(x)): a, b = x[i], x[(i + 1) % len(x)]; e.add((min(a, b), max(a, b)))
            s._a = np.array(sorted(e), int)
        return s._a
    def boundary(s):
        c = {}
        for x in s.f:
            for i in range(len(x)): a, b = x[i], x[(i + 1) % len(x)]; k = (min(a, b), max(a, b)); c[k] = c.get(k, 0) + 1
        m = np.zeros(len(s.v), bool)
        for (a, b), n in c.items():
            if n == 1: m[a] = m[b] = True
        return m
    def smooth(s, it, lam=.5, mask=1., fix=None, mu=None):
        e = s.adj(); d = np.zeros(len(s.v)); np.add.at(d, e[:, 0], 1); np.add.at(d, e[:, 1], 1); d = np.maximum(d, 1)[:, None]
        fix = s.boundary() if fix is None else fix; k = np.broadcast_to(np.asarray(mask, float), (len(s.v),)) * (~fix); k = k[:, None]
        for i in range(it):
            for l in ((lam, mu) if mu else (lam,)):
                a = np.zeros_like(s.v); np.add.at(a, e[:, 0], s.v[e[:, 1]]); np.add.at(a, e[:, 1], s.v[e[:, 0]]); s.v = s.v + l * k * (a / d - s.v)
        return s
    def smooth_w(s, it, mask=1.):
        e = s.adj(); d = np.zeros(len(s.v)); np.add.at(d, e[:, 0], 1); np.add.at(d, e[:, 1], 1); d = np.maximum(d, 1)[:, None]; k = np.broadcast_to(np.asarray(mask, float), (len(s.v),))[:, None]
        for i in range(it): a = np.zeros_like(s.w); np.add.at(a, e[:, 0], s.w[e[:, 1]]); np.add.at(a, e[:, 1], s.w[e[:, 0]]); s.w = s.w + .5 * k * (a / d - s.w)
        return s

def to_obj(m, weights=True):
    me = bpy.data.meshes.new('m'); me.from_pydata(m.v.tolist(), [], m.f); me.update(); o = bpy.data.objects.new('m', me); bpy.context.scene.collection.objects.link(o)
    if weights:
        A = np.c_[m.w, m.t]
        for j in range(A.shape[1]):
            g = o.vertex_groups.new(name=str(j)); q = np.nonzero(A[:, j] > 1e-5)[0]
            for i in q: g.add([int(i)], float(A[i, j]), 'REPLACE')
    return o

def from_obj(o):
    dg = bpy.context.evaluated_depsgraph_get(); ev = o.evaluated_get(dg); me = ev.to_mesh(); n = len(me.vertices); v = np.zeros(n * 3); me.vertices.foreach_get('co', v)
    A = np.zeros((n, NB + 4))
    for i, vert in enumerate(me.vertices):
        for e in vert.groups: A[i, e.group] = e.weight
    m = M(v.reshape(-1, 3), [tuple(p.vertices) for p in me.polygons], A[:, :NB], A[:, NB:]); ev.to_mesh_clear(); d = o.data; bpy.data.objects.remove(o); bpy.data.meshes.remove(d); return m

def subdiv(m, lv):
    o = to_obj(m); s = o.modifiers.new('s', 'SUBSURF'); s.levels = s.render_levels = lv; s.use_limit_surface = True; s.quality = 4; s.boundary_smooth = 'ALL'
    bpy.context.view_layer.update(); return from_obj(o)

def decimate(m, ntri, keep=None):
    o = to_obj(m); s = o.modifiers.new('t', 'TRIANGULATE'); s = o.modifiers.new('d', 'DECIMATE'); cur = len(m.tris()); s.ratio = min(1, ntri / cur); s.use_collapse_triangulate = True
    if keep is not None:
        g = o.vertex_groups.new(name='keep')
        for i, k in enumerate(keep): g.add([i], float(k), 'REPLACE')
        s.vertex_group = 'keep'; s.vertex_group_factor = 1.0; s.invert_vertex_group = True
    bpy.context.view_layer.update(); o2 = o; r = from_obj_k(o2); return r
def from_obj_k(o):
    if 'keep' in o.vertex_groups: # evaluated groups index past NB+4: ignore it
        dg = bpy.context.evaluated_depsgraph_get(); ev = o.evaluated_get(dg); me = ev.to_mesh(); n = len(me.vertices); v = np.zeros(n * 3); me.vertices.foreach_get('co', v); A = np.zeros((n, NB + 5))
        for i, vert in enumerate(me.vertices):
            for e in vert.groups: A[i, e.group] = e.weight
        m = M(v.reshape(-1, 3), [tuple(p.vertices) for p in me.polygons], A[:, :NB], A[:, NB:NB + 4]); ev.to_mesh_clear(); bpy.data.objects.remove(o); return m
    return from_obj(o)

def voxel(m, size, smooth=0):
    o = to_obj(m, False); s = o.modifiers.new('r', 'REMESH'); s.mode = 'VOXEL'; s.voxel_size = size; bpy.context.view_layer.update(); r = from_obj(o)
    if smooth: r.smooth(smooth, .5)
    return r

def bvh(m): return BVHTree.FromPolygons([Vector(x) for x in m.v], m.tris().tolist())
def nearest_normals(hi, pts, soft=0):
    t = hi.tris(); n = hi.normals(); e = hi.adj()
    for _ in range(soft): a = n.copy(); np.add.at(a, e[:, 0], n[e[:, 1]]); np.add.at(a, e[:, 1], n[e[:, 0]]); n = nrm(a)
    b = BVHTree.FromPolygons([Vector(x) for x in hi.v], t.tolist()); out = np.zeros((len(pts), 3))
    for i, p in enumerate(pts):
        q, _, k, _ = b.find_nearest(Vector(p)); a, b1, c = hi.v[t[k]]; q = np.array(q); v0, v1, v2 = b1 - a, c - a, q - a
        d00, d01, d11, d20, d21 = v0 @ v0, v0 @ v1, v1 @ v1, v2 @ v0, v2 @ v1; D = max(d00 * d11 - d01 * d01, 1e-20); u = np.clip((d11 * d20 - d01 * d21) / D, 0, 1); w = np.clip((d00 * d21 - d01 * d20) / D, 0, 1)
        out[i] = n[t[k][0]] * (1 - u - w) + n[t[k][1]] * u + n[t[k][2]] * w
    return nrm(out)

def loops(m):
    """map for walking edge loops"""
    nb = {}; fe = {}
    for fi, x in enumerate(m.f):
        for i in range(len(x)): a, b = x[i], x[(i + 1) % len(x)]; nb.setdefault(a, set()).add(b); nb.setdefault(b, set()).add(a); fe.setdefault((min(a, b), max(a, b)), set()).add(fi)
    return nb, fe
def edge_loop(m, a, b, maps=None, cap=400):
    nb, fe = maps or loops(m); L = [a, b]
    while len(L) < cap:
        p, q = L[-2], L[-1]; fs = fe[(min(p, q), max(p, q))]
        nx = [r for r in nb[q] if r != p and not (fe[(min(r, q), max(r, q))] & fs)]
        if len(nb[q]) != 4 or len(nx) != 1: return None
        if nx[0] == a: return L
        L.append(nx[0])
    return None
def find_loop(m, cand, score):
    """best closed edge loop through horizontal-ish edges of the candidate vertices"""
    mp = loops(m); best = None
    for a in cand:
        for b in sorted(mp[0][a]):
            L = edge_loop(m, a, b, mp)
            if L is None or len(L) < 8: continue
            s = score(m.v[L])
            if best is None or s < best[0] - 1e-9: best = (s, L)
    return best[1]

def ring_strip(rings, close=True, flip=False):
    """faces between consecutive vertex index rings"""
    f = []
    for r0, r1 in zip(rings[:-1], rings[1:]):
        n = len(r0)
        for i in range(n if close else n - 1): q = (r0[i], r0[(i + 1) % n], r1[(i + 1) % n], r1[i]); f.append(q[::-1] if flip else q)
    return f
def loft(rings, close=True, flip=False, cap0=False, cap1=False, w=None):
    n = len(rings[0]); v = np.concatenate(rings); idx = [list(range(i * n, i * n + n)) for i in range(len(rings))]; f = ring_strip(idx, close, flip)
    W = None if w is None else np.repeat(np.asarray(w, float), n, 0)
    m = M(v, f, W)
    for c, r, fl in ((cap0, idx[0], not flip), (cap1, idx[-1], flip)):
        if c:
            k = len(m.v); m.v = np.r_[m.v, [np.mean(m.v[r], 0)]]; m.w = np.r_[m.w, [np.mean(m.w[r], 0)]]; m.t = np.r_[m.t, np.zeros((1, 4))]
            m.f += [((k, r[(i + 1) % n], r[i]) if fl else (k, r[i], r[(i + 1) % n])) for i in range(n)]
    m._a = None; return m

def weld(m, d=5):
    _, i0, inv = np.unique(m.v.round(d), axis=0, return_index=True, return_inverse=True); inv = inv.ravel(); f = []
    for x in m.f:
        y = [int(inv[i]) for i in x]; y = [a for i, a in enumerate(y) if a != y[i - 1]]
        if len(set(y)) > 2: f.append(tuple(y))
    return M(m.v[i0], f, m.w[i0], m.t[i0])

def cut(v, n, w, t, F, groups=None):
    """split triangles along the zero set of every column of F; returns arrays with F carried along.
    Columns sharing a group id describe one convex patch: edges outside the patch are left alone."""
    K = F.shape[1]; groups = list(groups) if groups is not None else [None] * K; A = np.c_[v, n, w, F]; o = 6 + w.shape[1]
    for k in range(K):
        c = o + k; f = A[:, c]; f[np.abs(f) < .0012] = 0; mates = [o + j for j in range(K) if groups[k] is not None and groups[j] == groups[k] and j != k]; e = {}; new = []; base = len(A)
        def mid(a, b):
            if f[a] * f[b] >= 0: return -1
            q = (min(a, b), max(a, b))
            if q not in e:
                if any(A[a, m] > 0 and A[b, m] > 0 for m in mates): e[q] = -1
                else: s = f[q[0]] / (f[q[0]] - f[q[1]]); r = A[q[0]] * (1 - s) + A[q[1]] * s; r[c] = 0; e[q] = base + len(new); new.append(r)
            return e[q]
        S = np.sign(f)[t]; mixed = (S.min(1) < 0) & (S.max(1) > 0); add = []
        for tri in t[mixed].tolist():
            x = [mid(tri[i], tri[(i + 1) % 3]) for i in range(3)]; hit = [i for i in range(3) if x[i] >= 0]
            if not hit: add.append(tuple(tri))
            elif len(hit) == 1: i = hit[0]; a, b, d = tri[i], tri[(i + 1) % 3], tri[(i + 2) % 3]; add += [(a, x[i], d), (x[i], b, d)]
            else: i = [j for j in range(3) if x[j] < 0][0]; a, b, d = tri[i], tri[(i + 1) % 3], tri[(i + 2) % 3]; p, q = x[(i + 1) % 3], x[(i + 2) % 3]; add += [(d, q, p), (a, b, p), (a, p, q)]
        t = np.r_[t[~mixed], np.array(add, int).reshape(-1, 3)]
        if new: A = np.r_[A, np.array(new)]
    A[:, 3:6] = nrm(A[:, 3:6]); return A[:, :3], A[:, 3:6], A[:, 6:o], t, A[:, o:]

def lin(h):
    c = np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)]) / 255; return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)

class Part:
    """finished geometry of one material: per-triangle colour, vertices split on colour borders"""
    def __init__(s, mat, m, hi=None, fields=None, colour=None, normals=None, crease=None):
        t = m.tris(); n = normals if normals is not None else (nearest_normals(hi, m.v) if hi is not None else m.normals()); v, w = m.v, m.w
        F = fields(m, n) if fields else np.zeros((len(v), 0))
        if F.shape[1]: v, n, w, t, F = cut(v, n, w, t, np.array(F), getattr(F, 'groups', None))
        col = colour if isinstance(colour, str) else colour(np.sign(np.where(np.abs(F[t]).max(1, keepdims=True) < 1e-12, 0, F[t]).sum(1)) if F.shape[1] else None, v[t].mean(1), n[t].mean(1))
        if isinstance(col, str): col = np.array([col] * len(t), object)
        area = np.linalg.norm(np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]]), axis=1); ok = area > 1e-10; t = t[ok]; col = np.asarray(col)[ok]
        names = sorted(set(col.tolist())); key = {}; idx = np.array([names.index(x) for x in col]); flat = (t + len(v) * idx[:, None]).ravel(); u, inv = np.unique(flat, return_inverse=True)
        vi, ci = u % len(v), u // len(v); s.mat = mat; s.v, s.n, s.w = v[vi], n[vi], w[vi]; s.c = np.array(names, object)[ci]; s.t = inv.reshape(-1, 3)

def hard(m, ang=35):
    """split vertices where faces meet at more than `ang` degrees (intended hard edges)"""
    t = m.tris(); fn = nrm(np.cross(m.v[t[:, 1]] - m.v[t[:, 0]], m.v[t[:, 2]] - m.v[t[:, 0]])); by = {}
    for i, x in enumerate(t):
        for k in x: by.setdefault(int(k), []).append(i)
    v, w, n, nt = [], [], [], t.copy(); lim = np.cos(np.radians(ang))
    e2 = {}
    for i, x in enumerate(t):
        for j in range(3): a, b = int(x[j]), int(x[(j + 1) % 3]); e2.setdefault((min(a, b), max(a, b)), []).append(i)
    for k, fs in by.items():
        left = set(fs)
        while left:
            s = [left.pop()]; grp = [s[0]]
            while s:
                f = s.pop(); x = t[f]
                for j in range(3):
                    a, b = int(x[j]), int(x[(j + 1) % 3])
                    if k in (a, b):
                        for g in e2[(min(a, b), max(a, b))]:
                            if g in left and fn[f] @ fn[g] > lim: left.discard(g); s.append(g); grp.append(g)
            i = len(v); v.append(m.v[k]); w.append(m.w[k]); ar = np.linalg.norm(np.cross(m.v[t[grp][:, 1]] - m.v[t[grp][:, 0]], m.v[t[grp][:, 2]] - m.v[t[grp][:, 0]]), axis=1)
            n.append((fn[grp] * ar[:, None]).sum(0))
            for g in grp: nt[g][t[g] == k] = i
    r = M(np.array(v), [tuple(x) for x in nt], np.array(w)); return r, nrm(np.array(n))

# ---------------------------------------------------------------- GLB
C = np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0]], float)   # Blender -> glTF (x, z, -y)
def rest_frames(J, tails, parent):
    R = {}
    for b in BONES:
        a, e = C @ J[b], C @ J[tails[b]]; ref = V(0, 1, 0) if b.startswith('foot') else V(0, 0, 1); T = np.eye(4); T[:3, :3] = frame(e - a, ref); T[:3, 3] = a; R[b] = T
    return R
def write_glb(path, name, parts, R, parent, slots):
    """28 bytes a vertex: position f32, normal i8, _PALETTE u8 (index into the palette of rig.json), four joints and weights u8"""
    buf = bytearray(); views, acc = [], []
    def add(a, ct, ty, target=None, mm=False, norm=False, stride=0):
        while len(buf) % 4: buf.append(0)
        views.append({'buffer': 0, 'byteOffset': len(buf), 'byteLength': a.nbytes, **({'target': target} if target else {}), **({'byteStride': stride} if stride else {})}); buf.extend(a.tobytes())
        d = {'bufferView': len(views) - 1, 'componentType': ct, 'count': len(a), 'type': ty}
        if norm: d['normalized'] = True
        if mm: d['min'] = a.min(0).tolist(); d['max'] = a.max(0).tolist()
        acc.append(d); return len(acc) - 1
    prims = []; mats = []; stats = {}; order = []
    for p in parts:
        if p.mat not in order: order.append(p.mat)
    for mat in order:
        ps = [p for p in parts if p.mat == mat]; o = 0; T = []
        for p in ps: T.append(p.t + o); o += len(p.v)
        v = np.concatenate([p.v for p in ps]) @ C.T; n = np.concatenate([p.n for p in ps]) @ C.T; c = np.array([slots.index(x) for p in ps for x in p.c])[:, None]; w = np.concatenate([p.w for p in ps]); t = np.concatenate(T)
        # exact weld (keeps colour splits)
        key = np.c_[v.round(6), n.round(3), c.round(5), w.round(4)]; _, i0, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); inv = inv.ravel(); v, n, c, w = v[i0], n[i0], c[i0], w[i0]; t = inv[t]
        j = np.argsort(-w, 1, kind='stable')[:, :4]; ww = np.take_along_axis(w, j, 1); ww[ww < .004] = 0; ww /= ww.sum(1, keepdims=True); q = np.floor(ww * 255).astype(int); q[:, 0] += 255 - q.sum(1); j[q == 0] = 0
        at = {'POSITION': add(v.astype('<f4'), 5126, 'VEC3', 34962, True)}
        pad = lambda a, t: np.c_[a, np.zeros((len(a), 4 - a.shape[1]))].astype(t); at['NORMAL'] = add(pad(np.round(nrm(n) * 127), 'i1'), 5120, 'VEC3', 34962, norm=True, stride=4); at['_PALETTE'] = add(pad(c, 'u1'), 5121, 'SCALAR', 34962, stride=4)
        at['JOINTS_0'] = add(j.astype('u1'), 5121, 'VEC4', 34962); at['WEIGHTS_0'] = add(q.astype('u1'), 5121, 'VEC4', 34962, norm=True)
        prims.append({'attributes': at, 'indices': add(t.ravel().astype('<u2' if len(v) < 65535 else '<u4'), 5123 if len(v) < 65535 else 5125, 'SCALAR', 34963), 'material': len(mats)})
        mats.append({'name': mat, 'pbrMetallicRoughness': {'baseColorFactor': [1, 1, 1, 1], 'metallicFactor': 0, 'roughnessFactor': .4 if mat[:4] == 'lens' or mat == 'helmet' else .9}}); stats[mat] = len(t)
    nodes = []
    for b in BONES:
        L = R[b] if parent[b] is None else np.linalg.inv(R[parent[b]]) @ R[b]; m = L[:3, :3]
        tr = np.trace(m); K = np.array([[m[0, 0] - m[1, 1] - m[2, 2], 0, 0, 0], [m[0, 1] + m[1, 0], m[1, 1] - m[0, 0] - m[2, 2], 0, 0], [m[0, 2] + m[2, 0], m[1, 2] + m[2, 1], m[2, 2] - m[0, 0] - m[1, 1], 0], [m[2, 1] - m[1, 2], m[0, 2] - m[2, 0], m[1, 0] - m[0, 1], tr]]) / 3
        ev, eg = np.linalg.eigh(K); qn = eg[:, -1]; qn = qn if qn[3] >= 0 else -qn
        nodes.append({'name': b, 'translation': L[:3, 3].round(7).tolist(), 'rotation': qn.round(8).tolist()})
    for i, b in enumerate(BONES):
        ch = [j for j, k in enumerate(BONES) if parent[k] == b]
        if ch: nodes[i]['children'] = ch
    ib = np.stack([np.linalg.inv(R[b]).T for b in BONES]).reshape(-1, 16).astype('<f4'); iba = add(ib, 5126, 'MAT4')
    nodes += [{'name': name, 'mesh': 0, 'skin': 0}, {'name': 'rig', 'children': [0, len(BONES)]}]
    while len(buf) % 4: buf.append(0)
    g = {'asset': {'version': '2.0', 'generator': 'skiforfree tools/character'}, 'extensionsUsed': ['KHR_mesh_quantization'], 'extensionsRequired': ['KHR_mesh_quantization'], 'scene': 0, 'scenes': [{'nodes': [len(BONES) + 1]}], 'nodes': nodes, 'meshes': [{'name': name, 'primitives': prims}], 'materials': mats,
         'skins': [{'joints': list(range(len(BONES))), 'inverseBindMatrices': iba, 'skeleton': 0}], 'buffers': [{'byteLength': len(buf)}], 'bufferViews': views, 'accessors': acc}
    js = json.dumps(g, separators=(',', ':')).encode(); js += b' ' * (-len(js) % 4)
    with open(path, 'wb') as fh: fh.write(struct.pack('<III', 0x46546C67, 2, 28 + len(js) + len(buf)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(buf), 0x004E4942) + bytes(buf))
    return stats
