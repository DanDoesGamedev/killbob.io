// Moves that take Bob over for a moment: slide, roll, wall run, wall kick, and when to reach for them.
// ACTS run instead of the state machine while b.act is set: update() steers him and returns false when it is over.
import { solidAt, overlapsSolid, overlap, cx, emit } from './world.js';
import { KINDS } from './hazards.js';
import { ROPE_ACT, grapplePoint, lands } from './rope.js';
import { COMBAT_ACTS, COMBAT_ACTIONS, incoming } from './combat.js';
import { pay, canAfford, drain, jump, runSpeed } from './bob.js';

export function startAct(g, kind, move, extra = {}) {
  g.bob.act = { kind, t: 0, pose: ACTS[kind].pose, ...extra };
  if (move) emit(g, 'move', { move: move.id });
  ACTS[kind].start?.(g, g.bob.act);
}

// Shrinks or restores his box without moving his feet. False if there's no room to stand up.
function setHeight(g, h) {
  const b = g.bob, feet = b.y + b.h;
  if (h > b.h && overlapsSolid(g, { x: b.x, y: feet - h, w: b.w, h })) return false;
  b.y = feet - h; b.h = h;
  return true;
}
export const standUp = g => setHeight(g, g.tun.bob_h);

// Would this hazard touch him within `secs`, if nothing changes?
export function imminent(g, h, secs) {
  const b = g.bob, K = KINDS[h.kind];
  if (h.gone) return false;
  for (let t = 0; t <= secs + 1e-6; t += 0.04) {
    const me = { x: b.x + b.vx * t, y: b.y, w: b.w, h: b.h };
    const box = K.boxAt ? K.boxAt(g, h, t) : K.harm ? K.harm(g, h, t) : null;
    if (box && overlap(me, box)) return true;
  }
  return false;
}
export const anyImminent = (g, secs) => g.hazards.find(h => !h.friendly && imminent(g, h, secs));

export const ACTS = {
  ...COMBAT_ACTS,
  swing: ROPE_ACT,
  slide: {
    pose: 'slide',
    start(g) { setHeight(g, g.tun.bob_slide_h); },
    update(g, a) {
      const b = g.bob;
      b.vx = b.dir * g.tun.bob_speed * g.tun.slide_mult;
      const th = a.under && g.hazards.find(h => h.id === a.under && !h.gone); // stay down until it is behind him
      if (th && a.t < g.tun.slide_max_s && !KINDS[th.kind].closing(g, th).passed) return true;
      return a.t < g.tun.slide_s || !standUp(g); // and until there is room to stand
    },
  },
  roll: {
    pose: 'roll',
    start(g) { setHeight(g, g.tun.bob_roll_h); g.bob.iframes = Math.max(g.bob.iframes, g.tun.roll_iframes_s); },
    update(g, a) {
      const b = g.bob;
      b.vx = b.dir * g.tun.bob_speed * g.tun.roll_mult;
      return a.t < g.tun.roll_s || !standUp(g);
    },
  },
  // Straight up the face of a wall, then over the top.
  wall_run: {
    pose: 'climb', floats: true,
    update(g, a) {
      const b = g.bob;
      b.vx = 0; b.vy = -g.tun.wall_run_px_s;
      if (b.y + b.h > a.top - 3 && a.t < 1.6) return true;
      b.vy = -60; b.vx = b.dir * runSpeed(g);
      return false;
    },
  },
  // Rebounds between two walls. Each kick is paid for; when he can't pay, he drops.
  wall_kick: {
    pose: 'jump',
    update(g, a) {
      const b = g.bob;
      if (a.t > 6 || (b.onGround && a.t > 0.1)) return false;
      if (b.y + b.h < a.top && a.side === a.over) { b.vx = a.over * g.tun.wall_kick_px_s; b.dir = a.over; return false; } // clear of the top
      b.vx = a.side * g.tun.wall_kick_px_s;
      const reach = Math.floor((a.side > 0 ? b.x + b.w + 1 : b.x - 1) / g.T);
      const touching = solidAt(g, reach, Math.floor((b.y + b.h / 2) / g.T)) || solidAt(g, reach, Math.floor((b.y + b.h - 2) / g.T));
      if (touching && b.vy > -g.tun.wall_kick_up_px_s * 0.7) {
        if (!pay(g, g.has.wall_kick)) return false;
        const left = b.y + b.h - a.top + 10;
        if (a.side === a.over && left < g.tun.wall_mantle_px) { b.vy = -Math.sqrt(2 * g.tun.gravity * Math.max(left, 1)); return true; } // last hop, over the edge
        a.side = -a.side; b.vy = -g.tun.wall_kick_up_px_s;
        b.facing = a.side;
        emit(g, 'kick', { x: cx(b), y: b.y + b.h });
      }
      return true;
    },
  },
};

