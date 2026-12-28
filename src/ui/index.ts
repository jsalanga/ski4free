import './ui.css';
import type { CourseInfo, CreateUI, Medal, RunResult, Screen, Settings, Mode, ClassicResult } from '../core/contracts';
import { RIDERS, type Look } from '../core/riders';
import type { Discipline } from '../core/types';
import { ICON, MEDAL_NAME, RATINGS, drawMap, medalIcon, profileSvg, ratingIcon } from './art';
import { Hud, fmtInt, fmtTime } from './hud';

type Sheet = 'howto' | 'settings' | 'credits';

const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const btn = (act: string, label: string, cls = '', attrs = '') => `<button type="button" class="btn ${cls}" data-act="${act}" ${attrs}>${label}</button>`;
const backBtn = () => btn('back', `${ICON.back}<span>Back</span>`, 'ghost');

const HOWTO: [string, string, string, string][] = [
  ['Steer, or spin in the air', 'A D or left and right arrows', 'Left stick', 'Drag on the left half'],
  ['Tuck and brake', 'W and S, or up and down', 'Triggers', 'Tap Tuck on or off, hold Brake'],
  ['Jump: hold to charge, release to pop', 'Space', 'A', 'Jump button'],
  ['Grabs, in the air', 'J K L', 'X Y B', 'Grab buttons'],
  ['Flips: press after takeoff', 'W and S', 'Left stick up and down', 'Flip buttons'],
  ['Grind: jump at a rail or log', 'A D to turn, Space to pop off', 'Left stick, A', 'Drag to turn, Jump to pop off'],
  ['Restart and pause', 'R, and Esc or P', 'Back and Start', 'Icons at the top'],
];

