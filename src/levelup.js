// The level-up pop-up: Bob floats up on an energy burst in a fists-up power stance.
import { drawBody } from './bob-art.js';

// Fills `root` and animates until the button is pressed. `reduced` = no motion.
export function showLevelUp(root, { abilities, name, palette: P, background, reduced, onDone }) {
  root.innerHTML = `<div class="levelup" role="dialog" aria-label="${name} levels up">
    <canvas></canvas>
    <h2>${name.toUpperCase()} LEVELS UP</h2>
    <div class="gain">
      <p>${name.toUpperCase()} GAINED THE ABILITY</p>
      ${abilities.map(m => `<p class="ability"><b>${m.label}</b><span>${m.about}</span></p>`).join('')}
      <button class="primary" data-done>Continue</button>
    </div></div>`;
  root.hidden = false;
  const canvas = root.querySelector('canvas'), ctx = canvas.getContext('2d');
  const btn = root.querySelector('[data-done]');
  const motes = Array.from({ length: 46 }, (_, i) => ({ x: (i * 0.6180339) % 1, s: 0.25 + ((i * 37) % 17) / 22, o: ((i * 53) % 29) / 29 }));
  const t0 = performance.now();

  function frame(now) {
    if (!canvas.isConnected) return;
    const t = reduced ? 2 : (now - t0) / 1000, dpr = devicePixelRatio || 1;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (canvas.width !== Math.round(w * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = background; ctx.fillRect(0, 0, w, h);
    const X = w / 2, rise = 1 - Math.pow(1 - Math.min(1, t / 0.9), 3);
    const size = Math.min(h * 0.013, w * 0.016), Y = h * (0.95 - 0.4 * rise);

    ctx.save();                                   // rays
    ctx.translate(X, Y - size * 14); ctx.rotate(t * 0.12);
    for (let i = 0; i < 14; i++) {
      ctx.rotate(Math.PI / 7);
      ctx.globalAlpha = (0.05 + 0.05 * (i % 3)) * rise;
      ctx.fillStyle = i % 2 ? P.think : P.dodge;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(w + h, -(w + h) * 0.09); ctx.lineTo(w + h, (w + h) * 0.09); ctx.fill();
    }
    ctx.restore();
    ctx.fillStyle = P.think;                      // energy rising past him
    for (const m of motes) {
      const y = 1 - ((t * m.s + m.o) % 1), len = 8 + m.s * 26;
      ctx.globalAlpha = 0.55 * rise * Math.min(1, y * 3);
      ctx.fillRect(X + (m.x - 0.5) * Math.min(w, 420), y * h, 2, len);
    }
    ctx.globalAlpha = 1;
    drawBody(ctx, { x: X, feet: Y, scale: size, facing: 1, pose: 'power', phase: 0, t, color: P.bob, skin: P.bob_skin, ink: background });
    if (!reduced) requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  btn.focus();
  btn.addEventListener('click', onDone, { once: true });
}
