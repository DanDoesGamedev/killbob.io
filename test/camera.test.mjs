import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createCamera, updateCamera, pan, zoomBy, toWorld, toScreen, edgeMarker, snapTo } from '../src/camera.js';

const tun = JSON.parse(readFileSync(new URL('../data/tunables.json', import.meta.url), 'utf8'));
const map = { w: 1920, h: 384 }; // three screens wide
const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} vs ${b}`);

for (const [name, vw, vh] of [['desktop', 1100, 560], ['phone', 374, 430]]) {
  test(`${name}: follows Bob, clamps to the level, and tap to world round-trips`, () => {
    const cam = createCamera(tun, map, vw, vh);
    for (let i = 0; i < 300; i++) updateCamera(cam, { x: 960, y: 300 }, 1 / 60);
    near(cam.x, 960, 1);
    const s = toScreen(cam, 900, 200), w = toWorld(cam, s.x, s.y);
    near(w.x, 900); near(w.y, 200);
    snapTo(cam, { x: 99999, y: 0 });
    near(cam.x + vw / cam.zoom / 2, map.w);
  });
}

test('panning lets go of Bob; an off-screen Bob always has an edge marker', () => {
  const cam = createCamera(tun, map, 374, 430);
  snapTo(cam, { x: 300, y: 300 });
  assert.equal(edgeMarker(cam, 300, 300), null);
  pan(cam, 900, 0);
  assert.equal(cam.lock, false);
  const m = edgeMarker(cam, 300, 300);
  assert.ok(m && m.x < 40 && Math.abs(Math.abs(m.angle) - Math.PI) < 0.3, 'points left');
});

test('zoom is clamped and keeps the point under the finger', () => {
  const cam = createCamera(tun, map, 800, 400);
  cam.lock = false; snapTo(cam, { x: 960, y: 200 });
  const before = toWorld(cam, 500, 200);
  zoomBy(cam, 1.3, 500, 200);
  near(toWorld(cam, 500, 200).x, before.x, 1e-6);
  zoomBy(cam, 1000); assert.equal(cam.zoom, tun.zoom_max);
  zoomBy(cam, 1e-6); assert.equal(cam.zoom, tun.zoom_min);
});
