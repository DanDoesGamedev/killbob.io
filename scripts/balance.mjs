// Difficulty report: how often each kind of player beats each level. Run: npm run balance [-- games [world]]
import { data } from '../test/helpers.mjs';
import { levelCode } from '../src/level.js';
import { PLAYERS, allRates } from '../test/rates.mjs';

const games = +process.argv[2] || 10, world = process.argv[3];
const pct = v => `${Math.round(v * 100)}%`.padStart(7);
console.log(`Win rate over ${games} games\n\nlevel  name                    ${Object.keys(PLAYERS).map(k => k.padStart(7)).join('  ')}   left alone`);
for (const r of await allRates(games, i => !world || levelCode(data, i).startsWith(world)))
  console.log(levelCode(data, r.i).padEnd(6), data.levels[r.i].name.padEnd(24) + Object.keys(PLAYERS).map(k => pct(r[k])).join('  '), '  ', r.idle ? `out in ${r.idle.toFixed(0)} s` : 'never out');
