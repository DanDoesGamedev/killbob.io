// KiLLBOB: browser shell. Rules live in src/sim.js; content in data/*.json.
import { createGame, step, useTool, previewPlacement, validateData, solidAt, overwhelmed } from './src/sim.js';
import { unlockedBy, levelCode, levelsOf } from './src/level.js';
import { showLevelUp } from './src/levelup.js';
import { drawBody, drawPips, createPips, poseFor } from './src/bob-art.js';

const load = f => fetch(`data/${f}`).then(r => { if (!r.ok) throw new Error(`data/${f}: ${r.status}`); return r.json(); });
const [tunables, tools, levels, bob, worlds] = await Promise.all(['tunables.json', 'tools.json', 'levels.json', 'bob.json', 'worlds.json'].map(load));
const data = { tunables, tools, levels, bob, worlds };
const dataErrors = validateData(data);
if (dataErrors.length) console.error('KiLLBOB data errors:\n' + dataErrors.join('\n'));

const P = tunables.palette;
const $ = id => document.getElementById(id);
const canvas = $('game'), ctx = canvas.getContext('2d'), overlay = $('overlay'), toolbar = $('toolbar'), panel = $('panel');

let game = null, selected = null, hover = null, resultTimer = null, scale = 1, last = performance.now();
let effects = [], pips = null, phase = 0, frameDt = 0;

// ---------- progress (per browser, optional) ----------
const store = {
  get() { try { return JSON.parse(localStorage.getItem('killbob.beaten') || '[]'); } catch { return []; } },
  add(id) { try { const s = new Set(this.get()); s.add(id); localStorage.setItem('killbob.beaten', JSON.stringify([...s])); } catch {} },
};

// ---------- screens ----------
function showOverlay(html) { overlay.innerHTML = html; overlay.hidden = false; overlay.querySelector('button')?.focus(); }
function hideOverlay() { overlay.hidden = true; overlay.innerHTML = ''; }

function showMenu() {
  game = null;
  panel.hidden = true;
  clearTimeout(resultTimer);
  const beaten = new Set(store.get());
  showOverlay(`<div class="card">
    <h1>KiLL<span>BOB</span></h1>
    <p>Bob runs the level. You are the level. Stop him before he reaches the door.</p>
    ${worlds.map(w => `<h3>${w.name}</h3><ol class="levels">${levelsOf(data, w).map(i => `<li><button data-level="${i}"><b>${levelCode(data, i)}</b>${levels[i].name}
      ${beaten.has(levels[i].id) ? '<span class="done">✓ killed</span>' : ''}</button></li>`).join('')}</ol>`).join('')}
    <p>Pick a tool, then tap the level. Bob dodges while he has stamina. Wear him down, then finish him.</p>
    <a class="ddgd-quit" href="/">Quit game</a>
  </div>`);
}

// Winning the last level of a group: Bob levels up before the result card.
function finish() {
  const gained = game.outcome.result === 'won' ? unlockedBy(data, game.levelIndex) : [];
  if (!gained.length) return showResult();
  showLevelUp(overlay, { abilities: gained, name: 'Bob', palette: P, background: tunables.background,
    reduced: matchMedia('(prefers-reduced-motion: reduce)').matches, onDone: showResult });
}

function showResult() {
  const o = game.outcome, i = game.levelIndex, lv = levels[i];
  const next = i + 1 < levels.length ? i + 1 : null;
  let title, line;
  if (o.result === 'won') {
    store.add(lv.id);
    title = 'Bob is dead.';
    line = o.reason === 'fell' ? 'He fell.' : `Killed by ${tools.find(t => t.id === o.reason)?.name.toLowerCase() ?? o.reason}.`;
  } else {
    title = o.reason === 'escaped' ? 'Bob got out.' : 'Out of tools.';
    line = o.reason === 'escaped' ? 'Watch his stamina. A tired Bob can\'t dodge.' : 'Every tool spent and Bob still standing.';
  }
  showOverlay(`<div class="card"><h2>${title}</h2><p>${line}</p>
    <div class="row">
      ${o.result === 'won' && next !== null ? `<button class="primary" data-level="${next}">Next level</button>` : ''}
      <button ${o.result === 'won' && next !== null ? '' : 'class="primary"'} data-level="${i}">Retry</button>
      <button data-menu>Levels</button>
    </div></div>`);
}

