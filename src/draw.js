// Draws the level, the tools in play and the effects. Reads the game, never changes it.
import { solidAt, tileAt } from './world.js';
import { drawBody, drawPips, poseFor } from './bob-art.js';
import { HAZARD_ART } from './hazard-art.js';
import { edgeMarker, toScreen } from './camera.js';
import { drawBackdrop } from './backdrop.js';
import { shakeOffset } from './effects.js';

const TAU = Math.PI * 2;
export const STATE_COLOUR = { Run: 'bob', Think: 'think', Dodge: 'dodge', Panic: 'panic', Dead: 'dead', Exit: 'exit' };
const FONT = 'ui-monospace, "SF Mono", Menlo, Consolas, monospace';

function drawHazard(ctx, g, h, a, bg) {
  const P = g.tun.palette;
  ctx.save();
  ctx.globalAlpha = a;
  ctx.fillStyle = ctx.strokeStyle = g.toolDefs[h.tool].color;
  HAZARD_ART[h.kind](ctx, h, a, g, bg, P);
  ctx.restore();
}

// view: { cam, dpr, ghost, fx, pips, phase, dt, tunables }
export function drawGame(ctx, g, view) {
  const { cam, dpr, tunables: tun } = view, P = tun.palette, T = g.T, bg = tun.background;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, cam.vw, cam.vh);
  drawBackdrop(ctx, cam, g.map, P);
  const z = cam.zoom, [sx, sy] = shakeOffset(view.fx), left = cam.x - cam.vw / z / 2, top = cam.y - cam.vh / z / 2;
  ctx.setTransform(dpr * z, 0, 0, dpr * z, (sx - left * z) * dpr, (sy - top * z) * dpr);

  // tiles in view (the level's sides are walls, so solid carries on past them)
  const c0 = Math.floor(left / T), c1 = Math.floor((left + cam.vw / z) / T);
  const r0 = Math.max(0, Math.floor(top / T)), r1 = Math.min(g.map.rows - 1, Math.floor((top + cam.vh / z) / T));
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) drawTile(ctx, g, c, r, P, T, bg);

  const e = g.map.exit;                           // exit door
  ctx.strokeStyle = P.exit; ctx.lineWidth = 2;
  ctx.strokeRect(e.c * T + 6, e.r * T + 2, T - 12, T - 2);
  ctx.fillStyle = P.exit + '33';
  ctx.fillRect(e.c * T + 6, e.r * T + 2, T - 12, T - 2);

  for (const h of g.hazards) drawHazard(ctx, g, h, 1, bg);
  if (view.ghost) drawHazard(ctx, g, view.ghost, 0.35, bg);
  if (view.noGo) drawNoGo(ctx, view.noGo, g.map.h, P);
  if (!(g.prep > 0)) drawBob(ctx, g, view, P, bg);
  drawEffects(ctx, view.fx.list);

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (view.bubble) drawBubble(ctx, cam, g.bob, view.bubble, P, tun);
  if (view.spot) drawSpotlight(ctx, cam, view.spot, P, tun);
  else if (!(g.prep > 0)) drawMarker(ctx, g, cam, P, bg);
}

