// Bob's body: a geometric little guy drawn from joints, no sprites. Pure drawing, no game rules.
// Units are world pixels with the origin between his feet; x+ is the way he faces.
// Limb angles: 0 = straight down, + = forward. Each limb is [upper, lower], lower relative to upper.

const { sin, cos, max, min, PI, abs } = Math;
const HIP = -10.5, SHOULDER = -17, HEAD = -22.5, HEAD_R = 4.6, LEG = 5.6, ARM = 4.8;

// Run cycle: p is the phase in radians.
const runLegs = (p, reach = 0.95) => [0, PI].map(o => {
  const s = sin(p + o);
  return [s * reach, -0.35 - max(0, -cos(p + o)) * 1.3 + max(0, s) * 0.25];
});
const runArms = (p, reach = 0.9) => [0, PI].map(o => [-sin(p + o) * reach, 1.2]);

export const POSES = {
  run: ({ p }) => ({ lean: 0.14, dy: -abs(cos(p)) * 1.2, legs: runLegs(p), arms: runArms(p) }),
  sprint: ({ p }) => ({ lean: 0.42, dy: -abs(cos(p)) * 1.4, legs: runLegs(p, 1.25), arms: runArms(p, 1.3) }),
  stand: ({ t }) => ({ lean: 0, dy: sin(t * 3) * 0.3, legs: [[0.14, -0.1], [-0.14, -0.05]], arms: [[0.2, 0.3], [-0.15, 0.25]] }),
  wait: ({ t }) => ({ lean: -0.12, dy: 0, legs: [[0.35, -0.2], [-0.25, -0.2]], arms: [[1.5, 0.2 + sin(t * 9) * 0.12], [-0.6, 0.4]] }),
  jump: () => ({ lean: 0.1, dy: 0, legs: [[1.25, -1.5], [-0.35, -0.9]], arms: [[2.5, 0.2], [-1.6, -0.3]] }),
  think: ({ p, moving }) => ({ lean: 0.02, dy: 0, head: 0.18, legs: moving ? runLegs(p, 0.6) : [[0.15, -0.1], [-0.15, 0]], arms: [[0.7, 2.1], [-0.3, 0.9]] }),
  dodge: () => ({ lean: 0.35, dy: -1, legs: [[1.35, -0.6], [-1.0, -0.3]], arms: [[2.1, 0.4], [-2.0, -0.2]] }),
  panic: ({ p, t }) => ({ lean: -0.1, dy: -abs(cos(p * 1.4)) * 1.5, legs: runLegs(p * 1.4, 1.1), arms: [[2.7 + sin(t * 26) * 0.35, 0.5], [-2.7 + cos(t * 23) * 0.35, -0.5]] }),
  slide: () => ({ lean: -1.15, dy: 7, legs: [[1.5, 0], [1.2, -0.5]], arms: [[-0.9, -0.2], [-1.4, -0.2]] }),
  swing: () => ({ lean: 0.2, dy: 0, legs: [[0.7, -0.6], [0.3, -0.7]], arms: [[3.0, 0], [2.9, 0]] }),
  climb: ({ p }) => ({ lean: 0.25, dy: 0, legs: runLegs(p, 1.2), arms: [[2.6 + sin(p) * 0.4, 0.2], [2.6 - sin(p) * 0.4, 0.2]] }),
  lunge: () => ({ lean: 0.55, dy: 2, legs: [[1.2, -0.9], [-1.1, 0]], arms: [[1.55, 0], [-1.2, 0]] }),
  dig: ({ t }) => ({ lean: 0.4, dy: 1, legs: [[0.6, -0.8], [-0.5, -0.3]], arms: [[1.5 + sin(t * 22) * 0.7, 0.2], [1.3 + sin(t * 22) * 0.7, 0.3]] }),
  power: ({ t }) => ({ lean: 0, dy: sin(t * 2.2) * 1.2, legs: [[0.5, -0.45], [-0.5, 0.45]], arms: [[1.75, 1.35], [-1.75, -1.35]] }),
};

// Which pose fits what the sim says he's doing.
export function poseFor(b) {
  if (b.state === 'Dead') return 'dead';
  if (b.act?.pose) return b.act.pose;
  if (b.state === 'Panic') return 'panic';
  if (!b.onGround) return b.state === 'Dodge' ? 'dodge' : 'jump';
  if (b.state === 'Think') return 'think';
  if (b.state === 'Dodge') return b.vx ? 'dodge' : 'wait';
  if (b.state === 'Exit') return 'stand';
  if (b.sprinting) return 'sprint';
  return b.vx ? 'run' : 'stand';
}

function limb(ctx, x, y, a, b, len) {
  const x1 = x + sin(a) * len, y1 = y + cos(a) * len;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x1, y1);
  ctx.lineTo(x1 + sin(a + b) * len, y1 + cos(a + b) * len);
  ctx.stroke();
}

