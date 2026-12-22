// KiLLBOB rules. Pure: no DOM, no timers, seeded randomness.
// The browser (game.js) and the tests (test/) drive it through createGame / step / useTool.
// Content comes from data/*.json; feel numbers come from data/tunables.json (g.tun).

const EPS = 1e-4;
const TILE_CHARS = /^[.#SE]*$/;
const KINDS = ['trap', 'meteor', 'boulder'];
const ACTIONS = ['jump_over', 'clear_zone'];
const EFFECTS = ['kill_on_hit'];

// ---------- data ----------

export function validateData(data) {
  const errors = [];
  const toolIds = new Set(data.tools.map(t => t.id));
  const moveIds = new Set(data.bob.moves.map(m => m.id));
  for (const t of data.tools) {
    if (!KINDS.includes(t.kind)) errors.push(`tool ${t.id}: unknown kind "${t.kind}"`);
    if (!EFFECTS.includes(t.effect)) errors.push(`tool ${t.id}: unknown effect "${t.effect}"`);
  }
  for (const m of data.bob.moves) {
    if (!ACTIONS.includes(m.action)) errors.push(`bob move ${m.id}: unknown action "${m.action}"`);
    if (typeof m.stamina_cost !== 'number') errors.push(`bob move ${m.id}: needs a stamina_cost`);
    for (const tr of m.trigger) if (!toolIds.has(tr)) errors.push(`bob move ${m.id}: unknown trigger "${tr}"`);
  }
  for (const lv of data.levels) {
    const all = lv.tiles.join('');
    if (new Set(lv.tiles.map(r => r.length)).size !== 1) errors.push(`level ${lv.id}: rows differ in length`);
    if (!lv.tiles.every(r => TILE_CHARS.test(r))) errors.push(`level ${lv.id}: tiles use only . # S E`);
    if ((all.match(/S/g) || []).length !== 1) errors.push(`level ${lv.id}: needs exactly one S`);
    if ((all.match(/E/g) || []).length !== 1) errors.push(`level ${lv.id}: needs exactly one E`);
    for (const id of Object.keys(lv.tools)) if (!toolIds.has(id)) errors.push(`level ${lv.id}: unknown tool "${id}"`);
    for (const id of lv.bob_moves) if (!moveIds.has(id)) errors.push(`level ${lv.id}: unknown bob move "${id}"`);
  }
  return errors;
}

function parseLevel(level, T) {
  const rows = level.tiles.length, cols = level.tiles[0].length;
  const solid = new Array(rows * cols).fill(false);
  let spawn, exit;
  level.tiles.forEach((row, r) => [...row].forEach((ch, c) => {
    if (ch === '#') solid[r * cols + c] = true;
    if (ch === 'S') spawn = { c, r };
    if (ch === 'E') exit = { c, r };
  }));
  return { rows, cols, solid, spawn, exit, w: cols * T, h: rows * T };
}

export function makeRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- game ----------

export function createGame(data, levelIndex, seed = 1, overrides = {}) {
  const level = data.levels[levelIndex];
  const tun = { ...data.tunables, ...(level.tunables || {}), ...overrides };
  const T = tun.tile_px;
  const map = parseLevel(level, T);
  const toolDefs = Object.fromEntries(data.tools.map(t => [t.id, t]));
  const tools = {};
  for (const [id, uses] of Object.entries(level.tools)) {
    tools[id] = { def: toolDefs[id], uses: typeof uses === 'number' ? uses : toolDefs[id].uses, cooldown: 0, cooldownMax: 0 };
  }
  const exitDir = Math.sign(map.exit.c - map.spawn.c) || 1;
  const bob = {
    x: map.spawn.c * T + (T - tun.bob_w) / 2,
    y: (map.spawn.r + 1) * T - tun.bob_h,
    w: tun.bob_w, h: tun.bob_h, vx: 0, vy: 0, onGround: false, facing: exitDir,
    state: 'Run', stamina: tun.bob_stamina_max, health: tun.bob_health,
    timer: 0, threat: null, move: null, panicMode: null, dodgeJumped: false,
    handled: new Set(), iframes: 0,
  };
  return {
    level, levelIndex, tun, T, map, tools, toolDefs, exitDir, bob,
    moves: data.bob.moves.filter(m => level.bob_moves.includes(m.id)),
    hazards: [], nextId: 1, chain: 0, sinceLastUse: Infinity,
    time: 0, acc: 0, outcome: null, events: [], rand: makeRng(seed),
  };
}

export function step(g, dt) {
  const h = 1 / g.tun.sim_hz;
  g.acc = Math.min(g.acc + dt, 0.25);
  while (g.acc >= h - EPS) { tick(g, h); g.acc -= h; }
}

function tick(g, dt) {
  g.time += dt;
  g.sinceLastUse += dt;
  for (const s of Object.values(g.tools)) s.cooldown = Math.max(0, s.cooldown - dt);
  if (!g.outcome) updateBob(g, dt);
  updateHazards(g, dt);
  g.hazards = g.hazards.filter(h => !h.gone);
  if (!g.outcome) checkOutOfTools(g);
}

// ---------- tiles and boxes ----------

export function solidAt(g, c, r) {
  if (r < 0 || r >= g.map.rows) return false;     // open sky above, open pit below
  if (c < 0 || c >= g.map.cols) return true;      // screen sides are walls
  return g.map.solid[r * g.map.cols + c];
}

function overlapsSolid(g, b) {
  const T = g.T;
  const c0 = Math.floor(b.x / T), c1 = Math.floor((b.x + b.w - EPS) / T);
  const r0 = Math.floor(b.y / T), r1 = Math.floor((b.y + b.h - EPS) / T);
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) if (solidAt(g, c, r)) return true;
  return false;
}

