// Helpers shared by the tool files.
import { solidAt, cx, emit, hitBob } from './world.js';
import { isBreakable } from './level.js';

export const ready = h => h.age * 1000 >= h.telegraph_ms;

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

// Time until a moving thing reaches him, given how both are moving.
export function closingOn(g, h) {
  const b = g.bob, rel = cx(b) - cx(h);
  const speed = (h.vx - b.vx) * Math.sign(rel);
  if (speed <= 0) return { passed: true };
  return { ttc: Math.max(Math.abs(rel) - (b.w + h.w) / 2, 0) / speed };
}

// A blast at (x, y): hurts Bob inside the tool's blast_px, and digs breakable tiles inside its crater_px.
export function explode(g, h, x, y) {
  const { blast_px: blast = 0, crater_px: crater = 0 } = g.toolDefs[h.tool], b = g.bob;
  if (blast) {
    emit(g, 'explode', { tool: h.tool, x, y, r: blast });
    const dx = Math.max(b.x - x, 0, x - (b.x + b.w)), dy = Math.max(b.y - y, 0, y - (b.y + b.h));
    if (!g.outcome && Math.hypot(dx, dy) < blast) hitBob(g, h);
  }
  if (crater) carve(g, x, y, crater);
}

export function carve(g, x, y, r) {
  const T = g.T;
  let n = 0;
  for (let row = Math.floor((y - r) / T); row <= Math.floor((y + r) / T); row++) {
    for (let c = Math.floor((x - r) / T); c <= Math.floor((x + r) / T); c++) {
      if (row < 0 || row >= g.map.rows || c < 0 || c >= g.map.cols || !isBreakable(g.map.tile[row * g.map.cols + c])) continue;
      const dx = Math.max(c * T - x, 0, x - (c + 1) * T), dy = Math.max(row * T - y, 0, y - (row + 1) * T);
      if (Math.hypot(dx, dy) >= r) continue;
      breakTile(g, c, row); n++;
    }
  }
  return n;
}

export function breakTile(g, c, r) {
  g.map.tile[r * g.map.cols + c] = '.';
  emit(g, 'dig', { x: (c + 0.5) * g.T, y: (r + 0.5) * g.T });
}
