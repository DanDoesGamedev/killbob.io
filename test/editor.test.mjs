// The level editor's rules.
import test from 'node:test';
import assert from 'node:assert/strict';
import { data, run } from './helpers.mjs';
import { abilitiesAt, validateData } from '../src/level.js';
import { KINDS } from '../src/hazards.js';
import { ACTIONS } from '../src/bob.js';
import { EFFECTS } from '../src/sim.js';
import { abilitiesFor, blankLevel, clone, lookAhead, makeGame, paint, problems, readLevel, resize, setTool, writeLevel } from '../src/editor-model.js';

const tun = data.tunables, count = (lv, ch) => lv.tiles.join('').split(ch).length - 1;

test('a new level is valid, and Bob can walk out of it', () => {
  assert.deepEqual(problems(blankLevel(), data), []);
  assert.equal(lookAhead(blankLevel(), data).how, 'escaped');
});
test('exported JSON loads in the game unchanged, next to the real levels', () => {
  const lv = blankLevel(), out = JSON.parse(writeLevel(lv));
  assert.deepEqual(out, lv);
  assert.deepEqual(validateData({ ...data, levels: [...data.levels, out] }, { kinds: Object.keys(KINDS), actions: Object.keys(ACTIONS), effects: EFFECTS }), []);
});
test('every shipped level survives a trip through the editor', () => {
  for (const lv of data.levels) assert.deepEqual(readLevel(writeLevel(lv), data).level, lv);
});
test('painting: one start, one exit, and neither gets painted over', () => {
  const lv = blankLevel();
  assert.ok(paint(lv, 5, 3, 'S'));
  assert.equal(count(lv, 'S'), 1);
  assert.equal(lv.tiles[3][5], 'S');
  assert.equal(paint(lv, 5, 3, '#'), false);
  assert.equal(paint(lv, 5, 3, 'E'), false);
  assert.equal(count(lv, 'E'), 1);
  assert.equal(paint(lv, -1, 3, '#'), false);
  assert.equal(paint(lv, 2, 99, '#'), false);
});
test('resizing keeps the floor, the start and the exit, and stops at the limits', () => {
  for (const [c, r] of [[10, 5], [60, 20], [1, 1], [999, 999], [31, 13]]) {
    const lv = blankLevel();
    resize(lv, c, r, tun);
    assert.deepEqual(problems(lv, data), [], `${c}x${r}`);
    assert.match(lv.tiles.at(-1), /^#+$/);
  }
});
test('tools: none left means gone from the level', () => {
  const lv = blankLevel();
  setTool(lv, data, 'trap', 0); setTool(lv, data, 'sheep', 12);
  assert.ok(!('trap' in lv.tools) && lv.tools.sheep === 9);
});
test('Bob knows in the editor what he knows in the game', () => {
  data.levels.forEach((lv, i) => assert.deepEqual(abilitiesFor(data, lv.group).map(m => m.id), abilitiesAt(data, i).map(m => m.id), lv.id));
});
test('a bad paste is explained, not loaded', () => {
  const ok = blankLevel();
  for (const bad of [{ ...ok, tunables: { sim_hz: 1e9 } }, { ...ok, prompts: 5 }, { ...ok, prompts: [null] }, { ...ok, prompts: [{ text: {} }] }]) assert.ok(readLevel(JSON.stringify(bad), data).errors?.length);
  for (const bad of ['', 'nope', '{}', 'null', '3', '{"tiles":[],"tools":{}}', '{"tiles":[3],"tools":{}}', '{"tiles":["S.E"],"tools":{"nuke":1}}', '{"tiles":["S..","E"],"tools":{"trap":1}}', '{"tiles":["S.E"],"tools":{"trap":"x"}}', `{"tiles":["${'.'.repeat(500)}"],"tools":{"trap":1}}`])
    assert.ok(readLevel(bad, data).errors?.length, bad);
});
test('playing a level never changes the draft', () => {
  const lv = blankLevel(), before = clone(lv);
  run(makeGame(lv, data, 1), 5);
  assert.deepEqual(lv, before);
});