function moveBox(g, b, dx, dy) {
  const T = g.T;
  let x = false, y = false;
  b.x += dx;
  if (dx && overlapsSolid(g, b)) {
    b.x = dx > 0 ? Math.floor((b.x + b.w - EPS) / T) * T - b.w : (Math.floor(b.x / T) + 1) * T;
    x = true;
  }
  b.y += dy;
  if (dy && overlapsSolid(g, b)) {
    b.y = dy > 0 ? Math.floor((b.y + b.h - EPS) / T) * T - b.h : (Math.floor(b.y / T) + 1) * T;
    y = true;
  }
  return { x, y };
}

const overlap = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
const cx = b => b.x + b.w / 2;
const isLive = (g, h) => !!h && !h.gone && g.hazards.includes(h);

// ---------- Bob ----------

function setState(g, state, extra = {}) {
  const b = g.bob;
  b.state = state;
  b.threat = extra.threat ?? null;
  b.move = extra.move ?? null;
  b.timer = extra.timer ?? 0;
  b.panicMode = extra.panicMode ?? null;
  b.dodgeJumped = false;
  g.events.push({ type: 'state', state, panicMode: b.panicMode });
}

function jump(g) {
  g.bob.vy = -g.tun.bob_jump_velocity;
  g.bob.onGround = false;
}

function updateBob(g, dt) {
  const b = g.bob, t = g.tun;
  b.stamina = Math.min(t.bob_stamina_max, b.stamina + t.stamina_regen * dt);
  if (b.iframes > 0) b.iframes -= dt;

  let vx = 0;
  switch (b.state) {
    case 'Run': {
      vx = g.exitDir * t.bob_speed;
      const threat = scanThreat(g);
      if (threat) setState(g, 'Think', { threat, timer: t.bob_think_ms / 1000 });
      break;
    }
    case 'Think':
      // Thinking is reaction time: he keeps running until he acts.
      vx = g.exitDir * t.bob_speed;
      b.timer -= dt;
      if (b.timer <= 0) decide(g);
      break;
    case 'Dodge':
      vx = dodge(g, dt);
      break;
    case 'Panic':
      vx = (b.panicMode === 'flee' ? -g.exitDir : g.exitDir) * t.bob_speed;
      if (b.stamina >= t.panic_recover_stamina && !overwhelmed(g)) setState(g, 'Run');
      break;
  }
  if (vx) b.facing = Math.sign(vx);
  b.vx = vx;

  // The AI does the platforming: steps and pits cost no stamina.
  if (b.onGround && vx && needsAutoJump(g, Math.sign(vx))) jump(g);

  b.vy = Math.min(b.vy + t.gravity * dt, t.max_fall_speed);
  const hit = moveBox(g, b, b.vx * dt, b.vy * dt);
  b.onGround = false;
  if (hit.y) { if (b.vy > 0) b.onGround = true; b.vy = 0; }

  const T = g.T, e = g.map.exit;
  if (b.y > g.map.h) kill(g, 'fell');
  else if (overlap(b, { x: e.c * T, y: e.r * T, w: T, h: T })) {
    b.state = 'Exit';
    g.outcome = { result: 'lost', reason: 'escaped' };
    g.events.push({ type: 'escaped' });
  }
}

