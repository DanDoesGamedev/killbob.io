// The god's tools once they are in the level. One entry per tool `kind`:
//   place(g, def, base, c, r, x, y)  -> hazard, or null if it can't go there (never changes the game)
//   update(g, h, dt)                 -> moves it, hits Bob, sets h.gone
//   perceive(g, h)                   -> how far away Bob notices it (px), or null
//   closing(g, h)                    -> { ttc: seconds to contact } or { passed: true }
//   inFlight                         -> true if it is still on its way (holds the out-of-tools countdown)
//   zone(g, h)                       -> [left, right] a falling thing will hit (optional)
import { solidAt, overlapsSolid, moveBox, overlap, cx, emit, hitBob } from './world.js';

const ready = h => h.age * 1000 >= h.telegraph_ms;

// Distance to a thing on his floor, ahead of him; null if behind, elsewhere or out of sight.
export function gapAhead(g, h, sight = g.tun.bob_sight_px) {
  const b = g.bob;
  if (Math.abs(h.y + h.h - (b.y + b.h)) > g.T * (b.onGround ? 1.5 : 3.5)) return null; // from the air he sees further down
  const gap = b.dir > 0 ? h.x - (b.x + b.w) : b.x - (h.x + h.w);
  return gap >= 0 && gap <= sight ? gap : null;
}

export const isPassed = (g, h) => (g.bob.dir > 0 ? g.bob.x > h.x + h.w : g.bob.x + g.bob.w < h.x);

// First floor surface at or below row r in column c (or the top of the block he tapped). Null if none.
export function floorRow(g, c, r) {
  if (solidAt(g, c, r)) { while (r > 0 && solidAt(g, c, r - 1)) r--; }
  else { while (r < g.map.rows && !solidAt(g, c, r)) r++; }
  return r >= g.map.rows || r === 0 ? null : r;
}

export const KINDS = {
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
      if (overlapsSolid(g, h) || h.y > g.map.h) { h.gone = true; emit(g, 'impact', { tool: h.tool, x: cx(h), y: h.y + h.h }); }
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

// Time until a moving thing reaches him, given how both are moving.
export function closingOn(g, h) {
  const b = g.bob, rel = cx(b) - cx(h);
  const speed = (h.vx - b.vx) * Math.sign(rel);
  if (speed <= 0) return { passed: true };
  return { ttc: Math.max(Math.abs(rel) - (b.w + h.w) / 2, 0) / speed };
}

export function updateHazards(g, dt) {
  for (const h of g.hazards) { h.age += dt; if (!h.gone) KINDS[h.kind].update(g, h, dt); }
  g.hazards = g.hazards.filter(h => !h.gone);
}
