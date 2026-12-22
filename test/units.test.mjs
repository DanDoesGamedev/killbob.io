import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lab, run, bobCx, watch } from './helpers.mjs';
import { useTool } from '../src/sim.js';

const tools = { goomba: 9, goblin: 9, turret: 9, trap: 9, boulder: 9 };
const use = (g, id, dx) => { const r = useTool(g, id, bobCx(g) + dx, g.bob.y); assert.ok(r.ok, `${id}: ${r.reason}`); return r.hazard; };

test('goomba walks and turns at walls; touching it kills a Bob who cannot react', () => {
  const g = lab({ tools, abilities: [] });
  use(g, 'goomba', 150);
  run(g, 5);
  assert.deepEqual(g.outcome, { result: 'won', reason: 'goomba' });

  const far = lab({ tools, abilities: ['jump'] });
  const h = use(far, 'goomba', 700);
  h.dir = 1;
  run(far, 7);
  assert.equal(h.dir, -1, 'bumped the level edge and turned');
});

test('goomba: Bob backs off first; if it keeps coming he spends a pip to jump it', () => {
  const g = lab({ tools });
  g.bob.x += 200;
  use(g, 'goomba', 110);
  const moves = watch(g, 7, 'dodge').map(e => e.move);
  assert.equal(moves[0], 'instinct');
  assert.ok(moves.includes('jump'));
  assert.notEqual(g.bob.state, 'Dead');
});

test('goomba sandwich: with one on each side he cannot back off', () => {
  const g = lab({ tools });
  g.bob.x += 200;
  use(g, 'goomba', 90);
  g.tools.goomba.cooldown = 0;
  use(g, 'goomba', -80);
  assert.equal(watch(g, 1.2, 'dodge')[0]?.move, 'jump');
});

test('goblin charges, winds up and swings; the swing kills a Bob who cannot react', () => {
  const g = lab({ tools, abilities: [] });
  use(g, 'goblin', 170);
  const seen = [];
  run(g, 6, g => { seen.push(...g.events.map(e => e.type)); g.events.length = 0; });
  assert.ok(seen.includes('growl') && seen.includes('swing'));
  assert.deepEqual(g.outcome, { result: 'won', reason: 'goblin' });
});

test('turret stops and shoots only when Bob is in range; bullets kill', () => {
  const far = lab({ tools, abilities: [] });
  use(far, 'turret', 700);
  assert.equal(watch(far, 3, 'shot').length, 0);
  let shot = 0;
  for (const d of [120, 140, 160, 180, 200]) { const g = lab({ tools, abilities: [] }); use(g, 'turret', d); run(g, 5); shot += g.outcome?.reason === 'turret'; }
  assert.ok(shot >= 3, `shot in ${shot} of 5`);
});
