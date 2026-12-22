// Headless rules tests. Run: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { data, run, L, bobCx, DT, lab } from './helpers.mjs';
import { SKILL, planner, rng, winRate } from './bots.mjs';
import { abilitiesAt, unlockedBy, levelCode } from '../src/level.js';
import { createGame, step, useTool, validateData, pay, drain, overwhelmed } from '../src/sim.js';


test('data is valid', () => {
  assert.deepEqual(validateData(data), []);
});

test('every level: with no tools used, Bob reaches the exit alive', () => {
  data.levels.forEach((lv, i) => {
    if (!abilitiesAt(data, i).some(m => m.id === 'jump')) return; // before he can jump he just paces
    const g = run(createGame(data, i), 30);
    assert.deepEqual(g.outcome, { result: 'lost', reason: 'escaped' }, lv.id);
  });
});

test('Bob dodges a meteor he can see and pays stamina for it', () => {
  const g = lab();
  run(g, 0.5);
  assert.ok(useTool(g, 'meteor', bobCx(g) + 35, 0).ok);
  let staminaAfterDodge = null;
  run(g, 2.5, g => { if (staminaAfterDodge === null && g.bob.state === 'Dodge') staminaAfterDodge = g.bob.stamina; });
  assert.ok(staminaAfterDodge !== null, 'expected a dodge');
  assert.ok(staminaAfterDodge <= data.tunables.bob_stamina_max - 1 + 1e-6, 'a dodge costs stamina');
  assert.notEqual(g.bob.state, 'Dead');
});

test('Bob jumps a trap he can see', () => {
  const g = lab();
  run(g, 0.3);
  assert.ok(useTool(g, 'trap', bobCx(g) + 100, g.bob.y).ok);
  run(g, 3);
  assert.notEqual(g.bob.state, 'Dead');
  assert.ok(g.hazards.some(h => h.kind === 'trap' && h.x + h.w < g.bob.x), 'trap is behind him');
});

test('no abilities: Bob turns round at a ledge, like a lemming, and never leaves it', () => {
  const g = createGame(data, 0);
  assert.equal(g.moves.length, 0);
  let turns = 0;
  run(g, 20, g => { turns += g.events.filter(e => e.type === 'turn').length; g.events.length = 0; });
  assert.ok(turns >= 3, `turned ${turns} times`);
  assert.equal(g.outcome, null);
  assert.ok(g.bob.onGround);
});

test('abilities come from finished groups, not from the level', () => {
  const ids = i => abilitiesAt(data, i).map(m => m.id);
  assert.deepEqual(ids(0), []);
  assert.deepEqual(unlockedBy(data, 0).map(m => m.id), ['jump']);
  assert.deepEqual(ids(1), ['jump']);
  assert.ok(ids(2).includes('instinct'));
  assert.deepEqual(unlockedBy(data, 2), [], 'not the last level of its group');
  assert.equal(levelCode(data, 2), '1-3');
});

test('before survival instinct he runs under a meteor; after it he waits for free', () => {
  const play = i => {
    const g = createGame(data, i);
    run(g, 0.4);
    assert.ok(useTool(g, 'meteor', bobCx(g) + g.tun.bob_speed * 1.0, 0).ok);
    let waited = false;
    run(g, 2, g => { if (g.bob.state === 'Dodge' && g.bob.move.id === 'instinct') waited = true; });
    return { waited, dead: g.bob.state === 'Dead', stamina: g.bob.stamina };
  };
  assert.deepEqual(play(1), { waited: false, dead: true, stamina: 5 });
  assert.deepEqual(play(L('first-blood')), { waited: true, dead: false, stamina: 5 });
});

test('a tired Bob panics; blind panic walks into the trap', () => {
  const g = lab({ tun: { panic_flee_chance: 0 } });
  run(g, 0.3);
  g.bob.stamina = 0;
  assert.ok(useTool(g, 'trap', bobCx(g) + 80, g.bob.y).ok);
  let panicked = false;
  run(g, 3, g => { if (g.bob.state === 'Panic') panicked = true; });
  assert.ok(panicked);
  assert.deepEqual(g.outcome, { result: 'won', reason: 'trap' });
});

