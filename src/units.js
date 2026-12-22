// Tools that walk about or shoot: goomba, goblin mook, turret (and the turret's bullets).
import { solidAt, moveBox, overlap, cx, cy, emit, hitBob } from './world.js';
import { ready, floorRow, closingOn } from './hazard-util.js';

// Same storey and near enough to matter?
const level = (g, h, by = 26) => Math.abs(h.y + h.h - (g.bob.y + g.bob.h)) < by || (!g.bob.onGround && Math.abs(cy(h) - cy(g.bob)) < g.T * 3.5);

function onFloor(g, base, c, r, x) {
  const fr = floorRow(g, c, r);
  if (fr === null) return null;
  const left = Math.max(0, Math.min(g.map.w - base.w, x - base.w / 2)), col = Math.floor((left + base.w / 2) / g.T);
  if (solidAt(g, col, fr - 1) || !solidAt(g, col, fr)) return null;
  return { ...base, x: Math.max(col * g.T, Math.min((col + 1) * g.T - base.w, left)), y: fr * g.T - base.h, vx: 0, vy: 0 };
}

// Walks at h.vx; bumps into walls and turns, and turns at ledges too.
function walk(g, h, dt) {
  h.vy = Math.min(h.vy + g.tun.gravity * dt, g.tun.max_fall_speed);
  const res = moveBox(g, h, h.vx * dt, h.vy * dt);
  if (res.y) h.vy = 0;
  if (h.y > g.map.h) { h.gone = true; return; }
  if (!res.y) return;
  const ahead = Math.floor((h.vx > 0 ? h.x + h.w + 1 : h.x - 1) / g.T), feet = Math.floor((h.y + h.h + 1) / g.T);
  if (res.x || !solidAt(g, ahead, feet)) { h.dir = -h.dir; h.vx = -h.vx; }
}

// Ahead of him, on his storey, and he can see it.
function seen(g, h, sight = g.tun.bob_sight_px) {
  if (!level(g, h)) return null;
  const b = g.bob, gap = b.dir > 0 ? h.x - (b.x + b.w) : b.x - (h.x + h.w);
  return gap > -4 && gap <= sight ? Math.max(gap, 0) : null;
}
// Coming up behind him faster than he runs?
function chasing(g, h, sight) {
  if (!level(g, h)) return null;
  const rel = cx(g.bob) - cx(h);
  return Math.sign(rel) === h.dir && Math.abs(rel) < sight && Math.abs(h.vx) > g.tun.bob_speed ? Math.abs(rel) : null;
}

export function killUnit(g, h, how) {
  h.gone = true;
  emit(g, 'squash', { tool: h.tool, how, x: cx(h), y: cy(h) });
}

