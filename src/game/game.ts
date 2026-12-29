import * as THREE from 'three/webgpu';
import { createAudio } from '../audio';
import type { GameAudio, GameUI, HudState, Medal, Settings, UIHost, LastPick, Mode } from '../core/contracts';
import { loadMountain, type MountainAssets } from '../core/heightfield';
import type { Discipline, QualityTier, RideEvent } from '../core/types';
import { NO_INPUT } from '../core/types';
import { realLook, type Look } from '../core/riders';
import { Engine } from '../render/engine';
import { applyPreset, cel, env, haze, PRESETS } from '../render/env';
import { N } from '../render/tsl';
import { buildFlakes, Powder, RideEffects } from '../render/effects';
import { Photo } from '../ui/photo';
import { Crowd, GRINDING, loadArt } from '../render/art';
import { buildCourseProps, Lifts, propMaterial } from '../render/props';
import { loadHero, type HeroAsset } from '../render/hero';
import { RiderModel } from '../render/riderModel';
import { Grooves } from '../render/grooves';
import { buildSpindrift } from '../render/spindrift';
import { THINGS } from '../render/things';
import { growOn, loadWoods } from '../render/woods';
import { LOOK, SHADE, loadPics, markRider } from '../render/real';
import { buildRocks } from '../render/rocks';
import { rockField } from './rocks';
import { buildSky, PaintedClouds, type Skyline } from '../render/sky';
import { Terrain } from '../render/terrain';
import { builtOn, snowDrifts } from '../render/drifts';
import { Forest } from '../render/trees';
import { createUI } from '../ui';
import { Bot } from './bot';
import { ChaseCamera } from './camera';
import { Classic } from './classic';
import { LaneBot } from '../endless/rider';
import { codeToSeed, randomSeed, seedToCode } from '../endless/rng';
import { buildCourse, courseDef, mountainInfo, MOUNTAINS, type CourseBuild } from './courses';
import { Input } from './input';
import { angleDiff, Rider } from './rider';
import { medalFor, SCORE, ScoreKeeper } from './score';
import { moundGeometry, Stage } from './stage';
import { TUNING } from './tuning';

const SAVE = 'ski4free-v1', OLD_SAVE = 'fall-line-v1';
type Save = { best: Record<string, { score: number; medal: Medal }>; settings: Settings; last: LastPick; classic: number; /** Cinematic was picked for this PC and turned out too heavy. */ tooSlow?: boolean };
let touched = false; const isTouch = () => touched || matchMedia('(pointer: coarse)').matches;
/** Asks the browser which graphics card it has. Cinematic needs a strong one: a separate card, or a big Apple chip. */
export async function strongCard(): Promise<boolean> {
  if ((navigator.hardwareConcurrency ?? 4) < 8) return false; try { const g = (navigator as any).gpu, a = g && await g.requestAdapter(/Win/.test(navigator.platform) ? {} : { powerPreference: 'high-performance' }) /* Windows picks the card itself, and warns when asked */, i = a?.info ?? {}, v = `${i.vendor} ${i.architecture}`.toLowerCase(); if (!a || a.isFallbackAdapter) return false;
    return /nvidia (turing|ampere|lovelace|blackwell)/.test(v) || /amd rdna-[2-9]/.test(v) && (a.limits?.maxBufferSize ?? 0) >= 2 ** 31 || /intel xe2?-hpg/.test(v); } catch { return false; }
}
export function detectTier(): QualityTier { return isTouch() && Math.min(screen.width, screen.height) < 900 ? 'mobile' : (navigator.hardwareConcurrency ?? 8) < 8 ? 'medium' : 'ultra'; }

