import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { lab, bobCx, DT } from './helpers.mjs';
import { createBarker, bark, TRIGGERS } from '../src/barks.js';
import { step, useTool } from '../src/sim.js';
import { rng } from './bots.mjs';

const barks = JSON.parse(readFileSync(new URL('../data/barks.json', import.meta.url)));
// Plays `secs`, doing `act(g)` each tick, and returns everything he said as [trigger, time, text].
function listen(g, secs, act = () => {}, tun = {}) {
  const k = createBarker(barks, { ...g.tun, bark_chance: 1, ...tun }, rng(3)), said = [];
  for (let t = 0; t < secs; t += DT) {
    act(g); step(g, DT);
    const b = bark(k, g, DT, 'Kevin');
    if (b) said.push([b.trigger, t, b.text]);
    g.events.length = 0;
  }
  return said;
}
const triggers = said => said.map(s => s[0]);

test('50 lines, a list for every trigger, none too long for the bubble', () => {
  const all = Object.values(barks).flat();
  assert.deepEqual(Object.keys(barks).sort(), [...TRIGGERS].sort());
  assert.equal(all.length, 50);
  assert.equal(new Set(all).size, 50);
  for (const l of all) assert.ok(l.length <= 70, l);
});

test('start, idle and escape', () => {
  const said = listen(lab(), 30, undefined, { bark_gap_s: 1 });
  assert.equal(said[0][0], 'start');
  assert.ok(triggers(said).includes('idle'));
  assert.equal(said.at(-1)[0], 'escape');
});

test('dodge, near miss, wasted, panic', () => {
  const quick = { bark_gap_s: 0 };
  assert.ok(triggers(listen(lab(), 4, g => g.time > 1 && useTool(g, 'trap', bobCx(g) + 120, g.bob.y), quick)).includes('dodge'));
  assert.ok(triggers(listen(lab(), 5, g => g.time > 1 && useTool(g, 'meteor', bobCx(g) + 60, 0), quick)).includes('near_miss'));
  assert.ok(triggers(listen(lab(), 5, g => g.time > 1 && useTool(g, 'meteor', bobCx(g) + 420, 0), quick)).includes('wasted'));
  const tired = lab({ tun: { stamina_regen: 0, bob_health: 9 } }); tired.bob.stamina = 0;
  assert.ok(triggers(listen(tired, 5, g => g.time > 1 && useTool(g, 'boulder', bobCx(g) + 200, g.bob.y), quick)).includes('panic'));
});

test('missed kill window: only if he was spent and you did nothing', () => {
  const play = act => { const g = lab(); g.bob.stamina = 0; return triggers(listen(g, 6, act, { bark_gap_s: 1 })); };
  assert.ok(play(() => {}).includes('missed_window'));
  assert.ok(!play(g => { if (g.time > 0.8 && g.time < 0.9) useTool(g, 'meteor', bobCx(g) + 500, 0); }).includes('missed_window'));
});

test('at most one line per bark_gap_s, no repeats until the list is used up, and he uses his name', () => {
  const g = lab({ tun: { bob_health: 99 } });
  const said = listen(g, 20, g => useTool(g, 'trap', bobCx(g) + 120, g.bob.y)).filter(s => s[0] !== 'escape');
  for (let i = 1; i < said.length; i++) assert.ok(said[i][1] - said[i - 1][1] >= g.tun.bark_gap_s - 0.05);
  assert.equal(new Set(said.map(s => s[2])).size, said.length);
  const k = createBarker({ ...barks, start: ['{bob}!'] }, g.tun, rng(1)), h = lab();
  let line = null;
  for (let i = 0; i < 60 && !line; i++) { step(h, DT); line = bark(k, h, DT, 'Kevin'); }
  assert.equal(line.text, 'Kevin!');
});

test('what he says never changes what he does', () => {
  const end = talk => { const g = lab({ seed: 5 }); const k = createBarker(barks, g.tun); for (let i = 0; i < 1200; i++) { useTool(g, 'meteor', bobCx(g) + 60, 0); step(g, DT); if (talk) bark(k, g, DT); g.events.length = 0; } return [g.bob.x, g.rng, g.outcome?.reason]; };
  assert.deepEqual(end(true), end(false));
});
