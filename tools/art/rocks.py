"""Granite boulders, outcrops and cliff faces: jointed blocks fused, weathered and decimated, with settled snow on every ledge.
   sh tools/art/bl.sh tools/art/rocks.py [names]"""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *; import kit
try: import bpy, bmesh
except ImportError: pass
def rq(r, k=1.): a = r.normal(size=3) * k; R = np.eye(3); [R := R @ rotm(x, d) for x, d in zip('xyz', a)]; return R
def block(r, c, s, tilt=9., cut=.24, extra=5):
    """Points of one joint-bounded block: a box with slanted sides and broken corners"""
    s = np.array(s, float) / 2; R = rq(r, tilt); P = []
    for x in (-1, 1):
        for y in (-1, 1):
            for z in (-1, 1): q = V(x, y, z) * s * (1 + r.uniform(-.16, .10, 3)); k = r.uniform(.05, cut) * s.min() * 2; P += [q - V(x * k * r.uniform(.4, 1.5), 0, 0), q - V(0, y * k * r.uniform(.4, 1.5), 0), q - V(0, 0, z * k * r.uniform(.4, 1.5))]
    P += [r.normal(size=3) * s * .62 for _ in range(extra)]; return np.array(P) @ R.T + V(*c)
def fuse(blocks, vox):
    bm = bmesh.new()
    for P in blocks:
        b2 = bmesh.new(); [b2.verts.new(p) for p in P]; bmesh.ops.convex_hull(b2, input=b2.verts); bmesh.ops.delete(b2, geom=[v for v in b2.verts if not v.link_faces], context='VERTS'); me = bpy.data.meshes.new('b'); b2.to_mesh(me); b2.free(); bm.from_mesh(me)
    me = bpy.data.meshes.new('r'); bm.to_mesh(me); bm.free(); ob = bpy.data.objects.new('r', me); bpy.context.collection.objects.link(ob); return mod(ob, 'REMESH', mode='VOXEL', voxel_size=vox, use_smooth_shade=True)
def mod(ob, kind, **k):
    m = ob.modifiers.new('m', kind); [setattr(m, a, b) for a, b in k.items()]; dg = bpy.context.evaluated_depsgraph_get(); me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg)); ob.modifiers.clear(); ob.data = me; return ob
def arr(ob): me = ob.data; me.calc_loop_triangles(); v = np.empty(len(me.vertices) * 3, 'f4'); me.vertices.foreach_get('co', v); n = np.empty_like(v); me.vertices.foreach_get('normal', n); t = np.empty(len(me.loop_triangles) * 3, 'i4'); me.loop_triangles.foreach_get('vertices', t); return v.reshape(-1, 3).astype(float), n.reshape(-1, 3).astype(float), t.reshape(-1, 3)
def n3(p, f, s): return wav(p[:, 0] * f + p[:, 1] * f * .6, p[:, 2] * f - p[:, 1] * f * .5, s) * .6 + wav(p[:, 1] * f * 1.1 + s, p[:, 0] * f * .8 + p[:, 2] * f * .6, s + 3) * .6
def weather(ob, a, joint, dip, sd):
    """Breaks the faces along tilted joint sheets and roughens them"""
    v, n, t = arr(ob); D = rotm('z', dip) @ rotm('x', dip * .6); q = v @ D; d = np.zeros(len(v))
    for k, (ax, w) in enumerate(((1, 1.), (0, .6), (2, .6))):
        u = q[:, ax] / joint + .35 * n3(v, .55 / joint, sd + k); c = np.floor(u); f = u - c; h = np.sin(c * 12.9898 + k * 78.2 + sd) * 43758.5; h = h - np.floor(h); d += w * a * ((h - .5) * 1.5 - np.clip(1 - np.minimum(f, 1 - f) / .06, 0, 1) * .9)   # steps between sheets and an open crack at each
    d += a * .30 * n3(v, 1.6 / joint, sd + 9) + a * .16 * n3(v, 5 / joint, sd + 5); ob.data.vertices.foreach_set('co', (v + n * d[:, None]).astype('f4').ravel()); ob.data.update(); return ob
