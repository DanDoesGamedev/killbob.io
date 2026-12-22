// Draws the level, the tools in play and the effects. Reads the game, never changes it.
import { solidAt, tileAt } from './world.js';
import { drawBody, drawPips, poseFor } from './bob-art.js';
import { edgeMarker, toScreen } from './camera.js';

const TAU = Math.PI * 2;
export const STATE_COLOUR = { Run: 'bob', Think: 'think', Dodge: 'dodge', Panic: 'panic', Dead: 'dead', Exit: 'exit' };
const FONT = 'ui-monospace, "SF Mono", Menlo, Consolas, monospace';

// One entry per tool kind. a = alpha (ghost previews are drawn dimmer).
export const HAZARD_ART = {
  trap(ctx, h, a) {
    if (!h.armed) {
      ctx.setLineDash([3, 3]); ctx.lineWidth = 1.5;
      ctx.strokeRect(h.x, h.y, h.w, h.h);
      ctx.setLineDash([]);
      ctx.fillRect(h.x, h.y + h.h - 2, h.w * Math.min(1, h.age * 1000 / h.telegraph_ms), 2);
      return;
    }
    spikes(ctx, h.x, h.y, h.w, h.h, 4);
  },
  meteor(ctx, h, a) {
    const cx = h.x + h.w / 2;
    if (h.phase === 'telegraph') return shadow(ctx, h, a);
    ctx.globalAlpha = a * 0.35;
    ctx.beginPath(); ctx.moveTo(cx - h.w / 2, h.y + h.h / 2); ctx.lineTo(cx, h.y - 46); ctx.lineTo(cx + h.w / 2, h.y + h.h / 2); ctx.fill();
    ctx.globalAlpha = a;
    ctx.beginPath(); ctx.arc(cx, h.y + h.h / 2, h.w / 2, 0, TAU); ctx.fill();
  },
  boulder(ctx, h, a, g, bg) {
    const cx = h.x + h.w / 2, cy = h.y + h.h / 2;
    if (h.phase === 'telegraph') {
      ctx.globalAlpha = a * (Math.floor(g.time * 8) % 2 ? 1 : 0.4); ctx.lineWidth = 3;
      for (let i = 0; i < 2; i++) {
        const x = cx + h.dir * (i * 10 - 4);
        ctx.beginPath(); ctx.moveTo(x - h.dir * 6, cy - 8); ctx.lineTo(x + h.dir * 4, cy); ctx.lineTo(x - h.dir * 6, cy + 8); ctx.stroke();
      }
      return;
    }
    ctx.beginPath(); ctx.arc(cx, cy, h.w / 2, 0, TAU); ctx.fill();
    ctx.strokeStyle = bg; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(h.spin) * h.w / 2, cy + Math.sin(h.spin) * h.w / 2); ctx.stroke();
  },
};

function spikes(ctx, x, y, w, h, n) {
  const sw = w / n;
  ctx.beginPath();
  for (let i = 0; i < n; i++) { ctx.moveTo(x + i * sw, y + h); ctx.lineTo(x + i * sw + sw / 2, y); ctx.lineTo(x + (i + 1) * sw, y + h); }
  ctx.fill();
}

// Where something is about to land: a growing shadow and a dashed line down to it.
function shadow(ctx, h, a) {
  const cx = h.x + h.w / 2, p = Math.min(1, h.age * 1000 / h.telegraph_ms);
  ctx.globalAlpha = a * (0.3 + 0.5 * p);
  ctx.beginPath(); ctx.ellipse(cx, h.groundY - 2, h.w / 2 * (0.5 + p), 4, 0, 0, TAU); ctx.fill();
  ctx.globalAlpha = a * 0.4; ctx.setLineDash([2, 6]); ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(cx, 0); ctx.lineTo(cx, h.groundY); ctx.stroke(); ctx.setLineDash([]);
}

function drawHazard(ctx, g, h, a, bg) {
  ctx.save();
  ctx.globalAlpha = a;
  ctx.fillStyle = ctx.strokeStyle = g.toolDefs[h.tool].color;
  HAZARD_ART[h.kind](ctx, h, a, g, bg);
  ctx.restore();
}

// view: { cam, dpr, ghost, effects, pips, phase, dt, tunables }
export function drawGame(ctx, g, view) {
  const { cam, dpr, tunables: tun } = view, P = tun.palette, T = g.T, bg = tun.background;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, cam.vw, cam.vh);
  const z = cam.zoom, left = cam.x - cam.vw / z / 2, top = cam.y - cam.vh / z / 2;
  ctx.setTransform(dpr * z, 0, 0, dpr * z, -left * z * dpr, -top * z * dpr);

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
  drawBob(ctx, g, view, P, bg);
  drawEffects(ctx, view.effects);

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (view.spot) drawSpotlight(ctx, cam, view.spot, P, tun);
  else drawMarker(ctx, g, cam, P, bg);
}

function drawTile(ctx, g, c, r, P, T, bg) {
  if (!solidAt(g, c, r)) return;
  const ch = tileAt(g, c, r);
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

function drawBob(ctx, g, view, P, bg) {
  const b = g.bob, tun = view.tunables, col = P[STATE_COLOUR[b.state]];
  ctx.save();
  if (b.iframes > 0 && Math.floor(g.time * 20) % 2) ctx.globalAlpha = 0.4;
  drawBody(ctx, { x: b.x + b.w / 2, feet: b.y + b.h, facing: b.facing, pose: poseFor(b), phase: view.phase, t: g.time,
    moving: !!b.vx, color: col, skin: P.bob_skin, ink: bg });
  drawPips(ctx, view.pips, b, tun, view.dt, col, P.muted);
  const glyph = { Think: '?', Panic: b.panicMode === 'flee' ? '!!' : '!' }[b.state];
  if (g.countdown !== null && !g.outcome) label(ctx, String(Math.max(1, Math.ceil(g.countdown))), b.x + b.w / 2, b.y - tun.pip_arc_px - 4, P.exit, 26);
  else if (glyph) label(ctx, glyph, b.x + b.w / 2, b.y - tun.pip_arc_px - 3, col, 14);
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
    if (f.kind === 'ring') {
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
