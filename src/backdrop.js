// Behind the level: two rows of blocky machinery that slide slower than the level does.
// Made up from the block's number, so it is the same every time and costs nothing to store.
const LAYERS = [
  { tint: 'far', slide: 0.25, step: 150, low: 120, high: 330 },
  { tint: 'near', slide: 0.5, step: 210, low: 50, high: 200 },
];
const pick = n => { const s = Math.sin(n * 127.1 + 11.7) * 43758.5; return s - Math.floor(s); };

export function drawBackdrop(ctx, cam, map, P) {
  const z = cam.zoom, floor = cam.vh / 2 + (map.h - cam.y) * z; // screen y of the bottom of the level
  LAYERS.forEach((l, k) => {
    ctx.fillStyle = P[l.tint];
    const step = l.step * z, shift = cam.x * l.slide * z, base = floor - (map.h - cam.y - cam.vh / z / 2) * z * (1 - l.slide);
    for (let i = Math.floor(shift / step) - 1; i * step - shift < cam.vw; i++) {
      const a = pick(i * 3 + k * 101), b = pick(i * 7 + k * 53 + 1), x = i * step - shift;
      const w = step * (0.45 + b * 0.4), h = (l.low + a * (l.high - l.low)) * z, y = base - h;
      ctx.fillRect(x, y, w, cam.vh - y);
      if (b > 0.5) ctx.fillRect(x + w * 0.3, y - 26 * z, 9 * z, 26 * z);       // chimney
      if (a > 0.45) ctx.fillRect(x + w - 1, y + h * 0.3, step - w + 2, 9 * z); // pipe to the next block
    }
  });
}
