// Tiles that break, and tools that change the ground.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lab, run, bobCx, watch } from './helpers.mjs';
import { useTool, tileAt } from '../src/sim.js';

const soft = ['.'.repeat(30), '.'.repeat(30), '.'.repeat(30), '.'.repeat(30), '.'.repeat(30), '.S' + '.'.repeat(26) + 'E.', '#'.repeat(8) + '%'.repeat(12) + '#'.repeat(10), '#'.repeat(30)];

test('a meteor digs breakable ground and leaves solid ground alone', () => {
  const g = lab({ tiles: soft });
  assert.ok(useTool(g, 'meteor', 14.5 * 32, 0).ok);
  g.tools.meteor.cooldown = 0;
  assert.ok(useTool(g, 'meteor', 24.5 * 32, 0).ok);
  run(g, 1.5);
  assert.equal(tileAt(g, 14, 6), '.');
  assert.equal(tileAt(g, 14, 7), '#');
  assert.equal(tileAt(g, 24, 6), '#');
});

test('Bob copes with the hole: he climbs through it or the countdown ends it, never a soft-lock', () => {
  for (const cols of [[14], [13, 14], [10, 11, 12, 13, 14, 15, 16]]) {
    const g = lab({ tiles: soft, tools: { meteor: 1 } });
    for (const c of cols) g.map.tile[6 * g.map.cols + c] = '.';
    run(g, 60);
    assert.equal(g.outcome?.reason, 'escaped', `hole ${cols}`);
  }
  const g = lab({ tiles: soft, tools: { meteor: 1 } }); // an uncrossable, bottomless hole
  for (const r of [6, 7]) for (let c = 10; c < 16; c++) g.map.tile[r * g.map.cols + c] = '.';
  assert.ok(useTool(g, 'meteor', 25 * 32, 0).ok);
  run(g, 60);
  assert.equal(g.outcome?.reason, 'out_of_tools');
});
