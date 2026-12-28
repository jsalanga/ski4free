"""Tree atlas: models fir fronds, pine tufts, aspen twigs with their snow, and renders them flat into tree-a.webp / tree-n.webp.
   sh tools/art/bl.sh tools/art/twigs.py [size]     (size 1024 for a quick draft)"""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *; import kit, textures as T
# name: x, y, w, h in pixels of the 2048 atlas (y down). Branch cells: stem base at the bottom middle, tip at the top
CELLS = {'fir-top-a': (0, 0, 512, 1024), 'fir-top-b': (512, 0, 512, 1024), 'fir-side-a': (1024, 0, 384, 1024), 'fir-side-b': (1408, 0, 384, 1024), 'bark-fir': (1792, 0, 128, 1024), 'bark-pine': (1920, 0, 128, 1024),
         'pine-top': (0, 1024, 512, 512), 'pine-side-a': (512, 1024, 512, 512), 'pine-side-b': (1024, 1024, 512, 512), 'pine-side-c': (0, 1536, 512, 512), 'aspen-a': (512, 1536, 512, 512), 'aspen-b': (1024, 1536, 512, 512), 'fill': (1536, 1024, 256, 1024), 'bark-aspen': (1792, 1024, 128, 1024), 'wood': (1920, 1024, 128, 1024)}
class Pts:   # needles as thin triangles, collected fast
    def __init__(s): s.v, s.c, s.k = [], [], []
    def add(s, a, d, L, w, c):   # base points, directions, lengths, widths, colours
        a, d = np.asarray(a), nrm(np.asarray(d)); r = _r.normal(size=a.shape); x = nrm(np.cross(d, r)); L = np.asarray(L)[:, None]; w = np.asarray(w)[:, None]
        m = a + d * L * .55; s.v.append(np.stack([a - x * w * .5, a + x * w * .5, m + x * w * .5, m - x * w * .5, a + d * L], 1)); s.c.append(np.repeat(c[:, None], 5, 1))
    def mesh(s): v = np.concatenate(s.v); n = len(v); i = np.arange(n)[:, None] * 5; t = np.concatenate([i + [0, 1, 2], i + [0, 2, 3], i + [3, 2, 4]]); f = v.reshape(-1, 3); return f, np.concatenate(s.c).reshape(-1, 3), t
_r = np.random.default_rng(3)
def curve(a, d, L, n, sag, up=0.):   # stem point list: leaves along d, weight pulls it down
    t = np.linspace(0, 1, n)[:, None]; d = nrm(V(*d)); return V(*a) + d * t * L + V(0, 0, 1) * (up * t * (1 - t) - sag * t ** 2) * L
def needles(P, path, dens, L, w, c0, c1, spread=.9, lift=.45, fwd=.55, tipmore=True):
    seg = np.diff(path, axis=0); ln = np.linalg.norm(seg, axis=1); tot = ln.sum(); n = max(4, int(tot * dens)); s = np.sort(_r.random(n)) * tot; acc = np.r_[0, np.cumsum(ln)]; i = np.clip(np.searchsorted(acc, s) - 1, 0, len(seg) - 1); f = ((s - acc[i]) / ln[i])[:, None]; p = path[i] + seg[i] * f; tan = nrm(seg[i]); r = _r.normal(size=(n, 3)); r -= tan * (r * tan).sum(1)[:, None]; r = nrm(r); r[:, 2] = np.where(r[:, 2] < 0, r[:, 2] * (1 - lift), r[:, 2]); q = s / tot
    m = _r.random(n)[:, None]; col = V(*c0) * (1 - m) + V(*c1) * m; col = col * (1 + .8 * np.clip(q[:, None] - .7, 0, 1)); P.add(p, tan * fwd + r * spread, L * _r.uniform(.7, 1.15, n) * (1 - .35 * np.clip(q - .85, 0, 1) / .15), np.full(n, w), col)
