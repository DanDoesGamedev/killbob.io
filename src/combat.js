// Bob fights back: stomp, sword, deflect, mining. Same shape as moves.js (ACTS steer him, ACTIONS answer threats).
import { overlap, tileAt, cx, cy, emit } from './world.js';
import { isBreakable } from './level.js';
import { breakTile } from './hazard-util.js';
import { KINDS } from './hazards.js';
import { killUnit } from './units.js';
import { startAct, headroom } from './moves.js';
import { airtime, jump, runSpeed } from './bob.js';

const front = (b, dir, reach) => ({ x: dir > 0 ? b.x : b.x + b.w - reach - b.w, y: b.y - 4, w: reach + b.w, h: b.h + 4 });

export const COMBAT_ACTS = {
  // A stab: quick step in, then 0.2 s where he can do nothing else.
  lunge: {
    pose: 'lunge',
    update(g, a) {
      const b = g.bob, t = g.tun;
      b.facing = a.dir;
      if (a.t >= t.sword_lunge_s) { b.vx = 0; return a.t < t.sword_lunge_s + t.sword_recover_s; }
      b.vx = a.dir * t.sword_lunge_px_s;
      const hit = front(b, a.dir, t.sword_reach_px);
      for (const h of g.hazards) if (!h.gone && KINDS[h.kind].unit && overlap(h, hit)) killUnit(g, h, 'sword');
      return true;
    },
  },
  // The flat of the blade: anything flying that comes near goes back where it came from.
  parry: {
    pose: 'lunge',
    update(g, a) {
      const b = g.bob, t = g.tun;
      b.vx = b.dir * t.bob_speed * 0.6;
      for (const h of g.hazards) {
        if (h.gone || h.friendly || !KINDS[h.kind].deflect || Math.hypot(cx(h) - cx(b), cy(h) - cy(b)) > t.parry_px) continue;
        KINDS[h.kind].deflect(g, h);
        emit(g, 'deflect', { tool: h.tool, x: cx(h), y: cy(h) });
      }
      return a.t < t.parry_s;
    },
  },
  // Winds up on the spot, then everything breakable right in front of him is gone.
  smash: {
    pose: 'power',
    update(g, a) {
      const b = g.bob, t = g.tun, T = g.T;
      b.vx = 0;
      if (a.t < t.smash_s) return true;
      const hit = front(b, b.dir, t.smash_reach_px), y = b.y + b.h / 2, x = b.dir > 0 ? b.x + b.w : b.x;
      for (const h of g.hazards) if (!h.gone && h.kind === 'boulder' && overlap(h, hit)) { h.gone = true; emit(g, 'squash', { tool: h.tool, how: 'smash', x: cx(h), y: cy(h) }); }
      const feet = Math.floor((b.y + b.h - 2) / T);
      for (let i = 1; i <= t.smash_tiles; i++) for (let up = 0; up < 3; up++) {
        const c = Math.floor((x + b.dir * (i * T - T / 2)) / T);
        if (isBreakable(tileAt(g, c, feet - up))) breakTile(g, c, feet - up);
      }
      emit(g, 'smash', { x: x + b.dir * 14, y });
      return false;
    },
  },
  // Chips out the tile in front of him, one at a time.
  dig: {
    pose: 'dig',
    update(g, a) {
      g.bob.vx = 0;
      if (a.t < g.tun.mine_s) return true;
      if (isBreakable(tileAt(g, a.c, a.r))) breakTile(g, a.c, a.r);
      return false;
    },
  },
};

// Something he could knock back, close enough to do it.
export const incoming = g => g.hazards.find(h => !h.gone && !h.friendly && KINDS[h.kind].deflect && Math.hypot(cx(h) - cx(g.bob), cy(h) - cy(g.bob)) < g.tun.parry_px + g.tun.parry_lead_px);

export const COMBAT_ACTIONS = {
  // Boulders: stand and break it. bob.json's min_stamina keeps him from trying when tired (then he jumps).
  smash: {
    update(g, m, th) {
      const b = g.bob, c = KINDS[th.kind].closing(g, th);
      if (c.passed) return null;
      if (!b.act && b.onGround && c.ttc * Math.abs(th.vx - b.vx) <= g.tun.smash_reach_px * 0.5 + Math.abs(th.vx) * g.tun.smash_s) { b.dir = Math.sign(cx(th) - cx(b)) || b.dir; startAct(g, 'smash'); return null; }
      return b.dir * runSpeed(g);
    },
  },
  // Jump so that he comes down on its head (units.js does the squashing).
  stomp: {
    fits: (g, m, th) => KINDS[th.kind].unit === 'small' && headroom(g),
    update(g, m, th) {
      const b = g.bob, run = b.dir * runSpeed(g);
      if (b.dodgeJumped) return b.onGround ? null : run;
      const rel = cx(th) - cx(b), closing = (b.vx - th.vx) * Math.sign(rel);
      if (Math.sign(rel) !== b.dir || closing <= 0) return null;
      if (b.onGround && Math.abs(rel) / closing <= airtime(g, th.h)) { jump(g); b.dodgeJumped = true; }
      return run;
    },
  },
  sword: {
    fits: (g, m, th) => !!KINDS[th.kind].unit,
    update(g, m, th) {
      const b = g.bob, rel = cx(th) - cx(b), dir = Math.sign(rel) || b.dir;
      if (!b.act && b.onGround && Math.abs(rel) - th.w / 2 < g.tun.sword_reach_px + b.w / 2 + g.tun.sword_lunge_px_s * g.tun.sword_lunge_s) { startAct(g, 'lunge', null, { dir }); return null; }
      return b.dir * runSpeed(g);
    },
  },
  // The parry itself is a reflex (moves.js); this just keeps him running into it instead of jumping.
  deflect: { update: g => g.bob.dir * runSpeed(g) },
};
