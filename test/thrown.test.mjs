import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lab, run, bobCx, watch } from './helpers.mjs';
import { useTool, poke, step } from '../src/sim.js';
import { DT } from './helpers.mjs';

const tools = { sheep: 9, banana: 9 };
const PEN = ['.'.repeat(30), '.'.repeat(30), '.S' + '.'.repeat(26) + 'E.', '#'.repeat(30)];
const boom = (g, limit = 20) => { while (g.time < limit) { step(g, DT); const e = g.events.find(e => e.type === 'explode'); g.events.length = 0; if (e) return g.time; } return null; };

test('sheep: goes off by itself after 15 s, or 5 s after you tap it', () => {
  const idle = lab({ tools, abilities: [], tun: { bob_health: 99 } });
  assert.ok(useTool(idle, 'sheep', 600, idle.bob.y).ok);
  assert.ok(Math.abs(boom(idle) - 15.4) < 0.1);

  const g = lab({ tools, abilities: [], tun: { bob_health: 99 } });
  const h = useTool(g, 'sheep', 600, g.bob.y).hazard;
  run(g, 1);
  assert.ok(poke(g, h.x + 12, h.y + 9));
  assert.equal(poke(g, h.x + 12, h.y + 9), false, 'already lit');
  assert.ok(Math.abs(boom(g) - 6) < 0.1);
});

test('sheep turns at walls and never leaves the level', () => {
  const g = lab({ tiles: PEN, tools, abilities: [], tun: { bob_health: 99 } });
  const h = useTool(g, 'sheep', 600, g.bob.y).hazard, dirs = new Set();
  run(g, 14, () => { dirs.add(h.dir); assert.ok(h.x >= 0 && h.x + h.w <= g.map.w); });
  assert.equal(dirs.size, 2);
});

test('banana rain: 3 to 5 bananas near Bob, each a small blast', () => {
  for (let seed = 1; seed < 9; seed++) {
    const g = lab({ tools, seed, tun: { bob_health: 99 } });
    run(g, 2);
    const x = bobCx(g);
    assert.ok(useTool(g, 'banana', 0, 0).ok);
    const booms = watch(g, 4, 'explode');
    assert.ok(booms.length >= 3 && booms.length <= 5, `${booms.length} bananas`);
    for (const b of booms) assert.ok(Math.abs(b.x - x) < g.tun.banana_spread_px + g.tun.bob_speed);
  }
});

test('blasts: Bob clears out of one he can see coming, unless he is spent', () => {
  let alive = 0, dead = 0;
  for (let seed = 1; seed <= 40; seed++) for (const tired of [false, true]) {
    const g = lab({ tools, seed, tun: tired ? { stamina_regen: 0 } : {} });
    if (tired) g.bob.stamina = 0;
    run(g, 1);
    useTool(g, 'banana', 0, 0);
    run(g, 3);
    if (tired) dead += g.bob.state === 'Dead'; else alive += g.bob.state !== 'Dead';
  }
  assert.ok(alive >= 24, `fresh Bob survived ${alive} of 40`);
  assert.ok(dead >= 20, `tired Bob died ${dead} of 40`);
});