function drawTile(ctx, g, c, r, P, T, bg) {
  const ch = tileAt(g, c, r);
  if (ch === 'o') {                               // grapple point: a ring on a bolt
    const x = (c + 0.5) * T, y = (r + 0.5) * T;
    ctx.fillStyle = P.tile_edge; ctx.fillRect(x - 5, y - 12, 10, 5);
    ctx.strokeStyle = P.exit; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(x, y, 6, 0, TAU); ctx.stroke();
    return;
  }
  if (!solidAt(g, c, r)) return;
  if (ch === 'g') {                               // girder: lattice
    ctx.strokeStyle = P.girder; ctx.lineWidth = 2.5;
    const x = c * T + 5, y = r * T, w = T - 10;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + T); ctx.moveTo(x + w, y); ctx.lineTo(x + w, y + T);
    ctx.moveTo(x, y); ctx.lineTo(x + w, y + T / 2); ctx.lineTo(x, y + T); ctx.stroke();
    return;
  }
  if (ch === '=') {                               // low barrier: half a tile, striped underneath
    ctx.fillStyle = P.tile_edge; ctx.fillRect(c * T, r * T, T, T / 2);
    ctx.fillStyle = P.think; for (let i = 0; i < 4; i++) ctx.fillRect(c * T + i * 8, r * T + T / 2 - 4, 4, 4);
    return;
  }
  if (ch === '%') {                               // breakable: warmer, cracked
    ctx.fillStyle = P.soft;
    ctx.fillRect(c * T - 0.25, r * T - 0.25, T + 0.5, T + 0.5);
    ctx.strokeStyle = P.soft_edge; ctx.lineWidth = 1.2;
    const k = (c * 7 + r * 13) % 3 * 5;
    ctx.beginPath();
    ctx.moveTo(c * T + 6 + k, r * T + 5); ctx.lineTo(c * T + 11 + k, r * T + 13); ctx.lineTo(c * T + 7 + k, r * T + 20);
    ctx.moveTo(c * T + 24 - k, r * T + 14); ctx.lineTo(c * T + 19 - k, r * T + 24); ctx.stroke();
    if (!solidAt(g, c, r - 1)) { ctx.fillStyle = P.soft_edge; ctx.fillRect(c * T, r * T, T, 3); }
    return;
  }
  ctx.fillStyle = P.tile;
  ctx.fillRect(c * T - 0.25, r * T - 0.25, T + 0.5, T + 0.5);
  if (!solidAt(g, c, r - 1) && c >= 0 && c < g.map.cols) { ctx.fillStyle = P.tile_edge; ctx.fillRect(c * T, r * T, T, 3); }
}

// Bob's end of the level during setup: hatched, hands off.
function drawNoGo(ctx, [x0, x1], h, P) {
  ctx.save();
  ctx.beginPath(); ctx.rect(x0, -400, x1 - x0, h + 400); ctx.clip();
  ctx.fillStyle = P.panic; ctx.globalAlpha = 0.07; ctx.fillRect(x0, -400, x1 - x0, h + 400);
  ctx.globalAlpha = 0.22; ctx.strokeStyle = P.panic; ctx.lineWidth = 2;
  ctx.beginPath();
  for (let x = x0 - h - 400; x < x1; x += 28) { ctx.moveTo(x, h); ctx.lineTo(x + h + 400, -400); }
  ctx.stroke(); ctx.globalAlpha = 0.8;
  ctx.beginPath(); ctx.moveTo(x0, -400); ctx.lineTo(x0, h); ctx.moveTo(x1, -400); ctx.lineTo(x1, h); ctx.stroke();
  ctx.restore();
}

function drawBob(ctx, g, view, P, bg) {
  const b = g.bob, tun = view.tunables, col = P[STATE_COLOUR[b.state]];
  ctx.save();
  if (b.iframes > 0 && Math.floor(g.time * 20) % 2) ctx.globalAlpha = 0.4;
  if (b.act?.kind === 'swing') {
    ctx.strokeStyle = P.text; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(b.act.x, b.act.y); ctx.lineTo(b.x + b.w / 2, b.y + 2); ctx.stroke();
  }
  drawBody(ctx, { x: b.x + b.w / 2, feet: b.y + b.h, facing: b.facing, pose: poseFor(b), phase: view.phase, t: g.time,
    moving: !!b.vx, color: col, skin: P.bob_skin, ink: bg });
  drawPips(ctx, view.pips, b, tun, view.dt, col, P.muted);
  if (tun.bob_health < g.tun.bob_health) label(ctx, '♥'.repeat(Math.max(0, b.health)), b.x + b.w / 2, b.y + b.h + 12, P.panic, 10);
  const glyph = { Think: '?', Panic: b.panicMode === 'flee' ? '!!' : '!' }[b.state];
  if (g.countdown !== null && !g.outcome) label(ctx, String(Math.max(1, Math.ceil(g.countdown))), b.x + b.w / 2, b.y - tun.pip_arc_px - 4, P.exit, 26);
  else if (glyph) label(ctx, glyph, b.x + b.w / 2, b.y - tun.pip_arc_px - 3, col, 14);
  ctx.restore();
}

