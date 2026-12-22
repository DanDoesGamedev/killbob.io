// Difficulty, measured: pretend players of four kinds play every level. See test/bots.mjs for how they think.
// If a data change trips one of these, look at `npm run balance` before touching the numbers here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { data } from './helpers.mjs';
import { levelCode, levelsOf } from '../src/level.js';
import { allRates } from './rates.mjs';

const GAMES = 8, rates = await allRates(GAMES);
const each = (bad, why) => { const l = rates.filter(bad).map(r => `${levelCode(data, r.i)} ${JSON.stringify(r)}`); assert.equal(l.length, 0, `${why}:\n${l.join('\n')}`); };
const mean = (world, who) => { const l = levelsOf(data, world).map(i => rates[i][who]); return l.reduce((a, b) => a + b, 0) / l.length; };

test('tapping at random is not a plan: it wins at most 2 games in 3 on any level', () => each(r => r.masher > 2 / 3, 'too easy to mash'));
test('a beginner who watches Bob wins every level sometimes', () => each(r => r.novice < 0.25, 'too hard for a beginner'));
test('a decent player wins most of the time', () => each(r => r.regular < 0.7 || r.expert < 0.7, 'too hard'));
test('planning beats mashing on every level', () => each(r => r.regular <= r.masher, 'no reward for planning'));
test('left alone, Bob gets out in under a minute (1-1 aside: there he cannot jump yet)', () => each(r => r.i > 0 && !(r.idle > 5 && r.idle < 60), 'wrong length'));
test('it gets harder: beginners and mashers do worse in the last world than in the first', () => {
  const [a, z] = [data.worlds[0], data.worlds.filter(w => levelsOf(data, w).length).at(-1)];
  assert.ok(mean(z, 'novice') < mean(a, 'novice') && mean(z, 'masher') < mean(a, 'masher'));
});
