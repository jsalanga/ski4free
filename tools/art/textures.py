"""Builds the shared tiling materials: public/art/mat-a-NN.webp (rgb albedo, a roughness), mat-n-NN.webp (rg normal, b AO, a height), half-size *-s.webp and materials.json.
   "<blender>/5.2/python/bin/python.exe" tools/art/textures.py [layer names]     plain numpy and ffmpeg, no Blender process"""
import numpy as np, subprocess, json, glob, os, sys
S = 'data-raw/cache/art/src'; OUT = 'public/art'; N = 1024; os.makedirs(OUT, exist_ok=True)
def load(p, ch=3):
    g = glob.glob(p); assert g, p
    r = subprocess.run(['ffmpeg', '-v', 'error', '-i', g[0], '-vf', 'scale=2048:2048:flags=area', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], capture_output=True).stdout
    a = np.frombuffer(r, 'u1').reshape(2048, 2048, 3).astype('f4') / 255; return a if ch == 3 else a[..., 0]
half = lambda a: (a[::2, ::2] + a[1::2, ::2] + a[::2, 1::2] + a[1::2, 1::2]) / 4
lin = lambda a: np.where(a <= .04045, a / 12.92, ((a + .055) / 1.055) ** 2.4); srgb = lambda a: np.where(a <= .0031308, a * 12.92, 1.055 * np.maximum(a, 1e-6) ** (1 / 2.4) - .055)
def enc(p, a, q):
    a = np.clip(np.round(a * 255), 0, 255).astype('u1'); h, w = a.shape[:2]
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', f'{w}x{h}', '-i', '-', '-c:v', 'libwebp', '-pix_fmt', 'bgra', '-quality', str(q), '-compression_level', '5', p], input=a.tobytes(), check=True); return os.path.getsize(p)
def coarse(a, k):   # WebP keeps alpha lossless, so fine noise there would cost more than the colour: 2x2 blocks, k levels
    b = np.round(half(a) * k) / k; return np.repeat(np.repeat(b, 2, 0), 2, 1)
F = np.hypot(*np.meshgrid(np.fft.fftfreq(N) * N, np.fft.fftfreq(N) * N))
def low(a, k):   # periodic blur that keeps about k waves across the tile
    g = np.exp(-(F / k) ** 2); f = lambda x: np.real(np.fft.ifft2(np.fft.fft2(x) * g)); return f(a) if a.ndim == 2 else np.stack([f(a[..., i]) for i in range(a.shape[2])], -1)
def noise(seed, k0, k1, ax=1, ay=1, p=1.):   # tileable band noise, 0 mean, unit deviation. ax, ay stretch it
    X, Y = np.meshgrid(np.fft.fftfreq(N) * N * ax, np.fft.fftfreq(N) * N * ay); f = np.hypot(X, Y); w = np.where((f >= k0) & (f <= k1), 1 / np.maximum(f, 1) ** p, 0); r = np.random.default_rng(seed); a = np.real(np.fft.ifft2(w * np.exp(2j * np.pi * r.random((N, N))))); return a / a.std()
def n_from_h(h, s):   # OpenGL style: +y is up in the picture
    gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * s; gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * s; v = np.stack([-gx, gy, np.ones_like(h)], -1); return v / np.linalg.norm(v, axis=-1, keepdims=True)
norm01 = lambda h: np.clip((h - np.percentile(h, .5)) / (np.percentile(h, 99.5) - np.percentile(h, .5) + 1e-9), 0, 1)
lum = lambda a: a @ np.array([.2126, .7152, .0722], 'f4')
def flat(c, k=2.5, amt=.85): m = c.mean((0, 1)); L = low(c, k); return c * (m / np.maximum(L, 1e-3)) ** amt   # takes out slow light and dark patches that would show the tiling
def sat(c, s): L = lum(c)[..., None]; return L + (c - L) * s
def tune(c, mean): return c * (np.array(mean) / c.mean((0, 1)))
def con(c, k): m = c.mean((0, 1)); return np.maximum(m * (np.maximum(c, 1e-4) / m) ** k, 0)
def src(d, col, nor, rough, ao, hgt, rot=False):
    f = [load(f'{S}/{d}/{x}', c) if x else None for x, c in ((col, 3), (nor, 3), (rough, 1), (ao, 1), (hgt, 1))]
    c = half(lin(f[0])); n = half(f[1] * 2 - 1); r = half(f[2]); a = half(f[3]) if ao else np.ones((N, N), 'f4'); h = norm01(half(f[4]))
    if rot:   # quarter turn: boards then run up the picture
        c, r, a, h = [np.rot90(x) for x in (c, r, a, h)]; n = np.rot90(n); n = np.stack([-n[..., 1], n[..., 0], n[..., 2]], -1)
    return c, n / np.linalg.norm(n, axis=-1, keepdims=True), r, a, h