def boxuv(v, n, t):
    """Face-wise box mapping in metres: shared corners are split where the direction changes"""
    fw = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]]); fn = nrm(fw); near = [[] for _ in v]
    for i, f in enumerate(t): [near[q].append(i) for q in f]
    cn = np.zeros((len(t), 3, 3))   # corner normals: broken edges stay sharp, weathered faces stay smooth
    for i, f in enumerate(t):
        for k, q in enumerate(f): j = np.array(near[q]); j = j[fn[j] @ fn[i] > .80]; cn[i, k] = nrm(fw[j].sum(0) + 1e-12) + .35 * n[q]
    n = nrm(cn).reshape(-1, 3); v = v[t].reshape(-1, 3); t = np.arange(len(t) * 3).reshape(-1, 3); ax = np.argmax(np.abs(fn), 1); sg = np.sign(fn[np.arange(len(t)), ax]); key = t * 6 + (ax * 2 + (sg > 0))[:, None]; u, inv = np.unique(key, return_inverse=True); i = u // 6; a = (u % 6) // 2; s = (u % 2) * 2 - 1; p = v[i]
    uv = np.where((a == 0)[:, None], np.c_[-s * p[:, 2], -p[:, 1]], np.where((a == 1)[:, None], np.c_[p[:, 0], s * p[:, 2]], np.c_[s * p[:, 0], -p[:, 1]])); return p, n[i], uv, inv.reshape(-1, 3)
def tint(p, n, s, sd):   # warm and cool granite, dark water streaks, pale lichen
    a = .86 + .12 * n3(p, 1.1 / s, sd); st = np.clip(n3(p * [1, .12, 1], 2.4 / s, sd + 4) - .35, 0, 1) * (np.abs(n[:, 1]) < .5); li = np.clip(n3(p, 3.1 / s, sd + 7) - .6, 0, 1); w = n3(p, .5 / s, sd + 2)[:, None]; c = .74 * np.clip(a * (1 - .5 * st), .3, 1)[:, None] * (V(.94, .92, .90) + w * V(.05, .0, -.06)); return np.clip(c * (1 - li[:, None] * .3) + li[:, None] * .3 * V(.95, 1, .72), 0, 1)
def snow(v, t, T, size, thick, sd):
    """Snow shell over the upward parts of the rock's own surface. Its rim dives into the stone, so the edge follows every bump"""
    from mathutils import Vector; e = np.r_[t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]]; e = np.unique(np.sort(e, 1), axis=0); dg = np.bincount(e.ravel(), minlength=len(v)).astype(float); dg = np.maximum(dg, 1)
    def K(a, n):
        for _ in range(n): o = np.zeros_like(a); np.add.at(o, e[:, 0], a[e[:, 1]]); np.add.at(o, e[:, 1], a[e[:, 0]]); a = .4 * a + .6 * (o / (dg if a.ndim == 1 else dg[:, None]))
        return a
    nor = lambda p: (lambda o, f: ([np.add.at(o, t[:, k], f) for k in range(3)], nrm(o))[1])(np.zeros_like(p), np.cross(p[t[:, 1]] - p[t[:, 0]], p[t[:, 2]] - p[t[:, 0]])); p = K(v, 3); n = nor(p); m = np.clip((n[:, 1] - .50) / .34, 0, 1)
    for i in np.nonzero(m > 0)[0]:   # nothing settles under an overhang
        h = T.ray_cast(Vector(v[i] + V(0, .02 * size, 0)), Vector((0, 1, 0)), size)[3]; m[i] *= 0 if h is not None else 1
    m = K(m, 7); m = m + .10 * n3(v, 2.2 / size, sd) * (m > .05); q = np.clip((m - .36) / .5, 0, 1); off = np.where(m > .36, thick * (1.05 * np.sqrt(q * (2 - q)) - .10), -np.clip((.36 - m) * 1.2, 0, .3) * thick - .10 * thick) * (1 + .25 * n3(v, 1.3 / size, sd + 3)); off = K(off, 2); p = K(v, 6) * (q[:, None] ** .5) + v * (1 - q[:, None] ** .5); D = nrm(n * .45 + V(0, .7, 0)); p = p + D * off[:, None]; keep = (m[t] > .30).any(1); g = G()
    if keep.sum() < 8: return g
    n2 = nrm(nor(K(p, 2)) + V(0, .15, 0)); return g.raw(p, n2, p[:, [0, 2]], t[keep], SNOW)
