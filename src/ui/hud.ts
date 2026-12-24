/** Ride overlay: HUD, popups, countdown and touch controls. updateHud only writes values that changed. */
import { TuckLatch } from './tuck';
import type { HudState, TrickPopup, TouchInput, UIHost } from '../core/contracts';
import type { Discipline } from '../core/types';
import { ICON } from './art';

const GRABS: Record<Discipline, string[]> = { ski: ['Safety', 'Mute', 'Japan'], board: ['Indy', 'Tail', 'Nose'] };

export const fmtInt = (n: number) => Math.round(n).toLocaleString('en-US');
export const fmtTime = (s: number) => {
  const t = Math.max(0, Math.round(s * 10)), m = Math.floor(t / 600), r = (t % 600) / 10;
  return `${m}:${r < 10 ? '0' : ''}${r.toFixed(1)}`;
};

const HUD_HTML = `
<div class="hud-score"><span class="lbl">Score</span><b data-k="score">0</b>
  <div class="combo" data-k="combo" hidden><span data-k="pending">+0</span><em data-k="mult">×1</em><i><s data-k="timer"></s></i></div></div>
<div class="hud-classic"><dl><dt>Time</dt><dd data-k="ctime">0:00.0</dd><dt>Dist</dt><dd data-k="cdist">0 m</dd><dt>Speed</dt><dd data-k="cspeed">0</dd></dl></div>
<div class="hud-yeti" data-k="yeti" hidden><i></i><b data-k="ygap"></b></div>
<div class="hud-place"><b data-k="place"></b></div>
<div class="hud-speed"><b data-k="speed">0</b><span data-k="unit">mph</span></div>
<div class="hud-top"><div class="hud-time"><span class="lbl">Time</span><b data-k="time">0:00.0</b></div>
  <button type="button" class="hbtn" data-hud="restart" aria-label="Restart run" tabindex="-1">${ICON.restart}</button>
  <button type="button" class="hbtn" data-hud="pause" aria-label="Pause" tabindex="-1">${ICON.pause}</button></div>
<div class="hud-course" role="img" aria-label="Course progress"><div class="track"><s data-k="prog"></s></div><div class="runner" data-k="runner"><u></u></div></div>
<div class="hud-notes" aria-live="polite"><div class="off" data-k="off" hidden>${ICON.warn}<span>Off course</span></div><div data-k="msgs"></div></div>
<div class="hud-pops" data-k="pops" aria-live="polite"></div>
<div class="hud-count" data-k="count" aria-live="assertive"></div>
<div class="hud-jump"><div class="air" data-k="air" hidden><span>Air</span><b data-k="airt">0.0</b></div>
  <div class="charge" data-k="charge" hidden><span>Jump</span><i><s data-k="chargefill"></s></i></div></div>`;

const TOUCH_HTML = `
<div class="steer" data-t="steer" role="application" aria-label="Steering. Drag left or right"><div class="stick" data-t="stick" hidden><i data-t="knob"></i></div><span class="hint">Drag to steer</span></div>
<div class="pad">
  <div class="grabs" data-t="grabs" hidden><button type="button" data-b="g1">Safety</button><button type="button" data-b="g2">Mute</button><button type="button" data-b="g3">Japan</button></div>
  <button type="button" class="tb tuck" data-b="tuck">Tuck</button>
  <button type="button" class="tb brake" data-b="brake">Brake</button>
  <button type="button" class="tb jump" data-b="jump">Jump</button>
</div>`;

export class Hud {
  readonly el = document.createElement('div');
  readonly touchEl = document.createElement('div');
  private k: Record<string, HTMLElement> = {};
  private t: Record<string, HTMLElement> = {};
  private last: Record<string, unknown> = {};
  private held = new Map<string, Set<number>>();
  private steerId: number | null = null;
  private originX = 0;
  private airborne = false; private tuck = new TuckLatch();
  private timers = new Set<number>();

