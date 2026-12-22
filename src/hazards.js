// The god's tools once they are in the level. One entry per tool `kind`:
//   place(g, def, base, c, r, x, y)  -> hazard, or null if it can't go there (never changes the game)
//   update(g, h, dt)                 -> moves it, hits Bob, sets h.gone
//   perceive(g, h)                   -> how far away Bob notices it (px), or null
//   closing(g, h)                    -> { ttc: seconds to contact } or { passed: true }
//   inFlight                         -> true if it is still on its way (holds the out-of-tools countdown)
//   zone(g, h)                       -> [left, right] he must not stand in (optional)
//   safe(g, h)                       -> true when he could run through right now (things on a timer)
//   poke(g, h)                       -> the player tapped it (returns true if that did something)
//   deflect(g, h)                    -> Bob's sword knocked it back
//   unit                             -> 'small' | 'big' | 'gun' for things Bob can fight
//   recurring                        -> true if it stays a threat after he has dodged it once
import { solidAt, overlapsSolid, moveBox, overlap, cx, emit, hitBob } from './world.js';
import { ready, gapAhead, isPassed, floorRow, closingOn, explode } from './hazard-util.js';
import { TRAP_KINDS } from './traps.js';
import { UNIT_KINDS } from './units.js';
import { THROWN_KINDS } from './thrown.js';

export const KINDS = {
  ...TRAP_KINDS,
  ...UNIT_KINDS,
  ...THROWN_KINDS,

  trap: {
    place(g, def, base, c, r) {
      const fr = floorRow(g, c, r), T = g.T;
      return fr === null ? null : { ...base, x: c * T + (T - base.w) / 2, y: fr * T - base.h, armed: false };
    },
    update(g, h) {
      if (!h.armed && ready(h)) { h.armed = true; emit(g, 'armed', { id: h.id }); }
      if (h.armed && !g.outcome && overlap(g.bob, h)) { h.gone = true; hitBob(g, h); }
    },
    perceive: (g, h) => gapAhead(g, h),
    closing(g, h) {
      if (isPassed(g, h)) return { passed: true };
      const gap = g.bob.dir > 0 ? h.x - (g.bob.x + g.bob.w) : g.bob.x - (h.x + h.w);
      return { ttc: Math.max(gap, 0) / g.tun.bob_speed };
    },
  },

  meteor: {
    inFlight: true, // the out-of-tools countdown waits for it
    place(g, def, base, c, r, x) {
      const mx = Math.max(base.w / 2, Math.min(g.map.w - base.w / 2, x));
      let gr = 0;
      while (gr < g.map.rows && !solidAt(g, Math.floor(mx / g.T), gr)) gr++;
      return { ...base, x: mx - base.w / 2, y: -base.h, phase: 'telegraph', groundY: gr * g.T };
    },
    update(g, h, dt) {
      if (h.phase === 'telegraph' && ready(h)) h.phase = 'fall';
      if (h.phase !== 'fall') return;
      h.y += g.tun.meteor_fall_speed * dt;
      if (!g.outcome && overlap(g.bob, h)) { h.gone = true; return hitBob(g, h); }
      if (overlapsSolid(g, h) || h.y > g.map.h) { h.gone = true; emit(g, 'impact', { tool: h.tool, x: cx(h), y: h.y + h.h }); explode(g, h, cx(h), h.y + h.h); }
    },
    zone(g, h) {
      const half = h.w / 2 + g.bob.w / 2 + g.tun.meteor_safe_margin_px;
      return [cx(h) - half, cx(h) + half];
    },
    perceive(g, h) {
      const [lo, hi] = KINDS.meteor.zone(g, h), x = cx(g.bob);
      if (x > lo && x < hi) return 0;
      const gap = g.bob.dir > 0 ? lo - x : x - hi;
      return gap > 0 && gap <= g.tun.bob_sight_px ? gap : null;
    },
  },

  boulder: {
    inFlight: true,
    place(g, def, base, c, r, x) {
      // It rolls in from just off-screen on the side he tapped, or from the level's edge if that is nearer.
      const T = g.T, bx = cx(g.bob), dir = x < bx ? 1 : -1;
      const col = Math.max(0, Math.min(g.map.cols - 1, Math.floor((bx - dir * g.tun.boulder_entry_px) / T)));
      while (r > 0 && solidAt(g, col, r)) r--;
      if (solidAt(g, col, r)) return null;
      return { ...base, x: col * T + (T - base.w) / 2, y: r * T + (T - base.h), dir, vx: 0, vy: 0, spin: 0, phase: 'telegraph' };
    },
    update(g, h, dt) {
      if (h.phase === 'telegraph' && ready(h)) { h.phase = 'roll'; h.vx = h.dir * g.tun.boulder_speed; }
      if (h.phase !== 'roll') return;
      h.vy = Math.min(h.vy + g.tun.gravity * dt, g.tun.max_fall_speed);
      const res = moveBox(g, h, h.vx * dt, h.vy * dt);
      if (res.y) h.vy = 0;
      h.spin += (h.vx * dt) / (h.w / 2);
      if (!g.outcome && overlap(g.bob, h)) hitBob(g, h);
      if (res.x || h.y > g.map.h) { h.gone = true; emit(g, 'impact', { tool: h.tool, x: cx(h), y: h.y + h.h / 2 }); }
    },
    perceive(g, h) {
      const rel = cx(g.bob) - cx(h);
      if (Math.sign(rel) !== h.dir) return null; // rolling away from him
      return Math.abs(rel) <= g.tun.bob_hear_px ? Math.abs(rel) : null;
    },
    closing(g, h) {
      if (h.phase === 'telegraph') return { ttc: Infinity };
      return closingOn(g, h);
    },
  },
};

