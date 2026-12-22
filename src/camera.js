// Camera: a point in the level, a zoom, and whether it is locked to Bob. Pure maths, no DOM.
// zoom = screen px per world px; vw/vh = canvas size in the same screen px.

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export function createCamera(tun, map, vw, vh) {
  const cam = { x: 0, y: 0, zoom: 1, vw, vh, lock: true, map, tun };
  resizeCamera(cam, vw, vh, true);
  return cam;
}

// Start zoom: a level row-count fills the height, but never fewer than camera_min_view_px across.
export function defaultZoom(cam) {
  const t = cam.tun;
  return clamp(Math.min(cam.vh / Math.min(cam.map.h, t.camera_view_h_px), cam.vw / t.camera_min_view_px), t.zoom_min, t.zoom_max);
}

export function resizeCamera(cam, vw, vh, reset = false) {
  cam.vw = vw; cam.vh = vh;
  if (reset) cam.zoom = defaultZoom(cam);
  settle(cam);
}

// Keeps the view inside the level. A level smaller than the view is centred, and sits on its floor.
function settle(cam) {
  const hw = cam.vw / cam.zoom / 2, hh = cam.vh / cam.zoom / 2, { w, h } = cam.map;
  cam.x = hw * 2 >= w ? w / 2 : clamp(cam.x, hw, w - hw);
  cam.y = hh * 2 >= h ? h - hh : clamp(cam.y, hh, h - hh);
}

export function updateCamera(cam, target, dt) {
  if (cam.lock && target) {
    const k = 1 - Math.exp(-dt * cam.tun.camera_follow_rate);
    cam.x += (target.x - cam.x) * k;
    cam.y += (target.y - cam.y) * k;
  }
  settle(cam);
}

export function snapTo(cam, target) { cam.x = target.x; cam.y = target.y; settle(cam); }

// Pan by screen pixels. Any pan lets go of Bob.
export function pan(cam, dx, dy) {
  cam.lock = false;
  cam.x += dx / cam.zoom; cam.y += dy / cam.zoom;
  settle(cam);
}

// Zoom by a factor, keeping the world point under (sx, sy) still (unless locked to Bob).
export function zoomBy(cam, factor, sx = cam.vw / 2, sy = cam.vh / 2) {
  const before = toWorld(cam, sx, sy);
  cam.zoom = clamp(cam.zoom * factor, cam.tun.zoom_min, cam.tun.zoom_max);
  const after = toWorld(cam, sx, sy);
  cam.x += before.x - after.x; cam.y += before.y - after.y;
  settle(cam);
}

export const toWorld = (cam, sx, sy) => ({ x: cam.x + (sx - cam.vw / 2) / cam.zoom, y: cam.y + (sy - cam.vh / 2) / cam.zoom });
export const toScreen = (cam, x, y) => ({ x: (x - cam.x) * cam.zoom + cam.vw / 2, y: (y - cam.y) * cam.zoom + cam.vh / 2 });

// Where to draw the arrow when a world point is off-screen: a spot on the view's edge plus its angle. Null if visible.
export function edgeMarker(cam, x, y, inset = 26) {
  const s = toScreen(cam, x, y);
  if (s.x >= 0 && s.x <= cam.vw && s.y >= 0 && s.y <= cam.vh) return null;
  return {
    x: clamp(s.x, inset, cam.vw - inset), y: clamp(s.y, inset, cam.vh - inset),
    angle: Math.atan2(s.y - clamp(s.y, inset, cam.vh - inset), s.x - clamp(s.x, inset, cam.vw - inset)),
  };
}