overlay.addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.level !== undefined) startLevel(+b.dataset.level);
  else if (b.hasAttribute('data-menu')) showMenu();
});

function startLevel(i) {
  clearTimeout(resultTimer);
  resultTimer = null;
  game = createGame(data, i, (Math.random() * 2 ** 32) >>> 0);
  effects = []; pips = createPips(game.tun); phase = 0;
  selected = Object.keys(game.tools)[0];
  $('levelName').textContent = `${levelCode(data, i)} · ${game.level.name}`;
  buildToolbar();
  buildPanel();
  hideOverlay();
  fit();
}

// ---------- toolbar ----------
function buildToolbar() {
  toolbar.innerHTML = Object.values(game.tools).map((s, n) =>
    `<button class="tool" data-tool="${s.def.id}" style="--c:${s.def.color}">
      <span class="k">${n + 1}</span> <span class="n">${s.def.name}</span><span class="u"></span><span class="cd"></span>
    </button>`).join('');
  syncToolbar();
}
toolbar.addEventListener('click', e => { const b = e.target.closest('.tool'); if (b) select(b.dataset.tool); });

function select(id) { if (game?.tools[id]) { selected = id; syncToolbar(); } }

function syncToolbar() {
  if (!game) return;
  for (const btn of toolbar.children) {
    const s = game.tools[btn.dataset.tool];
    btn.classList.toggle('sel', btn.dataset.tool === selected);
    btn.classList.toggle('empty', s.uses <= 0);
    btn.querySelector('.u').textContent = s.uses <= 0 ? 'none left' : `${s.uses} left${s.cooldown > 0 ? ` · ${s.cooldown.toFixed(1)}s` : ''}`;
    btn.querySelector('.cd').style.transform = `scaleX(${s.cooldownMax ? s.cooldown / s.cooldownMax : 0})`;
  }
  $('hint').textContent = game.tools[selected]?.def.hint ?? '';
}

function deny(id) {
  const btn = toolbar.querySelector(`[data-tool="${id}"]`);
  if (!btn) return;
  btn.classList.remove('denied'); void btn.offsetWidth; btn.classList.add('denied');
}

// ---------- Bob's stats panel: reading Bob is the skill ----------
function buildPanel() {
  panel.innerHTML = `<div><span class="lbl">BOB</span><span class="state"></span></div>
    <div><span class="lbl">HEALTH</span><span class="hp"></span></div>
    <div><span class="lbl">MOVES</span><span class="moves">${game.moves.map(m => m.label.toLowerCase()).join(' · ') || 'none yet'}</span></div>
    <div class="warn">BOB IS OVERWHELMED</div>`;
  panel.hidden = false;
}

const STATE_TEXT = { Run: 'running', Think: 'thinking…', Dodge: 'dodging', Dead: 'dead', Exit: 'escaped' };
function syncPanel() {
  const b = game.bob;
  const col = P[STATE_COLOUR[b.state]];
  const st = panel.querySelector('.state');
  st.textContent = b.state === 'Panic' ? (b.panicMode === 'flee' ? 'panic: fleeing' : 'panic: blind') : STATE_TEXT[b.state];
  st.style.color = col;
  panel.querySelector('.hp').textContent = '♥'.repeat(Math.max(0, b.health)) || '—';
  panel.classList.toggle('out', b.state !== 'Dead' && b.state !== 'Exit' && overwhelmed(game));
}

// ---------- input ----------
function toWorld(e) {
  const r = canvas.getBoundingClientRect();
  return [(e.clientX - r.left) / r.width * game.map.w, (e.clientY - r.top) / r.height * game.map.h];
}
canvas.addEventListener('pointermove', e => { if (game) hover = toWorld(e); });
canvas.addEventListener('pointerleave', () => { hover = null; });
canvas.addEventListener('pointerdown', e => {
  if (!game || game.outcome) return;
  e.preventDefault();
  const [x, y] = toWorld(e);
  if (e.pointerType !== 'mouse') hover = null;
  const res = useTool(game, selected, x, y);
  if (!res.ok) deny(selected);
});
addEventListener('keydown', e => {
  if (e.key === 'Escape') return showMenu();
  if (!game) return;
  const ids = Object.keys(game.tools);
  if (/^[1-9]$/.test(e.key) && ids[+e.key - 1]) select(ids[+e.key - 1]);
  if (e.key === 'r' || e.key === 'R') startLevel(game.levelIndex);
});