export class Game {
  engine!: Engine; assets!: MountainAssets; terrain!: Terrain; forest!: Forest; aspens: Forest | null = null; lifts!: Lifts; ui!: GameUI; audio: GameAudio; input = new Input(); chase: ChaseCamera; course: CourseBuild | null = null; rider: Rider | null = null; score: ScoreKeeper | null = null; bot: Bot | null = null;
  private models = new Map<string, RiderModel>(); private heroes = new Map<string, HeroAsset>(); private look: Look; private stage!: Stage; private staged = false; private asked = 0; model: RiderModel | null = null; private fx: RideEffects | null = null; private fxs = new Map<Discipline, RideEffects>(); private powder!: Powder; private flakes!: ReturnType<typeof buildFlakes>; private props: THREE.Group | null = null; private propMat!: THREE.Material; private sky!: THREE.Mesh; private clouds!: PaintedClouds;
  state: 'boot' | 'menu' | 'count' | 'ride' | 'paused' | 'done' | 'bottom' = 'boot'; private acc = 0; private last = 0; private countT = 0; private doneT = 0; private lastCount = 9; private prev = { x: 0, y: 0, z: 0, yaw: 0 }; private pos = new THREE.Vector3(); private save: Save; private menuT = 0; private preview: string | null = null; private menuPos = new THREE.Vector3(0, 1500, 0); private menuLook = new THREE.Vector3(); private menuInit = false; private saved = false; private bakedPreset = ''; private hud: HudState; frames = 0; stats = { trees: [0, 0, 0], patches: 0, cpu: 0 }; private vis = 1;
  onFatal: (message: string) => void = () => {}; timeScale = 1; manual = false; /** Debug view for screenshots: orbit angle (rad), distance, height. */ orbit: [number, number, number] | null = null; private vel = new THREE.Vector3();
  constructor(readonly canvas: HTMLCanvasElement, readonly uiRoot: HTMLElement) {
    let s: Partial<Save> = {}; try { const v = JSON.parse(localStorage.getItem(SAVE) ?? localStorage.getItem(OLD_SAVE) ?? '{}'); if (v && typeof v === 'object') s = v; } catch { /* first run or damaged save */ }
    if (s.settings && !['auto', 'cinematic', 'ultra', 'medium', 'mobile'].includes(s.settings.quality)) s.settings.quality = 'auto'; for (const [k, b] of Object.entries(s.best ?? {})) if (typeof b?.score !== 'number') delete s.best![k]; else { const m = courseDef(k.split(':')[0])?.medals; if (m) b.medal = medalFor(b.score, { bronze: m[0], silver: m[1], gold: m[2] }); } /* medal scores can change between versions */
    this.save = { tooSlow: s.tooSlow === true, classic: typeof s.classic === 'number' && s.classic > 0 ? s.classic : 0, last: s.last && typeof s.last === 'object' ? s.last : {}, best: s.best ?? {}, settings: { quality: 'auto', music: 0.6, sfx: 0.8, muted: false, reduceMotion: matchMedia('(prefers-reduced-motion: reduce)').matches, units: 'mph', ...s.settings } };
    this.look = realLook({ rider: this.save.last.rider, colour: this.save.last.colour, disc: this.save.last.discipline }); this.chase = new ChaseCamera(innerWidth / innerHeight); this.audio = createAudio(); this.hud = { speedKmh: 0, score: 0, pending: 0, multiplier: 1, comboTime: 0, progress: 0, time: 0, charge: 0, airborne: false, airTime: 0, offCourse: false, elevationM: 0, mode: 'score', place: '', dist: 0, yeti: null };
  }
  private persist() { try { localStorage.setItem(SAVE, JSON.stringify(this.save)); } catch { /* private mode */ } }
  async boot() {
    const q = new URLSearchParams(location.search), tier = (q.get('quality') as QualityTier) || (this.save.settings.quality !== 'auto' ? this.save.settings.quality : detectTier() === 'ultra' && !this.save.tooSlow && await strongCard() ? 'cinematic' : detectTier()), picked = !q.get('quality') && this.save.settings.quality === 'auto';
    const host = { settings: this.save.settings, touch: this.input.touch } as UIHost;
    host.bestScore = (c, d) => this.save.best[`${c}:${d}`] ?? null; host.heightAt = (x, z) => this.assets.field.base(x, z); host.saveSettings = s => { const re = s.quality !== this.save.settings.quality; Object.assign(this.save.settings, s); this.persist(); this.applySettings(); if (re) { if (s.quality === 'auto') { this.save.tooSlow = false; this.persist(); } location.reload(); } };
    host.previewCourse = id => { this.preview = id; if (id) this.usePreset(id); }; host.modes = ['free', 'score', 'classic']; host.last = this.save.last; host.startClassic = (d, c) => { Object.assign(this.save.last, { mode: 'classic', discipline: d }); this.persist(); void this.startClassic(d, c, q.has('bot')); }; host.checkCode = c => { const s = codeToSeed(c); return s === null ? null : seedToCode(s); }; Object.defineProperty(host, 'bestDistance', { get: () => this.save.classic }); host.invite = q.has('code') ? host.checkCode(q.get('code')!) : null; if (q.has('code')) { q.delete('code'); history.replaceState(null, '', location.pathname + (q.size ? '?' + q : '')); } host.startRun = (c, d, m) => { Object.assign(this.save.last, { mode: m, mountain: this.assets.json.id, course: c, discipline: d }); this.persist(); this.start(c, d, q.has('bot'), m); }; Object.defineProperty(host, 'look', { get: () => ({ ...this.look }) }); host.dress = l => this.dress(l); host.stage = on => this.setStage(on); host.pause = () => this.pause(); host.resume = () => this.resume(); host.photo = () => this.openPhoto(); host.restart = () => this.restart(); host.quitToMenu = () => this.toMenu(); host.sound = n => this.audio.ui(n);
    host.mountains = MOUNTAINS.map(m => ({ id: m.id, name: m.name, region: m.region, summitFt: m.summitFt, verticalFt: m.verticalFt, courses: m.order.length })); host.openMountain = id => this.openMountain(id); Object.defineProperty(host, 'mountain', { get: () => this.info ?? { id: 'mammoth', name: 'Mammoth Mountain', region: 'California', summitFt: 11053, verticalFt: 3100, attribution: [], courses: [] } });
    this.ui = createUI(this.uiRoot, host); this.ui.show('loading'); this.ui.setLoading(0, 'Loading the mountain');
    this.engine = new Engine(this.canvas, tier, q.has('webgl') || tier === 'mobile'); if (picked) this.engine.onSlow = () => { this.save.tooSlow = true; this.persist(); }; /* next time, the lighter setting */ this.engine.onLost = () => { if (picked && LOOK.real) this.save.tooSlow = true; this.persist(); this.pause(); this.manual = true; this.onFatal('The graphics driver stopped responding. Your best scores are saved.'); }; const want = q.get('mountain') ?? 'mammoth', [a] = await Promise.all([loadMountain(want, f => this.ui.setLoading(f * 0.6, 'Loading the mountain')), this.engine.init(this.chase.cam)]);
    const e = this.engine, S = e.scene; this.sky = buildSky(); S.add(this.sky); this.clouds = new PaintedClouds(tier === 'medium' || tier === 'mobile'); S.add(this.clouds.mesh); this.flakes = buildFlakes(e.cfg.flakes); S.add(this.flakes.mesh); applyPreset(PRESETS.morning); if (LOOK.models) await Promise.all([loadArt(LOOK.small).then(() => THINGS.load()), loadWoods(LOOK.small)].map(q => q.catch(x => console.warn('Models skipped', x)))); await this.raise(a);
    this.ui.setLoading(0.85, 'Waxing the boards'); await tick();
    await this.fetchRider(this.look.rider).catch(e => { console.warn(e); this.look = realLook({ disc: this.look.disc }); return this.fetchRider(this.look.rider); }); /* offline, with a rider this browser never kept: use one it did */ this.ownModel('ski'); await tick(); this.ownModel('board'); await tick(); const mound = new THREE.Mesh(moundGeometry(), snowMaterial(e.shadowNode)); mound.receiveShadow = true; S.add(mound); this.stage = new Stage(mound);
    this.ui.setLoading(0.93, 'Watching the sunrise'); await tick(); this.applySettings(); addEventListener('resize', () => this.resize()); addEventListener('pointerdown', e => { if (e.pointerType === 'touch' && !touched) { touched = true; this.ui.setTouchVisible(true); } }, true); addEventListener('keydown', () => { if (touched && !matchMedia('(pointer: coarse)').matches) { touched = false; this.ui.setTouchVisible(false); } }); document.addEventListener('visibilitychange', () => { if (document.hidden && (this.state === 'ride' || this.state === 'count')) this.pause(); });
    this.input.onAny = () => this.audio.unlock(); this.input.onNav = d => { if (d === 'pause') { if (this.state === 'ride' || this.state === 'count') this.pause(); else if (this.photo) this.closePhoto(); else if (this.state === 'paused') this.resume(); } else this.ui.nav(d); }; this.input.onRestart = () => this.restart();
    this.resize(); await loadPics(); await this.prewarm(); this.toMenu(); this.frame(0.016); this.ui.setLoading(1, 'Ready'); await tick(); this.ui.show('title'); this.last = performance.now(); e.renderer.setAnimationLoop(() => { if (!this.manual) this.loop(); });
    const auto = q.get('course'); if (auto) this.start(auto, (q.get('ride') as Discipline) || 'ski', q.has('bot'));
  }
  private async fetchRider(id: string) { if (!this.heroes.has(id)) this.heroes.set(id, await loadHero(id, this.engine.tier === 'mobile')); }
  /** The chosen rider on skis or a board, built the first time it is needed. */
  private ownModel(d: Discipline): RiderModel {
    const { rider, colour } = this.look, k = `${rider}:${d}`; let m = this.models.get(k); if (!m) { m = new RiderModel(rider, d, this.engine.shadowNode, this.heroes.get(rider)!, colour); markRider(m.root); markRider(m.scarfMesh); this.engine.scene.add(m.root, m.scarfMesh); this.models.set(k, m); } m.dress(colour); return m;
  }
  private async dress(l: Look): Promise<boolean> {
    const want = realLook(l), n = ++this.asked; try { await this.fetchRider(want.rider); } catch (e) { console.warn(e); return false; } if (n !== this.asked || (this.state !== 'menu' && this.state !== 'boot')) return true; // changed again meanwhile
    this.look = want; Object.assign(this.save.last, { rider: want.rider, colour: want.colour, discipline: want.disc }); this.persist(); if (this.staged) this.stage.wear(this.ownModel(want.disc)); return true;
  }
  private setStage(on: boolean) {
    if (on === this.staged) return; this.staged = on; this.menuInit = false; if (!on) { this.stage.close(); return; } const c = this.assets.json.courses; this.stage.open((c.find(q => q.id === this.preview) ?? c[0]).line, this.assets.field); this.stage.wear(this.ownModel(this.look.disc));
  }
  private info: ReturnType<typeof mountainInfo> | null = null; private standing: THREE.Object3D[] = [];
  /** Builds everything that belongs to one mountain. */
  private async raise(a: MountainAssets) {
    const e = this.engine, S = e.scene, add = (...o: THREE.Object3D[]) => { S.add(...o); this.standing.push(...o); }; this.assets = a; this.info = mountainInfo(a); this.course = null; this.rider = null; this.bakedPreset = ''; this.menuInit = false; this.ui.setLoading(0.65, 'Shaping the snow'); await tick();
    a.field.lift = null; const extra = LOOK.real ? snowDrifts(a, builtOn(a)) : null; a.field.lift = extra?.lift ?? null; this.terrain = new Terrain(a, e.shadowNode, extra?.rock); this.terrain.lodScale = e.cfg.lod; add(this.terrain.group); this.ui.setLoading(0.75, 'Planting the forest'); await tick();
    growOn(a.json.id); this.forest = new Forest(a, this.terrain.sunBaked, e.shadowNode); this.forest.ranges = [...e.cfg.trees]; add(this.forest.group); this.aspens = a.trees.kind.includes(2) ? new Forest(a, this.terrain.sunBaked, e.shadowNode, undefined, true) : null; if (this.aspens) { this.aspens.ranges = [...e.cfg.trees]; add(this.aspens.group); } this.propMat = propMaterial(this.terrain.sunBaked, e.shadowNode); this.lifts = new Lifts(a, this.propMat, this.terrain.sunBaked, e.shadowNode); if (LOOK.models) { THINGS.build(e.shadowNode); await THINGS.lodge(a.json.id).catch(() => {}); if (!THINGS.group.parent) S.add(THINGS.group); const drift = LOOK.real ? buildSpindrift(a) : null; if (drift) add(drift); } add(this.lifts.group); add(buildRocks(a, rockField(a), this.terrain.sunBaked, e.shadowNode, e.tier === 'mobile' ? 0.25 : e.tier === 'medium' ? 0.6 : 1, extra?.rock));
    this.powder = new Powder(e.cfg.particles, a.field); add(this.powder.mesh); for (const d of ['ski', 'board'] as const) { const f = new RideEffects(this.powder, a.field, d === 'board', this.terrain.sunBaked, e.cfg.trackLen); for (const t of f.tracks) { t.mesh.visible = false; add(t.mesh); } this.fxs.set(d, f); }
    this.usePreset(this.mountain.preset); await tick();
  }
  /** Takes the current mountain down and frees its memory. */
  private raze() {
    if (this.props) this.standing.push(this.props); this.props = null;
    for (const o of this.standing) { this.engine.scene.remove(o); o.traverse(n => { n.userData.own?.dispose(); const m = n as THREE.Mesh; if (!m.isMesh) return; m.geometry.dispose(); for (const x of Array.isArray(m.material) ? m.material : [m.material]) x.dispose(); (n as any).dispatchEvent({ type: 'dispose' }); }); } this.standing = []; this.terrain.dispose();
  }
  private async openMountain(id: string): Promise<boolean> {
    if (this.assets.json.id === id) return true; this.ui.show('loading'); this.ui.setLoading(0, 'Loading the mountain'); let a: MountainAssets;
    try { a = await loadMountain(id, f => this.ui.setLoading(f * 0.6, 'Loading the mountain')); } catch (e) { console.warn(e); return false; }
    let was = this.manual; this.manual = true; try { this.hideRider(); this.raze(); await this.raise(a); this.ui.setLoading(0.93, 'Watching the sunrise'); await this.prewarm(); this.toMenu(); } catch (e) { console.warn(e); was = true; /* nothing left to draw */ this.onFatal('That mountain could not be set up on this device. Your best scores are saved.'); return false; } finally { this.manual = was; this.last = performance.now(); } return true;
  }
  /** Draws one frame with everything visible so shaders compile behind the loading screen, not mid-run. */
  private async prewarm() {
    const cam = this.chase.cam, l = this.assets.json.courses[0].line, p = l[4], q = l[12]; this.menuLook.set(q[0], q[1], q[2]); cam.position.set(p[0], p[1] + 2.5, p[2]); cam.lookAt(q[0], q[1] + 1, q[2]); cam.updateMatrixWorld();
    for (const d of ['ski', 'board'] as const) { const m = this.ownModel(d); m.show(true); m.root.position.set(q[0], q[1], q[2]); for (const t of this.fxs.get(d)!.tracks) t.mesh.visible = true; }
    this.course = buildCourse(this.assets, this.assets.json.courses[0].id); this.props = buildCourseProps(this.assets, this.course, this.terrain, this.propMat, this.engine.shadowNode); this.engine.scene.add(this.props); this.terrain.setCourse(this.course.line.line);
    env.rider.value.set(q[0], q[1], q[2]); this.engine.focus(env.rider.value as THREE.Vector3); this.terrain.update(cam); this.forest.update(cam); this.aspens?.update(cam); this.forest.warm(); this.aspens?.warm(); this.lifts.warm(); THINGS.warm(); try { await (this.engine.renderer as any).compileAsync(this.engine.scene, cam); } catch (e) { console.warn('Shader warm-up skipped', e); }
    for (let i = 0; i < 4; i++) { this.engine.render(cam, 0); await new Promise(r => setTimeout(r, 30)); } this.hideRider();
  }
  private applySettings() { const s = this.save.settings; this.audio.setVolumes(s.music, s.sfx, s.muted); this.chase.motion = s.reduceMotion ? 0.15 : 1; }
  private resize() { this.chase.cam.aspect = innerWidth / innerHeight; this.chase.cam.updateProjectionMatrix(); this.engine.resize(); this.ui.setTouchVisible(isTouch()); }
  private usePreset(id: string, riding = false) { const at = courseDef(id)?.sun, w = PRESETS[courseDef(id)?.preset ?? (id in PRESETS ? id : 'morning')], b = at ? { ...w, sunAz: at[0], sunEl: at[1] } : w, key = `${b.name} ${b.sunAz} ${b.sunEl}`; this.placeClouds(courseDef(id) ? id : this.mountain.view.course, b.skyline ?? 'towers', riding); if (this.bakedPreset === key) return; this.bakedPreset = key; applyPreset(b); this.terrain.bakeSun(env.sunDir.value as THREE.Vector3); }
  /** The clouds are arranged around the way a run points. Every other run gets the mirror image, so neighbours differ even in the same weather. The menus look back up the hill. */
  private placeClouds(id: string, sky: Skyline, riding: boolean) { const l = this.assets.json.courses.find(c => c.id === id)?.line; if (!l) return; const a = l[0], b = l[l.length - 1]; this.clouds.arrange(sky, Math.atan2(b[0] - a[0], a[2] - b[2]) + (riding ? 0 : Math.PI), this.mountain.order.indexOf(id) % 4 > 1); }
  /** Slides the picture sideways to make room for the results panel. three.js overwrites the aspect ratio in setViewOffset, so put it back. */
  private shiftView(x: number, y = 0) { const c = this.chase.cam; if (x || y) c.setViewOffset(1, 1, x, y, 1, 1); else c.clearViewOffset(); c.aspect = innerWidth / innerHeight; c.updateProjectionMatrix(); }
  toMenu() { this.leaveWild(); this.state = 'menu'; this.shiftView(0); this.input.riding = false; this.menuInit = false; this.hideRider(); this.audio.music('menu'); this.engine.speed.value = 0; this.usePreset(this.mountain.preset); }
  private get mountain() { return MOUNTAINS.find(m => m.id === this.assets.json.id) ?? MOUNTAINS[0]; }
  private hideRider() { this.setStage(false); for (const m of this.models.values()) m.show(false); for (const f of this.fxs.values()) for (const t of f.tracks) t.mesh.visible = false; }
  start(id: string, d: Discipline, bot: boolean | { tricks?: boolean } = false, mode: Mode = 'score') {
    if (!courseDef(id) || !this.assets.json.courses.some(c => c.id === id)) return; this.leaveWild(); this.shiftView(0); if (!this.course || this.course.id !== id) { if (this.props) { this.engine.scene.remove(this.props); this.props.traverse(o => { o.userData.own?.dispose(); if ((o as THREE.Mesh).isMesh) { (o as THREE.Mesh).geometry.dispose(); (o as any).dispatchEvent({ type: 'dispose' }); } }); /* the event frees the renderer's own per-mesh objects */ } this.course = buildCourse(this.assets, id); this.props = buildCourseProps(this.assets, this.course, this.terrain, this.propMat, this.engine.shadowNode); this.engine.scene.add(this.props); }
    this.terrain.setCourse(this.course.line.line); this.usePreset(id, true); this.hideRider(); this.model = this.ownModel(d); this.model.reset(); this.fx = this.fxs.get(d)!; this.fx.clear(); this.model.show(true); for (const t of this.fx.tracks) t.mesh.visible = true;
    this.mode = mode; this.model.root.scale.setScalar(1); const free = mode === 'free'; this.rider = new Rider(this.course.world, d, free); this.score = new ScoreKeeper(d); if (!free) this.score.onPopup = p => { this.ui.popup(p); if (p.kind !== 'bad') this.audio.ui(p.kind === 'trick' ? 'trick' : 'combo'); }; this.bot = bot ? new Bot(typeof bot === 'object' ? bot : { tricks: true }) : null;
    this.state = 'count'; this.countT = 3; this.lastCount = 9; this.acc = 0; this.saved = false; this.doneT = 0; this.input.riding = true; this.input.swallowJump = true; this.copyPrev(); this.pos.set(this.rider.x, this.rider.y, this.rider.z); this.chase.snap(this.rider, this.pos, this.assets.field); if (free) this.go(); this.hud.mode = mode; this.placeT = 0; this.ui.show('ride'); this.audio.music('ride', 0); this.last = performance.now();
  }
  /** The endless mountain, once it has been opened. */
  wild: Classic | null = null; private opening = false;
  /** The snow being ridden: the endless mountain's or the resort's. */
  private get snow() { return this.wild?.active ? this.wild.world.field : this.assets.field; }
  private get dust() { return this.wild?.active ? this.wild.powder : this.powder; }
  private async startClassic(d: Discipline, code?: string, bot = false) {
    if (this.opening) return; this.opening = true; const was = this.manual; this.keepDistance(); this.input.riding = false; this.state = 'menu'; this.ui.show('loading'); this.ui.setLoading(0, 'Making a mountain');
    try {
      this.manual = true; this.shiftView(0); await tick(); const first = !this.wild; if (!this.wild) { const w = this.wild = await Classic.make(this.engine); w.world.on({ shift: s => this.onShift(s) }); } const w = this.wild; this.ui.setLoading(0.2, 'Making a mountain');
      this.bakedPreset = ''; applyPreset(PRESETS.endless); this.clouds.arrange('towers', Math.PI); if (!await w.world.start((code && codeToSeed(code)) ?? randomSeed(), env.sunDir.value as THREE.Vector3, 1500, f => this.ui.setLoading(0.2 + f * 0.6, 'Making a mountain'))) return;
      for (const o of this.standing) o.visible = false; if (this.props) this.props.visible = false; this.hideRider(); this.mode = 'classic'; const r = this.rider = w.enter(d); this.score = new ScoreKeeper(d); this.bot = bot ? new LaneBot({ hits: true }) : null;
      this.model = this.ownModel(d); this.model.reset(); this.model.root.scale.setScalar(1); this.fx = w.fx.get(d)!; this.fx.clear(); this.model.show(true); for (const t of this.fx.tracks) t.mesh.visible = true;
      this.countT = 0; this.acc = 0; this.saved = false; this.doneT = 0; this.input.swallowJump = true; r.vx = Math.sin(r.yaw) * 8; r.vz = Math.cos(r.yaw) * 8; this.copyPrev(); this.pos.set(r.x, r.y, r.z); this.chase.turned = 1; this.chase.snap(r, this.pos, w.world.field);
      if (first) { this.ui.setLoading(0.9, 'Waking something up'); const cam = this.chase.cam, m = w.model.root; m.visible = true; m.position.copy(this.pos).addScaledVector(new THREE.Vector3(Math.sin(r.yaw), 0, Math.cos(r.yaw)), 8); env.rider.value.copy(this.pos); this.engine.focus(this.pos); w.view.update(cam, r); try { await (this.engine.renderer as any).compileAsync(this.engine.scene, cam); } catch (e) { console.warn('Shader warm-up skipped', e); } for (let i = 0; i < 3; i++) { this.engine.render(cam, 0); await new Promise(q => setTimeout(q, 30)); if (i === 0) w.view.warm(); } m.visible = false; }
      this.state = 'ride'; this.input.riding = true; this.hud.mode = 'classic'; this.ui.show('ride'); this.audio.music('ride', 0); if (document.hidden) this.pause();
    } catch (e) { console.warn(e); this.toMenu(); this.ui.trouble('The endless mountain would not load. Check your connection and try again.'); }
    finally { this.opening = false; this.manual = was; this.last = performance.now(); }
  }
  /** Back to the resort. */
  private leaveWild() { const w = this.wild; if (!w?.active) return; this.keepDistance(); w.leave(); this.chase.turned = 0; this.model!.root.scale.setScalar(1); this.model!.setOutline(0.0065); for (const o of this.standing) o.visible = true; if (this.props) this.props.visible = true; for (const f of this.fxs.values()) for (const t of f.tracks) t.mesh.visible = false; this.mode = 'score'; this.rider = null; }
  /** Saves the furthest ride, also when it is given up halfway. */
  private keepDistance() { const w = this.wild; if (w?.active && !this.bot && w.rider.distance > this.save.classic) { this.save.classic = Math.floor(w.rider.distance); this.persist(); } }
  private onShift(s: { dx: number; dy: number; dz: number }) { for (const p of [this.prev, this.pos]) { p.x += s.dx; p.y += s.dy; p.z += s.dz; } this.chase.shift(s.dx, s.dy, s.dz); Grooves.now?.shift(s.dx, s.dz); this.engine.cinema?.forget(); this.model!.shift(s); this.wild!.shift(s); }
  private yetiSays() {
    const w = this.wild!, y = w.chase; for (const e of y.events) {
      if (e === 'arrive') { this.audio.yeti('roar'); this.chase.kick(0.5); this.ui.message(y.visits === 1 ? 'Yeti! Hit gates and jumps' : 'It is back', 'warn'); } else if (e === 'giveup') { this.audio.yeti('giveup'); this.ui.message('You lost it. For now', 'info'); }
      else if (e === 'caught') { this.state = 'done'; this.doneT = 0; this.input.riding = false; this.ui.standUp(true); this.model!.scarfMesh.visible = false; { const r = this.rider!; r.vx = r.vy = r.vz = r.speed = 0; r.mode = 'ground'; r.rail = null; } w.catch(this.pos, this.model!); this.chase.celebrate(this.rider!, this.pos, this.snow, w.world.trees, 8.5); this.result.old = this.save.classic; this.result.isBest = w.rider.distance > this.save.classic; this.keepDistance(); }
    } y.events.length = 0;
  }
  private pushOn() { this.audio.ui('combo'); this.fx!.burst(this.pos, this.rider!, 0.5); }
  private eaten(dt: number) {
    const w = this.wild!, r = w.rider, did = w.eat(dt, this.vis, this.model!); if (did === 'grab') { this.audio.yeti('grab'); this.fx!.burst(this.pos, r, 0.8); this.chase.kick(0.7); } else if (did === 'gulp') this.audio.yeti('gulp');
    if (did === 'done' && !this.saved) { this.saved = true; if (innerWidth > innerHeight) this.shiftView(-0.2); else this.shiftView(0, 0.25); this.ui.classicResults({ discipline: r.discipline, dist: r.distance, best: Math.max(this.result.old, r.distance), isBest: this.result.isBest, time: this.hud.time, topSpeedKmh: r.topSpeed * 3.6, escapes: w.chase.escapes, code: w.world.code, bestTrick: this.score!.bestTrick }); this.audio.music('results'); }
  }
  private mode: Mode = 'score'; private placeT = 0;
  private go() { const r = this.rider!, v = this.course!.def.startSpeed; this.state = 'ride'; r.vx = Math.sin(r.yaw) * v; r.vz = Math.cos(r.yaw) * v; }
  /** Name of the run under the rider, from the nearest trail on the map. */
  private whereAmI(): string {
    const r = this.rider!, c = this.course!; if (Math.abs(r.lateral) < r.halfWidth + 6) return c.def.name; let best = 32 * 32, name = 'Off the runs';
    for (const q of this.assets.json.runs) { if (!q.name) continue; const p = q.points; for (let i = 1; i < p.length; i++) { const dx = p[i][0] - p[i - 1][0], dz = p[i][1] - p[i - 1][1], t = Math.max(0, Math.min(1, ((r.x - p[i - 1][0]) * dx + (r.z - p[i - 1][1]) * dz) / (dx * dx + dz * dz || 1))), e = (p[i - 1][0] + dx * t - r.x) ** 2 + (p[i - 1][1] + dz * t - r.z) ** 2; if (e < best) { best = e; name = q.name; } } }
    return name;
  }
  restart() { if (this.mode === 'classic' && this.wild?.active) { void this.startClassic(this.rider!.discipline, this.wild.world.code, !!this.bot); return; } if (this.rider && this.course && this.state !== 'menu') this.start(this.course.id, this.rider.discipline, this.bot ? { tricks: this.bot.opts.tricks } : false, this.mode); }
  /** Free Ride, at the end of the run: coast to a stop while the choice is on screen. */
  private atBottom() { this.state = 'bottom'; this.input.riding = false; this.ui.show('bottom'); }
  private resumeTo: 'ride' | 'count' = 'ride';
  private photo: Photo | null = null; private before: THREE.PerspectiveCamera | null = null;
  /** The run stays paused; the view circles the rider until the player is done. */
  openPhoto() {
    if (this.state !== 'paused' || this.photo) return; const c = this.chase.cam, d = c.position.clone().sub(this.pos); this.before = c.clone(); this.uiRoot.style.visibility = 'hidden';
    this.photo = new Photo({ yaw: Math.atan2(d.x, d.z), rise: Math.max(0.1, Math.asin(Math.min(1, d.y / Math.max(d.length(), 0.1)))), far: Math.min(6, d.length()) }, async () => {
      this.frame(0); const b = await new Promise<Blob | null>(q => this.canvas.toBlob(q, 'image/png')); if (!b) return false; const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `ski4free-${this.wild?.active ? 'classic' : this.course?.id ?? 'photo'}.png`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 20000); return true;
    }, () => this.closePhoto());
  }
  closePhoto() { if (!this.photo) return; this.photo.dispose(); this.photo = null; this.uiRoot.style.visibility = ''; const c = this.chase.cam, b = this.before!; c.position.copy(b.position); c.quaternion.copy(b.quaternion); c.fov = b.fov; c.updateProjectionMatrix(); c.updateMatrixWorld(); this.engine.still.value = 0; (this.uiRoot.querySelector('[data-first]') as HTMLElement | null)?.focus({ preventScroll: true }); }
  private photoKey = ''; private aimPhoto() {
    const v = this.photo!.v, c = this.chase.cam, p = this.pos, y = p.y + 0.95, x = p.x + Math.sin(v.yaw) * Math.cos(v.rise) * v.far, z = p.z + Math.cos(v.yaw) * Math.cos(v.rise) * v.far; c.position.set(x, Math.max(y + Math.sin(v.rise) * v.far, this.snow.seen(x, z) + 0.35), z); c.up.set(0, 1, 0); c.fov = 42; c.lookAt(p.x, y, p.z); c.updateProjectionMatrix(); c.updateMatrixWorld();
    const k = `${v.yaw},${v.rise},${v.far}`; this.engine.still.value = k === this.photoKey ? this.engine.still.value + 1 : 0; this.photoKey = k; /* the longer it stands still, the finer it gets */
  }
  pause() { if (this.state !== 'ride' && this.state !== 'count') return; this.keepDistance(); this.resumeTo = this.state; this.state = 'paused'; this.input.riding = false; this.ui.show('paused'); }
  resume() { if (this.state !== 'paused' && this.state !== 'bottom') return; this.closePhoto(); this.state = this.state === 'bottom' ? 'ride' : this.resumeTo; this.input.riding = true; this.input.swallowJump = true; this.ui.show('ride'); this.last = performance.now(); }
  private copyPrev() { const r = this.rider!; this.prev.x = r.x; this.prev.y = r.y; this.prev.z = r.z; this.prev.yaw = r.yaw; }
  private loop() { const n = performance.now(), dt = Math.min(0.1, (n - this.last) / 1000); this.last = n; this.frame(dt); this.stats.cpu += (performance.now() - n - this.stats.cpu) * 0.05; }
  /** One frame of game time. Tests call this directly with a fixed dt. */
  frame(dt: number) {
    this.frames++; const paused = this.state === 'paused', g = paused ? 0 : dt * this.timeScale, cam = this.chase.cam; env.time.value += g; const inp = this.input.read(dt);
    if (this.rider && this.state !== 'menu') this.updateRide(g, inp); else this.updateMenu(dt);
    const r = this.state === 'menu' ? null : this.rider; GRINDING.value = r?.mode === 'rail' ? 1 : 0; if (r) { env.rider.value.copy(this.pos); this.vel.set(r.vx, r.vy, r.vz); } else { env.rider.value.copy(this.menuLook); this.vel.set(0, 0, 0); }
    if (this.photo) this.aimPhoto(); this.clouds.update(cam); Crowd.look(cam); if (LOOK.models) SHADE.on.value = this.wild?.active ? 0 : 1; this.engine.focus(env.rider.value as THREE.Vector3); if (this.wild?.active) { this.wild.world.update(); const v = this.wild.view.update(cam, this.wild.rider); this.stats.patches = v.patches; this.stats.trees = v.trees; } else { this.stats.patches = this.terrain.update(cam); this.stats.trees = this.forest.update(cam); this.aspens?.update(cam); this.lifts.update(env.time.value, cam.position); } THINGS.update(); /* after the endless mountain, which may just have moved */ this.flakes.update(cam, this.vel); this.dust.update(g, cam); this.sky.position.copy(cam.position); this.engine.render(cam, dt);
  }
  private updateRide(dt: number, human: import('../core/types').RideInput) {
    const r = this.rider!, s = this.score!, f = this.snow, w = this.wild?.active ? this.wild : null;
    if (w) { // The old game's view, facing the rider from the first second to the last, with left and right following the screen
      const over = this.state === 'done'; this.chase.turned = over ? 0 : 1; human = { ...human, steer: -human.steer }; this.model!.setOutline(0.016); w.size = 2.3; this.model!.root.scale.setScalar(over ? 1 : w.size);
    }
    if (this.state === 'count') { const c = Math.ceil(this.countT); if (c !== this.lastCount && c > 0) { this.lastCount = c; this.ui.countdown(c); this.audio.ui('count'); } this.countT -= dt * 1.35; if (this.countT <= 0) { this.ui.countdown('GO'); this.audio.ui('go'); this.go(); } }
    if (this.state === 'ride' || this.state === 'done' || this.state === 'bottom') {
      this.acc += dt; while (this.acc >= TUNING.step) { if (w && this.state === 'done') { this.acc = 0; break; } this.acc -= TUNING.step; this.copyPrev(); const i = this.state !== 'ride' ? { ...NO_INPUT, brake: r.mode === 'ground' ? 1 : 0 } : this.bot ? this.bot.input(r) : human; r.step(i); if (this.state === 'ride') { s.update(r, TUNING.step); if (w?.tick(TUNING.step)) this.pushOn(); } if (r.events.length) { for (const e of r.events) this.onEvent(e); r.events.length = 0; } }
      if (w && w.chase.events.length) this.yetiSays();
    }
    const k = this.acc / TUNING.step; if (!w || this.state !== 'done') this.pos.set(this.prev.x + (r.x - this.prev.x) * k, this.prev.y + (r.y - this.prev.y) * k, this.prev.z + (r.z - this.prev.z) * k), this.pos.y += this.snow.liftAt(this.pos.x, this.pos.z); const yaw = this.prev.yaw + (Math.abs(angleDiff(r.yaw - this.prev.yaw)) > 2 ? angleDiff(r.yaw - this.prev.yaw) : angleDiff(r.yaw - this.prev.yaw) * k);
    if (w && dt > 0) { if (this.state === 'done') this.eaten(dt); else if (w.draw(dt, this.vis)) { this.audio.yeti('step', w.chase.near); this.chase.kick(0.12 * w.chase.near); } }
    if (dt > 0) { const m = this.model!; this.vis += (this.lit(this.pos) - this.vis) * Math.min(1, dt * 10); m.setLight(this.vis); this.dust.vis.value = this.vis; if (!w || this.state !== 'done') { m.update(r, f, dt, this.pos, yaw); this.fx!.update(r, dt, m.footL, m.footR, this.pos); } this.chase.update(r, this.pos, f, dt); if (this.orbit) { const [a, l, h] = this.orbit, c = this.chase.cam; c.position.set(this.pos.x + Math.sin(yaw + a) * l, Math.max(this.pos.y + h, f.height(this.pos.x + Math.sin(yaw + a) * l, this.pos.z + Math.cos(yaw + a) * l) + 0.3), this.pos.z + Math.cos(yaw + a) * l); c.up.set(0, 1, 0); c.fov = 40; c.lookAt(this.pos.x, this.pos.y + 0.95, this.pos.z); c.updateProjectionMatrix(); c.updateMatrixWorld(); } }
    this.engine.speed.value += ((r.mode === 'crash' ? 0 : Math.max(0, Math.min(1, (r.speed - 17) / 15))) * this.chase.motion - this.engine.speed.value) * Math.min(1, dt * 4);
    const h = this.hud; h.boost = !!w && w.boosted; h.speedKmh = r.speed * 3.6; h.score = s.score; h.pending = s.pending; h.multiplier = s.mult; h.comboTime = Math.max(0, s.timer / SCORE.comboTime); h.progress = r.progress / r.length; if (this.state !== 'done') h.time = r.time; h.charge = r.charge; h.airborne = r.mode === 'air'; h.airTime = r.airTime; h.offCourse = r.offCourse; h.elevationM = r.y + this.assets.json.baseElevation; h.dist = w ? w.rider.distance : 0; h.yeti = w ? w.spot(this.chase) : null; if (r.free && (this.placeT -= dt) <= 0) { this.placeT = 0.6; h.place = this.whereAmI(); } this.ui.updateHud(h);
    this.audio.update({ speed: r.speed, mode: r.mode, slip: r.slip, lean: r.lean, brake: r.brake, powder: r.powder, tuck: r.tuck, wind: env.wind.value, discipline: r.discipline, paused: this.state === 'paused' }, dt); if (this.state === 'ride') this.audio.music('ride', w ? w.chase.near : Math.min(1, (s.mult - 1) / 8));
    if (this.state === 'done' && !w) { this.doneT += dt; if (this.doneT > 1.6 && !this.saved) this.finish(); }
  }
  /** Sunlight reaching the rider, from the baked terrain shadow. */
  private lit(p: THREE.Vector3) { const f = this.snow, d = env.sunDir.value as THREE.Vector3; let l = 1; for (const s of [30, 80, 180, 400]) if (f.base(p.x + d.x * s, p.z + d.z * s) > p.y + 1 + d.y * s) { l = 0; break; } return l; }
  private onEvent(e: RideEvent) {
    const r = this.rider!; this.score!.handle(e, r); this.audio.event(e); if (this.wild?.active && this.state === 'ride' && this.wild.earned(e)) this.pushOn(); if (e.type === 'crash' || e.type === 'reset' || e.type === 'finish') this.ui.standUp();
    if (e.type === 'land') { this.model!.onLand(e.impact); if (e.impact > 2.5) this.fx!.burst(this.pos, r, Math.min(1, e.impact / 14), true); this.chase.kick(Math.min(0.8, e.impact / 18)); } else if (e.type === 'crash') { this.fx!.burst(this.pos, r, 1); this.chase.kick(1); } else if (e.type === 'jump') this.fx!.burst(this.pos, r, 0.12); else if (e.type === 'reset') { this.ui.message(this.rider!.free ? 'Back on ' + this.course!.def.name : 'Back on the run', 'info'); this.model!.reset(); this.chase.snap(r, new THREE.Vector3(r.x, r.y, r.z), this.snow); this.copyPrev(); } else if (e.type === 'bottom') this.atBottom(); else if (e.type === 'finish') { this.state = 'done'; this.doneT = 0; this.record(); }
  }
  private result = { medal: 'none' as Medal, isBest: false, old: 0 };
  /** Saves the score the moment the line is crossed, so a quick restart can't lose it. */
  private record() {
    const r = this.rider!, s = this.score!, c = this.course!, k = `${c.id}:${r.discipline}`, m = c.def.medals, medal = medalFor(s.score, { bronze: m[0], silver: m[1], gold: m[2] }), old = this.save.best[k], isBest = !old || s.score > old.score;
    this.result = { medal, isBest, old: old?.score ?? 0 }; if (isBest && !this.bot) { this.save.best[k] = { score: s.score, medal }; this.persist(); }
  }
  private finish() {
    this.saved = true; this.input.riding = false; this.chase.celebrate(this.rider!, this.pos, this.assets.field, this.assets.trees); if (innerWidth > innerHeight) this.shiftView(-0.2); const r = this.rider!, s = this.score!, c = this.course!, { medal, isBest, old } = this.result;
    this.ui.show('results'); this.ui.results({ courseId: c.id, discipline: r.discipline, score: s.score, time: this.hud.time, medal, best: Math.max(s.score, old), isBest, topSpeedKmh: r.topSpeed * 3.6, airTime: s.airTotal, bestCombo: s.bestCombo, crashes: s.crashes, nearMisses: s.nearMisses, bestTrick: s.bestTrick }); this.audio.music('results'); if (medal !== 'none') this.audio.ui('medal');
  }
  private updateMenu(dt: number) {
    if (this.staged) { this.stage.update(dt, this.chase.cam, this.save.settings.reduceMotion); this.menuLook.copy(this.stage.spot); return; }
    this.menuT += dt; const cam = this.chase.cam, s = this.assets.json.summit, f = this.assets.field, want = new THREE.Vector3(), look = new THREE.Vector3(), l = this.preview && this.assets.json.courses.find(c => c.id === this.preview)?.line;
    if (l) { const t = (this.menuT * 0.03) % 1, i = Math.floor((0.05 + t * 0.55) * (l.length - 1)), p = l[i], q = l[Math.min(l.length - 1, i + 28)], yaw = Math.atan2(q[0] - p[0], q[2] - p[2]) + Math.sin(this.menuT * 0.15) * 0.25; want.set(p[0] - Math.sin(yaw) * 45, p[1] + 26, p[2] - Math.cos(yaw) * 45); look.set(q[0], q[1] + 4, q[2]); }
    else if (this.mountain.id !== 'mammoth') { const c = this.assets.json.courses.find(q => q.id === this.mountain.view.course)!.line, i = Math.round(this.mountain.view.at * c.length), p = c[i], q = c[Math.min(c.length - 1, i + 45)], run = Math.atan2(q[0] - p[0], q[2] - p[2]), lake = Math.atan2(-3600 - p[0], -3700 - p[2]), yaw = run + (/^(snow-summit|bear-mountain)$/.test(this.mountain.id) ? angleDiff(lake - run) * 0.55 : 0) + Math.sin(this.menuT * 0.05) * 0.12;
      want.set(p[0] - Math.sin(yaw) * 60, p[1] + 48 + Math.sin(this.menuT * 0.07) * 6, p[2] - Math.cos(yaw) * 60); look.set(p[0] + Math.sin(yaw) * 400, p[1] - 70, p[2] + Math.cos(yaw) * 400); } // down a real run, with Big Bear Lake behind it
    else { const a = 2.55 + Math.sin(this.menuT * 0.035) * 0.45; want.set(s[0] + Math.sin(a) * 1150, s[1] - 215 + Math.sin(this.menuT * 0.05) * 30, s[2] + Math.cos(a) * 1150); look.set(s[0], s[1] - 210, s[2]); }
    if (innerHeight > innerWidth) look.y -= want.distanceTo(look) * (this.mountain.id === 'mammoth' ? 0.33 : 0.13); // upright phones only show a strip above the panel: bring the mountain up into it
    want.y = Math.max(want.y, f.base(want.x, want.z) + 9); const k = this.menuInit ? 1 - Math.exp(-1.6 * dt) : 1; this.menuInit = true; this.menuPos.lerp(want, k); this.menuLook.lerp(look, k); this.menuPos.y = Math.max(this.menuPos.y, f.base(this.menuPos.x, this.menuPos.z) + 5); cam.position.copy(this.menuPos); cam.up.set(0, 1, 0); cam.lookAt(this.menuLook); cam.fov += (52 - cam.fov) * k; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
  }
}
function snowMaterial(sh: any) { const m = new THREE.MeshBasicNodeMaterial(); m.colorNode = haze(cel(N.vec3(0.6, 0.64, 0.72), N.normalize(N.normalWorld), sh, 0, 0.25)); return m; }
const tick = () => new Promise<void>(r => setTimeout(r, 0));
