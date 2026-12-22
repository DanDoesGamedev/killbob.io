// Bob: a state machine that runs for the door. Think, then act; every rule here is general, no level scripting.
// ACTIONS has one entry per `action` in bob.json:
//   fits(g, move, threat)        -> can this move answer that threat right now? (optional)
//   update(g, move, threat, dt)  -> vx while dodging, or null when finished
import { solidAt, moveBox, overlap, cx, emit, kill, rnd, EPS, hazardById } from './world.js';
import { KINDS } from './hazards.js';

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
  emit(g, 'jump');
}

function turn(g) {
  g.bob.dir = -g.bob.dir;
  emit(g, 'turn');
}

export function updateBob(g, dt) {
  const b = g.bob, t = g.tun;
  b.stamina = Math.min(t.bob_stamina_max, b.stamina + t.stamina_regen * dt);
  if (b.iframes > 0) b.iframes -= dt;

  let vx = 0;
  switch (b.state) {
    case 'Run': {
      vx = b.dir * t.bob_speed;
      const threat = scanThreat(g);
      // Anything he already spotted while dodging needs that much less thinking about.
      const seen = threat && b.spotted?.id === threat.id ? b.spotted.t : 0;
      b.spotted = null;
      if (threat) setState(g, 'Think', { threat, timer: t.bob_think_ms / 1000 - seen });
      break;
    }
    case 'Think':
      // Thinking is reaction time: he keeps running until he acts.
      vx = b.dir * t.bob_speed;
      b.timer -= dt;
      if (b.timer <= 0) decide(g);
      break;
    case 'Dodge':
      vx = dodge(g, dt);
      break;
    case 'Panic':
      vx = (b.panicMode === 'flee' ? -b.dir : b.dir) * t.bob_speed;
      if (b.stamina >= t.panic_recover_stamina && !overwhelmed(g)) setState(g, 'Run');
      break;
  }

  if (!b.onGround && b.vy !== 0) vx = b.vx; // in the air he is committed to his jump

  // The AI does the platforming: steps and pits cost no stamina. What he can't cross, he turns back from.
  if (b.onGround && vx) {
    const way = terrain(g, Math.sign(vx));
    if (way === 'jump') jump(g);
    else if (way === 'blocked') {
      if (b.state === 'Run' || b.state === 'Think') { turn(g); vx = -vx; } else vx = 0;
    }
  }
  if (vx) b.facing = Math.sign(vx);
  b.vx = vx;

  b.vy = Math.min(b.vy + t.gravity * dt, t.max_fall_speed);
  const hit = moveBox(g, b, b.vx * dt, b.vy * dt);
  b.onGround = false;
  if (hit.y) { if (b.vy > 0) b.onGround = true; b.vy = 0; }

  const T = g.T, e = g.map.exit;
  if (b.y > g.map.h) kill(g, 'fell');
  else if (overlap(b, { x: e.c * T, y: e.r * T, w: T, h: T })) {
    b.state = 'Exit';
    g.outcome = { result: 'lost', reason: 'escaped' };
    emit(g, 'escaped');
  }
}

// ---------- platforming ----------

// What the ground in front of him asks for: 'walk', 'jump' (free) or 'blocked' (turn round, like a lemming).
function terrain(g, dir) {
  const b = g.bob, T = g.T, look = g.tun.auto_jump_lookahead_px, canJump = !!g.has.jump;
  const c = Math.floor((dir > 0 ? b.x + b.w + look : b.x - look) / T);
  const own = Math.floor(cx(b) / T);
  const feet = Math.floor((b.y + b.h + EPS) / T), body = feet - 1;
  if (c === own) return 'walk';

  if (solidAt(g, c, body)) {
    let up = 1;
    while (up <= g.tun.jump_tiles_up && solidAt(g, c, body - up)) up++;
    if (!canJump || up > g.tun.jump_tiles_up) return 'blocked';
    for (let i = 1; i <= up; i++) if (solidAt(g, own, body - i)) return 'blocked'; // no headroom to get up there
    return 'jump';
  }
  if (solidAt(g, c, feet)) return 'walk';

  // Nothing underfoot ahead. A step down is fine once he can jump; a real drop only if it has a bottom.
  if (!canJump) return 'blocked';
  let depth = 1;
  while (feet + depth < g.map.rows && !solidAt(g, c, feet + depth)) depth++;
  const bottomless = feet + depth >= g.map.rows;
  if (depth <= g.tun.jump_tiles_up) return bottomless ? jumpOrTurn(g, dir, c, feet) : 'walk';
  return canClear(g, dir, c, feet) ? 'jump' : bottomless ? 'blocked' : 'walk';
}
const jumpOrTurn = (g, dir, c, feet) => (canClear(g, dir, c, feet) ? 'jump' : 'blocked');

