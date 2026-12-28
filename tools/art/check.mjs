// Checks every model in public/art against index.json: layout, ranges, triangle counts, winding, sizes. Run: node tools/art/check.mjs
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
const D = 'public/art/', ix = JSON.parse(readFileSync(D + 'index.json')), mats = JSON.parse(readFileSync(D + 'materials.json')).materials.length; let bad = 0; const say = (k, m) => { bad++; console.log('BAD', k, m); };
const T = { 5120: Int8Array, 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }, W = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
for (const f of readdirSync(D).filter(f => f.endsWith('.glb'))) {
  const k = f.slice(0, -4), e = ix[k], b = readFileSync(D + f); if (!e) { say(k, 'not in index.json'); continue; }
  const n = b.readUInt32LE(12), j = JSON.parse(b.subarray(20, 20 + n)), B = b.subarray(28 + n), get = i => { const a = j.accessors[i], v = j.bufferViews[a.bufferView], w = W[a.type], A = T[a.componentType], s = (v.byteStride ?? w * A.BYTES_PER_ELEMENT) / A.BYTES_PER_ELEMENT, q = new A(B.buffer.slice(B.byteOffset + v.byteOffset, B.byteOffset + v.byteOffset + v.byteLength)), o = new Float64Array(a.count * w); for (let i = 0; i < a.count; i++) for (let c = 0; c < w; c++) o[i * w + c] = q[i * s + c]; return o; };
  if (j.nodes.map(q => q.name).join() !== (['rail', 'box', 'log'].includes(k) ? [0, 1, 2].flatMap(l => ['mid', 'end', 'leg'].map(p => `${p}.lod${l}`)).join() : 'lod0,lod1,lod2')) say(k, 'nodes ' + j.nodes.map(q => q.name));
  j.meshes.forEach((m, l) => {
    const p = m.primitives[0], A = p.attributes, P = get(A.POSITION), N = get(A.NORMAL), U = get(A.TEXCOORD_0), M = get(A._MAT), C = get(A.COLOR_0), I = get(p.indices); if (I.length / 3 !== e.tris[l]) say(k, `lod${l} has ${I.length / 3} triangles, index says ${e.tris[l]}`);
    if ([...P, ...N, ...U].some(x => !Number.isFinite(x))) say(k, `lod${l} not finite`); if (M.some(x => x % 1 || x < 0 || x > 17 || (x >= mats && x < 16))) say(k, `lod${l} material index`); if (I.some(i => i >= M.length)) say(k, 'index range'); if (C.length !== M.length * 4) say(k, 'colour');
    let flip = 0, mix = 0; for (let t = 0; t < I.length; t += 3) { const [a, c, d] = [I[t], I[t + 1], I[t + 2]], q = (i, x) => P[i * 3 + x], u = [0, 1, 2].map(x => q(c, x) - q(a, x)), v = [0, 1, 2].map(x => q(d, x) - q(a, x)), r = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], s = [0, 1, 2].reduce((z, x) => z + r[x] * (N[a * 3 + x] + N[c * 3 + x] + N[d * 3 + x]), 0); if (s < 0) flip++; if (M[a] !== M[c] || M[a] !== M[d]) mix++; }
    if (mix) say(k, `lod${l} ${mix} triangles span two materials`); if (flip / (I.length / 3) > 0.02 && !k.startsWith('tree')) say(k, `lod${l} ${flip} of ${I.length / 3} triangles face against their normals`);
  });
}
for (const k in ix) if (!existsSync(D + ix[k].file)) say(k, 'file missing');
const all = readdirSync(D), sum = f => (all.filter(f).reduce((s, x) => s + statSync(D + x).size, 0) / 1048576).toFixed(2);
console.log(`models ${sum(f => f.endsWith('.glb'))} MB, PC textures ${sum(f => /webp$/.test(f) && !/-s\.webp$/.test(f))} MB, phone textures ${sum(f => /-s\.webp$/.test(f))} MB`, bad ? `${bad} problems` : 'all good');