  constructor(private host: UIHost) {
    this.el.className = 'hud'; this.el.innerHTML = HUD_HTML;
    this.touchEl.className = 'touch'; this.touchEl.innerHTML = TOUCH_HTML;
    this.el.querySelectorAll<HTMLElement>('[data-k]').forEach(e => this.k[e.dataset.k!] = e);
    this.touchEl.querySelectorAll<HTMLElement>('[data-t]').forEach(e => this.t[e.dataset.t!] = e);
    this.el.querySelector('[data-hud=pause]')!.addEventListener('click', () => { host.sound('select'); host.pause(); });
    this.el.querySelector('[data-hud=restart]')!.addEventListener('click', e => { (e.currentTarget as HTMLElement).blur(); host.sound('select'); host.restart(); });
    this.bindSteer(); this.bindButtons();
    this.touchEl.addEventListener('contextmenu', e => e.preventDefault());
    addEventListener('blur', () => this.release());
  }

  private capture(el: HTMLElement, id: number) { try { el.setPointerCapture(id); } catch { /* synthetic pointer */ } }

  private bindSteer() {
    const zone = this.t.steer, stick = this.t.stick, knob = this.t.knob;
    const radius = () => Math.max(44, Math.min(90, innerWidth * 0.08));
    zone.addEventListener('pointerdown', e => {
      if (this.steerId !== null) return;
      e.preventDefault(); this.steerId = e.pointerId; this.originX = e.clientX; this.capture(zone, e.pointerId);
      const r = zone.getBoundingClientRect();
      stick.style.width = `${radius() * 2}px`;
      stick.style.transform = `translate(${e.clientX - r.left - radius()}px, ${e.clientY - r.top}px) translateY(-50%)`;
      knob.style.transform = ''; stick.hidden = false; zone.classList.add('on');
    });
    zone.addEventListener('pointermove', e => {
      if (e.pointerId !== this.steerId) return;
      const r = radius(), dx = e.clientX - this.originX;
      // Let the origin trail the thumb so reversing direction responds at once.
      if (Math.abs(dx) > r) this.originX = e.clientX - Math.sign(dx) * r;
      const v = Math.max(-1, Math.min(1, dx / r));
      this.host.touch.steer = v; knob.style.transform = `translateX(${v * r}px)`;
    });
    const end = (e: PointerEvent) => { if (e.pointerId === this.steerId) this.endSteer(); };
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) zone.addEventListener(n, end);
  }
  private endSteer() { this.steerId = null; this.host.touch.steer = 0; this.t.stick.hidden = true; this.t.steer.classList.remove('on'); }

  private bindButtons() {
    this.touchEl.querySelectorAll<HTMLElement>('[data-b]').forEach(b => {
      const name = b.dataset.b!, ids = new Set<number>(); this.held.set(name, ids);
      b.tabIndex = -1;
      b.addEventListener('pointerdown', e => { e.preventDefault(); ids.add(e.pointerId); this.capture(b, e.pointerId); b.classList.add('on'); if (name === 'tuck') this.tuck.press(this.airborne); else if (name === 'brake' && !this.airborne) this.tuck.off(); this.apply(); });
      const up = (e: PointerEvent) => { if (!ids.delete(e.pointerId)) return; if (!ids.size) { b.classList.remove('on'); if (name === 'tuck') this.tuck.lift(); } this.apply(); };
      for (const n of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) b.addEventListener(n, up);
    });
  }

  private down(n: string) { return (this.held.get(n)?.size ?? 0) > 0; }
  private apply() {
    const t: TouchInput = this.host.touch, air = this.airborne;
    t.jump = this.down('jump');
    t.tuck = !air && this.tuck.on;
    t.brake = !air && this.down('brake');
    t.flip = air ? Number(this.tuck.flip) - Number(this.down('brake')) : 0;
    const b = this.touchEl.querySelector('[data-b=tuck]')!; b.classList.toggle('lock', this.tuck.on && !air); if (air) b.removeAttribute('aria-pressed'); else b.setAttribute('aria-pressed', String(this.tuck.on));
    t.grab = this.down('g1') ? 1 : this.down('g2') ? 2 : this.down('g3') ? 3 : 0;
  }
  private setAir(air: boolean) {
    this.airborne = air;
    this.t.grabs.hidden = !air;
    if (!air) for (const n of ['g1', 'g2', 'g3']) { this.held.get(n)!.clear(); this.touchEl.querySelector(`[data-b=${n}]`)!.classList.remove('on'); }
    const tuck = this.touchEl.querySelector('[data-b=tuck]')!, brake = this.touchEl.querySelector('[data-b=brake]')!;
    // Icons stand in for the word "flip", which would crowd these small buttons.
    tuck.innerHTML = air ? `${ICON.flipFront}Front` : 'Tuck'; brake.innerHTML = air ? `${ICON.flipBack}Back` : 'Brake';
    if (air) { tuck.setAttribute('aria-label', 'Front flip'); brake.setAttribute('aria-label', 'Back flip'); }
    else { tuck.removeAttribute('aria-label'); brake.removeAttribute('aria-label'); }
    this.apply();
  }

  setDiscipline(d: Discipline) { GRABS[d].forEach((name, i) => this.touchEl.querySelector(`[data-b=g${i + 1}]`)!.textContent = name); }

  /** Stand up: after a crash, a reset or the finish. */
  standUp(over = false) { this.tuck.off(); this.apply(); if (over) { this.el.dataset.over = '1'; this.k.msgs.replaceChildren(); } }

  /** Let go of every touch control. */
  release() {
    this.tuck.off();
    this.endSteer();
    for (const s of this.held.values()) s.clear();
    this.touchEl.querySelectorAll('[data-b]').forEach(b => b.classList.remove('on'));
    this.apply();
  }

  /** Clear transient state at the start or end of a ride. */
  clear() {
    for (const t of this.timers) clearTimeout(t);
    this.timers.clear(); this.k.pops.textContent = ''; this.k.msgs.textContent = ''; this.k.count.textContent = '';
    this.release();
  }

  private changed(key: string, v: unknown) { if (this.last[key] === v) return false; this.last[key] = v; return true; }
  private text(key: string, v: string) { if (this.changed(key, v)) this.k[key].textContent = v; }
  private show(key: string, on: boolean) { if (this.changed('show:' + key, on)) this.k[key].hidden = !on; }
  private scale(key: string, v: number) { const q = Math.round(Math.max(0, Math.min(1, v)) * 500) / 500; if (this.changed(key, q)) this.k[key].style.transform = `scaleX(${q})`; }

  update(h: HudState) {
    const metric = this.host.settings.units === 'kmh';
    this.text('speed', String(Math.round(metric ? h.speedKmh : h.speedKmh * 0.621371)));
    this.text('unit', metric ? 'km/h' : 'mph');
    this.text('score', fmtInt(h.score));
    this.text('time', fmtTime(h.time));
    if (this.changed('mode', h.mode)) this.el.dataset.mode = h.mode; if (this.el.dataset.over && h.time < 1) delete this.el.dataset.over;
    if (h.mode === 'free') this.fade(h); else if (h.mode === 'classic') this.classic(h, metric);
    const combo = h.pending > 0;
    this.show('combo', combo);
    if (combo) { this.text('pending', '+' + fmtInt(h.pending)); this.text('mult', '×' + Math.max(1, +h.multiplier.toFixed(1))); this.scale('timer', h.comboTime); }
    this.scale('prog', h.progress);
    const p = Math.round(Math.max(0, Math.min(1, h.progress)) * 500) / 5;
    if (this.changed('runner', p)) this.k.runner.style.transform = `translateX(${p}%)`;
    this.show('off', h.offCourse);
    const charging = h.charge > 0.01;
    this.show('charge', charging);
    if (charging) { this.scale('chargefill', h.charge); if (this.changed('full', h.charge >= 0.98)) this.k.charge.classList.toggle('full', h.charge >= 0.98); }
    const air = h.airborne && h.airTime > 0.25;
    this.show('air', air);
    if (air) this.text('airt', h.airTime.toFixed(1) + ' s');
    // Little hops keep the ground buttons, so a tap on Tuck isn't lost to a bump
    const up = h.airborne && h.airTime > 0.15; if (up !== this.airborne) this.setAir(up);
  }

  /** The little box from the old game, and an arrow for a yeti that is out of the picture. */
  private classic(h: HudState, metric: boolean) {
    if (this.changed('boost', !!h.boost)) this.k.cspeed.classList.toggle('boost', !!h.boost);
    this.text('ctime', fmtTime(h.time)); this.text('cdist', metric ? `${fmtInt(h.dist)} m` : `${fmtInt(h.dist * 3.28084)} ft`); this.text('cspeed', metric ? `${Math.round(h.speedKmh)} km/h` : `${Math.round(h.speedKmh * 0.621371)} mph`);
    const y = h.yeti, out = !!y && !y.seen; this.show('yeti', out); if (!y || !out) return;
    const m = Math.max(Math.abs(y.x), Math.abs(y.y), 0.001), x = y.x / m * 0.86, v = y.y / m * 0.8; this.k.yeti.style.transform = `translate(-50%,-50%) translate(${(x * 50).toFixed(1)}vw,${(-v * 50).toFixed(1)}vh)`; (this.k.yeti.firstElementChild as HTMLElement).style.transform = `rotate(${Math.atan2(x, v).toFixed(2)}rad)`; this.text('ygap', metric ? `${Math.round(y.gap)} m` : `${Math.round(y.gap * 3.28084)} ft`);
  }
  private calm = { v: 0, place: '', at: 0 };
  /** Free Ride: speed and run name step back when neither is changing. */
  private fade(h: HudState) {
    this.text('place', h.place); const c = this.calm, now = performance.now(); if (Math.abs(h.speedKmh - c.v) > 9 || h.place !== c.place) { c.v = h.speedKmh; c.place = h.place; c.at = now; }
    const quiet = now - c.at > 2600; if (this.changed('quiet', quiet)) this.el.classList.toggle('quiet', quiet);
  }
  private later(el: HTMLElement, ms: number) { const id = window.setTimeout(() => { el.remove(); this.timers.delete(id); }, ms); this.timers.add(id); }
  /** Compact one-line popups, newest first. The large treatment is kept for big tricks and banked combos. */
  popup(p: TrickPopup) {
    const [, label, grade] = /^(.*?)(?: · (Perfect|Sketchy))?$/.exec(p.label)!;
    const big = (p.kind === 'trick' && p.points >= 1500) || (p.kind === 'bonus' && /banked/i.test(label));
    const d = document.createElement('div');
    d.className = `pop ${p.kind}${big ? ' huge' : ''}${label.length > 20 ? ' long' : ''}`;
    const add = (tag: string, text: string, cls = '') => { const n = document.createElement(tag); n.textContent = text; n.className = cls; d.append(n); };
    add('b', label);
    if (grade) add('i', grade, grade.toLowerCase());
    if (p.points) add('span', (p.points > 0 ? '+' : '') + fmtInt(p.points));
    this.k.pops.prepend(d);
    while (this.k.pops.children.length > 3) this.k.pops.lastElementChild!.remove();
    this.later(d, p.kind === 'bad' ? 2200 : 1600);
  }
  message(text: string, kind: 'info' | 'warn' = 'info') {
    const d = document.createElement('div'); d.className = `msg ${kind}`; d.textContent = text;
    this.k.msgs.replaceChildren(d); this.later(d, 2600);
  }
  countdown(n: number | 'GO') {
    const d = document.createElement('b'); d.textContent = n === 'GO' ? 'Go!' : String(n); if (n === 'GO') d.className = 'go';
    this.k.count.replaceChildren(d); this.later(d, 900);
  }
}