def snowtube(g, path, r, cover=1., lump=.35, flat=.75, sd=0.):   # snow lying along a stem: thick in the middle, uneven, rounded ends
    n = max(6, int(np.linalg.norm(np.diff(path, axis=0), axis=1).sum() / (r * .5)) + 2); n = min(n, 40); t = np.linspace(0, cover, n); p = np.stack([np.interp(t, np.linspace(0, 1, len(path)), path[:, k]) for k in range(3)], 1); e = np.sqrt(np.clip(np.sin(np.linspace(.04, .96, n) * np.pi), 0, 1)); rr = r * e ** .8 * (1 + lump * np.array([wav(q * n * .55, sd * 3.1, sd) for q in t])); rr = np.maximum(rr, r * .1); p[:, 2] += rr * flat * .75
    q = pipe(list(p), rr, 9, SNOW, (.86, .885, .92)); c = np.interp(np.arange(len(q.v)) // 10, np.arange(n), p[:, 2]) if False else None; q.v[:, 0] += .16 * r * wav(q.v[:, 1] * 60, q.v[:, 2] * 60, sd); q.v[:, 2] += .16 * r * wav(q.v[:, 0] * 55, q.v[:, 1] * 55, sd + 2); g += q
def blob(g, c, r, sd, flat=.62):
    u = lathe([(math.sin(a) * 1., -math.cos(a)) for a in np.linspace(.02, math.pi - .02, 9)], 14, SNOW, (.86, .885, .92), 180); q = u.v; k = 1 + .16 * wav(q[:, 0] * 2.3 + sd, q[:, 2] * 2.3, sd) + .1 * wav(q[:, 0] * 5, q[:, 1] * 5 + sd, sd); u.v = np.c_[q[:, 0] * k * r[0], q[:, 2] * k * r[1], q[:, 1] * k * np.where(q[:, 1] < 0, .45, 1) * r[2]] + V(*c); g += u
FIR0, FIR1 = (.020, .046, .024), (.052, .092, .042); PIN0, PIN1 = (.030, .058, .018), (.080, .112, .036); WOOD = (.085, .062, .05)
def fir(sd, snow=1.):
    """One frond, stem along +y from 0 to 1, up is +z"""
    global _r; _r = np.random.default_rng(sd); P = Pts(); g = G(); S = G(); main = np.array([[.012 * math.sin(y * 5 + sd), y, -.05 * y * y] for y in np.linspace(0, .985, 14)]); g += pipe(list(main), np.linspace(.011, .003, 14), 6, 5, WOOD); needles(P, main[2:], 900, .026, .0032, FIR0, FIR1); snowtube(S, main[1:], .021 * snow, .93, sd=sd)
    at = lambda y: np.array([np.interp(y, main[:, 1], main[:, k]) for k in range(3)]); y = .07; i = 0
    while y < .95:
        for s in (-1, 1):
            yy = y + _r.uniform(-.008, .008); L = .285 * (1 - yy) ** .62 * min(1, yy * 5 + .45) * _r.uniform(.82, 1.12)
            if L < .02: continue
            a = math.radians(_r.uniform(46, 58)); q = curve(at(yy), (s * math.sin(a), math.cos(a), 0), L, 8, _r.uniform(.2, .6), .12); g += pipe(list(q), np.linspace(.0045, .0015, 8), 4, 5, WOOD); needles(P, q, 1000, .025, .0032, FIR0, FIR1); cov = _r.uniform(.55, .95); snowtube(S, q, (.009 + .043 * L) * _r.uniform(.6, 1.25) * snow, cov, sd=i * 1.7 + sd)
            f = .22
            while f < .9 and L > .06:
                for s2 in (-1, 1):
                    l2 = L * .36 * (1.05 - f) ** .7 * _r.uniform(.8, 1.2); b = q[0] + (q[-1] - q[0]) * f; b = np.array([np.interp(f, np.linspace(0, 1, 8), q[:, k]) for k in range(3)]); a2 = a + s2 * math.radians(_r.uniform(42, 56)); w = curve(b, (s * math.sin(a2), math.cos(a2), 0), l2, 5, _r.uniform(.2, .6)); needles(P, w, 950, .022, .003, FIR0, FIR1)
                    if _r.random() < .5 * snow: snowtube(S, w, (.006 + .06 * l2) * snow, _r.uniform(.5, .9), sd=i + f * 9)
                f += .045 / L * .8
            i += 1
        y += .047
    for k in range(int(16 * snow)): yy = _r.uniform(.08, .85); w = .16 * (1 - yy) ** .6; x = _r.uniform(-1, 1) * w * .8; blob(S, at(yy) + V(x, abs(x) * .7, .012 - abs(x) * .16), (.024 * _r.uniform(.6, 1.5), .035 * _r.uniform(.6, 1.6), .022), k + sd)
    return P, g, S
def pine(sd, snow=1., n=13, Ln=.16):
    global _r; _r = np.random.default_rng(sd); P = Pts(); g = G(); S = G(); main = curve((0, 0, 0), (0, 1, .1), .62, 8, .1); g += pipe(list(main), np.linspace(.017, .009, 8), 6, 5, WOOD)
    for i in range(n):
        f = .3 + .7 * (i / (n - 1)) if n > 1 else 1; b = np.array([np.interp(f, np.linspace(0, 1, 8), main[:, k]) for k in range(3)]); s = (-1) ** i; az = s * _r.uniform(.45, 1.45) * (1.15 - .85 * f ** 3); L = _r.uniform(.2, .33) * (1.2 - .5 * f); q = curve(b, (math.sin(az), math.cos(az), _r.uniform(-.1, .5)), L, 6, .12, .2); g += pipe(list(q), np.linspace(.008, .005, 6), 5, 5, WOOD)
        k = 260; t = .45 + .55 * _r.random(k) ** .6; p = np.stack([np.interp(t, np.linspace(0, 1, 6), q[:, j]) for j in range(3)], 1); tan = nrm(q[-1] - q[-2]); r = nrm(_r.normal(size=(k, 3))); r -= tan * (r @ tan)[:, None]; r = nrm(r); d = nrm(tan * _r.uniform(.25, 1.1, k)[:, None] + r * .8); d[:, 2] -= .16; m = _r.random(k)[:, None]; col = V(*PIN0) * (1 - m) + V(*PIN1) * m; P.add(p, d, Ln * _r.uniform(.75, 1.1, k), np.full(k, .0052), col)
        if _r.random() < .3 + .7 * snow:
            c = q[-1] - tan * .02; R = _r.uniform(.045, .078) * (.65 + .35 * snow); blob(S, c + V(0, .0, .022), (R * 1.15, R * 1.25, R * .72), i * 2.3 + sd)
            for _ in range(3): o = _r.normal(size=3) * R * .75; blob(S, c + V(o[0], o[1], .012 - abs(o[0]) * .3), (R * .55, R * .6, R * .42), i + _ * 3.1 + sd)
    snowtube(S, main, .02 * snow, .95, sd=sd); return P, g, S
def aspen(sd):
    global _r; _r = np.random.default_rng(sd); P = Pts(); g = G(); S = G(); P.add(np.zeros((1, 3)), V(0, 1, 0)[None], [.001], [.0001], np.zeros((1, 3)))
    def grow(a, d, L, r, lv):
        q = curve(a, d, L, 7, -.10, .0) + np.r_[np.zeros((1, 3)), np.cumsum(_r.normal(size=(6, 3)) * L * .012, 0)]; c = V(.30, .25, .20) * (1 - lv * .1) if lv else V(.42, .39, .31); g.__iadd__(pipe(list(q), np.linspace(r, r * .5, 7), 5, 5, c))
        if lv < 2 and _r.random() < .8: snowtube(S, q, r * 1.1, _r.uniform(.3, .7), sd=_r.uniform(0, 50))
        if lv == 3: return
        k = (7, 5, 3)[lv]
        for i in range(k):
            f = .22 + .76 * (i + _r.random() * .6) / k; b = np.array([np.interp(f, np.linspace(0, 1, 7), q[:, j]) for j in range(3)]); s = (-1) ** i; a2 = math.radians(_r.uniform(28, 52)) * s; D = nrm(V(*d)); x = V(D[1], -D[0], 0); e = D * math.cos(a2) + x * math.sin(a2) + V(0, 0, _r.uniform(-.3, .3)); grow(b, e, L * (.52 - .14 * f) * _r.uniform(.8, 1.15), r * .52, lv + 1)
    grow((0, 0, 0), (0, 1, 0), .82, .0085, 0); return P, g, S
def fill(sd):   # a wall of foliage with snow for tree cores
    global _r; _r = np.random.default_rng(sd); P = Pts(); g = G(); S = G()
    for i in range(300): x, y = _r.uniform(-.12, .12), _r.uniform(-.02, 1.04); a = _r.uniform(-2.6, -.5); q = curve((x, y, _r.uniform(-.06, 0)), (math.cos(a), math.sin(a), .3), .13, 6, .2); needles(P, q, 800, .03, .004, FIR0, FIR1); (_r.random() < .35 and snowtube(S, q, .013, .8, sd=i))
    return P, g, S
def place(P, g, S, view, cell, span, V0, C0, N0, D0, T0):
    """Into atlas pixels: view 'top' looks down z, 'side' looks along -x with up to the right"""
    x, y, w, h = CELLS[cell]; k = h / span; f, c, t = P.mesh(); vs = [f, g.v, S.v]; cs = [c, g.c, S.c]; o = 0
    for i, (v, col, tr) in enumerate(((f, c, t), (g.v, g.c, g.t), (S.v, S.c, S.t))):
        if not len(v): continue
        p = v if view == 'top' else np.c_[v[:, 2] , v[:, 1], -v[:, 0]]; cx = .5 if view == 'top' else .56; q = np.c_[x + w * cx + p[:, 0] * k, 2048 - (y + h) + 4 + p[:, 1] * k * .985, p[:, 2] * k]; q[:, 0] = np.clip(q[:, 0], x + 3, x + w - 3); q[:, 1] = np.clip(q[:, 1], 2048 - y - h + 1, 2048 - y - 3); V0.append(q); C0.append(col); D0.append(np.tile(V(float(i == 2), {0: .8, 1: .1, 2: .45}[i], 0), (len(v), 1))); T0.append(tr + sum(len(a) for a in V0[:-1]))
def render(V0, C0, D0, T0, size):
    import bpy; bpy.ops.wm.read_factory_settings(use_empty=True); v, c, d, t = np.concatenate(V0), np.concatenate(C0), np.concatenate(D0), np.concatenate(T0); me = bpy.data.meshes.new('a'); me.vertices.add(len(v)); me.vertices.foreach_set('co', v.astype('f4').ravel()); me.loops.add(len(t) * 3); me.loops.foreach_set('vertex_index', t.astype('i4').ravel()); me.polygons.add(len(t)); me.polygons.foreach_set('loop_start', np.arange(len(t), dtype='i4') * 3); me.update(calc_edges=True)
    for n, a in (('Col', c), ('Dat', d)): me.color_attributes.new(n, 'FLOAT_COLOR', 'POINT').data.foreach_set('color', np.c_[a, np.ones(len(a))].astype('f4').ravel())
    sm = np.zeros(len(t), bool); sm[:] = d[t[:, 0], 0] > .5; me.polygons.foreach_set('use_smooth', sm); ob = bpy.data.objects.new('a', me); bpy.context.collection.objects.link(ob); S = bpy.context.scene; S.render.engine = 'CYCLES'; S.render.film_transparent = True; S.render.resolution_x = S.render.resolution_y = size; S.view_settings.view_transform = 'Raw'; S.cycles.use_denoising = False; S.cycles.max_bounces = 1; S.cycles.transparent_max_bounces = 2; S.cycles.filter_width = 1.2
    pr = bpy.context.preferences.addons['cycles'].preferences; pr.compute_device_type = 'OPTIX'; pr.get_devices(); [setattr(q, 'use', q.type == 'OPTIX') for q in pr.devices]; S.cycles.device = 'GPU'
    cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); cam.data.type = 'ORTHO'; cam.data.ortho_scale = 2048; cam.location = (1024, 1024, 3000); cam.data.clip_end = 6000; bpy.context.collection.objects.link(cam); S.camera = cam; m = bpy.data.materials.new('m'); me.materials.append(m); m.use_nodes = True; N = m.node_tree.nodes; L = m.node_tree.links; N.clear(); E = N.new('ShaderNodeEmission'); O = N.new('ShaderNodeOutputMaterial'); L.new(E.outputs[0], O.inputs[0]); ca = N.new('ShaderNodeVertexColor'); ca.layer_name = 'Col'; da = N.new('ShaderNodeVertexColor'); da.layer_name = 'Dat'; ge = N.new('ShaderNodeNewGeometry'); mu = N.new('ShaderNodeVectorMath'); mu.operation = 'MULTIPLY_ADD'; mu.inputs[1].default_value = mu.inputs[2].default_value = (.5,) * 3; L.new(ge.outputs['Normal'], mu.inputs[0]); aon = N.new('ShaderNodeAmbientOcclusion'); aon.samples = 8; aon.inputs['Distance'].default_value = 60
    out = []
    for i, (sock, sp) in enumerate(((ca.outputs[0], 24), (mu.outputs[0], 24), (da.outputs[0], 24), (aon.outputs['AO'], 64))):
        L.new(sock, E.inputs[0]); S.cycles.samples = sp; S.render.image_settings.file_format = 'OPEN_EXR'; S.render.image_settings.color_mode = 'RGBA'; S.render.image_settings.color_depth = '32'; p = os.path.abspath(f'data-raw/cache/art/twig{i}.exr'); S.render.filepath = p; bpy.ops.render.render(write_still=True); im = bpy.data.images.load(p); im.colorspace_settings.name = 'Non-Color'; a = np.empty(size * size * 4, 'f4'); im.pixels.foreach_get(a); a = a.reshape(size, size, 4)[::-1]; out.append(a)
    return out