// Seconds in the air for a jump that lands `rise` px higher than it started.
export function airtime(g, rise = 0) {
  const v = g.tun.bob_jump_velocity, disc = v * v - 2 * g.tun.gravity * rise;
  return disc < 0 ? 0 : (v + Math.sqrt(disc)) / g.tun.gravity;
}

// Is there floor within a plain running jump on the far side of the gap that starts at column c?
function canClear(g, dir, c, feet) {
  const T = g.T, speed = g.tun.bob_speed;
  for (let k = 1; k <= 8; k++) {
    for (let up = 1; up >= -1; up--) {
      if (!solidAt(g, c + dir * k, feet - up) || solidAt(g, c + dir * k, feet - up - 1)) continue;
      return speed * airtime(g, up * T) >= k * T + g.tun.auto_jump_lookahead_px + 2;
    }
  }
  return false;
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
  const known = g.moves.filter(m => m.trigger?.includes(name) && (ACTIONS[actionOf(m, th)].fits?.(g, m, th) ?? true));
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
  const b = g.bob, th = hazardById(g, b.threatId), run = b.dir * g.tun.bob_speed;
  b.timer -= dt;
  const next = scanThreat(g, b.threatId);
  if (next) b.spotted = b.spotted?.id === next.id ? { id: next.id, t: b.spotted.t + dt } : { id: next.id, t: 0 };
  const vx = th && b.timer > 0 ? ACTIONS[actionOf(b.move, th)].update(g, b.move, th, dt) : null;
  if (vx !== null) { b.waited = vx === 0 && b.onGround; return vx; }
  // After waiting for something to land he stands a beat longer to be sure.
  if (!th && b.waited && b.onGround && (b.linger += dt) < g.tun.wait_linger_s) return 0;
  if (th && (b.timer <= 0 || !KINDS[th.kind].recurring)) b.handled.add(th.id); // out of patience = goes anyway
  setState(g, 'Run');
  return run;
}

// Is there trouble (or a wall) close on the side he would back into?
function hemmedIn(g, th) {
  const b = g.bob, away = Math.sign(cx(b) - cx(th)) || -b.dir, reach = g.tun.back_off_s * g.tun.bob_speed;
  if (solidAt(g, Math.floor((cx(b) + away * g.T) / g.T), Math.floor((b.y + b.h - 2) / g.T))) return true;
  return g.hazards.some(h => {
    if (h === th || h.gone || h.kind === 'girder' || h.kind === 'turret') return false;
    const d = (cx(h) - cx(b)) * away;
    return d > 0 && d < reach + 40 && Math.abs(h.y + h.h - (b.y + b.h)) < g.T * 1.5;
  });
}

const inZone = (g, h) => { const [lo, hi] = KINDS[h.kind].zone(g, h), x = cx(g.bob); return x > lo && x < hi; };

export const ACTIONS = {
  jump_over: {
    // Something that walks at him he'd rather back away from, unless he is hemmed in or it keeps coming.
    fits: (g, m, th) => !KINDS[th.kind].unit || !g.has.instinct || th.backed > 0 || hemmedIn(g, th),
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
      if (b.timer < g.tun.dodge_timeout_s - g.tun.back_off_s) { th.backed = 1; return null; }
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
