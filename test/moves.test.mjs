// Bob's movement abilities: each one costs what bob.json says and gets him past something that stops a Bob without it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lab, run, bobCx, watch } from './helpers.mjs';
import { useTool } from '../src/sim.js';

const D = '.'.repeat(30), H = '#'.repeat(30), BASE = ['jump', 'instinct', 'backstep'];
const FLOOR = '.S' + '.'.repeat(26) + 'E.';
const ends = (tiles, abilities, tun = {}) => run(lab({ tiles, abilities, tun }), 60).outcome?.reason ?? 'never';
const put = (row, c, s) => row.slice(0, c) + s + row.slice(c + s.length);

test('slide: a low barrier in a tunnel stops him until he can slide; it costs a pip', () => {
  const T = [H, H, H, put(FLOOR, 12, '='), H];
  assert.equal(ends(T, BASE), 'never');
  assert.equal(ends(T, [...BASE, 'slide']), 'escaped');
  const g = lab({ tiles: T, abilities: [...BASE, 'slide'], tun: { stamina_regen: 0 } });
  run(g, 60);
  assert.equal(g.bob.stamina, 4);
  assert.equal(g.bob.h, g.tun.bob_h, 'stood up again');
});

test('slide: under an axe, under a boulder at head height', () => {
  const T = [H, H, D, FLOOR, H];
  for (let d = 100; d < 240; d += 20) {
    const g = lab({ tiles: T, abilities: ['jump', 'slide'], tools: { axe: 1 } });
    assert.ok(useTool(g, 'axe', bobCx(g) + d, g.bob.y).ok);
    run(g, 5);
    assert.notEqual(g.bob.state, 'Dead', `axe at ${d}`);
  }
});

test('gaps: 1 tile is free; 2 need double jump or sprint; 3 to 4 need both', () => {
  const gap = n => [D, D, D, D, FLOOR, put(H, 12, '.'.repeat(n))];
  assert.equal(ends(gap(1), BASE), 'escaped');
  assert.equal(ends(gap(2), BASE), 'never');
  assert.equal(ends(gap(2), [...BASE, 'double_jump']), 'escaped');
  assert.equal(ends(gap(2), [...BASE, 'sprint']), 'escaped');
  assert.equal(ends(gap(4), [...BASE, 'sprint']), 'never');
  assert.equal(ends(gap(4), [...BASE, 'sprint', 'double_jump']), 'escaped');
});

test('double jump: saves him from the meteor on his landing', () => {
  const T = [D, D, D, D, D, D, D, D, FLOOR, put(H, 8, '.'), put(H, 8, '.')];
  const play = abilities => {
    let dead = 0;
    for (let x = 9; x <= 10; x += 0.25) {
      const g = lab({ tiles: T, abilities, tools: { meteor: 1 }, tun: { bob_think_ms: 350 } });
      while (bobCx(g) < 7.1 * 32) run(g, 1 / 60);
      useTool(g, 'meteor', x * 32, 0);
      run(g, 3);
      dead += g.bob.state === 'Dead';
    }
    return dead;
  };
  const without = play(BASE), withIt = play([...BASE, 'double_jump']);
  assert.ok(without >= 3, `kills without: ${without} of 5`);
  assert.ok(withIt < without, `kills with: ${withIt}`);
});

test('wall run: up a wall he cannot jump, for a pip', () => {
  const wall = n => [...Array(6 - n).fill(D), ...Array(n - 1).fill(put(D, 12, '####')), put(FLOOR, 12, '####'), H];
  assert.equal(ends(wall(4), BASE), 'never');
  assert.equal(ends(wall(4), [...BASE, 'wall_run']), 'escaped');
});

test('wall kick: up a shaft too tall to run', () => {
  const T = [D, D, ...Array(7).fill(put(put(D, 9, '#'), 12, '###')), put(D, 12, '###'), put(FLOOR, 12, '###'), H];
  assert.equal(ends(T, [...BASE, 'wall_run']), 'never');
  assert.equal(ends(T, [...BASE, 'wall_kick']), 'escaped');
});

test('wall kick: catches himself in a trapdoor', () => {
  const T = [D, D, D, D, FLOOR, H, H, H];
  const play = abilities => { const g = lab({ tiles: T, abilities, tools: { pit: 2 } }); useTool(g, 'pit', bobCx(g) + 310, g.bob.y); run(g, 12); return g.outcome?.reason; };
  assert.equal(play(BASE), 'fell');
  assert.notEqual(play([...BASE, 'wall_kick']), 'fell');
});

test('sprint: outruns a charging goblin and drains while held', () => {
  const g = lab({ abilities: [...BASE, 'sprint'], tools: { goblin: 2 } });
  g.bob.x += 220;
  assert.ok(useTool(g, 'goblin', bobCx(g) - 130, g.bob.y).ok);
  g.hazards[0].dir = 1;
  let low = 5;
  run(g, 5, g => { low = Math.min(low, g.bob.stamina); });
  assert.ok(low < 4, `lowest stamina ${low}`);
  assert.notEqual(g.bob.state, 'Dead');
});

test('roll: 2 pips, untouchable for a moment; under 2 pips he is hit', () => {
  const T = [H, H, H, FLOOR, H];
  const play = stamina => {
    const g = lab({ tiles: T, abilities: [...BASE, 'roll'], tools: { boulder: 1 }, tun: { stamina_regen: 0 } });
    g.bob.x += 120; g.bob.stamina = stamina;
    assert.ok(useTool(g, 'boulder', bobCx(g) + 200, g.bob.y).ok);
    run(g, 3);
    return [g.bob.state === 'Dead', g.bob.stamina];
  };
  assert.deepEqual(play(5), [false, 3]);
  assert.equal(play(1.9)[0], true);
});
