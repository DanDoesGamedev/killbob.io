// Bob's judgement before he commits to a jump over a gap.
//   big_brain     looks where he'd land. Something there? He takes the low road, or waits for it to clear.
//   see_the_code  reads your cooldowns and your cursor, and goes when you can't do anything about it.
// Both give up after hold_max_s, so nobody can park him for ever.
import { cx } from './world.js';
import { KINDS } from './hazards.js';

// Is anything of yours sitting on, or about to hit, the floor around (x, y)?
export function hot(g, x, y) {
  const near = g.tun.bait_px;
  return g.hazards.some(h => {
    const K = KINDS[h.kind];
    if (h.gone || h.friendly || h.kind === 'girder' || Math.abs(h.y + h.h - y) > g.T * 2 && !K.inFlight) return false;
    if (K.zone) { const [lo, hi] = K.zone(g, h); return x > lo - near / 2 && x < hi + near / 2; }
    return Math.abs(cx(h) - x) < near;
  });
}

// Could you act this instant, and are you looking at the place he is about to jump to?
export function watched(g, x) {
  const ready = Object.values(g.tools).some(s => s.uses > 0 && s.cooldown <= 0);
  return ready && (!g.cursor || Math.abs(g.cursor.x - x) < g.tun.cursor_px);
}

// The way he picks, given the one his legs would take. `low` = there is ground below, so dropping down is a way too.
export function secondThoughts(g, way, low) {
  const b = g.bob, land = way.land;
  if (!land || b.state === 'Panic') return way;
  const bait = g.has.big_brain && hot(g, land.x, land.y);
  if (bait && low) return { go: 'walk' };
  if (!bait && !(g.has.see_the_code && watched(g, land.x))) return way;
  return b.held < g.tun.hold_max_s ? { go: 'hold', why: bait ? 'bait' : 'watched' } : way;
}