def thin(g, n):   # Blender's decimator on a part, keeping normals from the original
    if len(g.t) <= n: return g
    from mathutils.kdtree import KDTree; me = bpy.data.meshes.new('d'); u, inv = np.unique(g.v.round(4), axis=0, return_inverse=True); me.from_pydata(u.tolist(), [], inv.ravel()[g.t].tolist()); ob = bpy.data.objects.new('d', me); bpy.context.collection.objects.link(ob); mod(ob, 'DECIMATE', ratio=n / len(g.t)); v, nn, t = arr(ob); k = KDTree(len(g.v)); [k.insert(p, i) for i, p in enumerate(g.v)]; k.balance(); o = [k.find(p)[1] for p in v]; f = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]]); return G().raw(v, g.n[o], v[:, [0, 2]], t, g.m[0], g.c[o])
def rock(blocks, size, vox, amp, joint, dip, sd, budget, snowt, cell, floor=None, back=None):
    bpy.ops.wm.read_factory_settings(use_empty=True); ob = fuse(blocks, vox); weather(ob, amp, joint, dip, sd)
    if back is not None or floor is not None:   # drop what is buried
        bm = bmesh.new(); bm.from_mesh(ob.data); 
        if floor is not None: bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, floor, 0), plane_no=(0, -1, 0), clear_outer=True)
        if back is not None: bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, back), plane_no=(0, 0, -1), clear_outer=True)
        bm.to_mesh(ob.data); bm.free()
    bm = bmesh.new(); bm.from_mesh(ob.data); bm.verts.ensure_lookup_table(); seen = set(); parts = []   # drop loose crumbs
    for q in bm.verts:
        if q.index in seen: continue
        st = [q]; seen.add(q.index); c = []
        while st:
            a = st.pop(); c.append(a)
            for e in a.link_edges:
                o = e.other_vert(a)
                if o.index not in seen: seen.add(o.index); st.append(o)
        parts.append(c)
    big = max(map(len, parts)); bmesh.ops.delete(bm, geom=[q for c in parts if len(c) < big * .03 for q in c], context='VERTS'); bm.to_mesh(ob.data); bm.free()
    v, n, t = arr(ob); from mathutils.bvhtree import BVHTree; T = BVHTree.FromPolygons(v.tolist(), t.tolist(), all_triangles=True); full = snow(v, t, T, size, snowt, sd); out = []
    for L, (nr, ns) in enumerate(budget):
        o2 = ob.copy(); o2.data = ob.data.copy(); bpy.context.collection.objects.link(o2); mod(o2, 'DECIMATE', ratio=min(1, nr / len(t))); p, pn, pt = arr(o2); hn = np.array([T.find_nearest(q)[1] for q in p]); pn = hn; a, b, uv, tt = boxuv(p, pn, pt); g = G().raw(a, b, uv, tt, ROCK, tint(a, b, size, sd)); ao(g, size * .7, 48, None if floor is None else max(floor, 0) if back is None else None, .9, .15); s = thin(full.copy(), ns) if len(full.t) else G()
        if len(s.t): s.v = s.v + V(0, 1, 0) * 0; ao(s, size * .5, 32, None, .7, .45)
        g += s; out.append(g)
    return out