export const createUI: CreateUI = (root, host) => {
  const el = document.createElement('div'); el.className = 'fl';
  const view = document.createElement('div'); view.className = 'view';
  const sheetEl = document.createElement('div'); sheetEl.className = 'sheet'; sheetEl.hidden = true;
  const hud = new Hud(host);
  el.append(hud.el, hud.touchEl, view, sheetEl);
  // The canvas behind stays reachable; panels and controls opt back in.
  root.style.pointerEvents = 'none';
  root.append(el);

  let screen: Screen = 'loading';
  let sheet: Sheet | null = null;
  let sheetFrom: HTMLElement | null = null;
  let courseId = '';
  let discipline: Discipline = host.look.disc;
  let mode: Mode = host.last?.mode ?? 'score';
  let loadF = 0, loadLabel = 'Loading';
  let result: RunResult | null = null;
  let resultAt = 0;
  let touchWanted = false;
  // Chrome and Edge offer installation through this event; other browsers never fire it.
  let installPrompt: (Event & { prompt(): Promise<unknown> }) | null = null;
  const paintInstall = () => view.querySelector<HTMLElement>('[data-act=install]')?.toggleAttribute('hidden', !installPrompt);
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); installPrompt = e as Event & { prompt(): Promise<unknown> }; paintInstall(); });
  addEventListener('appinstalled', () => { installPrompt = null; paintInstall(); });
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');

  const applyMotion = () => el.classList.toggle('rm', host.settings.reduceMotion || reduced.matches);
  reduced.addEventListener('change', applyMotion);

  const metric = () => host.settings.units === 'kmh';
  const dist = (m: number) => metric() ? (m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(1)} km`) : (m < 800 ? `${fmtInt(m * 3.28084)} ft` : `${(m / 1609.344).toFixed(1)} mi`);
  const height = (m: number) => metric() ? `${fmtInt(m)} m` : `${fmtInt(m * 3.28084)} ft`;
  const course = () => host.mountain.courses.find(c => c.id === courseId) ?? host.mountain.courses[0];

  function syncLayers() {
    const riding = screen === 'ride';
    el.dataset.screen = screen;
    hud.el.hidden = !(riding || screen === 'paused' || screen === 'bottom');
    hud.touchEl.hidden = !(riding && touchWanted);
    el.classList.toggle('has-touch', touchWanted);
  }

  /* ---------- screens ---------- */
  function loadingHtml() {
    return `<section class="scr loading" aria-label="Loading">
  <div class="stripes"></div><h1 class="logo"><span>Ski4</span><span>Free</span></h1>
  <div class="load"><div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="100"><s></s></div>
  <p><span class="load-label"></span><b class="load-pct"></b></p></div></section>`;
  }
  function paintLoading() {
    const bar = view.querySelector<HTMLElement>('.loading .bar'); if (!bar) return;
    const pct = Math.round(Math.max(0, Math.min(1, loadF)) * 100);
    bar.setAttribute('aria-valuenow', String(pct));
    bar.querySelector<HTMLElement>('s')!.style.transform = `scaleX(${pct / 100})`;
    view.querySelector('.load-label')!.textContent = loadLabel;
    view.querySelector('.load-pct')!.textContent = `${pct}%`;
  }

  const titleHtml = () => `<section class="scr title" aria-label="Title">
  <div class="slab">
    <p class="kicker">Ride real mountains</p>
    <h1 class="logo"><span>Ski4</span><span>Free</span></h1>
    <p class="strap">Pick a line. Let it run.</p>
    <nav class="menu">
      ${btn('start', `<span>Start</span>${ICON.next}`, 'primary', 'data-first')}
      ${btn('howto', 'How to ride')}${btn('settings', 'Settings')}${btn('credits', 'Credits')}
    </nav>
    ${btn('install', 'Install app', 'ghost install', installPrompt ? '' : 'hidden')}
    <p class="fine">Unofficial game. Not affiliated with any resort.</p>
  </div></section>`;

  const MODES: Record<Mode, [string, string, string]> = {
    free: ['Free Ride', 'The whole mountain, no score and no clock.', 'var(--cyan)'],
    score: ['Score Run', 'Tricks, combos and medals from top to bottom.', 'var(--sun)'],
    classic: ['Classic Ski Free', 'An endless mountain. Something is hungry.', 'var(--coral)'],
  };
  const modeHtml = () => `<section class="scr mode" aria-label="Choose how to ride">
  <div class="slab"><header>${backBtn()}<h2>How do you want to ride?</h2></header><p class="oops" role="status"></p>
    <nav class="modes">${host.modes.map(m => `<button type="button" data-act="mode-${m}" style="--c:${MODES[m][2]}" ${m === (host.modes.includes(mode) ? mode : 'score') ? 'data-first' : ''}><b>${MODES[m][0]}</b><small>${MODES[m][1]}</small></button>`).join('')}</nav>
  </div></section>`;

  let caught: ClassicResult | null = null;
  const caughtHtml = () => { const r = caught!, stat = (k: string, v: string) => `<div><dt>${k}</dt><dd>${v}</dd></div>`; return `<section class="scr results caught" aria-label="Results"><div class="slab"><div class="scroll">
    <p class="kicker">${MODES.classic[0]} · ${r.discipline === 'ski' ? 'Skis' : 'Snowboard'}</p>
    <h2>The yeti got you</h2><p class="score">${metric() ? `${fmtInt(r.dist)} m` : `${fmtInt(r.dist * 3.28084)} ft`}</p>
    <p class="bestline">${r.isBest ? '<strong>Furthest yet</strong>' : `Furthest ${metric() ? `${fmtInt(r.best)} m` : `${fmtInt(r.best * 3.28084)} ft`}`}</p>
    <dl class="stats">${stat('Time', fmtTime(r.time))}${stat('Top speed', metric() ? `${Math.round(r.topSpeedKmh)} km/h` : `${Math.round(r.topSpeedKmh * 0.621371)} mph`)}${stat('Escapes', String(r.escapes))}${stat('Best trick', esc(r.bestTrick || 'None yet'))}</dl>
    <p>Mountain code <b>${esc(r.code)}</b></p><div class="code">${btn('share', 'Share this mountain')}<output></output></div>
  </div><nav class="actions">${btn('new-mountain', 'New mountain', 'primary', 'data-first')}${btn('again', 'Same mountain')}${btn('menu', 'Menu')}</nav></div></section>`; };
  function useCode() {
    const i = view.querySelector<HTMLInputElement>('.code input'), out = view.querySelector('.code output'); if (!i || !out) return; const ok = i.value.trim() ? host.checkCode(i.value.trim()) : null;
    if (ok) { chosen = ok; i.value = ok; out.textContent = 'Got it. Pick your gear to ride that mountain.'; } else { chosen = undefined; out.textContent = i.value.trim() ? 'That code does not match a mountain.' : 'A new mountain every time.'; }
  }
  let chosen: string | undefined;
  async function pickMountain(id: string) {
    if (await host.openMountain(id)) { courseId = ''; show('course'); return; }
    show('mountain'); view.querySelector('.oops')!.textContent = navigator.onLine ? 'That mountain would not load. Reload the game and try again.' : 'You are offline. Open this mountain once online and it will work anywhere.';
  }

  const bottomHtml = () => `<section class="scr bottom" aria-label="Bottom of the run"><div class="card">
  <h2>That's ${esc(course()?.name ?? 'the run')}</h2>
  <nav>${btn('resume', 'Keep going', 'primary', 'data-first')}${btn('restart', 'Ride again')}${btn('another', 'Pick another run')}</nav></div></section>`;

  const mountainHtml = () => `<section class="scr mountain" aria-label="Choose a mountain">
  <div class="slab">
    <header>${backBtn()}<h2>Choose a mountain</h2></header>
    <p class="oops" role="status"></p><div class="mtns">${host.mountains.map(m => `<button type="button" class="mtn" data-act="mountain" data-mountain="${esc(m.id)}" ${m.id === (host.mountains.some(q => q.id === host.last.mountain) ? host.last.mountain : host.mountains[0].id) ? 'data-first' : ''}>
      ${ICON.mountain}
      <span class="mtn-name">${esc(m.name)}</span>
      <span class="mtn-region">${esc(m.region)}</span>
      <span class="mtn-stats"><span><b>${fmtInt(m.summitFt)} ft</b>Summit</span><span><b>${fmtInt(m.verticalFt)} ft</b>Vertical</span><span><b>${m.courses}</b>Courses</span></span>
    </button>`).join('')}</div>
  </div></section>`;

  const courseHtml = () => `<section class="scr course" aria-label="Choose a course">
  <div class="rail"><header>${backBtn()}<h2>Choose a course</h2></header>
    <ul class="list">${host.mountain.courses.map((c, i) => `<li><button type="button" class="item" data-course="${esc(c.id)}" ${c.id === courseId ? 'data-first aria-current="true"' : ''}>
      <span class="num">${i + 1}</span>${ratingIcon(c.rating)}<span class="nm">${esc(c.name)}<small>${RATINGS[c.rating].label}</small></span></button></li>`).join('')}</ul>
  </div>
  <div class="detail"><div class="body"></div><div class="foot">${btn('gear', `<span>Choose your gear</span>${ICON.next}`, 'primary')}</div></div>