function needsAutoJump(g, dir) {
  const b = g.bob, T = g.T, look = g.tun.auto_jump_lookahead_px;
  const c = Math.floor((dir > 0 ? b.x + b.w + look : b.x - look) / T);
  const feetRow = Math.floor((b.y + b.h + EPS) / T);
  const bodyRow = feetRow - 1;
  if (solidAt(g, c, bodyRow)) {
    // A one-tile step with room above it (and above Bob) is climbable.
    return !solidAt(g, c, bodyRow - 1) && !solidAt(g, Math.floor(cx(b) / T), bodyRow - 1);
  }
  return !solidAt(g, c, feetRow) && !solidAt(g, c, feetRow + 1); // a pit, not a one-tile step down
}

// Distance at which Bob notices a hazard, or null if he doesn't.
function perceive(g, h) {
  const b = g.bob, t = g.tun, dir = g.exitDir;
  if (h.kind === 'trap') {
    if (Math.abs(h.y + h.h - (b.y + b.h)) > g.T * 1.5) return null;
    const gap = dir > 0 ? h.x - (b.x + b.w) : b.x - (h.x + h.w);
    return gap >= 0 && gap <= t.bob_sight_px ? gap : null;
  }
  if (h.kind === 'meteor') {
    const [lo, hi] = meteorZone(g, h), x = cx(b);
    if (x > lo && x < hi) return 0;
    const gap = dir > 0 ? lo - x : x - hi;
    return gap > 0 && gap <= t.bob_sight_px ? gap : null;
  }
  if (h.kind === 'boulder') {
    const rel = cx(b) - cx(h);
    if (Math.sign(rel) !== h.dir) return null; // rolling away from him
    return Math.abs(rel) <= t.bob_hear_px ? Math.abs(rel) : null;
  }
  return null;
}

function scanThreat(g) {
  let best = null, bestD = Infinity;
  for (const h of g.hazards) {
    if (h.gone || h.consumed || g.bob.handled.has(h.id)) continue;
    const d = perceive(g, h);
    if (d !== null && d < bestD) { best = h; bestD = d; }
  }
  return best;
}

// ---------- stamina: costs live only in bob.json ----------

export const canAfford = (g, move) => g.bob.stamina >= Math.max(move.stamina_cost || 0, move.stamina_per_s ? 0.05 : 0);

// Pays a move's up-front cost. False (and nothing spent) if he can't afford it.
export function pay(g, move) {
  if (!canAfford(g, move)) return false;
  g.bob.stamina -= move.stamina_cost || 0;
  return true;
}

// Holding a move (sprint): costs stamina_per_s. False once he runs dry.
export function drain(g, move, dt) {
  g.bob.stamina = Math.max(0, g.bob.stamina - (move.stamina_per_s || 0) * dt);
  return g.bob.stamina > 0;
}

// Overwhelmed = can't afford the cheapest move that answers a threat. Passives don't count.
export function overwhelmed(g) {
  const costs = g.moves.filter(m => m.trigger?.length && m.stamina_cost > 0).map(m => m.stamina_cost);
  return costs.length > 0 && g.bob.stamina < Math.min(...costs);
}

