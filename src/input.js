// Pointer and keyboard on the play area, turned into game intents.
//   mouse:  left click places, right/middle drag pans, wheel zooms
//   touch:  tap places, one-finger drag pans, pinch zooms (and two fingers pan)
//   keys:   WASD/arrows pan, PgUp/PgDn zoom, F or Space toggles the lock on Bob (Space held = skip the setup clock), 1-9 tools, R restart

export function attachInput(canvas, tun, on) {
  const down = new Map(); // pointerId -> { x, y, sx, sy, moved, button }
  const at = e => { const r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const keys = new Set();
  let pinched = false;

  canvas.addEventListener('contextmenu', e => e.preventDefault());
  canvas.addEventListener('pointerdown', e => {
    if (!on.active()) return;
    e.preventDefault();
    const p = at(e);
    if (e.pointerType === 'mouse' && e.button === 0) return on.place(p.x, p.y, 'mouse');
    try { canvas.setPointerCapture(e.pointerId); } catch {}
    down.set(e.pointerId, { ...p, sx: p.x, sy: p.y, moved: false });
    if (down.size > 1) pinched = true;
  });
  canvas.addEventListener('pointermove', e => {
    if (!on.active()) return;
    const p = at(e), d = down.get(e.pointerId);
    if (!d) { if (e.pointerType === 'mouse') on.hover(p.x, p.y); return; }
    if (down.size === 2) {
      const o = [...down.entries()].find(([id]) => id !== e.pointerId)[1];
      const was = Math.hypot(d.x - o.x, d.y - o.y), now = Math.hypot(p.x - o.x, p.y - o.y);
      if (was > 10) on.zoom(now / was, (p.x + o.x) / 2, (p.y + o.y) / 2);
      on.pan((d.x - p.x) / 2, (d.y - p.y) / 2);
    } else {
      if (!d.moved && Math.hypot(p.x - d.sx, p.y - d.sy) > tun.tap_slop_px) d.moved = true;
      if (d.moved) on.pan(d.x - p.x, d.y - p.y);
    }
    d.x = p.x; d.y = p.y;
  });
  const up = e => {
    const d = down.get(e.pointerId);
    down.delete(e.pointerId);
    if (d && !d.moved && !pinched && e.type === 'pointerup' && e.pointerType !== 'mouse' && on.active()) on.place(d.x, d.y, 'touch');
    if (!down.size) pinched = false;
  };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('pointerleave', () => on.hover(null));
  canvas.addEventListener('wheel', e => {
    if (!on.active()) return;
    e.preventDefault();
    const p = at(e);
    on.zoom(Math.exp(-e.deltaY * 0.0015), p.x, p.y);
  }, { passive: false });

  const PAN = { KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0], KeyW: [0, -1], ArrowUp: [0, -1], KeyS: [0, 1], ArrowDown: [0, 1] };
  addEventListener('keydown', e => {
    if (!on.active() || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === 'Space' && on.skip(true)) return e.preventDefault();
    if (PAN[e.code]) { keys.add(e.code); e.preventDefault(); }
    else if (e.code === 'PageUp' || e.code === 'PageDown') { on.zoom(e.code === 'PageUp' ? 1.15 : 1 / 1.15); e.preventDefault(); }
    else if ((e.code === 'KeyF' || e.code === 'Space') && !e.repeat) { on.toggleLock(); e.preventDefault(); }
    else if (/^[1-9]$/.test(e.key)) on.tool(+e.key - 1);
    else if (e.code === 'KeyR' && !e.repeat) on.restart();
  });
  addEventListener('keyup', e => { keys.delete(e.code); if (e.code === 'Space') on.skip(false); });
  addEventListener('blur', () => { on.skip(false); keys.clear(); down.clear(); pinched = false; });

  return {
    // Held pan keys, once per frame.
    update(dt) {
      let x = 0, y = 0;
      for (const k of keys) { x += PAN[k][0]; y += PAN[k][1]; }
      if (x || y) on.pan(x * tun.pan_keys_px_s * dt, y * tun.pan_keys_px_s * dt);
    },
  };
}