// harm(g, h, t): the box that would hurt him t seconds from now, or null. Bob's reflexes use it.
const drift = (h, t, vx = h.vx || 0, vy = 0) => ({ x: h.x + vx * t, y: h.y + vy * t, w: h.w, h: h.h });
const blastBox = (g, h, x, y) => { const r = g.toolDefs[h.tool].blast_px * 0.9; return { x: x - r, y: y - r, w: r * 2, h: r * 2 }; };
const HARM = {
  trap: (g, h) => (h.armed ? h : null),
  meteor: (g, h, t) => (h.phase === 'fall' ? drift(h, t, 0, g.tun.meteor_fall_speed) : null),
  boulder: (g, h, t) => (h.phase === 'roll' ? drift(h, t, h.vx, h.vy) : null),
  goomba: (g, h, t) => drift(h, t),
  goblin: (g, h, t) => ((h.mode === 'windup' && h.t <= t) || h.mode === 'swing' ? { x: cx(h) - (h.dir > 0 ? 0 : g.tun.goblin_reach_px), y: h.y, w: g.tun.goblin_reach_px, h: h.h } : null),
  bullet: (g, h, t) => drift(h, t, h.vx, h.vy),
  sheep: (g, h, t) => (h.fuse <= t + 0.05 ? blastBox(g, h, cx(h), h.y) : null),
  bananabomb: (g, h, t) => ((h.groundY - h.y - h.h) / g.tun.banana_fall_px_s <= t ? blastBox(g, h, cx(h), h.groundY) : null),
};
for (const [k, fn] of Object.entries(HARM)) KINDS[k].harm = fn;

export function updateHazards(g, dt) {
  for (const h of g.hazards) { h.age += dt; if (!h.gone) KINDS[h.kind].update(g, h, dt); }
  for (const h of g.spawn) g.hazards.push({ ...h, id: g.nextId++ }); // things tools let loose (bullets, bananas)
  g.spawn.length = 0;
  g.hazards = g.hazards.filter(h => !h.gone);
}
