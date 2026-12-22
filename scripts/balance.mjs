// Difficulty report: how often each kind of player beats each level. Run: npm run balance [-- games [world]]
import { data } from '../test/helpers.mjs';
import { levelCode } from '../src/level.js';
import { SKILL, masher, planner, winRate, rng, play } from '../test/bots.mjs';

const games = +process.argv[2] || 10, world = process.argv[3];
const pct = v => `${Math.round(v * 100)}%`.padStart(5);
console.log(`Win rate over ${games} games\n\nlevel  name                    masher novice regular expert  idle: Bob escapes in`);
data.levels.forEach((lv, i) => {
  const code = levelCode(data, i);
  if (world && !code.startsWith(world)) return;
  const idle = play(i, () => {}, 1);
  const row = [r => masher(r), ...Object.values(SKILL).map(s => r => planner(r, s))].map(make => pct(winRate(i, make, games)));
  console.log(code.padEnd(6), lv.name.padEnd(24), row.join('  '), '  ', idle.outcome ? `${idle.time.toFixed(0)} s` : 'never');
});