// o: { x, feet, facing, pose, phase, t, moving, color, skin, ink, angle }
export function drawBody(ctx, o) {
  ctx.save();
  ctx.translate(o.x, o.feet);
  if (o.scale) ctx.scale(o.scale, o.scale);
  ctx.lineCap = ctx.lineJoin = 'round';
  if (o.pose === 'dead') {
    ctx.translate(0, -3);
    ctx.rotate(-o.facing * PI / 2);
    ctx.translate(0, 12);
  }
  if (o.pose === 'roll') { // a ball: knees to chin, spinning
    ctx.translate(0, -8);
    ctx.rotate(o.facing * o.t * 16);
    ctx.fillStyle = o.color;
    ctx.beginPath(); ctx.arc(0, 0, 8, 0, PI * 2); ctx.fill();
    ctx.fillStyle = o.skin;
    ctx.beginPath(); ctx.arc(2.5, -3, 3.6, 0, PI * 2); ctx.fill();
    ctx.restore();
    return;
  }
  ctx.scale(o.facing || 1, 1);
  const f = (POSES[o.pose] || (() => ({ lean: 0, dy: 0, legs: [[0.2, 0], [-0.3, 0]], arms: [[2.4, 0.3], [-2.2, -0.4]] })))({ p: o.phase, t: o.t, moving: o.moving });
  const hy = HIP + f.dy;
  const top = SHOULDER - HIP;                        // torso vector, leaning forward by f.lean
  const sx = -sin(f.lean) * top, sy = hy + cos(f.lean) * top;
  const nk = HEAD - SHOULDER, hx = sx - sin(f.lean + (f.head || 0)) * nk, hdY = sy + cos(f.lean + (f.head || 0)) * nk;

  ctx.lineWidth = 2.6;
  ctx.strokeStyle = o.back || o.color;               // far limbs first, dimmer
  ctx.globalAlpha *= 0.6;
  limb(ctx, 0, hy, f.legs[1][0], f.legs[1][1], LEG);
  limb(ctx, sx, sy + 1, f.arms[1][0], f.arms[1][1], ARM);
  ctx.globalAlpha /= 0.6;

  ctx.strokeStyle = o.color;
  limb(ctx, 0, hy, f.legs[0][0], f.legs[0][1], LEG);
  ctx.lineWidth = 6.5;                               // torso
  ctx.beginPath(); ctx.moveTo(0, hy - 0.5); ctx.lineTo(sx, sy + 1.5); ctx.stroke();
  ctx.fillStyle = o.skin;
  ctx.beginPath(); ctx.arc(hx, hdY, HEAD_R, 0, PI * 2); ctx.fill();
  ctx.fillStyle = o.ink;                             // eye: X when dead
  if (o.pose === 'dead') {
    ctx.strokeStyle = o.ink; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(hx, hdY - 1.5); ctx.lineTo(hx + 3, hdY + 1.5); ctx.moveTo(hx + 3, hdY - 1.5); ctx.lineTo(hx, hdY + 1.5); ctx.stroke();
  } else ctx.fillRect(hx + 1.2, hdY - 1.6, 1.8, o.pose === 'panic' ? 3.2 : 2.4);
  ctx.strokeStyle = o.skin; ctx.lineWidth = 2.4;     // near arm over the torso
  limb(ctx, sx, sy + 1, f.arms[0][0], f.arms[0][1], ARM);
  if (o.sword) {
    const a = f.arms[0][0], e = [sx + sin(a) * ARM * 2, sy + 1 + cos(a) * ARM * 2];
    ctx.strokeStyle = o.sword; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(...e); ctx.lineTo(e[0] + 13, e[1] - 1); ctx.stroke();
  }
  ctx.restore();
}

// Stamina arc: a semicircle of pips over his head. Each pip fades with its share of stamina;
// the whole arc fades out while he is full and calm. `view` keeps the fades between frames.
export function createPips(tun) {
  return { a: new Array(tun.bob_stamina_max).fill(1), show: 0, idle: 0 };
}
export function drawPips(ctx, view, b, tun, dt, color, dim) {
  const n = view.a.length, k = min(1, dt / tun.pip_fade_s);
  for (let i = 0; i < n; i++) view.a[i] += (max(0, min(1, b.stamina - i)) - view.a[i]) * k;
  const calm = b.stamina >= n - 0.01 && b.state === 'Run';
  view.idle = calm ? view.idle + dt : 0;
  const target = b.state === 'Dead' || view.idle > tun.pip_idle_s ? 0 : 1;
  view.show += (target - view.show) * k;
  if (view.show < 0.02) return;
  const cx = b.x + b.w / 2, cy = b.y + 3, r = tun.pip_arc_px, span = PI * 0.86, gap = 0.1;
  const seg = span / n, start = -PI / 2 - span / 2;
  ctx.save();
  ctx.lineCap = 'butt'; ctx.lineWidth = 4;
  for (let i = 0; i < n; i++) {
    const a0 = start + i * seg + gap / 2, a1 = start + (i + 1) * seg - gap / 2;
    ctx.globalAlpha = 0.28 * view.show; ctx.strokeStyle = dim;
    ctx.beginPath(); ctx.arc(cx, cy, r, a0, a1); ctx.stroke();
    ctx.globalAlpha = view.a[i] * view.show; ctx.strokeStyle = color;
    ctx.beginPath(); ctx.arc(cx, cy, r, a0, a1); ctx.stroke();
  }
  ctx.restore();
}