def dilate(rgb, a):   # spreads colour under the empty pixels, so mip levels do not pull in black
    pyr = [(rgb * a[..., None], a)]
    while pyr[-1][1].shape[0] > 2: q, w = pyr[-1]; h = lambda z: (z[::2, ::2] + z[1::2, ::2] + z[::2, 1::2] + z[1::2, 1::2]) / 4; pyr.append((h(q), h(w)))
    c, w = pyr[-1]; c = c / np.maximum(w, 1e-6)[..., None]
    for q, w in pyr[-2::-1]: u = np.repeat(np.repeat(c, 2, 0), 2, 1); k = np.clip(w * 4, 0, 1)[..., None]; c = np.where(w[..., None] > 1e-4, q / np.maximum(w, 1e-6)[..., None], 0) * k + u * (1 - k)
    return c
def barks(A, Nn, D, K, size):
    s = size / 2048; r = np.random.default_rng(4)
    def layer(nm, turn=False): c, n, ro, a, h = {'bark': T.bark, 'beam': T.beam}[nm](); return c, n, h, a
    for cell, nm, px, tone in (('bark-fir', 'bark', 130, (.95, .98, 1.02)), ('bark-pine', 'bark', 104, (1.2, .82, .6)), ('wood', 'beam', 128, (.75, .8, .85))):
        x, y, w, h = [int(q * s) for q in CELLS[cell]]; c, n, hh, a = layer(nm); st = 1024 / (px * s); b = max(1, int(st)); f = lambda z: sum(np.roll(z, (i, j), (0, 1)) for i in range(0, b, 2) for j in range(0, b, 2)) / len(range(0, b, 2)) ** 2; iy = (np.arange(h) * st).astype(int) % 1024; ix = (np.arange(w) / w * 1024).astype(int); g = np.ix_(iy, ix); A[y:y + h, x:x + w] = f(c)[g] * tone * (.55 + .45 * f(a)[g])[..., None]; Nn[y:y + h, x:x + w] = nrm(f(n)[g] * [1.4, 1.4, 1]); D[y:y + h, x:x + w] = 0; K[y:y + h, x:x + w] = 1
    x, y, w, h = [int(q * s) for q in CELLS['bark-aspen']]; Y, X = np.mgrid[0:h, 0:w]; X = X / w; Y = Y / h; c = np.ones((h, w, 3)) * V(.60, .575, .47) * (1 + .1 * wav(X * 6.28, Y * 30, 1))[..., None] * (1 - .25 * np.clip(wav(np.sin(X * 6.28) * 2, Y * 70, 4), 0, 1))[..., None]; hh = np.zeros((h, w))
    for i in range(60):   # old branch scars and lenticels
        cx, cy = r.random(), r.random() ** .8; big = r.random() < .45; sx, sy = (r.uniform(.08, .2), r.uniform(.004, .009)) if big else (r.uniform(.1, .3), r.uniform(.0009, .002)); dx = np.abs(X - cx); dx = np.minimum(dx, 1 - dx); m = np.clip(1.4 - ((dx / sx) ** 2 + ((Y - cy + (dx / sx) ** 2 * sy * .8) / sy) ** 2), 0, 1); c = c * (1 - m[..., None] * (.92 if big else .6)) + m[..., None] * V(.03, .027, .025) * .9; hh += m * .5
    base = np.clip((Y - .9) / .1, 0, 1)[..., None]; c = c * (1 - base * .6); gy, gx = np.gradient(hh); A[y:y + h, x:x + w] = c; Nn[y:y + h, x:x + w] = nrm(np.dstack([-gx, gy, np.ones_like(gx)])); D[y:y + h, x:x + w] = 0; K[y:y + h, x:x + w] = 1