export const UNIT_KINDS = {
  goomba: {
    unit: 'small', recurring: true,
    place: (g, def, base, c, r, x) => { const h = onFloor(g, base, c, r, x); return h && { ...h, dir: h.x > g.bob.x ? -1 : 1, backed: 0 }; },
    update(g, h, dt) {
      if (!ready(h) || (!h.up && overlap(g.bob, h))) return; // it won't climb out right under him
      h.up = true;
      h.vx = h.dir * g.tun.goomba_speed;
      walk(g, h, dt);
      if (!g.outcome && overlap(g.bob, h)) {
        const b = g.bob;
        if (g.has.stomp && b.vy > 0 && b.y + b.h < h.y + h.h * 0.75) { b.vy = -g.tun.stomp_bounce_px_s; return killUnit(g, h, 'stomp'); }
        hitBob(g, h);
      }
      if (h.age > g.tun.unit_life_s) h.gone = true;
    },
    perceive: (g, h) => seen(g, h, g.tun.unit_sight_px),
    closing: closingOn,
  },

  // Patrols; charges when it sees him; stops to swing. Only the swing hurts.
  goblin: {
    unit: 'big', recurring: true,
    place: (g, def, base, c, r, x) => { const h = onFloor(g, base, c, r, x); return h && { ...h, dir: h.x > g.bob.x ? -1 : 1, backed: 0, mode: 'patrol', t: 0 }; },
    update(g, h, dt) {
      if (!ready(h)) return;
      const t = g.tun, b = g.bob, rel = cx(b) - cx(h), near = level(g, h) && !g.outcome;
      h.t -= dt;
      const go = (mode, secs) => { h.mode = mode; h.t = secs; };
      if (h.mode === 'patrol') {
        h.vx = h.dir * t.goblin_walk;
        if (h.t <= 0 && near && Math.abs(rel) < t.goblin_sight_px) { h.dir = Math.sign(rel) || 1; go('charge', t.goblin_charge_s); emit(g, 'growl', { tool: h.tool, x: cx(h), y: h.y }); }
      } else if (h.mode === 'charge') {
        h.vx = h.dir * t.goblin_charge;
        if (near && Math.abs(rel) < t.goblin_reach_px) { h.dir = Math.sign(rel) || h.dir; go('windup', t.goblin_windup_s); }
        else if (h.t <= 0 || Math.sign(rel) !== h.dir) go('patrol', t.goblin_rest_s);
      } else if (h.mode === 'windup') {
        h.vx = 0;
        if (h.t <= 0) { go('swing', t.goblin_swing_s); emit(g, 'swing', { tool: h.tool, x: cx(h), y: cy(h) }); }
      } else {
        h.vx = 0;
        const hitbox = { x: h.dir > 0 ? cx(h) : cx(h) - t.goblin_reach_px - 8, y: h.y - 4, w: t.goblin_reach_px + 8, h: h.h };
        if (near && overlap(b, hitbox)) hitBob(g, h);
        if (h.t <= 0) go('patrol', t.goblin_rest_s);
      }
      walk(g, h, dt);
      if (h.age > t.unit_life_s) h.gone = true;
    },
    perceive: (g, h) => seen(g, h, g.tun.unit_sight_px) ?? chasing(g, h, g.tun.unit_sight_px),
    closing: closingOn,
  },

  // Sweeps 180 degrees; when Bob is in its short beam it stops, takes aim, and fires a burst.
  turret: {
    unit: 'gun',
    place: (g, def, base, c, r, x) => { const h = onFloor(g, base, c, r, x); return h && { ...h, sweep: 0, aim: Math.PI, mode: 'sweep', t: 0, shots: 0, ammo: g.tun.turret_bursts }; },
    update(g, h, dt) {
      if (!ready(h)) return;
      const t = g.tun, b = g.bob, ox = cx(h), oy = h.y + 6;
      h.t -= dt;
      if (h.mode === 'sweep') {
        h.sweep += dt * t.turret_sweep_rad_s;
        h.aim = Math.PI * (0.5 + 0.5 * Math.cos(h.sweep)); // pi = left, 0 = right, over the top
        const dx = cx(b) - ox, dy = oy - cy(b), a = Math.max(0, Math.min(Math.PI, Math.atan2(dy, dx) < -Math.PI / 2 ? Math.PI : Math.atan2(dy, dx)));
        if (h.t <= 0 && !g.outcome && Math.hypot(dx, dy) < t.turret_range_px && Math.abs(a - h.aim) < t.turret_beam_rad && clearShot(g, ox, oy, cx(b), cy(b))) {
          h.mode = 'lock'; h.t = t.turret_lock_s; h.shots = t.turret_burst; h.target = Math.atan2(cy(b) - oy, dx);
          emit(g, 'lock', { tool: h.tool, x: ox, y: oy });
        }
      } else if (h.t <= 0) {
        const s = t.turret_bullet_px_s;
        g.spawn.push({ tool: h.tool, as: 'bullet', kind: 'bullet', from: h.id, x: ox - 3, y: oy - 3, w: 6, h: 6, age: 0, telegraph_ms: 0, vx: Math.cos(h.target) * s, vy: Math.sin(h.target) * s });
        emit(g, 'shot', { tool: h.tool, x: ox, y: oy });
        h.t = t.turret_shot_gap_s;
        if (--h.shots <= 0) { h.mode = 'sweep'; h.t = t.turret_rest_s; if (--h.ammo <= 0) killUnit(g, h, 'empty'); }
      }
    },
    perceive: () => null, // he reacts to the bullets, not the box
  },

  bullet: {
    inFlight: true,
    deflect(g, h) { h.friendly = true; h.vx = -h.vx; h.vy = -h.vy; },
    update(g, h, dt) {
      h.x += h.vx * dt; h.y += h.vy * dt;
      const c = Math.floor(cx(h) / g.T), r = Math.floor(cy(h) / g.T);
      if (h.friendly) { // knocked back by Bob: takes out whatever unit it meets
        const u = g.hazards.find(o => !o.gone && UNIT_KINDS[o.kind]?.unit && overlap(o, h));
        if (u) { h.gone = true; return killUnit(g, u, 'deflect'); }
      } else if (!g.outcome && overlap(g.bob, h)) { h.gone = true; return hitBob(g, h); }
      if (solidAt(g, c, r) || h.x < -40 || h.x > g.map.w + 40 || h.y > g.map.h || h.age > 3) h.gone = true;
    },
    perceive(g, h) {
      if (h.friendly) return null;
      const b = g.bob, rel = cx(b) - cx(h);
      if (Math.sign(rel) !== Math.sign(h.vx) || Math.abs(rel) > g.tun.bob_sight_px) return null;
      const at = cy(h) + h.vy * Math.abs(rel / (h.vx || 1));
      return at > b.y - 10 && at < b.y + b.h + 10 ? Math.abs(rel) : null;
    },
    closing: closingOn,
  },
};

function clearShot(g, x0, y0, x1, y1) {
  const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 8);
  for (let i = 1; i < n; i++) if (solidAt(g, Math.floor((x0 + (x1 - x0) * i / n) / g.T), Math.floor((y0 + (y1 - y0) * i / n) / g.T))) return false;
  return true;
}