// ---------- answers to threats ----------

const headroom = g => { const b = g.bob, r = Math.floor((b.y - 8) / g.T); return !solidAt(g, Math.floor((b.x + 1) / g.T), r) && !solidAt(g, Math.floor((b.x + b.w - 1) / g.T), r); };

export const MOVE_ACTIONS = {
  ...COMBAT_ACTIONS,
  // Under anything that leaves a gap above the floor: an axe, a boulder at head height, a turret's fire.
  slide_under: {
    fits(g, m, th) {
      const feet = g.bob.y + g.bob.h, low = feet - g.tun.bob_slide_h;
      if (th.kind === 'axe') return true;
      if (th.kind === 'bullet') return th.y + th.h < low + 2;
      return th.y + th.h < low;
    },
    update(g, m, th) {
      const b = g.bob, c = KINDS[th.kind].closing(g, th);
      if (c.passed) return null;
      if (b.onGround && !b.act && c.ttc <= g.tun.slide_ttc) { startAct(g, 'slide', null, { under: th.id }); b.handled.add(th.id); return null; }
      return b.dir * runSpeed(g);
    },
  },
  // Through it, untouchable, for two pips. The last resort: only when nothing cheaper fits.
  roll_through: {
    update(g, m, th) {
      const b = g.bob;
      if (b.onGround && !b.act && imminent(g, th, g.tun.roll_ttc)) { startAct(g, 'roll'); return null; }
      return b.dir * runSpeed(g);
    },
  },
  // Something on his heels: burn stamina to leave it behind.
  outrun: {
    fits: (g, m, th) => Math.sign(cx(g.bob) - cx(th)) === g.bob.dir,
    update(g, m, th, dt) {
      const b = g.bob;
      b.sprinting = drain(g, m, dt) && Math.abs(cx(b) - cx(th)) < g.tun.sprint_clear_px;
      return b.sprinting ? b.dir * runSpeed(g) : null;
    },
  },
};

// ---------- reflexes: checked every tick, whatever state he is in ----------

export function reflexes(g) {
  const b = g.bob, has = g.has;
  if (b.act || g.outcome) return;
  // Something flying at him: the sword is up before he has time to think.
  if (has.deflect && b.onGround && incoming(g)) {
    if (b.state === 'Dodge' && b.move?.id === 'deflect') b.timer = 0; // already paid for when he decided
    else if (!pay(g, has.deflect)) return;
    return startAct(g, 'parry', has.deflect);
  }
  // About to be hit on the ground: roll, if he has two pips.
  if (has.roll && b.onGround && b.iframes <= 0 && anyImminent(g, g.tun.roll_ttc)) {
    if (b.state === 'Dodge' && b.move?.id === 'roll') b.timer = 0; // already paid for when he decided
    else if (!pay(g, has.roll)) return;
    return startAct(g, 'roll', has.roll);
  }
  if (b.onGround) { b.jumpsLeft = 1; return; }
  if (!b.jumpsLeft || !has.double_jump) return;
  // Second jump: planned (a wide gap), or because he is about to come down on something.
  const planned = b.plan === 'double' && b.vy > g.tun.double_jump_vy;
  if (!planned && !(b.vy > 0 && canAfford(g, has.double_jump) && anyImminent(g, g.tun.double_jump_ttc))) return;
  if (!planned) { pay(g, has.double_jump); emit(g, 'move', { move: 'double_jump' }); }
  b.jumpsLeft = 0; b.plan = null;
  jump(g);
}

// Falling into nothing: throw a rope if there is something to hang it on, or kick back up off a wall.
export function catchFall(g) {
  const b = g.bob, k = g.has.wall_kick, rope = g.has.rope_swing, T = g.T;
  if ((!k && !rope) || b.act || b.onGround || b.vy < 60 || b.plan === 'double' || lands(g, b, b.vx, b.vy)) return;
  const row = Math.floor((b.y + b.h / 2) / T);
  for (let r = row + 1; r < g.map.rows; r++) if (solidAt(g, Math.floor(cx(b) / T), r)) return; // there's a floor down there
  const point = rope && canAfford(g, rope) && grapplePoint(g, b.dir);
  if (point) { pay(g, rope); return startAct(g, 'swing', rope, point); }
  if (!k || !canAfford(g, k)) return;
  for (const side of [b.dir, -b.dir]) {
    const c = Math.floor((side > 0 ? b.x + b.w + 6 : b.x - 6) / T);
    if (!solidAt(g, c, row) || !solidAt(g, c, Math.floor((b.y + 2) / T))) continue;
    let top = row; while (top > 0 && solidAt(g, c, top - 1)) top--;
    pay(g, k);
    startAct(g, 'wall_kick', k, { side: -side, over: side, top: top * T });
    b.vy = -g.tun.wall_kick_up_px_s;
    return;
  }
}
export { headroom };
