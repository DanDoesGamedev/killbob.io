// Bob's mouth. Watches the game's events and picks a line; the browser draws the bubble.
// Uses its own randomness, so what he says never changes what he does. Lines are in data/barks.json.
import { overwhelmed } from './bob.js';
import { cx, cy } from './world.js';

export const TRIGGERS = ['start', 'dodge', 'near_miss', 'missed_window', 'wasted', 'panic', 'escape', 'idle'];
const ALWAYS = ['start', 'missed_window', 'escape']; // the rest only some of the time

export const createBarker = (barks, tun, rand = Math.random) =>
  ({ barks, tun, rand, left: {}, quiet: 0, started: false, openFor: 0, usedSince: false, idleAt: tun.bark_idle_s });

// Feed it the events of this frame, before they are cleared. Returns { trigger, text } or null.
export function bark(k, g, dt, name = 'Bob') {
  k.quiet -= dt;
  const trigger = pick(k, g, dt);
  if (!trigger || (k.quiet > 0 && trigger !== 'escape')) return null;
  if (!ALWAYS.includes(trigger) && k.rand() > k.tun.bark_chance) { k.quiet = 1; return null; }
  k.quiet = k.tun.bark_gap_s;
  if (!k.left[trigger]?.length) k.left[trigger] = [...k.barks[trigger]]; // every line once before any repeats
  const [text] = k.left[trigger].splice(Math.floor(k.rand() * k.left[trigger].length), 1);
  return { trigger, text: text.replaceAll('{bob}', name) };
}

function pick(k, g, dt) {
  const t = k.tun, b = g.bob, has = type => g.events.some(e => e.type === type);
  if (has('escaped')) return 'escape';
  if (g.outcome || g.prep > 0) return null;
  if (has('use')) k.usedSince = true;

  // He was too tired to dodge anything, and got his breath back without you lifting a finger.
  let missed = false;
  if (overwhelmed(g)) { if (!k.openFor) k.usedSince = false; k.openFor += dt; }
  else { missed = k.openFor > t.bark_window_s && !k.usedSince; k.openFor = 0; }
  if (missed) return 'missed_window';

  if (!k.started && g.time > 0.5) { k.started = true; return 'start'; }
  if (has('panic')) return 'panic';
  const bang = !has('hit') && g.events.find(e => e.type === 'impact' || e.type === 'explode');
  if (bang) {
    const d = Math.hypot(bang.x - cx(b), bang.y - cy(b));
    if (d < t.bark_near_px) return 'near_miss';
    if (d > t.bark_far_px) return 'wasted';
  }
  if (has('dodge')) return 'dodge';
  const since = Math.min(g.sinceLastUse, g.time);
  if (since < t.bark_idle_s) k.idleAt = t.bark_idle_s;
  if (since > k.idleAt && Object.values(g.tools).some(s => s.uses > 0)) { k.idleAt = since + t.bark_idle_s; return 'idle'; }
  return null;
}
