// Standalone UI preview with a mock host and a painted stand-in for the 3D mountain.
// ?s=title|mountain|course|gear|ride|paused|results|howto|settings|credits  &touch
import type { CourseInfo, HudState, Medal, Settings, UIHost } from '../../src/core/contracts';
import { createUI } from '../../src/ui';
import { Input } from '../../src/game/input';
import { COURSE_ORDER, MAMMOTH } from '../../src/game/courses';

const height = (x: number, z: number) => {
  const peak = (px: number, pz: number, h: number, r: number) => h * Math.exp(-((x - px) ** 2 + (z - pz) ** 2) / (r * r));
  return 200 + peak(0, -900, 750, 900) + peak(900, -300, 300, 500) + peak(-1000, -500, 350, 600) + 26 * Math.sin(x / 140) * Math.cos(z / 190) + 10 * Math.sin((x + z) / 55);
};
const spec: [number, number, number, number, number, number, number][] = [
  // length, drop, avg, max, start x, start z, bend
  [842, 123, 8, 14, 500, 200, 120], [988, 273, 16, 23, -100, -150, 150], [1800, 378, 12, 21, 500, -650, 260], [5100, 639, 7, 17, 0, -900, 1100], [1900, 541, 16, 32, -200, -900, -380], [1900, 566, 16, 48, 120, -880, 300], [1000, 417, 24, 42, -20, -910, -60],
];
const courses: CourseInfo[] = COURSE_ORDER.slice(0, 6).map((id, i) => {
  const d = MAMMOTH[id], [length, drop, avgDeg, maxDeg, sx, sz, bend] = spec[i];
  const line: CourseInfo['line'] = Array.from({ length: 80 }, (_, k) => { const t = k / 79, x = sx + bend * Math.sin(t * Math.PI) + 60 * Math.sin(t * 11), z = sz + t * Math.min(2400, length * 0.75); return [x, 900 - drop * (t + 0.09 * Math.sin(t * 9)), z, 14]; });
  return { id, name: d.name, tagline: d.tagline, rating: d.rating, ratingNote: d.ratingNote, conditions: d.conditions, length, drop, avgDeg, maxDeg, line, medals: { bronze: d.medals[0], silver: d.medals[1], gold: d.medals[2] } };
});

const params = new URLSearchParams(location.search);
const input = new Input();
const log: string[] = [];
const best: Record<string, { score: number; medal: Medal }> = { 'easy-rider:ski': { score: 15230, medal: 'gold' }, 'easy-rider:board': { score: 7400, medal: 'silver' }, 'broadway:ski': { score: 5120, medal: 'bronze' } };
const settings: Settings = { quality: 'auto', music: 0.6, sfx: 0.8, muted: false, reduceMotion: false, units: 'mph' };
const host: UIHost = {
  mountain: { id: 'mammoth', name: 'Mammoth Mountain', region: 'California', summitFt: 11053, verticalFt: 3100, attribution: ['Elevation and imagery: U.S. Geological Survey, 3DEP and The National Map'], courses },
  heightAt: height, bestScore: (c, d) => best[`${c}:${d}`] ?? null, settings,
  saveSettings: s => { Object.assign(settings, s); log.push('save ' + JSON.stringify(s)); },
  previewCourse: id => log.push('preview ' + id),
  startRun: (c, d) => { log.push(`start ${c} ${d}`); ride(); },
  pause: () => { log.push('pause'); input.riding = false; ui.show('paused'); },
  resume: () => { log.push('resume'); input.riding = true; ui.show('ride'); },
  restart: () => { log.push('restart'); ride(); },
  quitToMenu: () => { log.push('quit'); input.riding = false; },
  touch: input.touch, sound: n => log.push('sound ' + n),
};

const canvas = document.getElementById('view') as HTMLCanvasElement;
function paint() {
  const w = canvas.width = innerWidth, h = canvas.height = innerHeight, g = canvas.getContext('2d')!;
  const sky = g.createLinearGradient(0, 0, 0, h); sky.addColorStop(0, '#5fa4e6'); sky.addColorStop(0.55, '#dcefff'); g.fillStyle = sky; g.fillRect(0, 0, w, h);
  const poly = (pts: number[][], c: string) => { g.fillStyle = c; g.beginPath(); pts.forEach(([x, y], i) => i ? g.lineTo(x * w, y * h) : g.moveTo(x * w, y * h)); g.fill(); };
  poly([[0, 0.6], [0.2, 0.34], [0.34, 0.5], [0.55, 0.2], [0.72, 0.46], [0.86, 0.36], [1, 0.52], [1, 1], [0, 1]], '#c9d8f2');
  poly([[0.55, 0.2], [0.72, 0.46], [0.62, 0.62], [0.58, 0.4]], '#8fa6d8');
  poly([[0, 0.7], [0.3, 0.56], [0.6, 0.68], [1, 0.58], [1, 1], [0, 1]], '#f6f9ff');
  g.fillStyle = '#234a4a'; for (let i = 0; i < 90; i++) { const x = (i * 137.5 % 100) / 100 * w, y = (0.62 + (i * 53 % 37) / 100) * h, s = 6 + (i % 7) * 3; g.beginPath(); g.moveTo(x, y - s * 2); g.lineTo(x - s * 0.7, y); g.lineTo(x + s * 0.7, y); g.fill(); }
}
paint(); addEventListener('resize', paint);

const ui = createUI(document.getElementById('ui')!, host);
input.onNav = d => d === 'pause' ? (ui.screen === 'ride' ? host.pause() : ui.screen === 'paused' ? host.resume() : undefined) : ui.nav(d);
input.onRestart = () => host.restart();

const hud: HudState = { speedKmh: 74, score: 12480, pending: 1850, multiplier: 4, comboTime: 0.7, progress: 0.42, time: 47.3, charge: 0, airborne: false, airTime: 0, offCourse: false, elevationM: 2900 };
function ride() { input.riding = true; ui.show('ride'); ui.updateHud(hud); }
const results = () => ui.results({ courseId: 'broadway', discipline: 'ski', score: 14350, time: 71.4, medal: 'silver', best: 14350, isBest: true, topSpeedKmh: 96, airTime: 8.2, bestCombo: 6200, crashes: 1, nearMisses: 7, bestTrick: 'Cork 720 mute grab' });
Object.assign(window, { __ui: ui, __host: host, __log: log, __hud: hud, __results: results });

const touch = params.has('touch') || matchMedia('(pointer: coarse)').matches;
ui.setTouchVisible(touch);
ui.setLoading(0.62, 'Planting the forest');
const s = params.get('s') ?? 'title';
if (s !== 'loading') {
  ui.show('title');
  if (s === 'mountain' || s === 'gear' || s === 'course') { ui.show('course'); if (s !== 'course') ui.show(s); }
  if (s === 'ride') ride();
  if (s === 'paused') { ride(); host.pause(); }
  if (s === 'results') { ui.show('results'); results(); }
  if (s === 'howto' || s === 'settings' || s === 'credits') document.querySelector<HTMLElement>(`[data-act=${s}]`)!.click();
}