</section>`;

  function bestRow(c: CourseInfo) {
    return (['ski', 'board'] as Discipline[]).map(d => {
      const b = host.bestScore(c.id, d);
      return `<span class="best-one"><small>${d === 'ski' ? 'Skis' : 'Board'}</small>${b ? `${medalIcon(b.medal)}<b>${fmtInt(b.score)}</b><span class="sr">${MEDAL_NAME[b.medal]}</span><em>${MEDAL_NAME[b.medal]}</em>` : '<em>Not ridden yet</em>'}</span>`;
    }).join('');
  }
  function paintCourse() {
    const c = course(), body = view.querySelector<HTMLElement>('.detail .body'); if (!c || !body) return;
    view.querySelectorAll<HTMLElement>('[data-course]').forEach(b => {
      const on = b.dataset.course === c.id;
      if (on) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
    });
    const stat = (k: string, v: string) => `<div><dt>${k}</dt><dd>${v}</dd></div>`;
    body.innerHTML = `
    <h3>${esc(c.name)}</h3>
    <p class="rating">${ratingIcon(c.rating)}<b>${RATINGS[c.rating].label}</b><span class="cond">${esc(c.conditions)}</span></p>
    ${c.ratingNote ? `<p class="note">${esc(c.ratingNote)}</p>` : ''}
    <p class="tagline">${esc(c.tagline)}</p>
    <div class="facts"><figure class="map"><canvas width="512" height="512" role="img" aria-label="Relief map with ${esc(c.name)} highlighted"></canvas><figcaption>N ↑</figcaption></figure>
      <dl>${stat('Length', dist(c.length))}${stat('Drop', height(c.drop))}${stat('Average slope', Math.round(c.avgDeg) + '°')}${stat('Steepest', Math.round(c.maxDeg) + '°')}</dl></div>
    <div class="profile">${profileSvg(c)}<p><span>Start</span><span>Finish</span></p></div>
    ${mode === 'free' ? '' : `<div class="best"><span class="lbl">Your best</span>${bestRow(c)}</div>`}`;
    drawMap(body.querySelector('canvas')!, host, c.id);
    body.scrollTop = 0;
  }
  function selectCourse(id: string) {
    if (id === courseId) return;
    courseId = id; host.previewCourse(id); paintCourse();
  }

  const gearHtml = () => `<section class="scr gear" aria-label="Choose your gear">
  <header>${backBtn()}<div><h2>Choose your gear</h2><p>${esc(mode === 'classic' ? MODES.classic[0] : course()?.name ?? '')}</p></div></header>
  <div class="wear"><div class="who"></div>${btn('ride', `<span>Ride</span>${ICON.next}`, 'primary', 'data-first')}</div>${mode === 'classic' ? `<div class="card code"><label for="mcode">Got a mountain code?</label><input id="mcode" maxlength="12" autocomplete="off" autocapitalize="characters" spellcheck="false">${btn('use-code', 'Use it')}<output>${host.bestDistance ? `Your furthest: ${metric() ? `${fmtInt(host.bestDistance)} m` : `${fmtInt(host.bestDistance * 3.28084)} ft`}` : 'A new mountain every time.'}</output></div>` : ''}</section>`;

  /** Name, colours and gear. Redrawn on its own so the button under the thumb never moves. */
  const whoHtml = () => { const l = host.look, r = RIDERS.find(q => q.id === l.rider)!; return `<div class="name"><button type="button" class="arrow" data-act="rider-prev" aria-label="Previous rider">${ICON.back}</button><p aria-live="polite"><b>${esc(r.name)}</b><small>${esc(r.line)}</small></p><button type="button" class="arrow" data-act="rider-next" aria-label="Next rider">${ICON.next}</button></div>
    <div class="ways" role="group" aria-label="Outfit color">${r.ways.map((w, i) => `<button type="button" data-act="way-${i}" aria-pressed="${i === l.colour}" aria-label="${esc(w.name)}"><i style="background:linear-gradient(115deg,${w.a} 52%,${w.b} 52%)"></i></button>`).join('')}<span>${esc(r.ways[l.colour].name)}</span></div>
    <div class="planks" role="group" aria-label="Skis or snowboard"><button type="button" data-act="pick-ski" aria-pressed="${l.disc === 'ski'}">${ICON.ski}<span><b>Skis</b><small>Quicker turns, steadier</small></span></button><button type="button" data-act="pick-board" aria-pressed="${l.disc === 'board'}">${ICON.board}<span><b>Snowboard</b><small>Deeper carves, faster spins</small></span></button></div>`; };
  function paintWho() { const w = view.querySelector('.who'); if (!w) return; const a = (document.activeElement as HTMLElement | null)?.dataset?.act, had = !!a && w.contains(document.activeElement); w.innerHTML = whoHtml(); if (had) w.querySelector<HTMLElement>(`[data-act="${a}"]`)?.focus(); }
  /** What was last asked for, while it loads. */
  let aim: Look | null = null, dressing: Promise<void> | null = null;
  function wear(l: Partial<Look>) {
    const want = aim = { ...(aim ?? host.look), ...l }, box = view.querySelector('.wear'), slow = setTimeout(() => box?.classList.add('busy'), 120);
    dressing = host.dress(want).then(ok => { clearTimeout(slow); if (aim !== want) return; aim = null; dressing = null; box?.classList.remove('busy'); discipline = host.look.disc; paintWho(); if (!ok) { const p = view.querySelector('.who .name small'); if (p) p.textContent = 'That rider could not load. Check your connection.'; } });
  }
  function step(k: number) { const i = RIDERS.findIndex(r => r.id === (aim ?? host.look).rider), r = RIDERS[(i + k + RIDERS.length) % RIDERS.length]; wear({ rider: r.id, colour: 0 }); }

  const pausedHtml = () => `<section class="scr paused" aria-label="Paused">
  <div class="slab"><h2>Paused</h2><p class="kicker">${esc(mode === 'classic' ? MODES.classic[0] : course()?.name ?? '')}</p>
  <nav class="menu">${btn('resume', 'Resume', 'primary', 'data-first')}${btn('restart', 'Restart')}${host.photo ? btn('photo', 'Take a photo') : ''}${btn('settings', 'Settings')}${btn('quit', 'Quit to menu')}</nav></div></section>`;

  function resultsHtml() {
    const r = result;
    if (!r) return '<section class="scr results"></section>';
    const c = host.mountain.courses.find(k => k.id === r.courseId);
    const tiers: Medal[] = ['bronze', 'silver', 'gold'];
    const next = c && tiers.find(t => r.score < c.medals[t as 'bronze']);
    const stat = (k: string, v: string) => `<div><dt>${k}</dt><dd>${v}</dd></div>`;
    return `<section class="scr results" aria-label="Results"><div class="slab">
  <div class="scroll">
    <p class="kicker">${esc(c?.name ?? '')} · ${r.discipline === 'ski' ? 'Skis' : 'Snowboard'}</p>
    <div class="headline">${medalIcon(r.medal)}<div><h2>${r.medal === 'none' ? 'Run complete' : MEDAL_NAME[r.medal] + ' medal'}</h2>
      <p class="score">${fmtInt(r.score)}</p>
      <p class="bestline">${r.isBest ? '<strong>New best</strong>' : `Best ${fmtInt(r.best)}`}</p></div></div>
    ${c ? `<ol class="tiers">${tiers.map(t => { const v = c.medals[t as 'bronze'], got = r.score >= v; return `<li class="${got ? 'got' : ''}">${medalIcon(got ? t : 'none')}<span>${MEDAL_NAME[t]}</span><b>${fmtInt(v)}</b><em>${got ? 'Earned' : 'Locked'}</em></li>`; }).join('')}</ol>
    <p class="togo">${next ? `${fmtInt(c.medals[next as 'bronze'] - r.score)} more for ${MEDAL_NAME[next].toLowerCase()}` : 'Every medal earned on this course'}</p>` : ''}
    <dl class="stats">${stat('Time', fmtTime(r.time))}${stat('Top speed', metric() ? `${Math.round(r.topSpeedKmh)} km/h` : `${Math.round(r.topSpeedKmh * 0.621371)} mph`)}${stat('Air time', r.airTime.toFixed(1) + ' s')}${stat('Best combo', fmtInt(r.bestCombo))}${stat('Near misses', String(r.nearMisses))}${stat('Crashes', String(r.crashes))}<div class="wide"><dt>Best trick</dt><dd>${esc(r.bestTrick || 'None yet')}</dd></div></dl>
  </div>
  <nav class="actions">${btn('again', 'Ride again', 'primary', 'data-first')}${btn('next', 'Next course')}${btn('menu', 'Menu')}</nav>
