// A new player who only does what the prompts say must win every tutorial level.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { data, run, DT } from './helpers.mjs';
import { createGame, step, useTool } from '../src/sim.js';
import { createPrompts, notePromptEvents, duePrompt, advancePrompt, promptSpot } from '../src/prompts.js';

const TUTORIAL = data.levels.filter(l => l.group.startsWith('1'));

function followPrompts(i, seed, slow = 0) {
  const g = createGame(data, i, seed), p = createPrompts(g.level);
  for (let t = 0; t < 60 && !g.outcome; t += DT) {
    const pr = duePrompt(p, g);
    if (pr) {
      if (pr.do) { const s = promptSpot(pr, g); assert.ok(useTool(g, pr.do, s.x, s.y).ok, `${g.level.id}: prompt's tool can't be used there`); }
      advancePrompt(p);
      continue;
    }
    step(g, DT);
    notePromptEvents(p, g.events); g.events.length = 0;
  }
  return g;
}

for (const lv of TUTORIAL) {
  const i = data.levels.indexOf(lv);
  test(`${lv.id}: teaches with prompts`, () => assert.ok(lv.prompts?.length));
  if (!lv.prompts?.some(p => p.do)) continue;
  test(`${lv.id}: doing exactly what the prompts say kills Bob`, () => {
    for (const seed of [1, 2, 3, 4, 5]) assert.equal(followPrompts(i, seed).outcome?.result, 'won', `seed ${seed}`);
  });
}

test('1-5 is won by tunnel + boulder; in the open he jumps the same boulder', () => {
  const i = data.levels.findIndex(l => l.id === 'low-ceiling');
  const send = col => {
    const g = createGame(data, i, 3);
    while (g.bob.x < col * g.T) step(g, DT);
    assert.ok(useTool(g, 'boulder', g.bob.x + 200, g.bob.y).ok);
    run(g, 2.5);
    return g.bob.state;
  };
  assert.equal(send(9), 'Dead');
  assert.notEqual(send(1.5), 'Dead');
});
