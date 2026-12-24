// Prints how each course rides: feature spacing, air, crashes. Run: npx vitest run --config tools/check/flow.config.ts [-t course]
import { it } from 'vitest';
import { loadAssets } from '../../tests/helpers';
import { Bot } from '../../src/game/bot';
import { buildCourse, COURSE_ORDER } from '../../src/game/courses';
import { Rider } from '../../src/game/rider';
import { ScoreKeeper } from '../../src/game/score';
const a = loadAssets(), show = process.env.FULL;
for (const id of COURSE_ORDER) it(id, () => { const c = buildCourse(a, id), main = c.pieces.filter(p => !(p.piece.t === 'kicker' && p.piece.size === 'rail'));
  if (show) console.log(id, main.map(p => `${Math.round(p.piece.d)}${p.piece.t === 'kicker' ? 'k' + p.piece.size + (p.piece.side > 3 ? 'h' : '') : p.piece.t}${p.piece.lat ? (p.piece.lat < 0 ? '<' : '>') : ''}`).join(' '));
  for (const [name, disc, tricks, swing] of [['straight', 'ski', false, 0], ['straight', 'board', false, 0], ['weave', 'ski', false, 0.32], ['tricks', 'ski', true, 0.2], ['tricks', 'board', true, 0.2]] as const) {
    const r = new Rider(c.world, disc), s = new ScoreKeeper(disc), b = new Bot({ tricks, swing }), airs: string[] = [], cr: string[] = []; let big = 0, last = 0, gap = 0, took = 0; r.vx = Math.sin(r.yaw) * c.def.startSpeed; r.vz = Math.cos(r.yaw) * c.def.startSpeed; const seen = new Set<number>(); let feat = 0, fgap = 0, fat = 0;
    while (!r.finished && r.time < 500) { const m = r.mode; r.step(b.input(r)); if (m !== 'air' && (r.mode as string) === 'air') took = r.progress; s.update(r, 1 / 120); main.forEach((p, i) => { if (!seen.has(i) && r.progress >= p.piece.d) { seen.add(i); const t = r.time - feat; if (t > fgap) { fgap = t; fat = Math.round(p.piece.d); } feat = r.time; } }); for (const e of r.events) { s.handle(e, r); if (e.type === 'land' && e.airTime > 0.3) { if (e.airTime >= 0.8) { big++; gap = Math.max(gap, r.time - last); last = r.time; } if (show) airs.push(`${Math.round(took)}:${e.airTime.toFixed(1)}${e.quality[0]}`); } if (e.type === 'crash') cr.push(`${Math.round(r.progress)}${e.reason}`); } r.events.length = 0; }
    console.log(id.padEnd(17), name.padEnd(8), disc.padEnd(5), r.finished ? `${r.time.toFixed(0)}s` : 'DNF', 'air>=0.8s:', big, 'longest feature gap', fgap.toFixed(1) + 's@' + fat, 'top', (r.topSpeed * 2.237).toFixed(0) + 'mph', 'score', s.score, 'crashes', cr.join(',') || 0, airs.join(' ')); } });
