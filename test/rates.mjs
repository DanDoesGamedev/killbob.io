// Win rates for every level and every kind of pretend player, worked out on all CPU cores.
// Seeds are fixed, so the same data always gives the same numbers.
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { availableParallelism } from 'node:os';
import { data } from './helpers.mjs';
import { SKILL, masher, planner, play, winRate } from './bots.mjs';

export const PLAYERS = { masher, ...Object.fromEntries(Object.entries(SKILL).map(([k, s]) => [k, r => planner(r, s)])) };

function rate({ i, games }) {
  const idle = play(i, () => {}, 1);
  return { i, idle: idle.outcome?.reason === 'escaped' ? idle.time : null, ...Object.fromEntries(Object.entries(PLAYERS).map(([k, make]) => [k, winRate(i, make, games)])) };
}
if (!isMainThread) parentPort.on('message', job => parentPort.postMessage(rate(job)));

export async function allRates(games, want = () => true) {
  const todo = data.levels.map((_, i) => i).filter(want).reverse(), out = [];
  await Promise.all(Array.from({ length: Math.min(availableParallelism(), todo.length) }, () => new Promise((done, fail) => {
    const w = new Worker(new URL(import.meta.url));
    const next = () => { if (todo.length) w.postMessage({ i: todo.shift(), games }); else { w.terminate(); done(); } };
    w.on('message', r => { out.push(r); next(); });
    w.on('error', fail);
    next();
  })));
  return out.sort((a, b) => a.i - b.i);
}
