// Short-lived eye candy: rings, bits, dust, floating words, screen shake, slow motion on a kill.
// Fed by the game's events; never touches the game. With motion off, only the shake and the slow motion go.
export const createFx = data => ({ list: [], shake: 0, power: 0, slow: 0, ground: true, run: 0, data });

// How fast the game should run right now.
export const pace = fx => (fx.slow > 0 ? fx.data.tunables.kill_slow_rate : 1);

export function shakeOffset(fx) {
  if (!(fx.shake > 0)) return [0, 0];
  const a = fx.power * (fx.shake / fx.data.tunables.shake_secs);
  return [Math.sin(fx.shake * 95) * a, Math.cos(fx.shake * 121) * a * 0.7];
}

const spray = (n, x, y, color, wide, up) => Array.from({ length: n }, () => ({ kind: 'bit', x, y, vx: (Math.random() - 0.5) * wide, vy: -Math.random() * up, color, life: 0.6 }));
const puffs = (n, x, y, color) => Array.from({ length: n }, (_, i) => ({ kind: 'puff', x, y, vx: (i - (n - 1) / 2) * 22, color, life: 0.35 }));

function make(ev, g, data) {
  const P = data.tunables.palette, b = g.bob, x = b.x + b.w / 2, y = b.y + b.h / 2, tint = g.toolDefs[ev.tool]?.color ?? P.muted;
  const ring = (color, life, r, at = ev) => ({ kind: 'ring', x: at.x, y: at.y, r, color, life });
  const word = (text, color, life) => ({ kind: 'text', text, x, y: b.y - 32, color, life });
  const label = id => data.bob.moves.find(m => m.id === id)?.label.toLowerCase();
  switch (ev.type) {
    case 'use': return [ring(tint, 0.3, 14)];
    case 'impact': return [ring(P.muted, 0.4), ...spray(5, ev.x, ev.y, tint, 200, 160), ...puffs(4, ev.x, ev.y, P.muted)];
    case 'explode': return [{ kind: 'flash', x: ev.x, y: ev.y, r: ev.r, color: P.text, life: 0.12 }, ring(P.think, 0.45, ev.r), ...spray(12, ev.x, ev.y, P.think, 420, 300)];
    case 'dig': return spray(6, ev.x, ev.y, P.soft_edge, 160, 180);
    case 'clang': return puffs(4, ev.x, ev.y, P.girder);
    case 'squash': return spray(8, ev.x, ev.y, tint, 220, 200);
    case 'smash': return [ring(P.text, 0.25, 34), ...spray(6, ev.x, ev.y, P.muted, 260, 160)];
    case 'deflect': return [ring(P.dodge, 0.3), ...spray(4, ev.x, ev.y, P.text, 260, 120)];
    case 'hit': return [ring(P.panic, 0.6, 26, { x, y })];
    case 'dead': return [ring(P.panic, 0.6, 26, { x, y }), ring(P.text, 0.9, 70, { x, y }), ...spray(16, x, y, P.bob, 320, 300)];
    case 'dodge': return [word(label(ev.move) ?? 'dodge', P.dodge, 0.8)];
    case 'move': return [word(label(ev.move), P.dodge, 0.8)];
    case 'hold': return [word(ev.why === 'bait' ? 'smells bait' : 'watching you', P.think, 1.2)];
    case 'panic': return [word(ev.panicMode === 'flee' ? 'runs away' : 'panics', P.panic, 0.9)];
    case 'escaped': return spray(10, x, y, P.exit, 200, 260);
  }
  return [];
}

export function updateFx(fx, g, dt, motion) {
  const t = fx.data.tunables, b = g.bob, feet = b.y + b.h, x = b.x + b.w / 2;
  fx.shake = Math.max(0, fx.shake - dt);
  fx.slow = Math.max(0, fx.slow - dt);
  for (const f of fx.list) f.t += dt;
  fx.list = fx.list.filter(f => f.t < f.life);
  const add = l => { for (const f of l) fx.list.push({ ...f, t: 0 }); };

  for (const ev of g.events) {
    add(make(ev, g, fx.data));
    const push = t.shake_px[ev.type];
    if (motion && push && (push >= fx.power || fx.shake <= 0)) { fx.shake = t.shake_secs; fx.power = push; }
    if (motion && ev.type === 'dead') fx.slow = t.kill_slow_s;
  }
  if (b.onGround && !fx.ground) add(puffs(3, x, feet, t.palette.muted));      // landing
  fx.run = b.onGround ? fx.run + Math.abs(b.vx) * dt : 0;
  if (fx.run > t.puff_every_px) { fx.run = 0; add(puffs(1, x - b.facing * 6, feet - 1, t.palette.tile_edge)); } // footsteps
  fx.ground = b.onGround;
}