def heap(sd, spec, **k): r = np.random.default_rng(sd); return rock([block(r, x[0], x[1], *(x[2] if len(x) > 2 else ())) for x in spec], **k, sd=sd)
B1 = dict(size=1., vox=.030, amp=.055, joint=.36, dip=14, snowt=.085, cell=.085, floor=-.45, budget=((1500, 900), (380, 230), (70, 50)))
DEFS = {
    'rock-a': (lambda: heap(4, [((0, .12, 0), (1.75, 1.35, 1.5)), ((.45, -.05, .35), (1.0, .95, 1.0)), ((-.5, -.1, .2), (.9, .8, 1.1))], **B1), 'Rounded granite boulder'),
    'rock-b': (lambda: heap(11, [((0, .02, 0), (2.0, .85, 1.35)), ((.15, .42, -.1), (1.2, .5, .95)), ((-.7, -.12, .3), (.8, .55, .9))], **{**B1, 'dip': 6}), 'Low split slab, good to scatter'),
    'rock-c': (lambda: heap(23, [((0, .4, 0), (1.05, 1.9, .95), (7,)), ((.42, .02, .2), (.8, 1.0, .9)), ((-.42, -.1, -.1), (.85, .85, .95))], **{**B1, 'dip': 20}), 'Upright fin'),
    'rock-d': (lambda: heap(37, [((-.45, .05, .05), (1.0, 1.05, 1.1)), ((.4, -.02, -.1), (1.0, .85, 1.2)), ((.02, .48, -.05), (.95, .6, .8)), ((.1, -.2, .65), (.7, .5, .55)), ((-.85, -.25, .45), (.45, .4, .5))], **B1), 'Stacked blocks with rubble'),
    'rock-e': (lambda: heap(52, [((-2.4, .5, 0), (2.6, 2.6, 2.4)), ((-.2, .9, -.3), (2.5, 3.4, 2.6)), ((2.1, .4, .1), (2.4, 2.4, 2.3)), ((.9, 1.6, -.6), (1.7, 2.2, 1.7)), ((-1.3, -.2, 1.3), (2.0, 1.5, 1.4)), ((1.5, -.2, 1.3), (1.6, 1.2, 1.3)), ((3.6, -.2, .3), (1.3, 1.1, 1.4))], size=3., vox=.075, amp=.17, joint=.95, dip=11, snowt=.24, cell=.2, floor=-1., budget=((3200, 1700), (800, 440), (130, 90))), 'Outcrop about 8 m wide, real metres'),
}
def cliff(sd, W_, H_, lean, ledge):
    r = np.random.default_rng(sd); P = []; ny = 6; y = -1.6
    for j in range(ny):
        h = (H_ + 1.6) / ny * r.uniform(.8, 1.25); x = -W_ / 2; off = -lean * j + r.uniform(-.5, .5)
        while x < W_ / 2: w = r.uniform(1.8, 4.6); edge = abs(x + w / 2) / (W_ / 2); d = 4.5; top = H_ * (1 - .55 * edge ** 3); y2 = min(y, top - h * .2); P.append(block(r, (x + w / 2, y2 + h / 2, off - d / 2 + r.uniform(-ledge, ledge) - edge ** 2 * 1.8 + 1.2), (w * 1.14, h * 1.12, d), 7., .22, 4)); x += w
        y += h
    return rock(P, 5., .15, .34, 1.7, 8 if sd % 2 else -10, sd, ((5200, 2500), (1500, 750), (330, 180)), .38, .36, -1.5, -3.2)
DEFS['cliff-a'] = (lambda: cliff(71, 24, 11, .55, .8), 'Cliff face, 24 m wide and 11 m high, front to +z, back open: push it into the slope')
DEFS['cliff-b'] = (lambda: cliff(88, 16, 7, .75, 1.0), 'Lower stepped face, 16 m wide and 7 m high, front to +z, back open')
if __name__ == '__main__':
    want = sys.argv[sys.argv.index('--') + 1:]
    for k, (fn, notes) in DEFS.items():
        if want and k not in want: continue
        write(k, fn(), notes + ('' if k > 'rock-d' or k[0] == 'c' else '. About 1 m half width: scale freely, and multiply uv by the scale') + '. Snow faces have _MAT 7.', None, 3)
