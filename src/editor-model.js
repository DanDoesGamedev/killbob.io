// Level editor rules, no DOM. A level here is exactly a row of data/levels.json.
import { TILES, groupsInOrder, validateLevel } from './level.js';
import { createGame, step } from './sim.js';

export const clone = lv => structuredClone(lv);

export function blankLevel(cols = 30, rows = 12) {
  const row = (r, c) => (r >= rows - 2 ? '#' : r === rows - 3 && c === 1 ? 'S' : r === rows - 3 && c === cols - 2 ? 'E' : '.');
  return { id: 'my-level', name: 'My level', group: '1c', tiles: Array.from({ length: rows }, (_, r) => Array.from({ length: cols }, (_, c) => row(r, c)).join('')), tools: { trap: 2, meteor: 2, boulder: 2 } };
}

// Paint one tile. There is only ever one S and one E: painting a new one moves it, and neither can be painted over.
export function paint(lv, c, r, ch) {
  const was = lv.tiles[r]?.[c];
  if (was === undefined || was === ch || was === 'S' || was === 'E') return false;
  const put = (x, y, t) => { lv.tiles[y] = lv.tiles[y].slice(0, x) + t + lv.tiles[y].slice(x + 1); };
  if (ch === 'S' || ch === 'E') lv.tiles.forEach((row, y) => { const x = row.indexOf(ch); if (x >= 0) put(x, y, '.'); });
  put(c, r, ch);
  return true;
}

// Columns come and go on the right, rows at the top, so the floor stays put. S and E are pulled back inside.
export function resize(lv, cols, rows, tun) {
  cols = Math.max(tun.editor_min[0], Math.min(tun.editor_max[0], cols));
  rows = Math.max(tun.editor_min[1], Math.min(tun.editor_max[1], rows));
  const old = lv.tiles, had = Object.fromEntries(['S', 'E'].map(ch => { const r = old.findIndex(t => t.includes(ch)); return [ch, r < 0 ? null : { c: old[r].indexOf(ch), up: old.length - 1 - r }]; }));
  const top = old[0].replace(/[SE]/g, '.');
  lv.tiles = [...Array.from({ length: Math.max(0, rows - old.length) }, () => top.replace(/[^#]/g, '.')), ...old.slice(Math.max(0, old.length - rows))]
    .map(t => t.slice(0, cols) + (t.at(-1) === '#' ? '#' : '.').repeat(Math.max(0, cols - t.length)));
  for (const ch of ['S', 'E']) if (had[ch] && !lv.tiles.some(t => t.includes(ch))) {
    const r = Math.max(0, rows - 1 - had[ch].up); let c = Math.min(had[ch].c, cols - 1);
    while (/[SE]/.test(lv.tiles[r][c])) c--;
    lv.tiles[r] = lv.tiles[r].slice(0, c) + ch + lv.tiles[r].slice(c + 1);
  }
}

export function setTool(lv, data, id, n) {
  const uses = { ...lv.tools, [id]: Math.max(0, Math.min(9, n)) };
  const order = [...new Set([...Object.keys(lv.tools), ...data.tools.map(t => t.id)])];
  lv.tools = Object.fromEntries(order.filter(t => uses[t] > 0).map(t => [t, uses[t]]));
}

// What Bob can do in a level of this group: everything from the groups before it.
export function abilitiesFor(data, group) {
  const order = groupsInOrder(data).map(g => g.id), at = order.indexOf(group);
  return data.bob.moves.filter(m => !m.unlock_group || order.indexOf(m.unlock_group) < at);
}

export function problems(lv, data) {
  const errors = validateLevel(lv, new Set(data.tools.map(t => t.id))).map(e => e.replace(/^level [^:]*: /, ''));
  if (!Object.keys(lv.tools).length) errors.push('give yourself at least one tool');
  if (!groupsInOrder(data).some(g => g.id === lv.group)) errors.push(`unknown group "${lv.group}"`);
  return errors;
}

export const makeGame = (lv, data, seed) => createGame({ ...data, levels: [clone(lv)] }, 0, seed, {}, abilitiesFor(data, lv.group));

// Leave him alone and see what happens.
export function lookAhead(lv, data) {
  const g = makeGame(lv, data, 1);
  g.skip = true;
  for (let t = 0; t < data.tunables.editor_look_s && !g.outcome; t += 1 / 30) { step(g, 1 / 30); g.events.length = 0; }
  return { how: g.outcome?.reason === 'escaped' ? 'escaped' : g.outcome?.result === 'won' ? 'died' : 'stuck', time: g.time };
}

// Text from the clipboard or a file -> a level, or a list of what is wrong with it.
export function readLevel(text, data) {
  let lv;
  try { lv = JSON.parse(text); } catch { return { errors: ['That is not JSON.'] }; }
  if (Array.isArray(lv)) lv = lv[0];
  if (!lv || !Array.isArray(lv.tiles) || !lv.tiles.length || !lv.tiles.every(t => typeof t === 'string' && t) || typeof lv.tools !== 'object' || !lv.tools) return { errors: ['A level needs "tiles" (a list of text rows) and "tools".'] };
  const [cols, rows] = data.tunables.editor_max;
  if (lv.tiles.length > rows || lv.tiles[0].length > cols) return { errors: [`Too big: ${cols} by ${rows} tiles at most.`] };
  if (!Object.values(lv.tools).every(n => Number.isInteger(n) && n >= 0)) return { errors: ['Tool counts must be whole numbers.'] };
  if (lv.tunables) return { errors: ['A pasted level can\'t change the game\'s "tunables".'] };
  if (lv.prompts !== undefined && !(Array.isArray(lv.prompts) && lv.prompts.every(p => p && typeof p.text === 'string' && typeof (p.show ?? '') === 'string' && typeof (p.when ?? {}) === 'object'))) return { errors: ['"prompts" must be a list of { "text": ... }.'] };
  lv = { ...lv, id: String(lv.id ?? 'my-level'), name: String(lv.name ?? 'My level'), group: String(lv.group ?? '1c') };
  const errors = problems(lv, data);
  return errors.length ? { errors } : { level: lv };
}

export const writeLevel = lv => JSON.stringify(lv, null, 2);
export const slug = name => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'my-level';
export const BRUSHES = [['#', 'Solid'], ['.', 'Air'], ['%', 'Cracked'], ['=', 'Low barrier'], ['o', 'Rope hook'], ['S', 'Start'], ['E', 'Exit']].filter(([ch]) => ch in TILES);
