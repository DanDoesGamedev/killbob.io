// Levels, worlds and ability progression. Pure data in, data out.

export const TILES = {
  '.': 'air', '#': 'solid', '%': 'breakable: explosions make holes in it, Bob can dig it', '=': 'low barrier: solid top half, open below. He slides under it, or jumps over', o: 'grapple point: air, but Bob can hang a rope from it', S: 'spawn (exactly one)', E: 'exit (exactly one)',
};
const SOLID = { '#': 1, '%': 1, '=': 1, g: 1 }; // g = a girder the player put up (never in level data)
export const isBreakable = ch => ch === '%' || ch === 'g';
export const isSolid = ch => !!SOLID[ch];

export function parseLevel(level, T) {
  const rows = level.tiles.length, cols = level.tiles[0].length;
  const tile = new Array(rows * cols).fill('.');
  let spawn, exit;
  level.tiles.forEach((row, r) => [...row].forEach((ch, c) => {
    if (ch === 'S') spawn = { c, r };
    else if (ch === 'E') exit = { c, r };
    else tile[r * cols + c] = ch;
  }));
  return { rows, cols, tile, spawn, exit, w: cols * T, h: rows * T };
}

// ---------- progression: Bob's abilities come from which groups are behind him ----------

export const groupsInOrder = data => data.worlds.flatMap(w => w.groups.map(id => ({ id, world: w.id })));

const lastLevelOf = (data, group) => data.levels.reduce((last, lv, i) => (lv.group === group ? i : last), -1);

// Every ability he has when level `i` starts: the ones whose group was finished before it.
export function abilitiesAt(data, i) {
  const done = group => { const last = lastLevelOf(data, group); return last >= 0 && last < i; };
  return data.bob.moves.filter(m => !m.unlock_group || done(m.unlock_group));
}

// What he gains by surviving to the end of level `i` (empty unless it closes a group).
export function unlockedBy(data, i) {
  const group = data.levels[i].group;
  return lastLevelOf(data, group) === i ? data.bob.moves.filter(m => m.unlock_group === group) : [];
}

export const worldOf = (data, i) => data.worlds.find(w => w.groups.includes(data.levels[i].group));
export const levelsOf = (data, world) => data.levels.map((lv, i) => i).filter(i => world.groups.includes(data.levels[i].group));

// "2-3": world 2, third level.
export function levelCode(data, i) {
  const w = worldOf(data, i);
  return `${data.worlds.indexOf(w) + 1}-${levelsOf(data, w).indexOf(i) + 1}`;
}

// ---------- validation ----------

export function validateData(data, { kinds, actions, effects }) {
  const errors = [];
  const toolIds = new Set(data.tools.map(t => t.id));
  const groups = new Set(groupsInOrder(data).map(g => g.id));
  const chars = new Set(Object.keys(TILES));
  for (const t of data.tools) {
    if (!kinds.includes(t.kind)) errors.push(`tool ${t.id}: unknown kind "${t.kind}"`);
    if (!effects.includes(t.effect)) errors.push(`tool ${t.id}: unknown effect "${t.effect}"`);
    if (!t.hint || !t.about) errors.push(`tool ${t.id}: needs a "hint" (how to use it) and an "about" (how it behaves)`);
  }
  for (const m of data.bob.moves) {
    if (m.action && !actions.includes(m.action)) errors.push(`bob move ${m.id}: unknown action "${m.action}"`);
    for (const a of Object.values(m.action_for || {})) if (!actions.includes(a)) errors.push(`bob move ${m.id}: unknown action "${a}"`);
    if (typeof m.stamina_cost !== 'number') errors.push(`bob move ${m.id}: needs a stamina_cost`);
    if (m.unlock_group && !groups.has(m.unlock_group)) errors.push(`bob move ${m.id}: unknown group "${m.unlock_group}"`);
    for (const k of Object.keys({ ...m.add, ...m.mul })) if (!(k in data.tunables)) errors.push(`bob move ${m.id}: changes unknown tunable "${k}"`);
    if (!m.about) errors.push(`bob move ${m.id}: needs an "about" line`);
    for (const tr of m.trigger || []) if (!toolIds.has(tr) && tr !== 'bullet') errors.push(`bob move ${m.id}: unknown trigger "${tr}"`);
  }
  const ids = new Set();
  for (const lv of data.levels) {
    if (ids.has(lv.id)) errors.push(`level ${lv.id}: duplicate id`);
    ids.add(lv.id);
    errors.push(...validateLevel(lv, toolIds, chars));
    if (!groups.has(lv.group)) errors.push(`level ${lv.id}: unknown group "${lv.group}"`);
  }
  return errors;
}

export function validateLevel(lv, toolIds, chars = new Set(Object.keys(TILES))) {
  const errors = [], all = lv.tiles.join('');
  if (new Set(lv.tiles.map(r => r.length)).size !== 1) errors.push(`level ${lv.id}: rows differ in length`);
  for (const ch of new Set(all)) if (!chars.has(ch)) errors.push(`level ${lv.id}: unknown tile "${ch}"`);
  if ((all.match(/S/g) || []).length !== 1) errors.push(`level ${lv.id}: needs exactly one S`);
  if ((all.match(/E/g) || []).length !== 1) errors.push(`level ${lv.id}: needs exactly one E`);
  for (const id of Object.keys(lv.tools)) if (!toolIds.has(id)) errors.push(`level ${lv.id}: unknown tool "${id}"`);
  for (const p of lv.prompts || []) {
    if (!p.text) errors.push(`level ${lv.id}: a prompt has no text`);
    if (p.do && !(p.do in lv.tools)) errors.push(`level ${lv.id}: prompt asks for "${p.do}", which the level doesn't offer`);
  }
  return errors;
}