def poly(d, rot=False): return src(d, 'color.*', 'normal.*', 'rough.*', 'ao.*', 'height.*', rot)
def acg(d, ao=True): return src(d, '*_Color.jpg', '*_NormalGL.jpg', '*_Roughness.jpg', '*_AmbientOcclusion.jpg' if ao else None, '*_Displacement.jpg')
def strength(n, k): v = n * np.array([k, k, 1]); return v / np.linalg.norm(v, axis=-1, keepdims=True)
one = np.ones((N, N, 3))
def paint():
    h = noise(1, 60, 240) * .5 + noise(2, 4, 30) * .8; d = np.clip(noise(3, 2, 60, 1, .18) * .5 + noise(4, 3, 200) * .35 - .9, 0, 1); chip = np.clip((noise(5, 12, 260) - 3.05) * 3, 0, 1)
    c = one * (.93 - .16 * d)[..., None] * np.array([1, .985, .96]) ** d[..., None]; c = c * (1 - chip[..., None]) + chip[..., None] * np.array([.3, .27, .25]); hh = h * .02 - chip * .8; return c, n_from_h(hh, 1.2), .40 + .05 * noise(6, 2, 40) + .22 * d + .2 * chip, 1 - .3 * chip, norm01(hh)
def galv():   # spangle: crystals of zinc, each with its own shade
    r = np.random.default_rng(8); P = r.random((900, 2)) * N; Y, X = np.mgrid[0:N, 0:N]; best = np.full((N, N), 1e9); idx = np.zeros((N, N), int); X = X + noise(9, 10, 80) * 3; Y = Y + noise(10, 10, 80) * 3
    for i, (x, y) in enumerate(P): dx = np.abs(X - x) % N; dy = np.abs(Y - y) % N; d = np.minimum(dx, N - dx) ** 2 + np.minimum(dy, N - dy) ** 2; m = d < best; best[m] = d[m]; idx[m] = i
    v = low(r.random(900)[idx], 170) - .5; dirt = np.clip(noise(11, 2, 50, 1, .2) * .4 - .15, 0, 1); c = one * np.array([.43, .445, .46]) * (1 + v * .1 + noise(12, 20, 120) * .015 - dirt * .28)[..., None]; h = v * .5 + noise(13, 40, 200) * .06; return c, n_from_h(h, .35), .44 + v * .2 + dirt * .25, np.ones((N, N)), norm01(h)
def rubber(): c, n, r, a, h = acg('Rubber004', False); L = lum(c); return one * (.9 * (1 + .2 * (L / L.mean() - 1)))[..., None], strength(n, .8), np.clip(r * 1.02, .5, .95), a, h
def flatm(): return one * .95, one * [0, 0, 1], .5 + noise(21, 3, 60) * .05, np.ones((N, N)), .5 * np.ones((N, N))
def planks(): c, n, r, a, h = poly('weathered_brown_planks', True); return con(sat(tune(flat(c), [.165, .108, .07]), .8), .9), strength(n, 1.3), r, a, h
def bark(): c, n, r, a, h = poly('pine_bark'); return con(sat(tune(flat(c), [.135, .098, .074]), .55), .95), n, np.clip(r, .6, 1), a, h
def masonry(): c, n, r, a, h = poly('stone_wall_04'); m = np.clip(h * 1.6 - .3, 0, 1)[..., None]; v = (noise(31, 3, 9) * .13 + 1)[..., None]; c = sat(flat(c), .5); return tune(c * (1 + m * (v - 1)), [.27, .255, .235]), strength(n, 1.15), r, a, h
def snow():
    c, n, r, a, h = acg('Snow006'); g = noise(40, 90, 500, p=.4) * .012; n = n * np.array([1, 1, 1]) + np.array([1, 1, 0]) * (n_from_h(g, 3) * [1, 1, 0]); c = one * np.array([.86, .885, .92]) * (1 + .05 * (lum(flat(c)) / lum(c).mean() - 1) + noise(41, 40, 200, p=.5) * .008)[..., None]; return c, n / np.linalg.norm(n, axis=-1, keepdims=True), .78 + noise(42, 40, 400, p=.5) * .05, .5 + .5 * a, h
