// Bob's combat abilities, each against a Bob without it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lab, run, bobCx, watch } from './helpers.mjs';
import { useTool } from '../src/sim.js';

const BASE = ['jump', 'instinct', 'backstep'], D = '.'.repeat(30), H = '#'.repeat(30), FLOOR = '.S' + '.'.repeat(26) + 'E.';
const put = (row, c, s) => row.slice(0, c) + s + row.slice(c + s.length);
function drop(tool, d, abilities, tun = {}) {
  const g = lab({ abilities, tools: { [tool]: 2 }, tun });
  assert.ok(useTool(g, tool, bobCx(g) + d, g.bob.y).ok);
  return g;
}

test('stomp: squashes a goomba and keeps going; one pip', () => {
  for (let d = 130; d <= 260; d += 26) {
    const g = drop('goomba', d, [...BASE, 'stomp'], { stamina_regen: 0 });
    const s = watch(g, 5, 'squash');
    assert.equal(s[0]?.how, 'stomp', `goomba at ${d}`);
    assert.equal(g.bob.stamina, 4);
    assert.notEqual(g.bob.state, 'Dead');
  }
});

test('sword: stabs a goblin before it can swing, then stands still for a moment', () => {
  for (let d = 130; d <= 260; d += 26) {
    const g = drop('goblin', d, [...BASE, 'sword']);
    let still = 0, how = null;
    run(g, 6, g => { if (g.bob.act?.kind === 'lunge' && g.bob.vx === 0) still += 1 / 60; how ??= g.events.find(e => e.type === 'squash')?.how; });
    assert.equal(how, 'sword', `goblin at ${d}`);
    assert.ok(Math.abs(still - g.tun.sword_recover_s) < 0.05, `recovered for ${still}`);
  }
});

test('sword: too tired to use it', () => {
  const g = drop('goblin', 160, [...BASE, 'sword'], { stamina_regen: 0 });
  g.bob.stamina = 0;
  run(g, 6);
  assert.equal(g.bob.state, 'Dead');
});

test('deflect: sends bullets back at the turret', () => {
  const play = abilities => { const g = drop('turret', 260, abilities, { bob_health: 9 }); const how = watch(g, 8, 'squash')[0]?.how; return [how, 9 - g.bob.health]; };
  const [how, hits] = play([...BASE, 'deflect']);
  assert.equal(how, 'deflect');
  const [, without] = play([]);
  assert.ok(hits < without, `${hits} hits with, ${without} without`);
});

test('smash: breaks a boulder when fresh; jumps it when tired', () => {
  const play = stamina => {
    const out = [];
    for (let d = 200; d <= 280; d += 20) {
      const g = drop('boulder', d, [...BASE, 'smash'], { stamina_regen: 0 });
      g.bob.stamina = stamina;
      const s = watch(g, 5, 'squash');
      out.push([s[0]?.how, g.bob.state === 'Dead', g.bob.stamina].join());
    }
    return [...new Set(out)];
  };
  assert.deepEqual(play(5), ['smash,false,3']);
  assert.deepEqual(play(2.5), [',false,1.5']);
});

test('smash: goes through a cracked wall', () => {
  const T = [H, H, H, H, H, put(FLOOR, 12, '%%'), H];
  assert.equal(run(lab({ tiles: T, abilities: [...BASE, 'smash'] }), 60).outcome?.reason, 'escaped');
});

test('mining: digs through cracked rock and girders, not solid rock', () => {
  const wall = ch => [H, H, H, H, H, put(FLOOR, 12, ch.repeat(3)), H];
  const ends = (tiles, abilities) => run(lab({ tiles, abilities }), 60).outcome?.reason ?? 'never';
  assert.equal(ends(wall('%'), BASE), 'never');
  assert.equal(ends(wall('%'), [...BASE, 'mining']), 'escaped');
  assert.equal(ends(wall('#'), [...BASE, 'mining']), 'never');
  const g = lab({ tiles: [H, H, H, H, H, FLOOR, H], abilities: [...BASE, 'mining'], tools: { girder: 2 } });
  assert.ok(useTool(g, 'girder', bobCx(g) + 200, g.bob.y).ok);
  run(g, 12);
  assert.equal(g.outcome?.reason, 'escaped');
});
