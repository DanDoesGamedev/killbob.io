// KiLLBOB rules. Pure: no DOM, no timers, seeded randomness.
// The browser (game.js) and the tests (test/) drive it through createGame / step / useTool.
// Content comes from data/*.json; feel numbers come from data/tunables.json (g.tun).
import { parseLevel, abilitiesAt, validateData as checkData } from './level.js';
import { EPS, emit } from './world.js';
import { KINDS, updateHazards } from './hazards.js';
import { ACTIONS, updateBob } from './bob.js';

export { solidAt, tileAt } from './world.js';
export { pay, drain, overwhelmed } from './bob.js';
export const EFFECTS = ['kill_on_hit'];
export const validateData = data => checkData(data, { kinds: Object.keys(KINDS), actions: Object.keys(ACTIONS), effects: EFFECTS });

export function createGame(data, levelIndex, seed = 1, overrides = {}, abilities = abilitiesAt(data, levelIndex)) {
  const level = data.levels[levelIndex];
  const tun = { ...data.tunables, ...(level.tunables || {}), ...overrides };
  for (const m of abilities) for (const [k, v] of Object.entries(m.add || {})) tun[k] += v;
  for (const m of abilities) for (const [k, v] of Object.entries(m.mul || {})) tun[k] *= v;
  const T = tun.tile_px, map = parseLevel(level, T);
  const toolDefs = Object.fromEntries(data.tools.map(t => [t.id, t]));
  const tools = {};
  for (const [id, uses] of Object.entries(level.tools)) tools[id] = { def: toolDefs[id], uses, cooldown: 0, cooldownMax: 0 };
  const dir = Math.sign(map.exit.c - map.spawn.c) || 1;
  const bob = {
    x: map.spawn.c * T + (T - tun.bob_w) / 2,
    y: (map.spawn.r + 1) * T - tun.bob_h,
    w: tun.bob_w, h: tun.bob_h, vx: 0, vy: 0, onGround: false,
    dir, facing: dir, // dir = where he's headed; facing = where he's looking (they differ while he flees)
    state: 'Run', stamina: tun.bob_stamina_max, health: tun.bob_health,
    timer: 0, threatId: null, move: null, act: null, panicMode: null, dodgeJumped: false, waited: false, linger: 0, spotted: null, sprinting: false, plan: null, jumpsLeft: 1, held: 0, trail: [],
    handled: new Set(), iframes: 0,
  };
  const prep = level.prep ?? abilities.some(m => m.id === 'work_life'); // you set up first; he clocks in late
  return {
    prep: prep ? tun.prep_s : 0, skip: false,
    level, levelIndex, tun, T, map, tools, toolDefs, bob,
    moves: abilities, has: Object.fromEntries(abilities.map(m => [m.id, m])),
    hazards: [], spawn: [], nextId: 1, chain: 0, sinceLastUse: Infinity,
    time: 0, acc: 0, countdown: null, still: { x: bob.x, t: 0 }, cursor: null, outcome: null, events: [], rng: seed >>> 0,
  };
}

// A copy that can be played forward without touching the original (used by the balance bots).
export function cloneGame(g) {
  const b = g.bob;
  return {
    ...g, events: [], spawn: [], still: { ...g.still },
    bob: { ...b, handled: new Set(b.handled), act: b.act && { ...b.act } },
    hazards: g.hazards.map(h => ({ ...h })),
    tools: Object.fromEntries(Object.entries(g.tools).map(([id, s]) => [id, { ...s }])),
    map: { ...g.map, tile: g.map.tile.slice() },
    outcome: g.outcome && { ...g.outcome },
  };
}

export function step(g, dt) {
  const h = 1 / g.tun.sim_hz;
  g.acc = Math.min(g.acc + dt, 0.25);
  while (g.acc >= h - EPS) { tick(g, h); g.acc -= h; }
}

function tick(g, dt) {
  if (g.prep > 0) return prepare(g, dt);
  g.time += dt;
  g.sinceLastUse += dt;
  for (const id in g.tools) g.tools[id].cooldown = Math.max(0, g.tools[id].cooldown - dt);
  if (!g.outcome) updateBob(g, dt);
  updateHazards(g, dt);
  if (!g.outcome) updateCountdown(g, dt);
}

