import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lab, run, bobCx } from './helpers.mjs';
import { useTool } from '../src/sim.js';

const N = 34, D = '.'.repeat(N), H = '#'.repeat(N), FLOOR = '.S' + '.'.repeat(N - 4) + 'E.', ROPE = ['jump', 'instinct', 'rope_swing'];
const put = (row, c, s) => row.slice(0, c) + s + row.slice(c + s.length);
const gap = (n, hook = true) => [D, D, hook ? put(D, 11 + Math.floor(n / 2), 'o') : D, D, D, FLOOR, put(H, 12, '.'.repeat(n)), put(H, 12, '.'.repeat(n))];
const ends = (tiles, abilities) => run(lab({ tiles, abilities }), 60).outcome?.reason ?? 'never';

test('rope: swings over gaps nothing else crosses, but only where there is a hook', () => {
  for (const n of [4, 5, 6]) {
    assert.equal(ends(gap(n), ['jump']), 'never');
    assert.equal(ends(gap(n), ROPE), 'escaped', `gap of ${n}`);
    assert.equal(ends(gap(n, false), ROPE), 'never');
  }
});

test('rope: costs 2 pips, so a tired Bob turns back', () => {
  const g = lab({ tiles: gap(5), abilities: ROPE, tun: { stamina_regen: 0 } });
  g.bob.stamina = 1.5;
  run(g, 12);
  assert.notEqual(g.outcome?.reason, 'escaped');
});

test('rope: catches himself in a trapdoor under a hook', () => {
  const T = [D, D, put(D, 14, 'o'), D, D, FLOOR, H, H, H];
  const play = abilities => { const g = lab({ tiles: T, abilities, tools: { pit: 2 } }); assert.ok(useTool(g, 'pit', 12.5 * 32, g.bob.y).ok); run(g, 14); return g.outcome?.reason; };
  assert.equal(play(['jump']), 'fell');
  assert.equal(play(['jump', 'rope_swing']), 'escaped');
});