def fabric(): c, n, r, a, h = acg('Fabric030'); L = lum(flat(c)); return one * (.86 * (1 + .55 * (L / L.mean() - 1)))[..., None], strength(n, .7), np.clip(r, .7, .95), a, h
def shingle(): c, n, r, a, h = poly('roof_slates_02'); return con(sat(tune(flat(c), [.15, .125, .105]), .8), 1.05), strength(n, 1.2), r, a, h
def concrete(): c, n, r, a, h = poly('concrete_wall_008'); return sat(tune(flat(c), [.43, .42, .40]), .5), n, r, a, h
def rock(): c, n, r, a, h = poly('rock_face_03'); c2 = poly('rock_boulder_dry')[0]; L = lum(flat(c, 4)); L2 = lum(flat(c2, 4)); g = one * np.array([.235, .22, .205]) * ((L / L.mean()) ** .9 * (L2 / L2.mean()) ** .5)[..., None]; w = np.clip(noise(50, 2, 14) * .35 + .3, 0, 1)[..., None]; return tune(g * (1 - w) + w * g * np.array([1.18, .98, .8]), [.235, .216, .196]), strength(n, 1.5), np.clip(r, .6, .95), a, h
def ends():   # saw-cut log end, rings about the middle of the tile
    Y, X = np.mgrid[0:N, 0:N] / N - .5; R = np.hypot(X, Y) * (1 + .03 * np.sin(np.arctan2(Y, X) * 3 + 1)) + noise(60, 1, 5) * .008; a = np.arctan2(Y, X); ring = .5 + .5 * np.sin(R * 2 * np.pi * 34 + 2 * np.sin(R * 40)); crack = np.clip(1 - np.abs(np.sin(a * 1 + .6 + low(noise(61, 2, 12), 12) * .12)) * R * 60, 0, 1) * np.clip(R * 6, 0, 1); saw = noise(62, 30, 300, 4, .3)
    c = np.array([.40, .265, .15]) * (.84 + .17 * ring + .05 * saw)[..., None] * (1 - .75 * crack[..., None]) * (1 - .35 * np.clip(R * 2 - .75, 0, 1)[..., None]); h = ring * .3 + saw * .05 - crack; return c, n_from_h(h, .9), .82 + 0 * R, 1 - .6 * crack, norm01(h)
