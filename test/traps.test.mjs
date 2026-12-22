import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lab, run, bobCx, watch } from './helpers.mjs';
import { useTool, tileAt } from '../src/sim.js';

const tools = { pit: 9, girder: 9, plate: 9, vent: 9, axe: 9, meteor: 9 };
const use = (g, id, dx, dy = 0) => useTool(g, id, bobCx(g) + dx, g.bob.y + dy);
// A corridor two tiles high under a solid roof.
const HALL = ['#'.repeat(30), '#'.repeat(30), '#'.repeat(30), '#'.repeat(30), '.'.repeat(30), '.S' + '.'.repeat(26) + 'E.', '#'.repeat(30)];

test('pit: he falls through one he did not see being set', () => {
  const g = lab({ tools });
  assert.ok(use(g, 'pit', 310).ok); // out of sight
  run(g, 8);
  assert.deepEqual(g.outcome, { result: 'won', reason: 'fell' });
});
test('pit: he jumps one he watched you set', () => {
  const g = lab({ tools });
  assert.ok(use(g, 'pit', 120).ok);
  run(g, 5);
  assert.equal(g.outcome, null);
  assert.ok(g.bob.x > 200);
});
test('girder: too tall to jump, so he turns back; it crumbles and he goes on', () => {
  const g = lab({ tools });
  assert.ok(use(g, 'girder', 130).ok);
  const turned = watch(g, 5, 'turn').length;
  assert.ok(turned >= 1);
  const c = Math.floor((bobCx(lab({ tools })) + 130) / g.T);
  assert.equal(tileAt(g, c, 5), 'g');
  run(g, 60);
  assert.equal(g.outcome?.reason, 'escaped');
  assert.equal(tileAt(g, c, 5), '.');
});
test('girder: cannot be put on top of Bob', () => {
  assert.equal(use(lab({ tools }), 'girder', 0).reason, 'invalid');
});
test('spike plate: safe to run over, bites if he is made to stop on it', () => {
  const a = lab({ tools });
  assert.ok(use(a, 'plate', 128).ok);
  run(a, 4);
  assert.equal(a.outcome, null);

  const b = lab({ tools });
  assert.ok(use(b, 'plate', 128).ok);               // drop a meteor past it as he gets there: a beat later he stops dead, on the plate
  const plate = b.hazards[0];
  let done = false;
  run(b, 5, g => {
    if (done || g.tools.meteor.cooldown > 0 || plate.x - g.bob.x > 30) return;
    done = useTool(g, 'meteor', plate.x + plate.w / 2 + 40, 0).ok;
  });
  assert.deepEqual(b.outcome, { result: 'won', reason: 'plate' });
});
test('flame vent: with instinct he waits for the gap; without it he runs into the fire sooner or later', () => {
  const g = lab({ tools });
  assert.ok(use(g, 'vent', 150).ok);
  run(g, 40);
  assert.equal(g.outcome?.reason, 'escaped');
  let burnt = 0;
  for (let d = 100; d < 260; d += 20) { const n = lab({ tools, abilities: ['jump'] }); use(n, 'vent', d); run(n, 12); burnt += n.outcome?.reason === 'vent'; }
  assert.ok(burnt >= 2, `burnt ${burnt} of 8`);
});
test('axe: ceiling only, never reaches the floor, kills a Bob who runs through at the wrong time', () => {
  assert.equal(use(lab({ tools }), 'axe', 150).reason, 'invalid', 'open sky');
  const g = lab({ tiles: HALL, tools });
  const r = use(g, 'axe', 150);
  assert.ok(r.ok);
  let low = 0;
  run(g, 3, () => { low = Math.max(low, r.hazard.y + r.hazard.h); });
  assert.ok(low <= 6 * 32 - 16, `blade bottom at ${low}`);
  let cut = 0;
  for (let d = 100; d < 260; d += 20) { const n = lab({ tiles: HALL, tools, abilities: ['jump'] }); use(n, 'axe', d); run(n, 12); cut += n.outcome?.reason === 'axe'; }
  assert.ok(cut >= 2, `cut ${cut} of 8`);
});
