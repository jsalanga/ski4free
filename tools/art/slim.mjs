// Phone copies of the models: the same files without their closest level of detail.
//   node tools/art/slim.mjs
import fs from 'node:fs';
const D = 'public/art/'; let a = 0, b = 0;
for (const f of fs.readdirSync(D).filter(f => f.endsWith('.glb') && !f.endsWith('-s.glb'))) {
  const buf = fs.readFileSync(D + f), n = buf.readUInt32LE(12), j = JSON.parse(buf.subarray(20, 20 + n)), bin = buf.subarray(28 + n), keep = j.nodes.filter(q => q.mesh !== undefined && !/lod0$/.test(q.name)), out = { asset: j.asset, scene: 0, scenes: [{ nodes: keep.map((_, i) => i) }], nodes: [], meshes: [], accessors: [], bufferViews: [], buffers: [] }, parts = []; let at = 0; const seen = new Map();
  const copy = i => { if (seen.has(i)) return seen.get(i); const s = j.accessors[i], v = j.bufferViews[s.bufferView], o = v.byteOffset ?? 0, raw = bin.subarray(o, o + v.byteLength), pad = (4 - raw.length % 4) % 4; out.bufferViews.push({ ...v, buffer: 0, byteOffset: at }); parts.push(raw, Buffer.alloc(pad)); at += raw.length + pad; out.accessors.push({ ...s, bufferView: out.bufferViews.length - 1 }); seen.set(i, out.accessors.length - 1); return out.accessors.length - 1; };
  for (const q of keep) { const p = j.meshes[q.mesh].primitives[0], at = {}; for (const k in p.attributes) at[k] = copy(p.attributes[k]); out.meshes.push({ primitives: [{ attributes: at, indices: copy(p.indices) }] }); out.nodes.push({ name: q.name, mesh: out.meshes.length - 1 }); }
  const body = Buffer.concat(parts); out.buffers.push({ byteLength: body.length }); let t = JSON.stringify(out); t += ' '.repeat((4 - Buffer.byteLength(t) % 4) % 4); const J = Buffer.from(t), h = Buffer.alloc(20), c = Buffer.alloc(8); h.write('glTF'); h.writeUInt32LE(2, 4); h.writeUInt32LE(28 + J.length + body.length, 8); h.writeUInt32LE(J.length, 12); h.write('JSON', 16); c.writeUInt32LE(body.length); c.write('BIN\0', 4);
  const r = Buffer.concat([h, J, c, body]); fs.writeFileSync(D + f.replace('.glb', '-s.glb'), r); a += buf.length; b += r.length;
}
console.log('models', (a / 1e6).toFixed(1), 'MB, phone copies', (b / 1e6).toFixed(1), 'MB');
