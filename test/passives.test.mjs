// Passive abilities: they cost nothing and change his judgement or his numbers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lab, run, bobCx, watch } from './helpers.mjs';
import { useTool, step } from '../src/sim.js';

const BASE = ['jump', 'instinct', 'backstep'], D = '.'.repeat(30), H = '#'.repeat(30), FLOOR = '.S' + '.'.repeat(26) + 'E.';
const put = (row, c, s) => row.slice(0, c) + s + row.slice(c + s.length);
const GAP = [D, D, D, D, FLOOR, put(H, 12, '.'), put(H, 12, '.')];

test('+1 HP: takes a hit and carries on, then is as mortal as before', () => {
  const g = lab({ tiles: [H, H, H, H, FLOOR, H], abilities: ['jump', 'hp_1'] });
  assert.equal(g.bob.health, 2);
  const hits = [];
  while (!g.outcome && g.time < 30) { step(g, 1 / 60); useTool(g, 'boulder', bobCx(g) + 200, g.bob.y); g.bob.stamina = 0; hits.push(...g.events.filter(e => e.type === 'hit')); g.events.length = 0; }
  assert.equal(g.bob.state, 'Dead');
  assert.equal(hits.length, 2);
});

test('+1 HP: a fall costs a hit point and puts him back on good ground', () => {
  const g = lab({ tiles: [D, D, D, FLOOR, H, H], abilities: [...BASE, 'hp_1'], tools: { pit: 1, trap: 9 } });
  assert.ok(useTool(g, 'pit', 20.5 * 32, g.bob.y).ok);
  run(g, 60);
  assert.equal(g.bob.health, 1);
  assert.equal(g.outcome?.reason, 'escaped');
});

test('leg day: faster, all the time', () => {
  const time = abilities => run(lab({ abilities }), 60).time;
  assert.ok(Math.abs(time(BASE) / time([...BASE, 'leg_day']) - 1.15) < 0.03);
});

test('big brain: sees a trapdoor nobody showed him', () => {
  const play = abilities => { const g = lab({ tiles: [D, D, D, FLOOR, H, H], abilities, tools: { pit: 2 } }); useTool(g, 'pit', 20.5 * 32, g.bob.y); return run(g, 30).outcome?.reason; };
  assert.equal(play(BASE), 'fell');
  assert.equal(play([...BASE, 'big_brain']), 'escaped');
});

test('big brain: something waiting where he would land? He holds, but not for ever', () => {
  const play = abilities => { const g = lab({ tiles: GAP, abilities, tools: { trap: 2 } }); assert.ok(useTool(g, 'trap', 13.6 * 32, g.bob.y).ok); return watch(g, 20, 'hold').length; };
  assert.equal(play(BASE), 0);
  assert.equal(play([...BASE, 'big_brain']), 1);
});

test('big brain: takes the low road when the high one is baited', () => {
  // A platform across a dip that has a floor three tiles down and steps back up.
  const T = [D, D, D, FLOOR, put(H, 12, '.'), put(H, 12, '..'), put(H, 12, '...'), H];
  const lowest = abilities => { const g = lab({ tiles: T, abilities, tools: { trap: 2 } }); useTool(g, 'trap', 13.5 * 32, 3 * 32); let y = 0; run(g, 12, g => { y = Math.max(y, g.bob.y); }); return y; };
  assert.ok(lowest([...BASE, 'big_brain']) > lowest(BASE) + 60);
});

test('see the code: goes over the gap when your tools are cooling, waits while they are not', () => {
  const at = use => {
    const g = lab({ tiles: GAP, abilities: [...BASE, 'see_the_code'], tools: { meteor: 9 } });
    let over = null;
    run(g, 20, g => { if (use && bobCx(g) > 11 * 32 && bobCx(g) < 11.3 * 32) { g.tools.meteor.cooldown = 3; } if (over === null && bobCx(g) > 13 * 32) over = g.time; });
    return over;
  };
  const idle = at(false), busy = at(true);
  assert.ok(idle - busy > 2, `idle ${idle}, busy ${busy}`);
});

test('see the code: he looks at your cursor, so look away', () => {
  const g = lab({ tiles: GAP, abilities: [...BASE, 'see_the_code'], tools: { meteor: 9 } });
  g.cursor = { x: 0, y: 0 };
  assert.equal(watch(g, 20, 'hold').length, 0);
});
