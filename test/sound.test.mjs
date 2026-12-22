// Every sound is well formed and is played by something that really happens.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { WAVES } from '../src/sound.js';

const at = p => new URL(`../${p}`, import.meta.url), text = p => readFileSync(at(p), 'utf8');
const sounds = JSON.parse(text('data/sounds.json'));

test('notes are well formed', () => {
  for (const [id, notes] of Object.entries(sounds)) for (const n of notes) {
    assert.ok(WAVES.includes(n.wave), id);
    assert.ok(n.from > 0 && n.to > 0 && n.secs > 0 && n.secs <= 1 && n.gain > 0 && n.gain <= 1, id);
  }
});
test('no orphans: each sound is a game event or is played by name in game.js', () => {
  const code = readdirSync(at('src')).map(f => text(`src/${f}`)).join('\n'), shell = text('game.js');
  for (const id of Object.keys(sounds)) assert.ok(code.includes(`emit(g, '${id}'`) || shell.includes(`sound.play('${id}')`), id);
});
