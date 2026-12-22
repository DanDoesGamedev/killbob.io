// What the browser remembers and what the menus show from it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { data } from './helpers.mjs';
import { levelsOf } from '../src/level.js';
import { cleanName, esc, known, nextLevel, openLevels } from '../src/progress.js';
import { bookHtml, menuHtml } from '../src/menu.js';

const ids = data.levels.map(l => l.id), first = levelsOf(data, data.worlds[0]);

test('a new player gets the whole first world and nothing else', () => {
  assert.deepEqual(openLevels(data, []).flatMap((o, i) => (o ? [i] : [])), first);
  assert.equal(nextLevel(data, []), 0);
});
test('one hard level never blocks you: the next few unbeaten ones are open', () => {
  const n = first.length, open = openLevels(data, ids.slice(0, n));
  assert.ok(open[n] && open[n + 1] && !open[n + 2]);
  const skipped = openLevels(data, [...ids.slice(0, n), ids[n + 1]]); // left level n for later
  assert.ok(skipped[n] && skipped[n + 2] && !skipped[n + 3]);
});
test('every level opens by beating what is open', () => {
  const beaten = [];
  while (beaten.length < ids.length) { const i = openLevels(data, beaten).findIndex((o, i) => o && !beaten.includes(ids[i])); assert.ok(i >= 0); beaten.push(ids[i]); }
});
test('names are trimmed, capped, never empty, and safe to put on the page', () => {
  assert.equal(cleanName('  Big   Rob '), 'Big Rob');
  assert.equal(cleanName('   '), 'Bob');
  assert.equal(cleanName(null), 'Bob');
  assert.equal(cleanName('x'.repeat(40)).length, 12);
  assert.equal(cleanName('👻'.repeat(40)), '👻'.repeat(12));
  assert.ok(!menuHtml(data, { beaten: [], name: '<b>"', world: null }).includes('<b>"'));
  assert.equal(esc('<'), '&#60;');
});
test('the knowledge book only has what you have met', () => {
  const none = known(data, [], []);
  assert.equal(none.tools.length + none.moves.length, 0);
  const one = known(data, [], [ids[0]]);
  assert.deepEqual(one.tools.map(t => t.id).sort(), Object.keys(data.levels[0].tools).sort());
  const html = bookHtml(data, { beaten: [], played: [ids[0]], name: 'Bob' });
  assert.ok(html.includes('Meteor') && !html.includes('Banana') && html.includes('more to discover'));
  const all = known(data, ids, []);
  assert.equal(all.tools.length, data.tools.length);
  assert.equal(all.moves.length, data.bob.moves.length);
});
test('winning shows what he gained at once, before you meet it in a level', () => {
  const last = first.filter(i => data.levels[i].group === data.worlds[0].groups[0]).at(-1), gains = data.bob.moves.filter(m => m.unlock_group === data.worlds[0].groups[0]);
  const k = known(data, ids.slice(0, last + 1), []).moves.map(m => m.id);
  assert.ok(gains.every(m => k.includes(m.id)));
});