function decide(g) {
  const b = g.bob, th = b.threat;
  if (!isLive(g, th)) return setState(g, 'Run');
  const move = g.moves.find(m => m.trigger.includes(th.tool));
  if (!move) { b.handled.add(th.id); return setState(g, 'Run'); } // nothing he knows works: ignore it
  if (pay(g, move)) {
    g.events.push({ type: 'dodge', move: move.id });
    return setState(g, 'Dodge', { threat: th, move, timer: g.tun.dodge_timeout_s });
  }
  const panicMode = g.rand() < g.tun.panic_flee_chance ? 'flee' : 'blind';
  g.events.push({ type: 'panic', panicMode });
  setState(g, 'Panic', { panicMode });
}

function meteorZone(g, h) {
  const half = h.w / 2 + g.bob.w / 2 + g.tun.meteor_safe_margin_px;
  return [cx(h) - half, cx(h) + half];
}

// For jump_over: time until contact, or passed = the threat is behind him / moving away.
function closing(g, h) {
  const b = g.bob;
  if (h.kind === 'trap') {
    if (g.exitDir > 0 ? b.x > h.x + h.w : b.x + b.w < h.x) return { passed: true };
    const gap = g.exitDir > 0 ? h.x - (b.x + b.w) : b.x - (h.x + h.w);
    return { ttc: Math.max(gap, 0) / g.tun.bob_speed };
  }
  if (h.phase === 'telegraph') return { ttc: Infinity };
  const rel = cx(b) - cx(h);
  const speed = (h.vx - b.vx) * Math.sign(rel);
  if (speed <= 0) return { passed: true };
  return { ttc: Math.max(Math.abs(rel) - (b.w + h.w) / 2, 0) / speed };
}

function dodge(g, dt) {
  const b = g.bob, t = g.tun, th = b.threat;
  const run = g.exitDir * t.bob_speed;
  const done = () => { b.handled.add(th.id); setState(g, 'Run'); return run; };
  b.timer -= dt;
  if (!isLive(g, th) || th.consumed) { setState(g, 'Run'); return run; }
  if (b.timer <= 0) return done();

  if (b.move.action === 'jump_over') {
    if (b.dodgeJumped) return b.onGround ? done() : run;
    const c = closing(g, th);
    if (c.passed) return done();
    if (b.onGround && c.ttc <= t.dodge_jump_ttc) { jump(g); b.dodgeJumped = true; }
    return run;
  }
  if (b.move.action === 'clear_zone') {
    const [lo, hi] = meteorZone(g, th), x = cx(b);
    if (x > lo && x < hi) return (x - lo < hi - x ? -1 : 1) * t.bob_speed; // step out the near side
    const ahead = g.exitDir > 0 ? lo >= x : hi <= x;
    return ahead ? 0 : done(); // wait for it to land, or carry on if it's behind him
  }
  return done();
}

function hit(g, h) {
  const b = g.bob;
  if (b.iframes > 0) return;
  if (h.effect === 'kill_on_hit') b.health = 0;
  g.events.push({ type: 'hit', tool: h.tool, x: cx(b), y: b.y + b.h / 2 });
  if (b.health <= 0) kill(g, h.tool);
  else b.iframes = g.tun.hit_iframes_s;
}

function kill(g, reason) {
  g.bob.state = 'Dead';
  g.bob.vx = 0;
  g.outcome = { result: 'won', reason };
  g.events.push({ type: 'dead', reason });
}

// ---------- hazards ----------

