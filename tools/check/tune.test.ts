// Tries variations of a run's layout and prints the best ones. RUNS=bear-mountain/geronimo,... npx vitest run tools/check/tune.test.ts --disable-console-intercept (put that option last: it swallows a file name after it)
import { it } from 'vitest';
import { Bot } from '../../src/game/bot'; import { buildCourse } from '../../src/game/courses'; import { LAYOUTS } from '../../src/game/layouts'; import { Rider } from '../../src/game/rider'; import { loadAssets, runBot } from '../../tests/helpers';
const runs = (process.env.RUNS ?? '').split(',').filter(Boolean);
it.skipIf(!runs.length)('tune', () => {
  let s = 11; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647, as: Record<string, any> = {};
  for (const q of runs) {
    const [m, id] = q.split('/'), a = as[m] ??= loadAssets(m), base = LAYOUTS[id][0], toks = base.seq.split(' ').filter(t => t !== '|'), best: [number, string][] = []; const t0 = Date.now();
    for (let n = 0; n < 60 && Date.now() - t0 < 18000; n++) {
      const l = [...toks]; if (n) { const from = n % 2 ? 1 : 0; for (let i = l.length - 1; i > from; i--) { const j = from + Math.floor(rnd() * (i - from + 1)); [l[i], l[j]] = [l[j], l[i]]; } if (rnd() < 0.6) l.splice(1 + Math.floor(rnd() * l.length), 0, ['rol', 'who', 'kM', 'kS'][Math.floor(rnd() * 4)]); }
      const seq = l.join(' ') + ' |'; LAYOUTS[id] = [{ from: base.from, seq }]; let cost = 0; const c = buildCourse(a, id), rails = c.pieces.filter(p => p.piece.t === 'kicker' && p.piece.size === 'rail').length, notes: string[] = [`${rails} rails`]; if (!rails) continue; cost += rails < 2 ? 2 : 0;
      for (const d of ['ski', 'board'] as const) { const r = new Rider(c.world, d), b = new Bot({ swing: 0 }), next = c.pieces.map(p => p.piece.d); let airs = 0, crash = 0, last = 0, gap = 0; r.vx = Math.sin(r.yaw) * c.def.startSpeed; r.vz = Math.cos(r.yaw) * c.def.startSpeed; while (!r.finished && r.time < 300) { r.step(b.input(r)); while (next.length && r.progress >= next[0]) { next.shift(); gap = Math.max(gap, r.time - last); last = r.time; } for (const e of r.events) { if (e.type === 'land' && e.airTime >= 0.8) airs++; if (e.type === 'crash') crash++; } r.events.length = 0; } cost += crash * 20 + Math.max(0, gap - 7) * 6 + Math.max(0, 7 - airs) * 3; notes.push(`${d} gap ${gap.toFixed(1)} airs ${airs}`); }
      if (cost < 6) for (const d of ['ski', 'board'] as const) { const o = runBot(a, id, d, true); cost += o.crashes.length * 1.5 + Math.max(0, o.maxSlow - 2) * 5 + (o.finished ? 0 : 50); notes.push(`${d} tricks ${o.crashes.length} falls slow ${o.maxSlow} score ${o.score}`); } else cost += 50;
      best.push([cost, seq + '   ' + notes.join(', ')]);
    }
    best.sort((x, y) => x[0] - y[0]); console.log(`TUNE ${id} (${best.length} tried)\n` + best.slice(0, 3).map(([c, t]) => `  ${c.toFixed(1)}  ${t}`).join('\n')); LAYOUTS[id] = [base];
  }
}, 110000);
