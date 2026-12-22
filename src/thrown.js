// Tools that arrive and blow up: sheep bomb, banana rain.
import { solidAt, overlapsSolid, moveBox, cx, cy, emit, rnd } from './world.js';
import { ready, explode } from './hazard-util.js';

// Time until this blast matters to Bob, or null while he can ignore it.
function blastNear(g, h, x, secsLeft) {
  if (secsLeft > g.tun.fuse_notice_s) return null;
  const d = Math.abs(cx(g.bob) - x), r = g.toolDefs[h.tool].blast_px;
  return d < r + g.tun.bob_sight_px / 2 ? Math.max(0, d - r) : null;
}
const blastZone = (g, h, x) => { const r = g.toolDefs[h.tool].blast_px + g.bob.w / 2 + g.tun.meteor_safe_margin_px; return [x - r, x + r]; };

export const THROWN_KINDS = {
  // Trots in from one side, hops at random, turns at walls and ledges. Tap it to light a short fuse.
  sheep: {
    inFlight: true,
    place(g, def, base, c, r, x) {
      const T = g.T, bx = cx(g.bob), dir = x < bx ? 1 : -1;
      const col = Math.max(0, Math.min(g.map.cols - 1, Math.floor((bx - dir * g.tun.boulder_entry_px) / T)));
      while (r > 0 && solidAt(g, col, r)) r--;
      if (solidAt(g, col, r)) return null;
      return { ...base, x: col * T + (T - base.w) / 2, y: (r + 1) * T - base.h, dir, vx: 0, vy: 0, fuse: g.tun.sheep_auto_s, lit: false, onGround: false };
    },
    update(g, h, dt) {
      if (!ready(h)) return;
      const t = g.tun;
      h.fuse -= dt;
      if (h.fuse <= 0) { h.gone = true; return explode(g, h, cx(h), cy(h)); }
      if (h.onGround && rnd(g) < t.sheep_hop_per_s * dt) { h.vy = -t.sheep_hop_px_s; emit(g, 'baa', { tool: h.tool, x: cx(h), y: h.y }); }
      h.vx = h.dir * t.sheep_speed;
      h.vy = Math.min(h.vy + t.gravity * dt, t.max_fall_speed);
      const res = moveBox(g, h, h.vx * dt, h.vy * dt);
      h.onGround = res.y && h.vy > 0;
      if (res.y) h.vy = 0;
      if (h.y > g.map.h) { h.gone = true; return; }
      const ahead = Math.floor((h.dir > 0 ? h.x + h.w + 1 : h.x - 1) / g.T), feet = Math.floor((h.y + h.h + 1) / g.T);
      if (res.x || (h.onGround && !solidAt(g, ahead, feet) && !solidAt(g, ahead, feet + 1))) h.dir = -h.dir;
    },
    poke(g, h) { // the player clicked it
      if (h.lit) return false;
      h.lit = true;
      h.fuse = Math.min(h.fuse, g.tun.sheep_lit_s);
      emit(g, 'fuse', { tool: h.tool, x: cx(h), y: h.y });
      return true;
    },
    perceive: (g, h) => (ready(h) ? blastNear(g, h, cx(h), h.fuse) : null),
    zone: (g, h) => blastZone(g, h, cx(h)),
  },

  // The tool itself is just the shake of the tree; it lets 3-5 bananas go around Bob.
  banana: {
    inFlight: true,
    place: (g, def, base) => ({ ...base, x: cx(g.bob) - base.w / 2, y: 0 }),
    update(g, h) {
      h.x = cx(g.bob) - h.w / 2;
      if (!ready(h)) return;
      const t = g.tun, n = t.banana_min + Math.floor(rnd(g) * (t.banana_max - t.banana_min + 1));
      for (let i = 0; i < n; i++) {
        const x = Math.max(10, Math.min(g.map.w - 10, cx(g.bob) + (rnd(g) * 2 - 1) * t.banana_spread_px));
        let gr = 0;
        while (gr < g.map.rows && !solidAt(g, Math.floor(x / g.T), gr)) gr++;
        g.spawn.push({ tool: h.tool, kind: 'bananabomb', x: x - 6, y: -14 - i * 10, w: 12, h: 12, age: 0, telegraph_ms: 250 + i * t.banana_gap_ms, groundY: gr * g.T, phase: 'telegraph', spin: rnd(g) * 6 });
      }
      h.gone = true;
    },
    perceive: () => null,
  },
  bananabomb: {
    inFlight: true,
    deflect(g, h) { h.gone = true; },
    update(g, h, dt) {
      if (h.phase === 'telegraph' && ready(h)) h.phase = 'fall';
      if (h.phase !== 'fall') return;
      h.y += g.tun.banana_fall_px_s * dt; h.spin += 9 * dt;
      if (overlapsSolid(g, h) || (!g.outcome && Math.abs(cx(h) - cx(g.bob)) < 12 && h.y + h.h > g.bob.y && h.y < g.bob.y + g.bob.h)) { h.gone = true; explode(g, h, cx(h), h.y + h.h); }
      else if (h.y > g.map.h) h.gone = true;
    },
    perceive: (g, h) => blastNear(g, h, cx(h), (h.groundY - h.y) / g.tun.banana_fall_px_s),
    zone: (g, h) => blastZone(g, h, cx(h)),
  },
};
