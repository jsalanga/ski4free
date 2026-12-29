// Realistic course furniture: gates, markers, rails, signs and lodges, drawn as crowds shared by every course and by the endless run.
import * as THREE from 'three/webgpu';
import { ART, artMaterial, Crowd, model, type ArtModel } from './art';

/** Model, most copies on screen, and how far each level of detail reaches. A name with ":" is one part of a model. */
const KIT: Record<string, [number, number, number, number]> = {
  'marker-red': [260, 25, 80, 900], 'marker-blue': [260, 25, 80, 900], 'start-gate': [4, 60, 200, 2500], 'finish-leg': [4, 70, 240, 3000], 'finish-beam': [2, 70, 240, 3000], 'finish-span': [24, 70, 240, 3000], 'jump-flag': [0, 30, 100, 1400], 'gate-red': [80, 30, 100, 1400], 'gate-blue': [80, 30, 100, 1400],
  'rail:mid': [700, 30, 110, 1000], 'rail:end': [80, 30, 110, 1000], 'rail:leg': [300, 30, 110, 1000], 'box:mid': [200, 30, 110, 1000], 'box:end': [60, 30, 110, 1000], 'box:leg': [160, 30, 110, 1000], 'log:mid': [200, 35, 120, 1000], 'log:end': [60, 35, 120, 1000], 'log:leg': [160, 35, 120, 1000],
  'tower-pad': [30, 30, 100, 900], 'b-net': [120, 25, 80, 170], 'trail-sign': [12, 40, 130, 900], 'snow-gun': [24, 35, 120, 1100], bench: [12, 25, 80, 500], groomer: [4, 45, 150, 1400], lamp: [16, 25, 80, 900], 'ski-rack': [10, 25, 80, 600], snowmobile: [6, 30, 100, 700],
};
/** Boulders in place of the chiselled ones. */
const STONES: typeof KIT = { 'rock-a': [2400, 22, 110, 1900], 'rock-b': [2400, 22, 110, 1900], 'rock-c': [2400, 22, 110, 1900], 'rock-d': [2400, 22, 110, 1900], 'rock-e': [500, 45, 180, 2600] };
/** Cloth colours for the flags on jumps. */
export const CLOTH = { green: '#35c46a', blue: '#2d6bff', orange: '#ff8a1f', red: '#ff3b5c', purple: '#a45cff', yellow: '#ffc22e', teal: '#27c7d8' };
/** A copy of a model whose white cloth is dyed. */
function dyed(a: ArtModel, hex: string): ArtModel { const c = new THREE.Color(hex); return { ...a, lods: a.lods.map(g => { const q = g.clone(), t = q.getAttribute('tint'), m = q.getAttribute('uvm'); for (let i = 0; i < t.count; i++) if (Math.round(m.getZ(i)) === 8) t.setXYZ(i, t.getX(i) * c.r, t.getY(i) * c.g, t.getZ(i) * c.b); return q; }) }; }

/** The things of one course, or of one stretch of the endless run. Take it out of the scene and they are gone. */
export class Placed extends THREE.Object3D {
  readonly list: { name: string; m: THREE.Matrix4 }[] = [];
  put(name: string, x: number, y: number, z: number, yaw = 0, sx = 1, sy = sx, sz = sx, pitch = 0) { this.list.push({ name, m: new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, 0, 'YXZ')), new THREE.Vector3(sx, sy, sz)) }); }
}
/** Which rock model suits a boulder of this size, and how much to scale it. */
export const rockFor = (i: number, s: number): [string, number] => s > 2.6 ? ['rock-e', s / 3.4] : [`rock-${'abcd'[((i % 4) + 4) % 4]}`, s];
class Things {
  readonly group = new THREE.Group(); private crowds: Record<string, Crowd> = {}; private sets = new Set<Placed>(); private lodgeOf = new Set<string>(); private t = new THREE.Matrix4(); ready = false; /** The rock models are in. */ stones = false; private made: any = null;
  /** All of a set or none of it, so a missing file never leaves something you can hit but not see. */
  async load() { const get = async (kit: typeof KIT) => { const files = [...new Set(Object.keys(kit).map(k => k.split(':')[0]))], got = await Promise.all(files.map(model)); files.forEach((f, i) => { ART[f] = got[i]; }); return true; }, skip = (e: unknown) => { console.warn('Models skipped', e); return false; }; [this.ready, this.stones] = await Promise.all([get(KIT).catch(skip), get(STONES).catch(skip)]); }
  /** The mountain's own lodge, if there is a model of it. */
  async lodge(id: string) { const n = `lodge-${id}`; if (this.lodgeOf.has(n) || !LODGES.has(id)) return; this.lodgeOf.add(n); ART[n] = await model(n); this.crowd(n, ART[n], 2, [90, 320, 4000]); }
  get rocks() { return this.stones; }
  has(name: string) { return !!this.crowds[name]; }
  private crowd(name: string, a: ArtModel, max: number, far: [number, number, number]) { const c = this.crowds[name] = new Crowd(a, artMaterial(this.made, /^(rail|box|log)/.test(name) ? 'ridden' : /^jump-flag/.test(name) ? 'flag' : 'main'), max, far); this.group.add(c.group); }
  build(shadowNode: any) {
    if ((!this.ready && !this.stones) || Object.keys(this.crowds).length) return; this.made = shadowNode; if (this.stones) for (const k in STONES) this.crowd(k, ART[k], STONES[k][0], STONES[k].slice(1) as [number, number, number]);
    if (this.ready) for (const k in KIT) { const [max, a, b, c] = KIT[k], [f, part] = k.split(':'); if (f === 'jump-flag') { for (const q of Object.values(CLOTH)) this.crowd(f + q, dyed(ART[f], q), 60, [a, b, c]); continue; } this.crowd(k, part ? ART[f].parts![part] : ART[f], max, [a, b, c]); }
  }
  add(p: Placed) { if (p.list.length) this.sets.add(p); }
  update() {
    const C = this.crowds; for (const k in C) C[k].begin();
    for (const s of this.sets) {
      let top: THREE.Object3D = s, on = s.visible; while (top.parent) { top = top.parent; on &&= top.visible; } if (!(top as THREE.Scene).isScene) { if (s.userData.shown) this.sets.delete(s); continue; } s.userData.shown = true; if (!on) continue;
      const w = s.matrixWorld.elements, still = !w[12] && !w[13] && !w[14]; for (const q of s.list) C[q.name]?.add(still ? q.m : this.t.multiplyMatrices(s.matrixWorld, q.m));
    }
    for (const k in C) C[k].end();
  }
  warm() { for (const k in this.crowds) this.crowds[k].warm(); }
}
/** Mountains with a lodge model of their own. */
const LODGES = new Set(['mammoth', 'snow-summit', 'bear-mountain', 'snow-valley', 'park-city', 'canyons']);
export const THINGS = new Things();
