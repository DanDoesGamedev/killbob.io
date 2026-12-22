// What this browser remembers (all optional: the game works without storage), and what follows from it.
import { abilitiesAt, unlockedBy, worldOf } from './level.js';

const read = (key, fallback) => { try { return JSON.parse(localStorage.getItem(`killbob.${key}`)) ?? fallback; } catch { return fallback; } };
const write = (key, value) => { try { localStorage.setItem(`killbob.${key}`, JSON.stringify(value)); } catch {} };
export const store = { read, write, addTo(key, id) { write(key, [...new Set([...read(key, []), id])]); } };

export const NAME_MAX = 12;
export const cleanName = s => [...String(s ?? '').replace(/\s+/g, ' ').trim()].slice(0, NAME_MAX).join('').trim() || 'Bob';
export const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

// The first world is always open. After that the next `open_ahead` unbeaten levels are, so one hard level never blocks you.
export function openLevels(data, beaten) {
  let ahead = data.tunables.open_ahead;
  return data.levels.map((lv, i) => beaten.includes(lv.id) || (ahead-- > 0) || worldOf(data, i) === data.worlds[0]);
}
// The level to suggest: the first open one still to beat.
export const nextLevel = (data, beaten) => Math.max(0, data.levels.findIndex(lv => !beaten.includes(lv.id)));

// Tools and abilities you have met: what the levels you started had in them, and what he gained when you won.
export function known(data, beaten, played) {
  const tools = new Set(), moves = new Set();
  data.levels.forEach((lv, i) => {
    const won = beaten.includes(lv.id);
    if (!won && !played.includes(lv.id)) return;
    Object.keys(lv.tools).forEach(t => tools.add(t));
    [...abilitiesAt(data, i), ...(won ? unlockedBy(data, i) : [])].forEach(m => moves.add(m.id));
  });
  return { tools: data.tools.filter(t => tools.has(t.id)), moves: data.bob.moves.filter(m => moves.has(m.id)) };
}
