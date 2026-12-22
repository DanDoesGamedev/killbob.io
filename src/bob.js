// Bob: a state machine that runs for the door. Think, then act; every rule here is general, no level scripting.
// ACTIONS has one entry per `action` in bob.json:
//   fits(g, move, threat)        -> can this move answer that threat right now? (optional)
//   update(g, move, threat, dt)  -> vx while dodging, or null when finished
import { solidAt, tileAt, moveBox, overlap, cx, emit, kill, rnd, EPS, hazardById } from './world.js';
import { isBreakable } from './level.js';
import { KINDS } from './hazards.js';
import { secondThoughts } from './wits.js';
import { grapplePoint, canSwing } from './rope.js';
import { ACTS, MOVE_ACTIONS, startAct, reflexes, catchFall, headroom } from './moves.js';

// ---------- stamina: costs live only in bob.json ----------

export const canAfford = (g, move) => g.bob.stamina >= Math.max(move.stamina_cost || 0, move.min_stamina || 0, move.stamina_per_s ? 0.05 : 0);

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

// ---------- states ----------

function setState(g, state, extra = {}) {
  const b = g.bob;
  b.state = state;
  b.threatId = extra.threat?.id ?? null;
  b.move = extra.move ?? null;
  b.timer = extra.timer ?? 0;
  b.panicMode = extra.panicMode ?? null;
  b.dodgeJumped = b.waited = false;
  b.linger = 0;
  emit(g, 'state', { state, panicMode: b.panicMode });
}

export function jump(g) {
  g.bob.vy = -g.tun.bob_jump_velocity;
  g.bob.onGround = false;
  g.bob.held = 0;
  emit(g, 'jump');
}

function turn(g) {
  g.bob.dir = -g.bob.dir;
  emit(g, 'turn');
}

export const runSpeed = g => g.tun.bob_speed * (g.bob.sprinting ? g.tun.sprint_mult : 1);

export function updateBob(g, dt) {
  const b = g.bob, t = g.tun;
  if (!b.sprinting) b.stamina = Math.min(t.bob_stamina_max, b.stamina + t.stamina_regen * dt);
  if (b.iframes > 0) b.iframes -= dt;

  reflexes(g);
  catchFall(g);
  if (b.act) { // a move has him: it steers until it is done
    const act = b.act, { update, floats } = ACTS[act.kind];
    act.t += dt;
    const going = update(g, act, dt);
    if (!going) b.act = null;
    if (b.vx) b.facing = Math.sign(b.vx);
    return physics(g, dt, going && floats);
  }

  let vx = 0;
  switch (b.state) {
    case 'Run': {
      vx = b.dir * runSpeed(g);
      const threat = scanThreat(g);
      // Anything he already spotted while dodging needs that much less thinking about.
      const seen = threat && b.spotted?.id === threat.id ? b.spotted.t : 0;
      b.spotted = null;
      if (threat) setState(g, 'Think', { threat, timer: t.bob_think_ms / 1000 - seen });
      break;
    }
    case 'Think':
      // Thinking is reaction time: he keeps running until he acts.
      vx = b.dir * runSpeed(g);
      b.timer -= dt;
      if (b.timer <= 0) decide(g);
      break;
    case 'Dodge':
      vx = dodge(g, dt);
      break;
    case 'Panic':
      vx = (b.panicMode === 'flee' ? -b.dir : b.dir) * runSpeed(g);
      if (b.stamina >= t.panic_recover_stamina && !overwhelmed(g)) setState(g, 'Run');
      break;
  }
  if (b.act) return physics(g, dt); // the dodge just started a move

  if (!b.onGround && b.vx) vx = b.vx; // in the air he is committed to his jump
  else if (b.sprinting && b.move?.action !== 'outrun') b.sprinting = false; // that sprint was for one jump

  // The AI does the platforming: steps and short gaps cost no stamina. What he can't cross, he turns back from.
  if (b.onGround && vx) vx = takeWay(g, wayAhead(g, Math.sign(vx)), vx, dt);
  if (vx) b.facing = Math.sign(vx);
  b.vx = vx;
  physics(g, dt);
}