// Before Bob clocks in: tools come back faster, and nothing you put down does anything until he does.
// Holding skip (g.skip) runs the clock down quicker.
function prepare(g, dt) {
  const t = g.tun;
  g.prep -= dt * (g.skip ? t.prep_skip_mult : 1);
  for (const id in g.tools) g.tools[id].cooldown = Math.max(0, g.tools[id].cooldown - dt * t.prep_cooldown_mult);
  if (g.prep > 0) return;
  g.prep = 0; g.skip = false; g.sinceLastUse = Infinity;
  emit(g, 'clock_in');
}
// While he is not here yet, the first third of the level (his end) is off limits.
export const noGoX = g => (g.prep > 0 ? (g.bob.dir > 0 ? [0, g.map.w / 3] : [g.map.w * 2 / 3, g.map.w]) : null);

// Where a tool would land for a tap at (x, y), or null if it can't go there. Doesn't change the game.
export function previewPlacement(g, toolId, x, y) {
  const s = g.tools[toolId];
  if (!s) return null;
  const no = noGoX(g);
  if (no && x >= no[0] && x < no[1]) return null;
  const def = s.def, { rows, cols } = g.map, { w, h } = def.hitbox;
  const base = { tool: def.id, kind: def.kind, effect: def.effect, telegraph_ms: def.telegraph_ms, w, h, age: 0 };
  const c = Math.max(0, Math.min(cols - 1, Math.floor(x / g.T)));
  const r = Math.max(0, Math.min(rows - 1, Math.floor(y / g.T)));
  return KINDS[def.kind].place(g, def, base, c, r, x, y);
}

// Tapping something already in the level (light the sheep). True if the tap was for that.
export function poke(g, x, y) {
  if (g.outcome) return false;
  const near = h => Math.hypot(x - (h.x + h.w / 2), y - (h.y + h.h / 2)) < g.tun.poke_px;
  const h = g.hazards.find(h => KINDS[h.kind].poke && !h.gone && near(h));
  return !!h && KINDS[h.kind].poke(g, h);
}

export function useTool(g, toolId, x, y) {
  const s = g.tools[toolId];
  if (g.outcome) return { ok: false, reason: 'over' };
  if (!s) return { ok: false, reason: 'unknown' };
  if (s.uses <= 0) return { ok: false, reason: 'empty' };
  if (s.cooldown > 0) return { ok: false, reason: 'cooldown' };
  const hz = previewPlacement(g, toolId, x, y);
  if (!hz) return { ok: false, reason: 'invalid' };
  g.cursor = { x, y };
  hz.id = g.nextId++;
  g.hazards.push(hz);
  s.uses--;

  // Shared cooldown escalation: any use cools the others; chaining uses grows every cooldown.
  const t = g.tun;
  g.chain = g.sinceLastUse <= t.chain_window_s ? g.chain + 1 : 0;
  g.sinceLastUse = 0;
  const extra = g.chain * t.cooldown_escalation;
  for (const [id, o] of Object.entries(g.tools)) {
    const cd = (id === toolId ? s.def.cooldown : t.shared_cooldown) + extra;
    if (cd > o.cooldown) { o.cooldown = cd; o.cooldownMax = cd; }
  }
  emit(g, 'use', { tool: toolId, x, y });
  return { ok: true, hazard: hz };
}

// Nothing left to throw, or Bob is stuck for good: 3-2-1 over his head and he wins.
// Things still in flight get to land first; anything live can still kill him before it hits 0.
function updateCountdown(g, dt) {
  const b = g.bob, t = g.tun;
  if (Math.abs(b.x - g.still.x) > t.stuck_px) g.still = { x: b.x, t: 0 };
  g.still.t += dt;
  const spent = Object.values(g.tools).every(s => s.uses <= 0), stuck = g.still.t > t.stuck_s;
  if (!spent && !stuck) { g.countdown = null; return; }
  if (g.hazards.some(h => KINDS[h.kind].inFlight)) return;
  if (g.countdown === null) g.countdown = t.out_of_tools_s;
  const was = Math.ceil(g.countdown);
  g.countdown -= dt;
  if (Math.ceil(g.countdown) !== was || g.countdown + dt >= t.out_of_tools_s) emit(g, 'countdown', { n: Math.max(0, Math.ceil(g.countdown)) });
  if (g.countdown <= 0) g.outcome = { result: 'lost', reason: spent ? 'out_of_tools' : 'stuck' };
}
