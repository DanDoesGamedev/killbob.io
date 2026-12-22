// Tutorial prompts: data on a level (`prompts[]`), run by the browser, tested headless.
// A prompt freezes the game until the player taps on (or does the thing it asks for).
//   when: { at: s } | { bob_col: n } | { event: 'panic' } | { after: 'use' }     all given conditions must hold
//   text: what it says ("{bob}" = his name)
//   show: 'bob' | 'exit' | 'tool:<id>' | 'lead' | 'tile:<col>,<row>'            what the spotlight is on
//   do:   '<tool id>'                                                          optional: only using that tool there goes on

export const createPrompts = level => ({ list: level.prompts || [], next: 0, events: new Set() });

// Feed it the game's events each frame, then ask what is due.
export function notePromptEvents(p, events) { for (const e of events) p.events.add(e.type); }

export function duePrompt(p, g) {
  const pr = p.list[p.next];
  if (!pr || g.outcome) return null;
  const w = pr.when || {}, col = (g.bob.x + g.bob.w / 2) / g.T;
  if (w.at !== undefined && g.time < w.at) return null;
  if (w.bob_col !== undefined && (g.bob.dir > 0 ? col < w.bob_col : col > w.bob_col)) return null;
  if (w.event && !p.events.has(w.event)) return null;
  return pr;
}
export function advancePrompt(p) { p.next++; p.events.clear(); }

// World point the spotlight is on; null for things outside the level (tool buttons).
export function promptSpot(pr, g) {
  const b = g.bob, x = b.x + b.w / 2, y = b.y + b.h / 2, [kind, arg] = (pr.show || '').split(':');
  if (kind === 'bob') return { x, y: y - 6, r: 44 };
  if (kind === 'exit') return { x: (g.map.exit.c + 0.5) * g.T, y: (g.map.exit.r + 0.5) * g.T, r: 34 };
  if (kind === 'tile') { const [c, r] = arg.split(',').map(Number); return { x: (c + 0.5) * g.T, y: (r + 0.5) * g.T, r: 34 }; }
  if (kind === 'lead') { // where he will be when a meteor dropped now comes down
    const t = g.toolDefs.meteor.telegraph_ms / 1000 + (b.y - 10) / g.tun.meteor_fall_speed;
    return { x: x + b.dir * g.tun.bob_speed * t, y, r: 30 };
  }
  return null;
}