function physics(g, dt, floats = false) {
  const b = g.bob, T = g.T, e = g.map.exit;
  if (!floats) b.vy = Math.min(b.vy + g.tun.gravity * dt, g.tun.max_fall_speed);
  const res = moveBox(g, b, b.vx * dt, b.vy * dt);
  b.onGround = false;
  if (res.y) { if (b.vy > 0) b.onGround = true; b.vy = 0; }
  if (b.onGround && !b.act) markSafe(g);
  if (b.y > g.map.h) fall(g);
  else if (overlap(b, { x: e.c * T, y: e.r * T, w: T, h: T })) {
    b.state = 'Exit';
    g.outcome = { result: 'lost', reason: 'escaped' };
    emit(g, 'escaped');
  }
}

// With a hit point to spare, a fall costs one and puts him back where the ground was last good.
const goodGround = (g, { c, r }) => [-1, 0, 1].every(i => solidAt(g, c + i, r));
function markSafe(g) {
  const b = g.bob, at = { c: Math.floor(cx(b) / g.T), r: Math.floor((b.y + b.h + EPS) / g.T) }, was = b.trail[0];
  if ((was?.c !== at.c || was?.r !== at.r) && goodGround(g, at)) b.trail = [at, ...b.trail].slice(0, 8);
}
function fall(g) {
  const b = g.bob, at = b.trail.find(p => goodGround(g, p)); // the ground there may have gone since
  if (b.health <= 1 || !at) return kill(g, 'fell');
  b.health--;
  emit(g, 'hit', { tool: 'fell', x: cx(b), y: g.map.h });
  Object.assign(b, { x: (at.c + 0.5) * g.T - b.w / 2, y: at.r * g.T - g.tun.bob_h, h: g.tun.bob_h, vx: 0, vy: 0, act: null, sprinting: false, iframes: g.tun.fall_iframes_s });
  setState(g, 'Run');
}

// ---------- platforming ----------

const WALK = { go: 'walk' }, TURN = { go: 'turn' };

// What the ground in front of him asks for, given what he can do and afford right now:
//   { go: 'walk' | 'turn' | 'jump' | 'slide' | 'wall_run' | 'dig' | 'swing' | 'smash' | 'wall_kick' | 'hold', use: [ability ids to pay for], ... }
export function wayAhead(g, dir) {
  const b = g.bob, T = g.T, look = g.tun.auto_jump_lookahead_px, has = g.has;
  const c = Math.floor((dir > 0 ? b.x + b.w + look : b.x - look) / T);
  const own = Math.floor(cx(b) / T);
  const feet = Math.floor((b.y + b.h + EPS) / T), body = feet - 1;
  const can = id => has[id] && canAfford(g, has[id]);
  if (c === own) return WALK;

  if (solidAt(g, c, body)) {
    if (tileAt(g, c, body) === '=' && can('slide')) return { go: 'slide', use: ['slide'] };
    let up = 1;
    while (up < 24 && solidAt(g, c, body - up)) up++;
    let room = 0; // clear tiles above his own head
    while (room < up && !solidAt(g, own, body - 1 - room)) room++;
    if (room >= up && has.jump && up <= g.tun.jump_tiles_up) return { go: 'jump', use: [] };
    if (room >= up && can('wall_run') && up <= g.tun.wall_run_tiles) return { go: 'wall_run', use: ['wall_run'], top: (feet - up) * T };
    if (isBreakable(tileAt(g, c, body)) && can('smash')) return { go: 'smash', use: ['smash'] };
    if (isBreakable(tileAt(g, c, body)) && can('mining')) return { go: 'dig', use: ['mining'], c, r: body };
    if (can('wall_kick') && up > g.tun.jump_tiles_up) {
      let back = 1; // is there another wall behind him to kick off?
      while (back <= g.tun.wall_kick_gap_tiles && !solidAt(g, own - dir * back, body - 3)) back++;
      if (back <= g.tun.wall_kick_gap_tiles) return { go: 'wall_kick', use: [], top: (feet - up) * T };
    }
    return TURN;
  }
  if (solidAt(g, c, feet)) return WALK;

  // Nothing underfoot ahead. A step down is fine once he can jump; a real drop only if it has a bottom.
  if (!has.jump) return TURN;
  let depth = 1;
  while (feet + depth < g.map.rows && !solidAt(g, c, feet + depth)) depth++;
  const bottomless = feet + depth >= g.map.rows;
  if (!bottomless && depth <= g.tun.jump_tiles_up) return WALK;
  const over = crossing(g, dir, c, feet);
  if (over) return secondThoughts(g, over, !bottomless);
  if (!bottomless) return WALK;
  const point = can('rope_swing') && grapplePoint(g, dir);
  return point && canSwing(g, point) ? { go: 'swing', use: ['rope_swing'], point } : TURN;
}