// ---------- layout ----------
function fit() {
  if (!game) return;
  const { w, h } = game.map;
  const avail = innerHeight - document.getElementById('bar').offsetHeight - toolbar.offsetHeight - $('hint').offsetHeight - 100;
  const cssW = Math.floor(Math.min(document.getElementById('app').clientWidth - 18, 960, Math.max(avail, 160) * w / h));
  const cssH = Math.round(cssW * h / w);
  canvas.style.width = `${cssW}px`;
  canvas.style.height = `${cssH}px`;
  const dpr = devicePixelRatio || 1;
  canvas.width = Math.round(cssW * dpr);
  canvas.height = Math.round(cssH * dpr);
  scale = canvas.width / w;
}
addEventListener('resize', fit);

// ---------- drawing ----------
function draw() {
  const g = game, T = g.T;
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.fillStyle = tunables.background;
  ctx.fillRect(0, 0, g.map.w, g.map.h);

  // tiles
  for (let r = 0; r < g.map.rows; r++) for (let c = 0; c < g.map.cols; c++) {
    if (!solidAt(g, c, r)) continue;
    ctx.fillStyle = P.tile;
    ctx.fillRect(c * T, r * T, T, T);
    if (!solidAt(g, c, r - 1)) { ctx.fillStyle = P.tile_edge; ctx.fillRect(c * T, r * T, T, 3); }
  }

  // exit door
  const e = g.map.exit;
  ctx.strokeStyle = P.exit; ctx.lineWidth = 2;
  ctx.strokeRect(e.c * T + 6, e.r * T + 2, T - 12, T - 2);
  ctx.fillStyle = P.exit + '33';
  ctx.fillRect(e.c * T + 6, e.r * T + 2, T - 12, T - 2);

  for (const h of g.hazards) drawHazard(h, 1);
  if (hover && !g.outcome && g.tools[selected]?.uses > 0) {
    const ghost = previewPlacement(g, selected, hover[0], hover[1]);
    if (ghost) drawHazard(ghost, 0.35);
  }
  drawBob(g.bob);
  drawEffects();
}

