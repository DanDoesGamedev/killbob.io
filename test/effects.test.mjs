// Eye candy stays eye candy.
import test from 'node:test';
import assert from 'node:assert/strict';
import { data, DT, lab, run } from './helpers.mjs';
import { useTool } from '../src/sim.js';
import { createFx, pace, shakeOffset, updateFx } from '../src/effects.js';

function watch(motion, looking = true) {
  const g = lab({ tools: { meteor: 9 }, abilities: [] }), fx = createFx(data), slowed = [];
  let most = 0;
  run(g, 6, g => { if (g.time > 0.4) useTool(g, 'meteor', g.bob.x + 90, g.bob.y); if (looking) { updateFx(fx, g, DT, motion); most = Math.max(most, Math.abs(shakeOffset(fx)[0])); slowed.push(pace(fx)); } g.events.length = 0; });
  g.events.push({ type: 'dead' }); updateFx(fx, g, DT, motion); slowed.push(pace(fx)); // the kill itself, which ends run()
  for (let i = 0; i < 6; i++) { g.events.length = 0; updateFx(fx, g, DT, motion); most = Math.max(most, Math.abs(shakeOffset(fx)[0])); }
  return { g, fx, most, slow: Math.min(...slowed) };
}
test('motion on: bangs shake, a kill slows time, and it all dies down', () => {
  const { g, fx, most, slow } = watch(true);
  assert.ok(most > 0 && slow < 1 && fx.list.length > 0);
  g.events.length = 0; g.bob.vx = 0;
  for (let t = 0; t < 2; t += DT) updateFx(fx, g, DT, true);
  assert.equal(fx.list.length, 0);
  assert.equal(pace(fx), 1);
  assert.deepEqual(shakeOffset(fx), [0, 0]);
});
test('motion off: no shake, no slow motion', () => {
  const { most, slow } = watch(false);
  assert.equal(most, 0);
  assert.equal(slow, 1);
});
test('watching the effects changes nothing in the game', () => {
  const a = watch(true, true).g, b = watch(true, false).g;
  assert.deepEqual([a.bob.x, a.bob.y, a.time, a.rng], [b.bob.x, b.bob.y, b.time, b.rng]);
});