function updateHazards(g, dt) {
  const t = g.tun, b = g.bob;
  for (const h of g.hazards) {
    h.age += dt;
    const telegraphed = h.age * 1000 >= h.telegraph_ms;
    if (h.kind === 'trap') {
      if (!h.armed && telegraphed) { h.armed = true; g.events.push({ type: 'armed', id: h.id }); }
      if (h.armed && !g.outcome && overlap(b, h)) { h.consumed = true; h.gone = true; hit(g, h); }
    } else if (h.kind === 'meteor') {
      if (h.phase === 'telegraph' && telegraphed) h.phase = 'fall';
      if (h.phase !== 'fall') continue;
      h.y += t.meteor_fall_speed * dt;
      if (!g.outcome && overlap(b, h)) { h.gone = true; hit(g, h); continue; }
      if (overlapsSolid(g, h) || h.y > g.map.h) {
        h.gone = true;
        g.events.push({ type: 'impact', x: cx(h), y: h.y + h.h });
      }
    } else if (h.kind === 'boulder') {
      if (h.phase === 'telegraph' && telegraphed) { h.phase = 'roll'; h.vx = h.dir * t.boulder_speed; }
      if (h.phase !== 'roll') continue;
      h.vy = Math.min(h.vy + t.gravity * dt, t.max_fall_speed);
      const res = moveBox(g, h, h.vx * dt, h.vy * dt);
      if (res.y) h.vy = 0;
      h.spin += (h.vx * dt) / (h.w / 2);
      if (!g.outcome && overlap(b, h)) hit(g, h);
      if (res.x || h.y > g.map.h) { h.gone = true; g.events.push({ type: 'impact', x: cx(h), y: h.y + h.h / 2 }); }
    }
  }
}

// Where a tool would land for a tap at (x, y), or null if it can't go there. Doesn't change the game.
export function previewPlacement(g, toolId, x, y) {
  const s = g.tools[toolId];
  if (!s) return null;
  const def = s.def, T = g.T, { rows, cols, w: mapW } = g.map;
  const { w, h } = def.hitbox;
  const base = { tool: def.id, kind: def.kind, effect: def.effect, telegraph_ms: def.telegraph_ms, w, h, age: 0 };
  const c = Math.max(0, Math.min(cols - 1, Math.floor(x / T)));
  const r0 = Math.max(0, Math.min(rows - 1, Math.floor(y / T)));

  if (def.kind === 'trap') {
    let r = r0;
    if (solidAt(g, c, r)) { while (r > 0 && solidAt(g, c, r - 1)) r--; }
    else { while (r < rows && !solidAt(g, c, r)) r++; }
    if (r >= rows || r === 0) return null;
    if (!solidAt(g, c, r) || solidAt(g, c, r - 1)) return null;
    return { ...base, x: c * T + (T - w) / 2, y: r * T - h, armed: false };
  }
  if (def.kind === 'meteor') {
    const mx = Math.max(w / 2, Math.min(mapW - w / 2, x));
    let gr = 0;
    while (gr < rows && !solidAt(g, Math.floor(mx / T), gr)) gr++;
    return { ...base, x: mx - w / 2, y: -h, phase: 'telegraph', groundY: gr * T };
  }
  if (def.kind === 'boulder') {
    const dir = x < mapW / 2 ? 1 : -1;
    const col = dir > 0 ? 0 : cols - 1;
    let r = r0;
    while (r > 0 && solidAt(g, col, r)) r--;
    if (solidAt(g, col, r)) return null;
    return { ...base, x: col * T + (T - w) / 2, y: r * T + (T - h), dir, vx: 0, vy: 0, spin: 0, phase: 'telegraph' };
  }
  return null;
}

export function useTool(g, toolId, x, y) {
  const s = g.tools[toolId];
  if (g.outcome) return { ok: false, reason: 'over' };
  if (!s) return { ok: false, reason: 'unknown' };
  if (s.uses <= 0) return { ok: false, reason: 'empty' };
  if (s.cooldown > 0) return { ok: false, reason: 'cooldown' };
  const hz = previewPlacement(g, toolId, x, y);
  if (!hz) return { ok: false, reason: 'invalid' };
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
  g.events.push({ type: 'use', tool: toolId, x, y });
  return { ok: true, hazard: hz };
}

function checkOutOfTools(g) {
  const b = g.bob;
  if (Object.values(g.tools).some(s => s.uses > 0)) return;
  if (g.hazards.some(h => h.kind !== 'trap' || !h.armed)) return;
  if (b.state === 'Think' || b.state === 'Dodge') return;
  const trapAhead = g.hazards.some(h => (g.exitDir > 0 ? h.x + h.w > b.x : h.x < b.x + b.w));
  if (!trapAhead) g.outcome = { result: 'lost', reason: 'out_of_tools' };
}