def brushed(): c, n, r, a, h = acg('Metal009', False); L = lum(flat(c)); return one * np.array([.62, .625, .635]) * (L / L.mean())[..., None], strength(n, .8), np.clip(.2 + (r - r.mean()) * .8 + .05 * noise(70, 2, 20), .1, .5), a, h
def beam(): c, n, r, a, h = poly('rough_wood'); return con(sat(tune(flat(c), [.17, .115, .076]), .75), .85), n, r, a, h
#        name          fn        tile m  quality a, n
LAYERS = [('paint', paint, 1.5, 45, 40), ('galvanised', galv, .8, 45, 35), ('rubber', rubber, .5, 20, 15), ('flat', flatm, 1, 40, 40), ('planks', planks, 1.8, 62, 48), ('bark', bark, 1.2, 60, 42), ('masonry', masonry, 2.4, 60, 45), ('snow', snow, 2, 35, 40), ('fabric', fabric, .4, 25, 25), ('shingle', shingle, 3, 60, 42), ('concrete', concrete, 2.7, 50, 40), ('rock', rock, 2.7, 60, 45), ('wood-end', ends, .7, 50, 40), ('brushed', brushed, .6, 35, 30), ('beam', beam, 1., 60, 45)]
L = {n: i for i, (n, *_) in enumerate(LAYERS)}
# index, name, roughness, metalness, layer. Roughness is a multiplier on the texture's, centred on 1 where the texture is right as it is
MATS = [('painted steel', .42, 0, 'paint', ''), ('galvanised steel', .45, .9, 'galvanised', ''), ('black rubber/plastic', .75, 0, 'rubber', 'tint is the full colour, about 0.03 for black'), ('glass', .04, 0, 'flat', 'tint is the glass colour. Reflective, or clear in a transparent pass'), ('timber planks', .8, 0, 'planks', 'boards run along v, about 14 cm wide'), ('bark/log', .9, 0, 'bark', 'grain along v'), ('stone masonry', .85, 0, 'masonry', ''), ('snow', .8, 0, 'snow', 'swap in the game snow material'), ('fabric/banner', .85, 0, 'fabric', 'two-sided'), ('lit window', .25, 0, 'flat', 'tint is the glow colour, dimmed in places to suggest a room'), ('roof shingle', .85, 0, 'shingle', 'rows run along u, eaves towards +v (v runs down)'), ('concrete', .8, 0, 'concrete', ''), ('rock', .85, 0, 'rock', ''), ('cut wood end', .82, 0, 'wood-end', 'rings are centred on uv = tile/2'), ('polished steel', .22, 1, 'brushed', ''), ('timber beam', .85, 0, 'beam', 'EXTRA to the agreed table: rough beam, grain along v')]
if __name__ == '__main__':
    want = sys.argv[1:]; tot = [0, 0]; means = []; old = json.load(open(f'{OUT}/materials.json'))['layers'] if os.path.exists(f'{OUT}/materials.json') else [{}] * len(LAYERS)
    for i, (nm, fn, tile, qa, qn) in enumerate(LAYERS):
        if want and nm not in want: means.append(old[i]); continue
        c, n, r, a, h = fn(); c = c * {'planks': 1.6, 'bark': 1.6, 'masonry': 1.5, 'beam': 1.6}.get(nm, 1); r = np.clip(r, .04, 1); A = np.concatenate([srgb(np.clip(c, 0, 1)), np.maximum(coarse(r, 20), .1)[..., None]], -1); B = np.stack([n[..., 0] * .5 + .5, n[..., 1] * .5 + .5, np.clip(a, 0, 1), .1 + .9 * coarse(h, 24)], -1)
        xa, xn = enc(f'{OUT}/mat-a-{i:02d}.webp', A, qa), enc(f'{OUT}/mat-n-{i:02d}.webp', B, qn); x = xa + xn
        lA = half(np.concatenate([np.clip(c, 0, 1), A[..., 3:]], -1)); nn = half(n); nn /= np.linalg.norm(nn, axis=-1, keepdims=True); hb = half(B); y = enc(f'{OUT}/mat-a-{i:02d}-s.webp', np.concatenate([srgb(lA[..., :3]), coarse(lA[..., 3], 12)[..., None]], -1), qa + 6) + enc(f'{OUT}/mat-n-{i:02d}-s.webp', np.concatenate([nn[..., :2] * .5 + .5, hb[..., 2:3], coarse(hb[..., 3], 12)[..., None]], -1), qn + 6)
        tot[0] += x; tot[1] += y; means.append({'layer': i, 'name': nm, 'tile': tile, 'meanAlbedo': [round(float(q), 3) for q in np.clip(c, 0, 1).mean((0, 1))], 'meanRoughness': round(float(r.mean()), 3)}); print(f'{i:2d} {nm:12s} {xa // 1024}+{xn // 1024} KB, phone {y // 1024} KB', means[-1]['meanAlbedo'], flush=True)
    json.dump({'about': 'Planks, bark, masonry and beam are stored 1.5 to 1.6 times brighter than life and the models tints allow for it. albedo = sRGB(mat-a rgb) * COLOR_0 rgb (linear). roughness = mat-a alpha (absolute). mat-n: rg normal (OpenGL, +g up the picture), b AO, a height = (a - 0.1) / 0.9. uv are metres: texture coordinate = uv / tile, v running down as in glTF (flipY false). Phone files end in -s. Alpha is never a cover value: load with premultiplyAlpha none.', 'files': {'pc': ['mat-a-{layer:02}.webp', 'mat-n-{layer:02}.webp', 1024], 'phone': ['mat-a-{layer:02}-s.webp', 'mat-n-{layer:02}-s.webp', 512]}, 'materials': [{'index': i, 'name': n, 'roughness': r, 'metalness': m, 'layer': L[l], 'tile': LAYERS[L[l]][2], **({'notes': t} if t else {}), **({'emissive': 1} if i == 9 else {})} for i, (n, r, m, l, t) in enumerate(MATS)], 'layers': means}, open(f'{OUT}/materials.json', 'w'), indent=1)
    print('total KB', tot[0] // 1024, 'phone', tot[1] // 1024)