def main(size):
    A0 = ([], [], [], [], []); q = {}; fa, fb = fir(1), fir(12, .8); put = lambda m, v, c, sp: place(*m, v, c, sp, *A0)
    put(fa, 'top', 'fir-top-a', 1.03); put(fb, 'top', 'fir-top-b', 1.03); put(fa, 'side', 'fir-side-a', 1.03); put(fb, 'side', 'fir-side-b', 1.03); pa, pb, pc = pine(5), pine(16, .75), pine(28, 1.2, 15); put(pb, 'top', 'pine-top', 1.06); put(pa, 'side', 'pine-side-a', 1.06); put(pb, 'side', 'pine-side-b', 1.06); put(pc, 'side', 'pine-side-c', 1.06); put(aspen(2), 'top', 'aspen-a', 1.05); put(aspen(9), 'top', 'aspen-b', 1.05); put(fill(3), 'top', 'fill', 1.)
    V0, C0, _, D0, T0 = A0
    # Crop: every cell keeps to its own rectangle
    al, no, da, aoo = render(V0, C0, D0, T0, size); K = np.clip(al[..., 3], 0, 1); a = np.maximum(K, 1e-4)[..., None]; col = al[..., :3] / a; n = no[..., :3] / a * 2 - 1; d = da[..., :3] / a; o = np.clip(aoo[..., 0] / a[..., 0], 0, 1); sn = np.clip(d[..., 0], 0, 1); s = size / 2048
    n = nrm(n * np.where(n[..., 2:] < 0, -1, 1)); col = col * (np.where(sn > .5, .72 + .28 * o, .38 + .62 * o ** .8))[..., None]; Nn = n; D = np.dstack([sn, np.clip(d[..., 1], 0, 1)])
    x, y, w, h = [int(q * s) for q in CELLS['fill']]; kk = K[y:y + h, x:x + w, None]; col[y:y + h, x:x + w] = col[y:y + h, x:x + w] * kk + V(.012, .026, .017) * (1 - kk); Nn[y:y + h, x:x + w] = nrm(Nn[y:y + h, x:x + w] * kk + V(0, 0, 1) * (1 - kk)); D[y:y + h, x:x + w] *= kk; K[y:y + h, x:x + w] = 1; mask = K > .02; col = dilate(np.where(mask[..., None], col, 0), np.where(mask, K, 0)); Nn = nrm(dilate(np.where(mask[..., None], Nn, 0), np.where(mask, K, 0))); D = dilate(np.dstack([np.where(mask[..., None], D, 0), K]), np.where(mask, K, 0))[..., :2]; barks(col, Nn, D, K, size)
    ka = T.coarse(np.zeros((2, 2)), 4) if False else np.round(np.clip(K * 1.15 - .05, 0, 1) * 24) / 24
    A = np.concatenate([T.srgb(np.clip(col, 0, 1)), np.maximum(ka, .012)[..., None]], -1); B = np.concatenate([Nn[..., :2] * .5 + .5, D[..., :1], np.maximum(T.coarse(D[..., 1], 12), .05)[..., None]], -1); np.savez_compressed('data-raw/cache/art/atlas.npz', col=col.astype('f2'), k=ka.astype('f2'), n=Nn.astype('f2'), d=D.astype('f2'))
    print('KB', T.enc(f'{OUT}/tree-a.webp', A, 62) // 1024, T.enc(f'{OUT}/tree-n.webp', B, 50) // 1024, 'phone', T.enc(f'{OUT}/tree-a-s.webp', T.half(A), 62) // 1024, T.enc(f'{OUT}/tree-n-s.webp', T.half(B), 50) // 1024)
    json.dump({k: [round(q / 2048, 5) for q in (x, y, x + w, y + h)] for k, (x, y, w, h) in CELLS.items()}, open('tools/art/cells.json', 'w')); os.makedirs('shots/art', exist_ok=True); g = V(.36, .42, .52); T.enc('shots/art/atlas.webp', np.concatenate([T.srgb(np.clip(col * ka[..., None] + g * (1 - ka[..., None]), 0, 1)), np.ones((size, size, 1))], -1), 85)
if __name__ == '__main__':
    a = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    if kit.DRY: P, g, S = fir(1); print(sum(map(len, P.v)), g.tris(), S.tris()); P, g, S = pine(5); print(sum(map(len, P.v)), g.tris(), S.tris()); P, g, S = aspen(2); print(g.tris(), S.tris()); fill(3)
    else: main(int(a[0]) if a else 2048)