function takeWay(g, way, vx, dt) {
  const b = g.bob, dir = Math.sign(vx);
  for (const id of way.use || []) pay(g, g.has[id]);
  const move = way.use?.length ? g.has[way.use[way.use.length - 1]] : null;
  switch (way.go) {
    case 'hold':
      if (!b.held) emit(g, 'hold', { why: way.why });
      b.held += dt;
      return 0;
    case 'jump':
      if (way.sprint) { b.sprinting = true; vx = dir * runSpeed(g); }
      b.plan = way.double ? 'double' : null;
      if (move) emit(g, 'move', { move: move.id });
      jump(g);
      return vx;
    case 'slide': startAct(g, 'slide', move); return vx;
    case 'wall_run': startAct(g, 'wall_run', move, { top: way.top }); return 0;
    case 'wall_kick': startAct(g, 'wall_kick', g.has.wall_kick, { side: dir, over: dir, top: way.top }); jump(g); return vx;
    case 'swing': startAct(g, 'swing', move, way.point); return vx;
    case 'smash': startAct(g, 'smash', move); return 0;
    case 'dig': startAct(g, 'dig', move, { c: way.c, r: way.r }); return 0;
    case 'turn':
      if (b.state === 'Run' || b.state === 'Think') { turn(g); return -vx; }
      return 0;
  }
  return vx;
}

// Seconds in the air for a jump that lands `rise` px higher than it started; `double` = with a second jump on the way down.
export function airtime(g, rise = 0, double = false) {
  const { bob_jump_velocity: v, gravity: G, double_jump_vy: fall } = g.tun;
  const land = up => { const disc = v * v - 2 * G * up; return disc < 0 ? 0 : (v + Math.sqrt(disc)) / G; };
  if (!double) return land(rise);
  const t1 = (v + fall) / G + 1 / g.tun.sim_hz;
  return t1 + land(rise - (v * t1 - G * t1 * t1 / 2));
}

// Cheapest way over the gap that starts at column c: a plain jump, then double jump, sprint, or both. Null if none.
function crossing(g, dir, c, feet) {
  const T = g.T, t = g.tun, can = ids => ids.every(id => g.has[id]) && g.bob.stamina >= ids.length;
  let spot = null;
  for (let k = 1; k <= 9 && !spot; k++) {
    for (let up = 1; up >= -1 && !spot; up--) if (solidAt(g, c + dir * k, feet - up) && !solidAt(g, c + dir * k, feet - up - 1)) spot = { k, up };
  }
  if (!spot) return null;
  const need = spot.k * T + t.auto_jump_lookahead_px + 2;
  for (const use of [[], ['double_jump'], ['sprint'], ['sprint', 'double_jump']]) {
    if (!can(use)) continue;
    const double = use.includes('double_jump'), sprint = use.includes('sprint');
    if (t.bob_speed * (sprint ? t.sprint_mult : 1) * airtime(g, spot.up * T, double) >= need) return { go: 'jump', use, double, sprint, land: { x: (c + dir * spot.k + 0.5) * T, y: (feet - spot.up) * T } };
  }
  return null;
}

// ---------- threats ----------

export function scanThreat(g, except = null) {
  let best = null, bestD = Infinity;
  for (const h of g.hazards) {
    if (h.gone || h.id === except || g.bob.handled.has(h.id)) continue;
    const d = KINDS[h.kind].perceive(g, h);
    if (d !== null && d < bestD) { best = h; bestD = d; }
  }
  return best;
}

// Usually a move does one thing; `action_for` lets it answer some tools differently (instinct: wait, or back off).
const actionOf = (m, th) => m.action_for?.[th.as || th.tool] ?? m.action;

function decide(g) {
  const b = g.bob, th = hazardById(g, b.threatId);
  if (!th) return setState(g, 'Run');
  const name = th.as || th.tool;
  const known = g.moves.toSorted((p, q) => (q.prefer || 0) - (p.prefer || 0)).filter(m => m.trigger?.includes(name) && (ACTIONS[actionOf(m, th)].fits?.(g, m, th) ?? true));
  if (!known.length) { b.handled.add(th.id); return setState(g, 'Run'); } // nothing he knows works: ignore it
  const move = !overwhelmed(g) && known.find(m => pay(g, m));             // too tired = no judgement either
  if (move) {
    emit(g, 'dodge', { move: move.id });
    return setState(g, 'Dodge', { threat: th, move, timer: g.tun.dodge_timeout_s });
  }
  const panicMode = rnd(g) < g.tun.panic_flee_chance ? 'flee' : 'blind';
  emit(g, 'panic', { panicMode });
  setState(g, 'Panic', { panicMode });
}

