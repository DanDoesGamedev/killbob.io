// Tiles, boxes and small helpers shared by Bob (bob.js) and the hazards (hazards.js).
import { isSolid } from './level.js';

export const EPS = 1e-4;
export const overlap = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
export const cx = b => b.x + b.w / 2;
export const cy = b => b.y + b.h / 2;

export function tileAt(g, c, r) {
  if (r < 0 || r >= g.map.rows) return '.';       // open sky above, open pit below
  if (c < 0 || c >= g.map.cols) return '#';       // level sides are walls
  return g.map.tile[r * g.map.cols + c];
}
export const solidAt = (g, c, r) => isSolid(tileAt(g, c, r));

// Visits every solid tile the box overlaps, as (tileLeft, tileTop, tileBottom).
function eachSolid(g, b, fn) {
  const T = g.T;
  const c0 = Math.floor(b.x / T), c1 = Math.floor((b.x + b.w - EPS) / T);
  const r0 = Math.floor(b.y / T), r1 = Math.floor((b.y + b.h - EPS) / T);
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
    const ch = tileAt(g, c, r);
    if (!isSolid(ch)) continue;
    const bottom = ch === '=' ? (r + 0.5) * T : (r + 1) * T; // a low barrier leaves a gap to slide through
    if (b.y < bottom - EPS) fn(c * T, r * T, bottom);
  }
}
export function overlapsSolid(g, b) {
  let hit = false;
  eachSolid(g, b, () => { hit = true; });
  return hit;
}

export function moveBox(g, b, dx, dy) {
  let x = false, y = false;
  if (dx) {
    b.x += dx;
    let to = null;
    eachSolid(g, b, left => { const s = dx > 0 ? left - b.w : left + g.T; to = to === null ? s : dx > 0 ? Math.min(to, s) : Math.max(to, s); });
    if (to !== null) { b.x = to; x = true; }
  }
  if (dy) {
    b.y += dy;
    let to = null;
    eachSolid(g, b, (left, top, bottom) => { const s = dy > 0 ? top - b.h : bottom; to = to === null ? s : dy > 0 ? Math.min(to, s) : Math.max(to, s); });
    if (to !== null) { b.y = to; y = true; }
  }
  return { x, y };
}

// Seeded randomness kept as a number on the game, so a game can be cloned mid-run.
export function rnd(g) {
  g.rng = (g.rng + 0x6d2b79f5) | 0;
  let t = Math.imul(g.rng ^ (g.rng >>> 15), 1 | g.rng);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export const emit = (g, type, extra) => g.events.push({ type, ...extra });
export const hazardById = (g, id) => g.hazards.find(h => h.id === id && !h.gone) || null;

export function kill(g, reason) {
  g.bob.state = 'Dead';
  g.bob.act = null;
  g.bob.vx = 0;
  g.outcome = { result: 'won', reason };
  emit(g, 'dead', { reason });
}

export function hitBob(g, h) {
  const b = g.bob;
  if (b.iframes > 0 || g.outcome) return;
  b.health--;
  emit(g, 'hit', { tool: h.tool, x: cx(b), y: cy(b) });
  if (b.health <= 0) kill(g, h.tool);
  else b.iframes = g.tun.hit_iframes_s;
}
