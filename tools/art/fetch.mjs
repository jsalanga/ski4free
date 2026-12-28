// Downloads the CC0 source textures into data-raw/cache/art/src. Run: node tools/art/fetch.mjs
import { mkdirSync, existsSync, writeFileSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
export const POLY = ['weathered_brown_planks', 'pine_bark', 'stone_wall_04', 'snow_02', 'roof_slates_02', 'concrete_wall_008', 'rock_boulder_dry', 'rock_face_03', 'rough_wood'];
export const ACG = ['Rubber004', 'Fabric030', 'Metal009', 'Rock020', 'Snow006'];
const D = 'data-raw/cache/art/src', H = { headers: { 'User-Agent': 'asset-fetch/1.0' } };
const get = async u => { const r = await fetch(u, H); if (!r.ok) throw new Error(r.status + ' ' + u); return Buffer.from(await r.arrayBuffer()); };
for (const id of POLY) {
  const d = `${D}/${id}`; mkdirSync(d, { recursive: true }); const f = JSON.parse(await get(`https://api.polyhaven.com/files/${id}`)), info = JSON.parse(await get(`https://api.polyhaven.com/info/${id}`));
  writeFileSync(`${d}/info.json`, JSON.stringify({ name: info.name, authors: Object.keys(info.authors), dimensions: info.dimensions }));
  for (const [k, o] of [['Diffuse', 'color'], ['nor_gl', 'normal'], ['Rough', 'rough'], ['AO', 'ao'], ['Displacement', 'height']]) { const e = f[k]?.['2k']?.jpg ?? f[k]?.['2k']?.png; if (!e) { console.log(id, 'has no', k, Object.keys(f).join()); continue; } const p = `${d}/${o}.${e.url.split('.').pop()}`; if (!existsSync(p)) writeFileSync(p, await get(e.url)); }
  console.log(id, info.dimensions);
}
for (const id of ACG) {
  const d = `${D}/${id}`; if (existsSync(d) && readdirSync(d).length) continue; mkdirSync(d, { recursive: true }); mkdirSync(`${D}/zip`, { recursive: true }); const z = `${D}/zip/${id}.zip`;
  writeFileSync(z, await get(`https://ambientcg.com/get?file=${id}_2K-JPG.zip`)); execFileSync('unzip', ['-q', '-o', '-j', z, '*.jpg', '-d', d]); console.log(id, readdirSync(d).join(' '));
}