function dodge(g, dt) {
  const b = g.bob, th = hazardById(g, b.threatId), run = b.dir * runSpeed(g);
  b.timer -= dt;
  const next = scanThreat(g, b.threatId);
  if (next) b.spotted = b.spotted?.id === next.id ? { id: next.id, t: b.spotted.t + dt } : { id: next.id, t: 0 };
  const vx = th && b.timer > 0 ? ACTIONS[actionOf(b.move, th)].update(g, b.move, th, dt) : null;
  if (vx !== null) { b.waited = vx === 0 && b.onGround; return vx; }
  // After waiting for something to land he stands a beat longer to be sure.
  if (!th && b.waited && b.onGround && (b.linger += dt) < g.tun.wait_linger_s) return 0;
  if (th && !KINDS[th.kind].recurring) b.handled.add(th.id);
  // Ran out of patience: think again (he may have his breath back by now), and the second time just go.
  else if (th && b.timer <= 0) { if (th.stalled) b.handled.add(th.id); th.stalled = true; }
  b.sprinting = false;
  setState(g, 'Run');
  return run;
}

// Is there trouble (or a wall) close on the side he would back into?
function hemmedIn(g, th) {
  const b = g.bob, away = Math.sign(cx(b) - cx(th)) || -b.dir, reach = g.tun.back_off_s * g.tun.bob_speed;
  const row = Math.floor((b.y + b.h - 2) / g.T);
  for (let d = g.T; d <= reach + g.T; d += g.T) if (solidAt(g, Math.floor((cx(b) + away * d) / g.T), row)) return true;
  return g.hazards.some(h => {
    if (h === th || h.gone || h.kind === 'girder' || h.kind === 'turret') return false;
    const d = (cx(h) - cx(b)) * away;
    return d > 0 && d < reach + 40 && Math.abs(h.y + h.h - (b.y + b.h)) < g.T * 1.5;
  });
}

const inZone = (g, h) => { const [lo, hi] = KINDS[h.kind].zone(g, h), x = cx(g.bob); return x > lo && x < hi; };

export const ACTIONS = {
  ...MOVE_ACTIONS,
  jump_over: {
    // Something that walks at him he'd rather back away from, unless he is hemmed in or it keeps coming.
    fits: (g, m, th) => headroom(g) && (!KINDS[th.kind].unit || !g.has.instinct || th.backed > 0 || hemmedIn(g, th)),
    update(g, m, th) {
      const b = g.bob, run = b.dir * g.tun.bob_speed;
      if (b.dodgeJumped) return b.onGround ? null : run;
      const c = KINDS[th.kind].closing(g, th);
      if (c.passed) return null;
      if (b.onGround && c.ttc <= g.tun.dodge_jump_ttc) { jump(g); b.dodgeJumped = true; }
      return run;
    },
  },
  // Turn and run for a moment. Free, but it costs him ground.
  back_off: {
    fits: (g, m, th) => !th.backed && !hemmedIn(g, th),
    update(g, m, th) {
      const b = g.bob, away = Math.sign(cx(b) - cx(th)) || -b.dir;
      if (b.timer < g.tun.dodge_timeout_s - g.tun.back_off_s) { th.backed = 1; b.spotted = { id: th.id, t: 1 }; return null; } // he knows it is still there
      return away * g.tun.bob_speed;
    },
  },
  // Survival instinct: stop short of where it will land and let it pass. Free, but only from outside the zone.
  wait_out: {
    fits: (g, m, th) => !inZone(g, th),
    update(g, m, th) {
      if (KINDS[th.kind].safe?.(g, th)) return null;
      const [lo, hi] = KINDS[th.kind].zone(g, th), x = cx(g.bob);
      const ahead = g.bob.dir > 0 ? lo >= x : hi <= x;
      return ahead ? 0 : null;
    },
  },
  // Already standing in it: get out by the near side, then wait or carry on.
  clear_zone: {
    fits: (g, m, th) => inZone(g, th),
    update(g, m, th) {
      const [lo, hi] = KINDS[th.kind].zone(g, th), x = cx(g.bob);
      if (x > lo && x < hi) return (x - lo < hi - x ? -1 : 1) * g.tun.bob_speed;
      return ACTIONS.wait_out.update(g, m, th);
    },
  },
};
