// Tools that sit in the terrain: pit, girder, spike plate, flame vent, swinging axe.
import { solidAt, tileAt, overlap, cx, emit, hitBob } from './world.js';
import { ready, gapAhead, isPassed, floorRow } from './hazard-util.js';

// Will running straight on carry Bob through `boxAt(g, h, t)` (null = harmless at that moment)? Looks a crossing ahead.
export function safeToRun(g, h, reach) {
  const b = g.bob, speed = g.tun.bob_speed, box = { x: b.x, y: b.y, w: b.w, h: b.h };
  const secs = (reach + b.w * 2) / speed;
  for (let t = 0; t <= secs; t += 0.03) {
    box.x = b.x + b.dir * speed * t;
    for (const slip of [-0.05, 0, 0.05]) { // he likes a little margin either way
      const danger = boxAt(g, h, t + slip);
      if (danger && overlap(box, danger)) return false;
    }
  }
  return true;
}
const boxAt = (g, h, t) => TRAP_KINDS[h.kind].boxAt(g, h, t);

const wide = (h, by) => [h.x - by, h.x + h.w + by];

export const TRAP_KINDS = {
  // Trapdoor: opens a moment after he is on it. He only knows if he watched it being set (or can smell bait).
  pit: {
    place(g, def, base, c, r) {
      const fr = floorRow(g, c, r), T = g.T;
      return fr === null ? null : { ...base, x: c * T + (T - base.w) / 2, y: fr * T - base.h, c, r: fr, armed: false, seen: false, open: 0, on: 0 };
    },
    update(g, h, dt) {
      const t = g.tun, b = g.bob;
      if (!h.armed) {
        if (gapAhead(g, h) !== null) h.seen = true;
        if (ready(h)) { h.armed = true; emit(g, 'armed', { id: h.id }); }
        return;
      }
      if (h.open > 0) {
        h.open -= dt;
        if (h.open <= 0 && !overlap(b, { x: h.c * g.T, y: h.r * g.T, w: g.T, h: g.map.h })) {
          for (const [i, ch] of h.saved) g.map.tile[i] = ch;
          h.gone = true;
        }
        return;
      }
      const x = cx(b), on = b.onGround && x > h.c * g.T && x < (h.c + 1) * g.T && Math.abs(b.y + b.h - h.r * g.T) < 2;
      h.on = on ? h.on + dt : 0;
      if (h.on < t.pit_delay_s) return;
      h.saved = [];
      for (let r = h.r; solidAt(g, h.c, r); r++) { const i = r * g.map.cols + h.c; h.saved.push([i, g.map.tile[i]]); g.map.tile[i] = '.'; }
      h.open = t.pit_open_s;
      emit(g, 'trapdoor', { tool: h.tool, x: (h.c + 0.5) * g.T, y: h.r * g.T });
    },
    perceive: (g, h) => (h.open <= 0 && (h.seen || (h.armed && g.has.big_brain)) ? gapAhead(g, h) : null),
    closing(g, h) {
      if (isPassed(g, h)) return { passed: true };
      const gap = g.bob.dir > 0 ? h.c * g.T - (g.bob.x + g.bob.w) : g.bob.x - (h.c + 1) * g.T;
      return { ttc: Math.max(gap + 8, 0) / g.tun.bob_speed };
    },
  },

  // A thin wall, Worms-style: a stack of girder tiles that falls apart after a while.
  girder: {
    place(g, def, base, c, r) {
      const T = g.T, n = g.tun.girder_tiles, cells = [];
      for (let i = 0; i < n; i++) if (tileAt(g, c, r - i) === '.' && r - i >= 0) cells.push(r - i); else break;
      const box = { x: c * T, y: (r - cells.length + 1) * T, w: T, h: cells.length * T };
      const door = g.map.exit, start = g.map.spawn;
      if (!cells.length || overlap(g.bob, box) || [door, start].some(p => p.c === c && cells.includes(p.r))) return null;
      return { ...base, ...box, c, cells, up: false };
    },
    update(g, h) {
      const at = r => r * g.map.cols + h.c;
      if (!h.up) {
        if (!ready(h)) return;
        h.cells = h.cells.filter(r => tileAt(g, h.c, r) === '.' && !overlap(g.bob, { x: h.c * g.T, y: r * g.T, w: g.T, h: g.T }));
        for (const r of h.cells) g.map.tile[at(r)] = 'g';
        h.up = true;
        emit(g, 'clang', { tool: h.tool, x: cx(h), y: h.y + h.h });
        return;
      }
      h.cells = h.cells.filter(r => g.map.tile[at(r)] === 'g'); // he may have dug some out
      if (h.cells.length && h.age < g.tun.girder_life_s) return;
      for (const r of h.cells) { g.map.tile[at(r)] = '.'; emit(g, 'dig', { x: cx(h), y: (r + 0.5) * g.T }); }
      h.gone = true;
    },
    perceive: () => null, // it is ground, not a threat: his platforming deals with it
  },

  // Harmless to run across; the spikes only come up under someone who stops.
  plate: {
    place(g, def, base, c, r) {
      const fr = floorRow(g, c, r), T = g.T;
      return fr === null ? null : { ...base, x: c * T + (T - base.w) / 2, y: fr * T - base.h, on: 0, up: 0 };
    },
    update(g, h, dt) {
      const b = g.bob, x = cx(b);
      if (h.up > 0) {
        h.up -= dt;
        if (!g.outcome && overlap(b, { x: h.x, y: h.y - 12, w: h.w, h: h.h + 12 })) hitBob(g, h);
        return;
      }
      h.on = b.onGround && x > h.x && x < h.x + h.w && Math.abs(b.y + b.h - (h.y + h.h)) < 2 ? h.on + dt : 0;
      if (h.on >= g.tun.plate_stand_s) { h.up = g.tun.plate_up_s; h.on = 0; emit(g, 'spikes', { tool: h.tool, x: cx(h), y: h.y }); }
    },
    perceive: () => null, // he knows it only bites if he stands still
  },

  // Fire on a timer: off, a short warning, on.
  vent: {
    recurring: true, // stays a threat after he has dealt with it once
    place(g, def, base, c, r) {
      const fr = floorRow(g, c, r), T = g.T;
      return fr === null ? null : { ...base, x: c * T + (T - base.w) / 2, y: fr * T - base.h };
    },
    // 0..1 = how high the flame is at this moment
    flame(g, h, ahead = 0) {
      const t = g.tun, age = h.age + ahead - h.telegraph_ms / 1000;
      if (age < 0) return 0;
      return age % (t.vent_on_s + t.vent_off_s) < t.vent_on_s ? 1 : 0;
    },
    boxAt(g, h, t) {
      const high = g.tun.vent_height_px;
      return TRAP_KINDS.vent.flame(g, h, t) ? { x: h.x, y: h.y + h.h - high, w: h.w, h: high } : null;
    },
    update(g, h) {
      const fire = boxAt(g, h, 0);
      if (!!fire !== !!h.lit) { h.lit = !!fire; if (fire) emit(g, 'flame', { tool: h.tool, x: cx(h), y: h.y }); }
      if (fire && !g.outcome && overlap(g.bob, fire)) hitBob(g, h);
      if (h.age > g.tun.vent_life_s) h.gone = true;
    },
    perceive(g, h) {
      const gap = gapAhead(g, h, g.tun.timing_sight_px);
      return gap === null || safeToRun(g, h, gap + h.w) ? null : gap;
    },
    zone: (g, h) => wide(h, g.bob.w / 2 + g.tun.meteor_safe_margin_px),
    safe: (g, h) => safeToRun(g, h, 60),
  },

  // Hangs from a ceiling. Clears the floor by enough to slide under, not enough to run under.
  axe: {
    recurring: true,
    place(g, def, base, c, r) {
      while (r > 0 && !solidAt(g, c, r - 1)) r--;
      if (r <= 0 || solidAt(g, c, r)) return null; // no ceiling here
      let fr = r;
      while (fr < g.map.rows && !solidAt(g, c, fr)) fr++;
      const T = g.T, room = (fr < g.map.rows ? fr * T : g.map.h) - r * T;
      const len = Math.min(g.tun.axe_max_px, room - g.tun.axe_clear_px - base.h / 2);
      if (len < 20) return null;
      const h = { ...base, px: (c + 0.5) * T, py: r * T, len, floor: fr * T };
      return { ...h, ...TRAP_KINDS.axe.blade(g, h, 0) };
    },
    angle: (g, h, ahead = 0) => g.tun.axe_swing_rad * Math.cos((h.age + ahead) * Math.PI * 2 / g.tun.axe_period_s),
    blade(g, h, ahead) {
      const a = TRAP_KINDS.axe.angle(g, h, ahead);
      return { x: h.px + Math.sin(a) * h.len - h.w / 2, y: h.py + Math.cos(a) * h.len - h.h / 2 };
    },
    boxAt: (g, h, t) => (h.age + t < h.telegraph_ms / 1000 ? null : { ...TRAP_KINDS.axe.blade(g, h, t), w: h.w, h: h.h }),
    update(g, h) {
      Object.assign(h, TRAP_KINDS.axe.blade(g, h, 0));
      if (ready(h) && !g.outcome && overlap(g.bob, h)) hitBob(g, h);
      if (h.age > g.tun.axe_life_s) h.gone = true;
    },
    reach: (g, h) => Math.sin(g.tun.axe_swing_rad) * h.len + h.w / 2,
    perceive(g, h) {
      const b = g.bob, reach = TRAP_KINDS.axe.reach(g, h), feet = b.y + b.h;
      if (feet > h.floor + 4 || feet < h.py) return null; // different storey
      const gap = b.dir > 0 ? h.px - reach - (b.x + b.w) : b.x - (h.px + reach);
      if (gap < -reach * 2 || gap > g.tun.timing_sight_px) return null;
      return safeToRun(g, h, Math.max(gap, 0) + reach * 2) ? null : Math.max(gap, 0);
    },
    closing(g, h) {
      const b = g.bob, reach = TRAP_KINDS.axe.reach(g, h);
      if (b.dir > 0 ? b.x > h.px + reach : b.x + b.w < h.px - reach) return { passed: true };
      const gap = b.dir > 0 ? h.px - reach - (b.x + b.w) : b.x - (h.px + reach);
      return { ttc: Math.max(gap, 0) / g.tun.bob_speed };
    },
    zone(g, h) { const r = TRAP_KINDS.axe.reach(g, h) + g.bob.w / 2 + 2; return [h.px - r, h.px + r]; },
    safe: (g, h) => safeToRun(g, h, TRAP_KINDS.axe.reach(g, h) * 2 + 10),
  },
};
