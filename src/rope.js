// Rope swing: a plain pendulum from a grapple point (tile `o`).
import { solidAt, tileAt, overlapsSolid, cx, emit } from './world.js';
import { runSpeed } from './bob.js';

const HAND = 2; // he holds the rope this far below the top of his box
const DT = 1 / 60;

// Nearest grapple point ahead of and above him, within rope reach and with a clear line. Null if none.
export function grapplePoint(g, dir) {
  const b = g.bob, T = g.T, R = g.tun.rope_reach_px, n = Math.ceil(R / T), hx = cx(b), hy = b.y + HAND;
  let best = null, bestD = R;
  const c0 = Math.floor(hx / T), r0 = Math.floor(hy / T);
  for (let r = Math.max(0, r0 - n); r < r0; r++) for (let i = 0; i <= n; i++) {
    const c = c0 + dir * i;
    if (tileAt(g, c, r) !== 'o') continue;
    const x = (c + 0.5) * T, y = (r + 0.5) * T, d = Math.hypot(x - hx, y - hy);
    if ((x - hx) * dir > 0 && d < bestD && clear(g, hx, hy, x, y)) { best = { x, y }; bestD = d; }
  }
  return best;
}
function clear(g, x0, y0, x1, y1) {
  const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 8);
  for (let i = 1; i < n; i++) if (solidAt(g, Math.floor((x0 + (x1 - x0) * i / n) / g.T), Math.floor((y0 + (y1 - y0) * i / n) / g.T))) return false;
  return true;
}

function hang(g, a) {
  const dx = cx(g.bob) - a.x, dy = g.bob.y + HAND - a.y;
  a.len = Math.hypot(dx, dy);
  a.low = dy;                  // knees up: never swings lower than he started
  a.angle = Math.atan2(dx, dy); // 0 = hanging straight down
  a.spin = g.bob.dir * runSpeed(g) * g.tun.rope_push / a.len;
  return a;
}
// One tick of the pendulum. Returns where his box should be.
function swing(g, a, dt) {
  const t = g.tun;
  a.spin -= (t.rope_gravity / a.len) * Math.sin(a.angle) * dt;
  const most = t.rope_max_px_s / a.len;
  a.spin = Math.max(-most, Math.min(most, a.spin));
  a.angle += a.spin * dt;
  a.len = Math.max(t.rope_min_px, Math.min(a.len - t.rope_reel_px_s * dt, a.low / Math.max(Math.cos(a.angle), 0.2))); // and he climbs a little
  return { x: a.x + Math.sin(a.angle) * a.len - g.bob.w / 2, y: a.y + Math.cos(a.angle) * a.len - HAND };
}

// If he let go here at (vx, vy), would he come down on something?
export function lands(g, box, vx, vy) {
  const p = { x: box.x, y: box.y, w: g.bob.w, h: g.bob.h }, step = DT;
  for (let t = 0; t < 1.4; t += step) {
    p.x += vx * step;
    if (overlapsSolid(g, p)) return false; // into a wall
    vy = Math.min(vy + g.tun.gravity * step, g.tun.max_fall_speed);
    p.y += vy * step;
    if (overlapsSolid(g, p)) return vy > 0;
  }
  return false;
}
const letGo = (g, vx, vy) => [g.bob.dir * Math.min(Math.max(Math.abs(vx), runSpeed(g)), g.tun.rope_max_px_s), Math.min(vy, -g.tun.rope_hop_px_s)];

// Plays the swing out in his head: is there a moment to let go that puts him on the far side?
export function canSwing(g, point) {
  const a = hang(g, { ...point }), dir = g.bob.dir;
  let at = { x: g.bob.x, y: g.bob.y };
  for (let t = 0; t < 2; t += DT) {
    const to = swing(g, a, DT);
    if (overlapsSolid(g, { ...to, w: g.bob.w, h: g.bob.h })) return false;
    if (a.angle * dir > 0 && lands(g, at, ...letGo(g, (to.x - at.x) / DT, (to.y - at.y) / DT))) return true;
    if (a.spin * dir <= 0) return false;
    at = to;
  }
  return false;
}

export const ROPE_ACT = {
  pose: 'swing', floats: true,
  start(g, a) { hang(g, a); emit(g, 'rope', { x: a.x, y: a.y }); },
  update(g, a, dt) {
    const b = g.bob, bumped = a.at && Math.hypot(b.x - a.at.x, b.y - a.at.y) > 3; // something is in the way
    const to = a.at = swing(g, a, dt);
    b.vx = (to.x - b.x) / dt; b.vy = (to.y - b.y) / dt;
    const [vx, vy] = letGo(g, b.vx, b.vy);
    const past = a.angle * b.dir > 0;
    if (!bumped && a.t < 4 && !(past && (lands(g, b, vx, vy) || a.spin * b.dir <= 0))) return true;
    b.vx = vx; b.vy = vy;
    return false;
  },
};