test('a tired Bob who flees runs away from the exit and survives', () => {
  const g = lab({ tun: { panic_flee_chance: 1 } });
  run(g, 0.3);
  g.bob.stamina = 0;
  assert.ok(useTool(g, 'trap', bobCx(g) + 80, g.bob.y).ok);
  let fled = false;
  run(g, 1.5, g => { if (g.bob.state === 'Panic' && g.bob.vx * g.bob.dir < 0) fled = true; });
  assert.ok(fled);
  assert.equal(g.outcome, null);
});

test('cooldowns: any use cools the others; chaining escalates', () => {
  const g = lab();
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
  const g = lab();
  assert.equal(g.bob.stamina, 5);
  assert.ok(pay(g, { stamina_cost: 2 }));
  assert.equal(g.bob.stamina, 3);
  assert.ok(pay(g, { stamina_cost: 0 }));
  assert.equal(g.bob.stamina, 3);
  for (let i = 0; i < 30; i++) drain(g, { stamina_cost: 0, stamina_per_s: 2 }, DT); // 0.5 s
  assert.ok(Math.abs(g.bob.stamina - 2) < 1e-6);
  g.bob.stamina = 1.5;
  assert.equal(pay(g, { stamina_cost: 2 }), false);
  assert.equal(g.bob.stamina, 1.5, 'nothing is spent on a move he cannot afford');
});

test('overwhelmed = cannot afford the cheapest triggered move; passives do not count', () => {
  const g = lab();
  g.moves = [{ id: 'p', stamina_cost: 0, trigger: [] }, { id: 'roll', stamina_cost: 2, trigger: ['trap'] }];
  g.bob.stamina = 1.9; assert.ok(overwhelmed(g));
  g.bob.stamina = 2; assert.ok(!overwhelmed(g));
});

test('uses run out per level', () => {
  const g = lab();
  for (let i = 0; i < g.level.tools.meteor; i++) { assert.ok(useTool(g, 'meteor', 300, 0).ok); g.tools.meteor.cooldown = 0; }
  assert.equal(useTool(g, 'meteor', 300, 0).reason, 'empty');
});

test('out of tools: the last meteor lands, then 3-2-1 and Bob wins', () => {
  const g = createGame(data, 0); // he can only pace, so nothing else ends it
  g.tools.meteor.uses = 1;
  assert.ok(useTool(g, 'meteor', g.map.w - 20, 0).ok); // far from Bob
  run(g, 0.5);
  assert.equal(g.countdown, null, 'waits while the meteor is in flight');
  while (g.hazards.length) step(g, DT);
  const from = g.time;
  run(g, 10);
  assert.deepEqual(g.outcome, { result: 'lost', reason: 'out_of_tools' });
  assert.ok(Math.abs(g.time - from - g.tun.out_of_tools_s) < 0.1);
});

test('stuck: a Bob who cannot move wins after a while even if you still have tools', () => {
  const g = createGame(data, 0);
  const c = Math.floor(bobCx(g) / g.T), r = g.map.spawn.r;
  for (const d of [-1, 1]) for (const up of [0, 1, 2]) g.map.tile[(r - up) * g.map.cols + c + d] = '#'; // walled in
  run(g, 30);
  assert.deepEqual(g.outcome, { result: 'lost', reason: 'stuck' });
  assert.ok(g.time > g.tun.stuck_s + g.tun.out_of_tools_s - 0.1);
});

test('same seed and same inputs give the same result', () => {
  const play = () => { const g = createGame(data, L('mind-the-gap'), 42); run(g, 30, planner(rng(3), SKILL.regular)); return [g.outcome, g.time.toFixed(4)]; };
  assert.deepEqual(play(), play());
});

// Kill criterion from the design: "a playtester wins every level with the first tool".
test('no single tool wins every level that offers it (from 1-3 on; 1-1 and 1-2 only teach the meteor)', () => {
  for (const tool of data.tools.map(t => t.id)) {
    const offers = data.levels.map((lv, i) => i).filter(i => i >= 2 && tool in data.levels[i].tools && Object.keys(data.levels[i].tools).length > 1);
    if (offers.length < 2) continue;
    const beats = offers.filter(i => winRate(i, r => planner(r, { ...SKILL.regular, only: [tool] }), 3) === 1);
    assert.ok(beats.length < offers.length, `${tool} alone wins ${beats.map(i => data.levels[i].id)}`);
  }
});

test('every level can be won by someone who plans', () => {
  data.levels.forEach((lv, i) => assert.ok(winRate(i, r => planner(r, SKILL.expert), 3) > 0, `${lv.id}: never won`));
});