// What he is saying: a box over his head, kept inside the view.
function drawBubble(ctx, cam, b, bubble, P, tun) {
  const px = 13, pad = 8, at = toScreen(cam, b.x + b.w / 2, b.y - tun.pip_arc_px - 16);
  ctx.font = `${px}px ${FONT}`;
  const most = Math.min(230, cam.vw - 24), lines = [];
  for (const w of bubble.text.split(' ')) {
    const tail = lines.length ? `${lines[lines.length - 1]} ${w}` : w;
    if (lines.length && ctx.measureText(tail).width <= most) lines[lines.length - 1] = tail; else lines.push(w);
  }
  const w = Math.max(...lines.map(l => ctx.measureText(l).width)) + pad * 2, h = lines.length * (px + 4) + pad * 2 - 4;
  const x = Math.max(6, Math.min(cam.vw - w - 6, at.x - w * 0.35)), y = Math.max(6, Math.min(cam.vh - h - 6, at.y - h - 8));
  ctx.save();
  ctx.globalAlpha = Math.min(1, bubble.t / 0.1, (tun.bark_show_s - bubble.t) / 0.25);
  ctx.fillStyle = P.text;
  ctx.fillRect(x, y, w, h);
  const tx = Math.max(x + 8, Math.min(x + w - 20, at.x - 4));
  if (at.y > y + h) { ctx.beginPath(); ctx.moveTo(tx, y + h); ctx.lineTo(tx + 12, y + h); ctx.lineTo(Math.max(x, Math.min(x + w, at.x)), y + h + 9); ctx.fill(); }
  ctx.fillStyle = tun.background; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
  lines.forEach((l, i) => ctx.fillText(l, x + pad, y + pad + i * (px + 4)));
  ctx.restore();
}

function label(ctx, text, x, y, color, px) {
  ctx.fillStyle = color; ctx.font = `bold ${px}px ${FONT}`; ctx.textAlign = 'center';
  ctx.fillText(text, x, y);
}

function drawEffects(ctx, effects) {
  for (const f of effects) {
    const p = f.t / f.life;
    ctx.save();
    ctx.globalAlpha = 1 - p;
    if (f.kind === 'puff') {
      ctx.globalAlpha *= 0.5; ctx.fillStyle = f.color;
      const s = 2 + p * 5; ctx.fillRect(f.x + f.vx * f.t - s / 2, f.y - p * 7 - s / 2, s, s);
    } else if (f.kind === 'flash') {
      ctx.fillStyle = f.color; ctx.beginPath(); ctx.arc(f.x, f.y, f.r * (0.5 + p * 0.5), 0, TAU); ctx.fill();
    } else if (f.kind === 'ring') {
      ctx.strokeStyle = f.color; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(f.x, f.y, 4 + p * (f.r || 26), 0, TAU); ctx.stroke();
    } else if (f.kind === 'bit') {
      ctx.fillStyle = f.color;
      ctx.fillRect(f.x + f.vx * f.t - 2, f.y + f.vy * f.t + 300 * f.t * f.t - 2, 4, 4);
    } else label(ctx, f.text, f.x, f.y - p * 18, f.color, 12);
    ctx.restore();
  }
}

// A tutorial prompt is up: dim everything but one circle.
function drawSpotlight(ctx, cam, spot, P, tun) {
  const s = toScreen(cam, spot.x, spot.y), r = spot.r * cam.zoom;
  ctx.fillStyle = `rgba(4, 7, 16, ${tun.prompt_dim})`;
  ctx.beginPath(); ctx.rect(0, 0, cam.vw, cam.vh);
  if (r) ctx.arc(s.x, s.y, r, 0, TAU, true);
  ctx.fill('evenodd');
  if (!r) return;
  ctx.strokeStyle = P.think; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(s.x, s.y, r + 2 * Math.sin(performance.now() / 180), 0, TAU); ctx.stroke();
}

// Bob is off-screen: an arrow on the edge pointing at him, in his state colour.
function drawMarker(ctx, g, cam, P, bg) {
  const b = g.bob, m = edgeMarker(cam, b.x + b.w / 2, b.y + b.h / 2);
  if (!m) return;
  ctx.save();
  ctx.translate(m.x, m.y);
  ctx.fillStyle = bg; ctx.strokeStyle = P[STATE_COLOUR[b.state]]; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(0, 0, 13, 0, TAU); ctx.fill(); ctx.stroke();
  drawBody(ctx, { x: 0, feet: 11, scale: 0.8, facing: b.facing, pose: 'stand', phase: 0, t: 0, color: P[STATE_COLOUR[b.state]], skin: P.bob_skin, ink: bg });
  ctx.rotate(m.angle);
  ctx.fillStyle = P[STATE_COLOUR[b.state]];
  ctx.beginPath(); ctx.moveTo(24, 0); ctx.lineTo(16, -6); ctx.lineTo(16, 6); ctx.fill();
  ctx.restore();
}
