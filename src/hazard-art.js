// How each tool looks in the level. One entry per kind; reads the hazard, never changes it.
import { drawBody } from './bob-art.js';

const TAU = Math.PI * 2;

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

// The trapdoor is drawn for the player even when Bob can't see it.
Object.assign(HAZARD_ART, {
  sheep(ctx, h, a, g, bg, P) {
    const x = h.x + h.w / 2, y = h.y + h.h, st = Math.sin(g.time * 14) * 2;
    if (h.age * 1000 < h.telegraph_ms) ctx.globalAlpha = a * 0.5;
    const hot = h.fuse < g.tun.sheep_lit_s, flash = hot && Math.floor(g.time * (h.fuse < 1.5 ? 14 : 6)) % 2;
    ctx.fillStyle = P.muted;
    for (const i of [-7, -3, 4, 8]) ctx.fillRect(x + i - 1, y - 6, 2.4, 6 + (h.onGround ? (i % 2 ? st : -st) * 0.4 : 0));
    ctx.fillStyle = flash ? P.panic : ctx.strokeStyle;
    for (const [dx, dy, r] of [[-7, -10, 6], [0, -13, 7], [7, -10, 6], [0, -8, 7]]) { ctx.beginPath(); ctx.arc(x + dx, y + dy, r, 0, TAU); ctx.fill(); }
    ctx.fillStyle = P.tile; ctx.beginPath(); ctx.ellipse(x + h.dir * 13, y - 13, 5, 4, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = P.text; ctx.fillRect(x + h.dir * 14 - 1, y - 15, 2, 2);
    if (hot) { ctx.fillStyle = P.think; ctx.font = 'bold 14px ui-monospace, monospace'; ctx.textAlign = 'center'; ctx.fillText(Math.ceil(h.fuse), x, y - 26); }
  },
  banana(ctx, h, a, g) {
    const R = g.tun.banana_spread_px, cx = g.bob.x + g.bob.w / 2, y = g.bob.y + g.bob.h;
    ctx.globalAlpha = a * 0.5; ctx.setLineDash([4, 6]); ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(cx - R, y - 2); ctx.lineTo(cx + R, y - 2); ctx.stroke(); ctx.setLineDash([]);
  },
  bananabomb(ctx, h, a) {
    const cx = h.x + h.w / 2;
    ctx.globalAlpha = a * 0.55;
    ctx.beginPath(); ctx.ellipse(cx, h.groundY - 2, 12, 3, 0, 0, TAU); ctx.fill();
    if (h.phase === 'telegraph') return;
    ctx.globalAlpha = a; ctx.translate(cx, h.y + 6); ctx.rotate(h.spin); ctx.lineWidth = 5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(0, -5, 9, 0.5, 2.6); ctx.stroke();
  },
  goomba(ctx, h, a, g, bg) {
    const x = h.x + h.w / 2, y = h.y + h.h, up = h.age * 1000 < h.telegraph_ms, st = up ? 0 : Math.sin(g.time * 11) * 2;
    if (up) ctx.globalAlpha = a * 0.5;
    ctx.fillRect(x - 8, y - 4 + Math.max(0, st), 6, 4 - Math.max(0, st)); ctx.fillRect(x + 2, y - 4 + Math.max(0, -st), 6, 4 - Math.max(0, -st));
    ctx.beginPath(); ctx.moveTo(x - 11, y - 5); ctx.quadraticCurveTo(x - 10, y - 20, x, y - 20); ctx.quadraticCurveTo(x + 10, y - 20, x + 11, y - 5); ctx.fill();
    ctx.fillStyle = bg;
    for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(x + s * 7 + h.dir * 2, y - 15); ctx.lineTo(x + s * 2 + h.dir * 2, y - 12); ctx.lineTo(x + s * 2 + h.dir * 2, y - 8); ctx.lineTo(x + s * 6 + h.dir * 2, y - 8); ctx.fill(); }
  },
  goblin(ctx, h, a, g, bg, P) {
    const c = ctx.fillStyle, pose = h.mode === 'windup' || h.mode === 'swing' ? 'dig' : h.mode === 'charge' ? 'sprint' : h.vx ? 'run' : 'stand';
    if (h.age * 1000 < h.telegraph_ms) ctx.globalAlpha = a * 0.5;
    const x = h.x + h.w / 2, y = h.y + h.h;
    drawBody(ctx, { x, feet: y, scale: 0.95, facing: h.dir, pose, phase: h.x * 0.17, t: g.time, moving: true, color: c, skin: c, ink: bg });
    const raise = h.mode === 'windup' ? -2.2 : h.mode === 'swing' ? 0.5 : -0.7; // the axe is the tell
    ctx.translate(x + h.dir * 5, y - 15); ctx.scale(h.dir, 1); ctx.rotate(raise + Math.PI / 2);
    ctx.fillStyle = P.muted; ctx.fillRect(-1, -20, 2.4, 22);
    ctx.fillStyle = P.text; ctx.beginPath(); ctx.moveTo(1, -20); ctx.quadraticCurveTo(12, -22, 10, -10); ctx.lineTo(1, -13); ctx.fill();
  },
  turret(ctx, h, a, g) {
    const x = h.x + h.w / 2, y = h.y + 6, aim = h.mode === 'lock' ? -h.target : h.aim, up = h.age * 1000 < h.telegraph_ms;
    ctx.beginPath(); ctx.moveTo(h.x, h.y + h.h); ctx.lineTo(x - 5, y + 4); ctx.lineTo(x + 5, y + 4); ctx.lineTo(h.x + h.w, h.y + h.h); ctx.fill();
    ctx.globalAlpha = a * (h.mode === 'lock' ? 0.4 : 0.13); // its beam: as far as it can see
    const R = g.tun.turret_range_px, w = h.mode === 'lock' ? 0.02 : g.tun.turret_beam_rad;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.arc(x, y, R, -aim - w, -aim + w); ctx.fill();
    ctx.globalAlpha = a * (up ? 0.5 : 1);
    ctx.beginPath(); ctx.arc(x, y, 7, 0, TAU); ctx.fill();
    ctx.lineWidth = 4; ctx.lineCap = 'butt';
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(aim) * 15, y - Math.sin(aim) * 15); ctx.stroke();
    for (let i = 0; i < h.ammo; i++) ctx.fillRect(h.x + i * 4.5, h.y + h.h + 2, 3, 2); // bursts left
  },
  bullet(ctx, h, a, g, bg, P) {
    const l = 0.03, x = h.x + h.w / 2, y = h.y + h.h / 2;
    ctx.strokeStyle = h.friendly ? P.dodge : ctx.strokeStyle; ctx.lineWidth = 4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - h.vx * l, y - h.vy * l); ctx.stroke();
  },
  pit(ctx, h, a, g, bg) {
    const T = g.T, x = h.c * T, y = h.r * T;
    if (h.open > 0) { ctx.fillRect(x, y, 3, 16); ctx.fillRect(x + T - 3, y, 3, 16); return; }
    ctx.globalAlpha = a * (h.armed ? 0.9 : 0.5);
    ctx.fillRect(x + 1, y, T / 2 - 2, 4); ctx.fillRect(x + T / 2 + 1, y, T / 2 - 2, 4);
    if (h.armed && !h.seen) return;
    ctx.beginPath(); ctx.arc(x + T / 2, y - 9, 3, 0, TAU); ctx.fill(); // he saw this one
  },
  girder(ctx, h, a, g) {
    if (h.up) return; // it is tiles now
    ctx.setLineDash([4, 4]); ctx.lineWidth = 2;
    ctx.strokeRect(h.x + 4, h.y + 1, h.w - 8, h.h - 2); ctx.setLineDash([]);
  },
  plate(ctx, h) {
    if (h.up > 0) { ctx.fillRect(h.x, h.y + h.h - 2, h.w, 2); return spikes(ctx, h.x, h.y - 12, h.w, h.h + 12, 4); }
    ctx.fillRect(h.x, h.y + h.h - 3, h.w, 3);
    for (let i = 0; i < 4; i++) ctx.fillRect(h.x + 3 + i * 7, h.y + h.h - 5, 2, 2);
    if (h.on) ctx.fillRect(h.x, h.y - 2, h.w * Math.min(1, h.on / 0.5), 2);
  },
  vent(ctx, h, a, g) {
    const t = g.tun, base = h.y + h.h, cx = h.x + h.w / 2;
    ctx.fillRect(h.x - 3, base - 4, h.w + 6, 4);
    const age = h.age - h.telegraph_ms / 1000, cycle = t.vent_on_s + t.vent_off_s, p = ((age % cycle) + cycle) % cycle;
    if (age >= 0 && p < t.vent_on_s) {
      const H = t.vent_height_px * Math.min(1, p * 12);
      for (const [w, k, al] of [[1, 1, 0.45], [0.62, 0.8, 0.7], [0.3, 0.55, 1]]) {
        ctx.globalAlpha = a * al;
        const sway = Math.sin(g.time * 23 + k * 9) * 3;
        ctx.beginPath(); ctx.moveTo(cx - h.w / 2 * w, base - 4);
        ctx.quadraticCurveTo(cx - h.w * 0.6 * w + sway, base - H * k * 0.6, cx + sway, base - H * k);
        ctx.quadraticCurveTo(cx + h.w * 0.6 * w + sway, base - H * k * 0.6, cx + h.w / 2 * w, base - 4); ctx.fill();
      }
    } else if (cycle - p < 0.45 || age < 0) { // about to blow: sparks
      for (let i = 0; i < 3; i++) ctx.fillRect(cx - 7 + i * 6, base - 8 - ((g.time * 60 + i * 9) % 16), 2, 3);
    }
  },
  axe(ctx, h, a, g) {
    const ang = Math.atan2(h.x + h.w / 2 - h.px, h.y + h.h / 2 - h.py);
    if (h.age * 1000 < h.telegraph_ms) ctx.globalAlpha = a * 0.5;
    ctx.save(); ctx.translate(h.px, h.py); ctx.rotate(-ang);
    ctx.fillRect(-4, 0, 8, 4); ctx.fillRect(-1.5, 0, 3, h.len);
    ctx.beginPath(); ctx.moveTo(-4, h.len - 10); ctx.quadraticCurveTo(-20, h.len + 2, -9, h.len + 11); ctx.quadraticCurveTo(0, h.len + 5, 9, h.len + 11);
    ctx.quadraticCurveTo(20, h.len + 2, 4, h.len - 10); ctx.fill();
    ctx.restore();
  },
});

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

