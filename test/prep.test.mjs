import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lab, run, bobCx, DT } from './helpers.mjs';
import { useTool, step, noGoX } from '../src/sim.js';

const tick = (g, secs) => { for (let i = 0; i < secs / DT; i++) step(g, DT); };

test('setup: Bob arrives after prep_s; nothing moves until then', () => {
  const g = lab({ prep: true, tools: { trap: 9, goomba: 9 } }), x = bobCx(g);
  assert.ok(useTool(g, 'goomba', 600, g.bob.y).ok);
  const gx = g.hazards[0].x;
  tick(g, 9.8);
  assert.equal(bobCx(g), x); assert.equal(g.hazards[0].x, gx); assert.equal(g.time, 0);
  tick(g, 2);
  assert.ok(bobCx(g) > x + 80); assert.ok(g.hazards[0].x < gx);
});

test('setup: his first third is off limits until he is in', () => {
  const g = lab({ prep: true });
  const [lo, hi] = noGoX(g);
  assert.equal(useTool(g, 'trap', (lo + hi) / 2, g.bob.y).reason, 'invalid');
  assert.ok(useTool(g, 'trap', hi + 20, g.bob.y).ok);
  tick(g, 10.5);
  assert.equal(noGoX(g), null);
  assert.ok(useTool(g, 'trap', (lo + hi) / 2, g.bob.y).ok);
});

test('setup: holding skip runs the clock down; tools come back faster meanwhile', () => {
  const g = lab({ prep: true });
  useTool(g, 'trap', 700, g.bob.y);
  const cd = g.tools.trap.cooldown;
  tick(g, 0.2);
  assert.ok(Math.abs(cd - g.tools.trap.cooldown - 0.2 * g.tun.prep_cooldown_mult) < 0.1);
  g.skip = true; tick(g, 1);
  assert.ok(g.prep < 10 - g.tun.prep_skip_mult);
  g.skip = false; const left = g.prep; tick(g, 1);
  assert.ok(Math.abs(left - g.prep - 1) < 0.05);
});

test('setup comes with Work/Life Balance, and a level can switch it on or off', () => {
  assert.ok(lab({ abilities: ['jump', 'work_life'] }).prep > 0);
  assert.equal(lab({ abilities: ['jump', 'work_life'], prep: false }).prep, 0);
  assert.equal(lab().prep, 0);
});
