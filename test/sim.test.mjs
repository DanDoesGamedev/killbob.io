// Headless rules tests. Run: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createGame, step, useTool, validateData, pay, drain, overwhelmed } from '../src/sim.js';

const load = f => JSON.parse(readFileSync(new URL(`../data/${f}`, import.meta.url), 'utf8'));
const data = { tunables: load('tunables.json'), tools: load('tools.json'), levels: load('levels.json'), bob: load('bob.json') };
const DT = 1 / 120;
const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8];

function run(g, secs, onTick) {
  for (let i = 0; i < secs / DT && !g.outcome; i++) { onTick?.(g); step(g, DT); }
  return g;
}
const bobCx = g => g.bob.x + g.bob.w / 2;

// Simple "player" aims: lead Bob so each tool reaches him if he doesn't react.
function aim(g, id) {
  const b = g.bob, t = g.tun, dir = g.exitDir, kind = g.tools[id].def.kind;
  if (kind === 'meteor') {
    const tti = g.tools[id].def.telegraph_ms / 1000 + b.y / t.meteor_fall_speed;
    return [bobCx(g) + dir * t.bob_speed * tti, b.y];
  }
  if (kind === 'trap') return [bobCx(g) + dir * (t.bob_speed * g.tools[id].def.telegraph_ms / 1000 + 30), b.y + b.h / 2];
  return [dir > 0 ? g.map.w - 1 : 1, b.y + b.h / 2]; // boulder from the side he's running to
}
function bot(ids) {
  return g => {
    for (const id of ids) {
      const s = g.tools[id];
      if (s && s.uses > 0 && s.cooldown <= 0 && useTool(g, id, ...aim(g, id)).ok) return;
    }
  };
}

test('data is valid', () => {
  assert.deepEqual(validateData(data), []);
});

test('every level: with no tools used, Bob reaches the exit alive', () => {
  data.levels.forEach((lv, i) => {
    const g = run(createGame(data, i), 30);
    assert.deepEqual(g.outcome, { result: 'lost', reason: 'escaped' }, lv.id);
  });
});

test('Bob dodges a meteor he can see and pays stamina for it', () => {
  const g = createGame(data, 0);
  run(g, 0.5);
  assert.ok(useTool(g, 'meteor', bobCx(g) + 60, 0).ok);
  let staminaAfterDodge = null;
  run(g, 2.5, g => { if (staminaAfterDodge === null && g.bob.state === 'Dodge') staminaAfterDodge = g.bob.stamina; });
  assert.ok(staminaAfterDodge !== null, 'expected a dodge');
  assert.ok(staminaAfterDodge <= data.tunables.bob_stamina_max - 1 + 1e-6, 'a dodge costs stamina');
  assert.notEqual(g.bob.state, 'Dead');
});

test('Bob jumps a trap he can see', () => {
  const g = createGame(data, 0);
  run(g, 0.3);
  assert.ok(useTool(g, 'trap', bobCx(g) + 100, g.bob.y).ok);
  run(g, 3);
  assert.notEqual(g.bob.state, 'Dead');
  assert.ok(g.hazards.some(h => h.kind === 'trap' && h.x + h.w < g.bob.x), 'trap is behind him');
});

test('a tired Bob panics; blind panic walks into the trap', () => {
  const g = createGame(data, 0, 1, { panic_flee_chance: 0 });
  run(g, 0.3);
  g.bob.stamina = 0;
  assert.ok(useTool(g, 'trap', bobCx(g) + 80, g.bob.y).ok);
  let panicked = false;
  run(g, 3, g => { if (g.bob.state === 'Panic') panicked = true; });
  assert.ok(panicked);
  assert.deepEqual(g.outcome, { result: 'won', reason: 'trap' });
});

test('a tired Bob who flees runs away from the exit and survives', () => {
  const g = createGame(data, 0, 1, { panic_flee_chance: 1 });
  run(g, 0.3);
  g.bob.stamina = 0;
  assert.ok(useTool(g, 'trap', bobCx(g) + 80, g.bob.y).ok);
  let fled = false;
  run(g, 1.5, g => { if (g.bob.state === 'Panic' && g.bob.vx * g.exitDir < 0) fled = true; });
  assert.ok(fled);
  assert.equal(g.outcome, null);
});