function drawHazard(h, alpha) {
  const def = game.toolDefs[h.tool], now = game.time;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = ctx.strokeStyle = def.color;
  if (h.kind === 'trap') {
    if (!h.armed) {
      ctx.setLineDash([3, 3]); ctx.lineWidth = 1.5;
      ctx.strokeRect(h.x, h.y, h.w, h.h);
      ctx.setLineDash([]);
      ctx.fillRect(h.x, h.y + h.h - 2, h.w * Math.min(1, h.age * 1000 / h.telegraph_ms), 2);
    } else {
      const n = 4, sw = h.w / n;
      ctx.beginPath();
      for (let i = 0; i < n; i++) { ctx.moveTo(h.x + i * sw, h.y + h.h); ctx.lineTo(h.x + i * sw + sw / 2, h.y); ctx.lineTo(h.x + (i + 1) * sw, h.y + h.h); }
      ctx.fill();
    }
  } else if (h.kind === 'meteor') {
    const cx = h.x + h.w / 2;
    if (h.phase === 'telegraph') {
      const p = Math.min(1, h.age * 1000 / h.telegraph_ms);
      ctx.globalAlpha = alpha * (0.3 + 0.5 * p);
      ctx.beginPath(); ctx.ellipse(cx, h.groundY - 2, h.w / 2 * (0.5 + p), 4, 0, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = alpha * 0.4; ctx.setLineDash([2, 6]);
      ctx.beginPath(); ctx.moveTo(cx, 0); ctx.lineTo(cx, h.groundY); ctx.stroke(); ctx.setLineDash([]);
    } else {
      ctx.globalAlpha = alpha * 0.35;
      ctx.fillRect(cx - h.w / 4, h.y - 40, h.w / 2, 40);
      ctx.globalAlpha = alpha;
      ctx.beginPath(); ctx.arc(cx, h.y + h.h / 2, h.w / 2, 0, Math.PI * 2); ctx.fill();
    }
  } else if (h.kind === 'boulder') {
    const cx = h.x + h.w / 2, cy = h.y + h.h / 2;
    if (h.phase === 'telegraph') {
      const blink = Math.floor(now * 8) % 2 ? 1 : 0.4;
      ctx.globalAlpha = alpha * blink; ctx.lineWidth = 3;
      for (let i = 0; i < 2; i++) {
        const x = cx + h.dir * (i * 10 - 4);
        ctx.beginPath(); ctx.moveTo(x - h.dir * 6, cy - 8); ctx.lineTo(x + h.dir * 4, cy); ctx.lineTo(x - h.dir * 6, cy + 8); ctx.stroke();
      }
    } else {
      ctx.beginPath(); ctx.arc(cx, cy, h.w / 2, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = tunables.background; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(h.spin) * h.w / 2, cy + Math.sin(h.spin) * h.w / 2); ctx.stroke();
    }
  }
  ctx.restore();
}

const STATE_COLOUR = { Run: 'bob', Think: 'think', Dodge: 'dodge', Panic: 'panic', Dead: 'dead', Exit: 'exit' };
function drawBob(b) {
  const col = P[STATE_COLOUR[b.state]];
  phase += Math.abs(b.vx) * frameDt * tunables.run_cycle_rad_per_px;
  ctx.save();
  if (b.iframes > 0 && Math.floor(game.time * 20) % 2) ctx.globalAlpha = 0.4;
  drawBody(ctx, { x: b.x + b.w / 2, feet: b.y + b.h, facing: b.facing, pose: poseFor(b), phase, t: game.time,
    moving: !!b.vx, color: col, skin: P.bob_skin, ink: tunables.background });
  drawPips(ctx, pips, b, tunables, frameDt, col, P.muted);
  const glyph = { Think: '?', Panic: b.panicMode === 'flee' ? '!!' : '!' }[b.state];
  if (glyph) {
    ctx.fillStyle = col; ctx.font = 'bold 14px ui-monospace, monospace'; ctx.textAlign = 'center';
    ctx.fillText(glyph, b.x + b.w / 2, b.y - tunables.pip_arc_px - 3);
  }
  ctx.restore();
}

function drawEffects() {
  for (const f of effects) {
    const p = f.t / f.life;
    ctx.save();
    ctx.globalAlpha = 1 - p;
    if (f.kind === 'ring') {
      ctx.strokeStyle = f.color; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(f.x, f.y, 4 + p * 26, 0, Math.PI * 2); ctx.stroke();
    } else {
      ctx.fillStyle = f.color; ctx.font = 'bold 12px ui-monospace, monospace'; ctx.textAlign = 'center';
      ctx.fillText(f.text, f.x, f.y - p * 18);
    }
    ctx.restore();
  }
}

function consumeEvents(dt) {
  const b = game.bob;
  for (const ev of game.events) {
    if (ev.type === 'impact') effects.push({ kind: 'ring', x: ev.x, y: ev.y, color: P.muted, t: 0, life: 0.4 });
    if (ev.type === 'hit' || ev.type === 'dead') effects.push({ kind: 'ring', x: b.x + b.w / 2, y: b.y + b.h / 2, color: P.panic, t: 0, life: 0.6 });
    if (ev.type === 'dodge') effects.push({ kind: 'text', text: bob.moves.find(m => m.id === ev.move)?.label.toLowerCase() ?? 'dodge', x: b.x + b.w / 2, y: b.y - 32, color: P.dodge, t: 0, life: 0.8 });
    if (ev.type === 'panic') effects.push({ kind: 'text', text: ev.panicMode === 'flee' ? 'runs away' : 'panics', x: b.x + b.w / 2, y: b.y - 32, color: P.panic, t: 0, life: 0.9 });
  }
  game.events.length = 0;
  for (const f of effects) f.t += dt;
  effects = effects.filter(f => f.t < f.life);
}

// ---------- loop ----------
function frame(now) {
  const dt = Math.min((now - last) / 1000, 0.1);
  last = now; frameDt = dt;
  if (game) {
    step(game, dt);
    consumeEvents(dt);
    syncToolbar();
    syncPanel();
    draw();
    if (game.outcome && !resultTimer) resultTimer = setTimeout(finish, tunables.result_delay_ms);
  }
  requestAnimationFrame(frame);
}
showMenu();
requestAnimationFrame(frame);

// Debug/test hook: read-only access to the live game from the console or Playwright.
window.__killbob = () => game;

window.DDGDMenu?.setup({ playing: () => !!game });
