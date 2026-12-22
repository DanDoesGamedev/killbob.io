// Shared by the tests: the game's data and a headless runner.
import { readFileSync } from 'node:fs';
import { step, createGame } from '../src/sim.js';

const load = f => JSON.parse(readFileSync(new URL(`../data/${f}`, import.meta.url), 'utf8'));
export const data = { tunables: load('tunables.json'), tools: load('tools.json'), levels: load('levels.json'), bob: load('bob.json'), worlds: load('worlds.json') };
export const DT = 1 / 60;
export const L = id => data.levels.findIndex(l => l.id === id);

export function run(g, secs, onTick) {
  for (let i = 0; i < secs / DT && !g.outcome; i++) { onTick?.(g); step(g, DT); }
  return g;
}
export const bobCx = g => g.bob.x + g.bob.w / 2;

// A made-up level for testing one rule. `abilities` = ids from bob.json; tiles default to one long floor.
const FLOOR = ['.'.repeat(30), '.'.repeat(30), '.'.repeat(30), '.'.repeat(30), '.'.repeat(30), '.S' + '.'.repeat(26) + 'E.', '#'.repeat(30)];
export function lab({ tiles = FLOOR, tools = { trap: 9, meteor: 9, boulder: 9 }, abilities = ['jump', 'instinct', 'backstep'], seed = 1, tun = {}, ...level } = {}) {
  const lv = { id: 'lab', name: 'Lab', tiles, tools, ...level };
  return createGame({ ...data, levels: [lv] }, 0, seed, tun, data.bob.moves.filter(m => abilities.includes(m.id)));
}
// Plays on and returns every event of the given type.
export function watch(g, secs, type) {
  const seen = [];
  run(g, secs, g => { seen.push(...g.events.filter(e => e.type === type)); g.events.length = 0; });
  seen.push(...g.events.filter(e => e.type === type));
  return seen;
}
