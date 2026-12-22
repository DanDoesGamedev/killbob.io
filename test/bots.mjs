// Pretend players for the balance tests. They only use what a player has: the tools, a tap position, and time.
//   masher   taps random tools near Bob as fast as they come up
//   planner  every `every` seconds imagines a few placements, plays each one forward, and takes the best.
//            `noise` = how far off its taps land (px); `every` = how often it gets to decide (s).
import { createGame, cloneGame, step, useTool, noGoX } from '../src/sim.js';
import { data, DT } from './helpers.mjs';

export const SKILL = {
  novice: { every: 0.9, noise: 34, horizon: 1.6, tries: 4 },
  regular: { every: 0.5, noise: 16, horizon: 2.4, tries: 7 },
  expert: { every: 0.25, noise: 5, horizon: 3.2, tries: 10 },
};

export function rng(seed) { // independent of the game's own randomness
  let a = (seed * 2654435761) >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const bobX = g => g.bob.x + g.bob.w / 2;
const usable = (g, only) => Object.values(g.tools).filter(s => s.uses > 0 && s.cooldown <= 0 && (!only || only.includes(s.def.id))).map(s => s.def.id);

export function masher(rand, { every = 0.45, only } = {}) {
  let next = 0.5;
  return g => {
    if (g.prep > 0) return setUp(g, rand, only);
    if (g.time < next) return;
    next = g.time + every;
    const ids = usable(g, only);
    if (ids.length) useTool(g, ids[Math.floor(rand() * ids.length)], bobX(g) + (rand() - 0.5) * 400, g.bob.y - rand() * 60);
  };
}

// Before Bob clocks in: put a few things that sit and wait on the floor beyond his end, then skip the rest of the clock.
const WAITS = ['pit', 'plate', 'vent', 'trap', 'turret', 'goblin', 'goomba', 'axe'];
function setUp(g, rand, only) {
  const no = noGoX(g), from = no[0] > 0 ? 0 : no[1], ids = usable(g, only).filter(id => WAITS.includes(id) && g.tools[id].uses > 1);
  if (!ids.length || g.hazards.length > 3) { g.skip = true; return; }
  useTool(g, ids[Math.floor(rand() * ids.length)], from + rand() * g.map.w * 0.62, g.bob.y);
}

const AHEAD = [70, 100, 45, 130, 20, 165, -30, 200, 0, 240];
function imagine(g, id, x, y, horizon) {
  const c = cloneGame(g);
  c.rng = (g.rng ^ 0x5bd1e995) >>> 0; // it can't know what Bob will roll
  if (id && !useTool(c, id, x, y).ok) return -1;
  const hp = c.bob.health; let low = c.bob.stamina;
  for (let t = 0; t < horizon && !c.outcome; t += DT) { step(c, DT); low = Math.min(low, c.bob.stamina); }
  if (c.outcome?.result === 'won') return 1000 - (c.time - g.time) * 10;
  return (hp - c.bob.health) * 300 + (g.bob.stamina - low) * 12 - (c.outcome ? 100 : 0);
}

export function planner(rand, { every, noise, horizon, tries, only }) {
  let next = 0.3;
  return g => {
    if (g.prep > 0) return setUp(g, rand, only);
    if (g.time < next) return;
    next = g.time + every;
    const ids = usable(g, only);
    if (!ids.length) return;
    const base = imagine(g, null, 0, 0, horizon), b = g.bob, spare = Object.values(g.tools).reduce((n, s) => n + s.uses, 0);
    let best = null;
    for (const id of ids) for (const d of AHEAD.slice(0, tries)) {
      const x = bobX(g) + b.dir * d, y = b.y + 8;
      const score = imagine(g, id, x, y, horizon);
      if (score > base + 8 && (!best || score > best.score)) best = { id, x, y, score };
    }
    if (!best) return;
    // A kill or a hit: take it. A dodge that only tires him: worth it while there are tools to follow up with.
    if (best.score >= 250 || (spare > 2 && spare > b.stamina)) useTool(g, best.id, best.x + (rand() + rand() - 1) * noise, best.y);
  };
}

export function play(i, bot, seed, secs = 150, gameData = data) {
  const g = createGame(gameData, i, seed);
  for (let t = 0; t < secs && !g.outcome; t += DT) { bot(g); step(g, DT); g.events.length = 0; }
  return g;
}
export const won = g => g.outcome?.result === 'won';

// Share of games won by a kind of player.
export function winRate(i, make, games, first = 1) {
  let n = 0;
  for (let s = first; s < first + games; s++) if (won(play(i, make(rng(s)), s))) n++;
  return n / games;
}
