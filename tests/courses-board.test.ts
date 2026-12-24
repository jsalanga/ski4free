import { expect, it } from 'vitest';
import { COURSE_ORDER } from '../src/game/courses';
import { loadAssets, runBot } from './helpers';
const a = loadAssets();
for (const id of COURSE_ORDER) for (const tricks of [false, true]) it(`board finishes ${id}${tricks ? ' with tricks' : ''}`, () => {
  const r = runBot(a, id, 'board', tricks); console.log('board', id, tricks ? 'tricks' : '', JSON.stringify(r));
  expect(r.finished).toBe(true); expect(r.maxSlow).toBeLessThan(4); expect(r.minGap).toBeGreaterThan(-0.3); expect(r.crashes.length).toBeLessThan(tricks ? 8 : 4);
});