</div></section>`;
  }

  /* ---------- sheets: how to ride, settings, credits ---------- */
  const seg = (key: keyof Settings, opts: [string, string][]) => `<div class="seg" role="group">${opts.map(([v, l]) => `<button type="button" data-set="${key}" data-v="${v}" aria-pressed="${String(host.settings[key]) === v}">${l}</button>`).join('')}</div>`;
  const toggle = (key: 'muted' | 'reduceMotion', label: string) => `<button type="button" class="toggle" role="switch" data-toggle="${key}" aria-checked="${host.settings[key]}"><span>${label}</span><i></i><em>${host.settings[key] ? 'On' : 'Off'}</em></button>`;
  const slider = (key: 'music' | 'sfx', label: string) => `<label class="slider"><span>${label}</span><input type="range" min="0" max="1" step="0.1" value="${host.settings[key]}" data-range="${key}"><output>${Math.round(host.settings[key] * 100)}%</output></label>`;

  function sheetBody(s: Sheet): [string, string] {
    if (s === 'howto') return ['How to ride', `<div class="howto">${HOWTO.map(([what, k, g, t]) => `<section><h3>${what}</h3><dl><dt>Keyboard</dt><dd>${k}</dd><dt>Gamepad</dt><dd>${g}</dd><dt>Touch</dt><dd>${t}</dd></dl></section>`).join('')}</div>
      <p>Land lined up with the slope to keep your speed. Chain tricks to build a combo. A crash breaks it.</p>
      <p>In Classic Ski Free, gates, jumps and rails speed you up. That is the way to lose the yeti.</p>`];
    if (s === 'settings') return ['Settings', `
      <fieldset><legend>Graphics quality</legend>${seg('quality', [['auto', 'Auto'], ...((navigator as any).gpu && !matchMedia('(pointer: coarse)').matches ? [['cinematic', 'Cinematic']] as [string, string][] : []), ['ultra', 'Ultra'], ['medium', 'Medium'], ['mobile', 'Mobile']])}<p class="hint">Changing quality reloads the game. Cinematic is the most realistic look and needs a strong graphics card.</p></fieldset>
      ${slider('music', 'Music')}${slider('sfx', 'Sound effects')}${toggle('muted', 'Mute all sound')}
      <fieldset><legend>Speed units</legend>${seg('units', [['mph', 'mph'], ['kmh', 'km/h']])}</fieldset>
      ${toggle('reduceMotion', 'Reduce motion')}`];
    return ['Credits', `
      <h3>Mountain data</h3><ul>${host.mountain.attribution.map(a => `<li>${esc(a)}</li>`).join('')}<li>© OpenStreetMap contributors</li></ul>
      <h3>The game</h3><p>Ski4Free is built with three.js. Riders, sky, buildings, lifts and sound are original. Trees, rocks and surface textures build on free CC0 art from Poly Haven and ambientCG.</p>
      <p>This is an unofficial game. It is not affiliated with or endorsed by any of the resorts in it.</p>`];
  }
  function openSheet(s: Sheet) {
    sheet = s; sheetFrom = document.activeElement as HTMLElement | null;
    const [title, body] = sheetBody(s);
    sheetEl.innerHTML = `<div class="panel" role="dialog" aria-modal="true" aria-label="${title}"><header><h2>${title}</h2>${btn('close', `${ICON.close}<span>Close</span>`, 'ghost', 'data-first')}</header><div class="scroll">${body}</div></div>`;
    sheetEl.hidden = false; view.inert = true; hud.el.inert = true;
    focusFirst(sheetEl);
  }
  function closeSheet(refocus = true) {
    if (!sheet) return;
    sheet = null; sheetEl.hidden = true; sheetEl.textContent = ''; view.inert = false; hud.el.inert = false;
    if (refocus && sheetFrom?.isConnected) sheetFrom.focus({ preventScroll: true });
    sheetFrom = null;
  }
  function save(patch: Partial<Settings>) {
    // A fresh object, so the host can compare it with the old settings (quality changes reload).
    host.saveSettings({ ...host.settings, ...patch });
    applyMotion();
  }

  /* ---------- navigation ---------- */
  const focusFirst = (scope: HTMLElement) => (scope.querySelector<HTMLElement>('[data-first]') ?? scope.querySelector<HTMLElement>('button'))?.focus({ preventScroll: false });

  function show(s: Screen) {
    const was = screen;
    screen = s;
    closeSheet(false);
    applyMotion();
    if (s === 'ride') { if (was !== 'paused') hud.clear(); else hud.release(); }
    else hud.release();
    if ((s === 'title' || s === 'mode' || s === 'mountain') && was !== 'loading') host.previewCourse(null);
    if (s === 'course') { const has = (id = '') => host.mountain.courses.some(c => c.id === id); if (!has(courseId)) courseId = has(host.last.course) ? host.last.course! : host.mountain.courses[0]?.id ?? ''; if (courseId) host.previewCourse(courseId); }
    view.innerHTML = s === 'loading' ? loadingHtml() : s === 'title' ? titleHtml() : s === 'mode' ? modeHtml() : s === 'bottom' ? bottomHtml() : s === 'mountain' ? mountainHtml() : s === 'course' ? courseHtml()
      : s === 'results' && mode === 'classic' && caught ? caughtHtml() : s === 'gear' ? gearHtml() : s === 'paused' ? pausedHtml() : s === 'results' ? resultsHtml() : '';
    if (s === 'gear') { host.stage(true); paintWho(); } else if (was === 'gear') host.stage(false);
    syncLayers();
    (document.activeElement as HTMLElement | null)?.blur?.();
    if (s === 'loading') paintLoading();
    if (s === 'course') paintCourse();
    if (s !== 'ride' && s !== 'loading') focusFirst(view);
  }

  function back() {
    if (sheet) { host.sound('back'); closeSheet(); return; }
    const to: Partial<Record<Screen, Screen>> = { mode: 'title', mountain: 'mode', course: 'mountain', gear: mode === 'classic' ? 'mode' : 'course' };
    if (to[screen]) { host.sound('back'); show(to[screen]!); }
    else if (screen === 'paused' || screen === 'bottom') { host.sound('back'); host.resume(); }
    else if (screen === 'results') { host.sound('back'); toMenu(); }
  }
  function toMenu() { host.quitToMenu(); show('title'); }
  function ride(d: Discipline) { if (mode === 'classic') { useCode(); if (!chosen && view.querySelector<HTMLInputElement>('.code input')?.value.trim()) { host.sound('back'); return; } /* a mistyped code: say so instead of riding somewhere else */ } discipline = d; hud.setDiscipline(d); host.sound('start'); if (mode === 'classic') { host.startClassic(d, chosen); chosen = undefined; } else host.startRun(course().id, d, mode); }
  function pickMode(m: Mode) { mode = m; chosen = undefined; show(m === 'classic' ? 'gear' : 'mountain'); }

  const actions: Record<string, () => void> = {
    start: () => { const c = host.invite; host.invite = null; if (!c) return show('mode'); pickMode('classic'); const i = view.querySelector<HTMLInputElement>('.code input'); if (i) { i.value = c; useCode(); } },
    'mode-free': () => pickMode('free'), 'mode-score': () => pickMode('score'), 'mode-classic': () => pickMode('classic'),
    'use-code': useCode, 'new-mountain': () => host.startClassic(discipline),
    share: () => { const c = caught; if (!c) return; const url = `${location.origin}${location.pathname}?code=${encodeURIComponent(c.code)}`, out = view.querySelector('.code output'), text = `I got ${fmtInt(c.dist)} m before the yeti got me. Beat that on the same mountain:`; if (navigator.share) void navigator.share({ title: 'Ski4Free', text, url }).catch(() => {}); else void navigator.clipboard?.writeText(`${text} ${url}`).then(() => { if (out) out.textContent = 'Link copied.'; }, () => { if (out) out.textContent = url; }); },
    another: () => { host.quitToMenu(); show('course'); },
    install: () => { void installPrompt?.prompt(); installPrompt = null; paintInstall(); focusFirst(view); },
    howto: () => openSheet('howto'), settings: () => openSheet('settings'), credits: () => openSheet('credits'),

    gear: () => show('gear'),
    ride: () => { if (dressing) void dressing.then(() => { if (screen === 'gear' && !dressing) ride(host.look.disc); }); else ride(host.look.disc); }, 'pick-ski': () => wear({ disc: 'ski' }), 'pick-board': () => wear({ disc: 'board' }), 'rider-prev': () => step(-1), 'rider-next': () => step(1), 'way-0': () => wear({ colour: 0 }), 'way-1': () => wear({ colour: 1 }), 'way-2': () => wear({ colour: 2 }),
    resume: () => host.resume(), photo: () => host.photo?.(),
    restart: () => host.restart(),
    quit: toMenu, menu: toMenu,
    again: () => host.restart(),
    next: () => {
      const list = host.mountain.courses, i = list.findIndex(c => c.id === result?.courseId);
      courseId = list[(i + 1) % list.length].id; discipline = result?.discipline ?? discipline;
      hud.setDiscipline(discipline); host.startRun(courseId, discipline, mode);
    },
  };

  el.addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('button'); if (!b) return;
    const { act, set, v, toggle: tg, course: cid } = b.dataset;
    if (act === 'back') back();
    else if (act === 'close') back();
    else if (act === 'mountain') { host.sound('select'); void pickMountain(b.dataset.mountain!); }
    else if (act) { if (!act.startsWith('ride-')) host.sound('select'); actions[act]?.(); }
    else if (cid) { host.sound('select'); selectCourse(cid); }
    else if (set) {
      host.sound('select'); save({ [set]: v } as Partial<Settings>);
      b.parentElement!.querySelectorAll('button').forEach(o => o.setAttribute('aria-pressed', String(o === b)));
    } else if (tg) {
      const k = tg as 'muted' | 'reduceMotion', on = !host.settings[k];
      host.sound('select'); save({ [k]: on });
      b.setAttribute('aria-checked', String(on)); b.querySelector('em')!.textContent = on ? 'On' : 'Off';
    }
  });
  el.addEventListener('input', e => {
    const i = e.target as HTMLInputElement, k = i.dataset.range as 'music' | 'sfx' | undefined; if (!k) return;
    save({ [k]: Number(i.value) }); (i.nextElementSibling as HTMLElement).textContent = `${Math.round(Number(i.value) * 100)}%`;
  });
  // The game ignores arrow keys on inputs, so sliders pass up and down on here.
  el.addEventListener('keydown', e => {
    if (e.target instanceof HTMLInputElement && e.target.type === 'text' && e.key === 'Enter') { e.preventDefault(); useCode(); view.querySelector<HTMLElement>('[data-first]')?.focus(); return; }
    if (!(e.target instanceof HTMLInputElement) || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
    e.preventDefault(); nav(e.key === 'ArrowUp' ? 'up' : 'down');
  });
  // Moving focus along the course list selects, so the mountain camera follows.
  el.addEventListener('focusin', e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-course]');
    if (b && el.classList.contains('kb')) selectCourse(b.dataset.course!);
  });
  let hovered: Element | null = null;
  el.addEventListener('pointerover', e => {
    const b = (e.target as HTMLElement).closest('.view button, .sheet button');
    if (b && b !== hovered && e.pointerType === 'mouse') host.sound('hover');
    hovered = b;
  });
  addEventListener('pointerdown', () => el.classList.remove('kb'), true);
  addEventListener('keydown', e => { if (e.key === 'Tab') el.classList.add('kb'); }, true);

  /** Nearest control in the pressed direction, wrapping to the far side. */
  function move(dir: 'up' | 'down' | 'left' | 'right', scope: HTMLElement) {
    const all = [...scope.querySelectorAll<HTMLElement>('button, input')].filter(n => n.offsetParent !== null || n.getClientRects().length);
    const cur = document.activeElement as HTMLElement;
    if (!all.includes(cur)) { focusFirst(scope); return; }
    if (cur instanceof HTMLInputElement && cur.type === 'range' && (dir === 'left' || dir === 'right')) {
      if (dir === 'right') cur.stepUp(); else cur.stepDown();
      cur.dispatchEvent(new Event('input', { bubbles: true })); return;
    }
    const c = cur.getBoundingClientRect(), vert = dir === 'up' || dir === 'down', sign = dir === 'down' || dir === 'right' ? 1 : -1;
    let best: HTMLElement | null = null, score = Infinity, wrap: HTMLElement | null = null, far = 0;
    for (const n of all) {
      if (n === cur) continue;
      const r = n.getBoundingClientRect();
      const along = sign * (vert ? (r.top + r.bottom - c.top - c.bottom) / 2 : (r.left + r.right - c.left - c.right) / 2);
      const gap = vert ? Math.max(0, r.left - c.right, c.left - r.right) : Math.max(0, r.top - c.bottom, c.top - r.bottom);
      const off = vert ? Math.abs(r.left + r.right - c.left - c.right) / 2 : Math.abs(r.top + r.bottom - c.top - c.bottom) / 2;
      // Sideways moves only go to things on roughly the same row; otherwise they cross to the other column.
      // A control above or below that overlaps sideways is not "left" or "right" of this one.
      const clear = vert || gap === 0 || (sign > 0 ? r.left >= c.right : r.right <= c.left);
      if (along > 4 && clear) { const s = along + gap * 4 + off * 0.3; if (s < score) { score = s; best = n; } }
      else if (along < -4 && (vert || gap === 0) && -along - gap * 4 > far) { far = -along - gap * 4; wrap = n; }
    }
    let to = best ?? wrap;
    // Entering a row of options lands on the chosen one.
    const group = to?.closest('.seg');
    if (group && group !== cur.closest('.seg')) to = group.querySelector<HTMLElement>('[aria-pressed=true]') ?? to;
    if (to) { to.focus({ preventScroll: true }); to.scrollIntoView({ block: 'nearest', inline: 'nearest' }); host.sound('hover'); }
  }

  function nav(dir: 'up' | 'down' | 'left' | 'right' | 'accept' | 'back' | 'pause') {
    if (screen === 'loading') return;
    if (screen === 'ride') { if (dir === 'pause' || dir === 'back') host.pause(); return; }
    el.classList.add('kb');
    const scope = sheet ? sheetEl : view;
    if (dir === 'back') back();
    else if (dir === 'pause') { if (screen === 'paused' || screen === 'bottom') host.resume(); }
    else if (dir === 'accept') {
      if (screen === 'results' && performance.now() - resultAt < 500) return;
      const a = document.activeElement as HTMLElement | null;
      if (!a || !scope.contains(a)) focusFirst(scope);
      else if (a.dataset.course) { host.sound('select'); selectCourse(a.dataset.course); show('gear'); }
      else a.click();
    } else move(dir, scope);
  }

  applyMotion();
  show('loading');
  return {
    get screen() { return screen; },
    show,
    setLoading(f, label) { loadF = f; loadLabel = label; paintLoading(); },
    updateHud(h) { hud.update(h); },
    popup(p) { hud.popup(p); },
    message(t, k) { hud.message(t, k); }, standUp(over) { hud.standUp(over); }, trouble(t) { show('mode'); view.querySelector('.oops')!.textContent = t; },
    countdown(n) { hud.countdown(n); },
    results(r) {
      result = r; courseId = r.courseId; discipline = r.discipline; hud.setDiscipline(discipline); resultAt = performance.now();
      if (screen !== 'results') show('results');
      else { view.innerHTML = resultsHtml(); focusFirst(view); }
    },
    classicResults(r) { caught = r; discipline = r.discipline; mode = 'classic'; resultAt = performance.now(); show('results'); },
    setTouchVisible(v) { if (!v) hud.release(); touchWanted = v; syncLayers(); },
    nav,
  };
};