test('cooldowns: any use cools the others; chaining escalates', () => {
  const g = createGame(data, 0);
  const t = data.tunables;
  assert.ok(useTool(g, 'meteor', 300, 0).ok);
  assert.equal(useTool(g, 'boulder', 600, 300).reason, 'cooldown');
  assert.equal(g.tools.boulder.cooldown, t.shared_cooldown);
  run(g, t.shared_cooldown + 0.05);
  assert.ok(useTool(g, 'boulder', 600, 300).ok);
  assert.ok(Math.abs(g.tools.boulder.cooldown - (g.tools.boulder.def.cooldown + t.cooldown_escalation)) < 1e-9);
  assert.ok(g.tools.trap.cooldown >= t.shared_cooldown + t.cooldown_escalation - 1e-9);
});

test('stamina: 5 pips; costs come from the move row (roll 2, sprint 1 per 0.5 s, passive 0)', () => {
  const g = createGame(data, 0);
  assert.equal(g.bob.stamina, 5);
  assert.ok(pay(g, { stamina_cost: 2 }));
  assert.equal(g.bob.stamina, 3);
  assert.ok(pay(g, { stamina_cost: 0 }));
  assert.equal(g.bob.stamina, 3);
  for (let i = 0; i < 60; i++) drain(g, { stamina_cost: 0, stamina_per_s: 2 }, DT); // 0.5 s
  assert.ok(Math.abs(g.bob.stamina - 2) < 1e-6);
  g.bob.stamina = 1.5;
  assert.equal(pay(g, { stamina_cost: 2 }), false);
  assert.equal(g.bob.stamina, 1.5, 'nothing is spent on a move he cannot afford');
});

test('overwhelmed = cannot afford the cheapest triggered move; passives do not count', () => {
  const g = createGame(data, 0);
  g.moves = [{ id: 'p', stamina_cost: 0, trigger: [] }, { id: 'roll', stamina_cost: 2, trigger: ['trap'] }];
  g.bob.stamina = 1.9; assert.ok(overwhelmed(g));
  g.bob.stamina = 2; assert.ok(!overwhelmed(g));
});

test('uses run out per level', () => {
  const g = createGame(data, 0);
  for (let i = 0; i < data.levels[0].tools.meteor; i++) { assert.ok(useTool(g, 'meteor', 300, 0).ok); g.tools.meteor.cooldown = 0; }
  assert.equal(useTool(g, 'meteor', 300, 0).reason, 'empty');
});

test('out of tools with nothing left to hit Bob = lose', () => {
  const g = createGame(data, 0);
  for (const id of Object.keys(g.tools)) g.tools[id].uses = 0;
  g.tools.meteor.uses = 1;
  assert.ok(useTool(g, 'meteor', g.map.w - 20, 0).ok); // far from Bob
  run(g, 3);
  assert.deepEqual(g.outcome, { result: 'lost', reason: 'out_of_tools' });
});

test('same seed and same inputs give the same result', () => {
  const play = () => { const g = createGame(data, 1, 42); run(g, 30, bot(['meteor', 'boulder', 'trap'])); return [g.outcome, g.time.toFixed(4)]; };
  assert.deepEqual(play(), play());
});

// Kill criterion from the design: "a playtester wins every level with the first tool".
// These bots are crude timing scripts, so they check for broken tools, not for balance.
const ORDERS = [['trap', 'meteor', 'boulder'], ['meteor', 'boulder', 'trap'], ['boulder', 'meteor', 'trap']];
const wins = (i, ids, seed) => run(createGame(data, i, seed), 30, bot(ids)).outcome?.result === 'won';

test('no single tool wins every level', () => {
  for (const tool of data.tools.map(t => t.id)) {
    const winsAll = data.levels.every((lv, i) => !(tool in lv.tools) || SEEDS.some(s => wins(i, [tool], s)));
    assert.ok(!winsAll, `${tool} alone wins every level`);
  }
});

test('every level can be won by mixing tools, and Bob dodges before he dies', () => {
  data.levels.forEach((lv, i) => {
    assert.ok(ORDERS.some(o => SEEDS.some(s => wins(i, o, s))), `${lv.id}: no mixed bot wins`);
    const g = createGame(data, i, 1);
    let dodges = 0;
    run(g, 30, g => { bot(ORDERS[0])(g); dodges += g.events.filter(e => e.type === 'dodge').length; g.events.length = 0; });
    assert.ok(dodges >= 1, `${lv.id}: Bob never dodged`);
  });
});
