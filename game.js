// KiLLBOB: browser shell. Rules live in src/sim.js; content in data/*.json.
import { createGame, step, useTool, poke, noGoX, previewPlacement, validateData, overwhelmed } from './src/sim.js';
import { unlockedBy, levelCode, worldOf } from './src/level.js';
import { store, cleanName, esc, openLevels } from './src/progress.js';
import { menuHtml, bookHtml, toolEntry } from './src/menu.js';
import { openEditor } from './src/editor.js';
import { makeGame } from './src/editor-model.js';
import { attachTips } from './src/tip.js';
import { showLevelUp } from './src/levelup.js';
import { createPips } from './src/bob-art.js';
import { drawGame, STATE_COLOUR } from './src/draw.js';
import { createCamera, resizeCamera, updateCamera, snapTo, pan, zoomBy, toWorld } from './src/camera.js';
import { createPrompts, notePromptEvents, duePrompt, advancePrompt, promptSpot } from './src/prompts.js';
import { createBarker, bark } from './src/barks.js';
import { createSound } from './src/sound.js';
import { createSettings } from './src/settings.js';
import { attachInput } from './src/input.js';

const load = f => fetch(`data/${f}`).then(r => { if (!r.ok) throw new Error(`data/${f}: ${r.status}`); return r.json(); });
const [tunables, tools, levels, bob, worlds, barks, sounds] = await Promise.all(['tunables.json', 'tools.json', 'levels.json', 'bob.json', 'worlds.json', 'barks.json', 'sounds.json'].map(load));
const data = { tunables, tools, levels, bob, worlds };
const dataErrors = validateData(data);
if (dataErrors.length) console.error('KiLLBOB data errors:\n' + dataErrors.join('\n'));

const P = tunables.palette, TOUCH = matchMedia('(pointer: coarse)').matches;
const $ = id => document.getElementById(id);
const canvas = $('game'), ctx = canvas.getContext('2d'), overlay = $('overlay'), toolbar = $('toolbar'), panel = $('panel');

let custom = null; // the level from the editor being played, or null
let game = null, cam = null, selected = null, hover = null, resultTimer = null, last = performance.now();
let prompts = null, prompt = null; // tutorial prompts for this level; the one on screen now
let effects = [], pips = null, phase = 0;
let barker = null, bubble = null; // { text, t } over Bob's head

const settings = createSettings(), sound = createSound(sounds, tunables, () => settings.on('sound'));

// ---------- progress (per browser, optional) ----------
let name = cleanName(store.read('name', '')), world = null; // the world open in stage select
const beaten = () => store.read('beaten', []), played = () => store.read('played', []);

// ---------- screens ----------
function showOverlay(html) { overlay.innerHTML = html; overlay.hidden = false; overlay.scrollTop = 0; (overlay.querySelector('.next:not(:disabled), .primary') ?? overlay.querySelector('button'))?.focus({ preventScroll: true }); }
function hideOverlay() { overlay.hidden = true; overlay.innerHTML = ''; }

// Clears the level away, for a full-screen menu.
function leaveLevel() {
  if (prompt) closePrompt();
  game = null;
  $('prep').hidden = true;
  panel.hidden = true;
  $('lock').hidden = true;
  $('levelName').textContent = '';
  clearTimeout(resultTimer);
}
function showMenu() {
  leaveLevel();
  showOverlay(menuHtml(data, { beaten: beaten(), name, world, settings }));
}
const showBook = () => showOverlay(bookHtml(data, { beaten: beaten(), played: played(), name }));
function showEditor() { leaveLevel(); openEditor(overlay, data, { name, play: lv => startLevel(0, lv), back: showMenu }); }
overlay.addEventListener('input', e => { if (e.target.id === 'bobName') { name = cleanName(e.target.value); store.write('name', name); } });
overlay.addEventListener('keydown', e => { if (e.target.id === 'bobName' && e.key === 'Enter') { e.preventDefault(); e.target.blur(); } }); // or Enter would land on the button that gets focus next
overlay.addEventListener('change', e => { if (e.target.id === 'bobName') showMenu(); });

// Winning the last level of a group: Bob levels up before the result card.
function finish() {
  const gained = game.outcome.result === 'won' && !custom ? unlockedBy(data, game.levelIndex) : [];
  if (!gained.length) return showResult();
  sound.play('level_up');
  showLevelUp(overlay, { abilities: gained, name: esc(name), palette: P, background: tunables.background,
    reduced: !settings.on('motion'), onDone: showResult });
}

function showResult() {
  const o = game.outcome, i = game.levelIndex, lv = game.level;
  let title, line;
  if (o.result === 'won') {
    if (!custom) store.addTo('beaten', lv.id);
    title = `${name} is dead.`;
    line = o.reason === 'fell' ? 'He fell.' : `Killed by ${tools.find(t => t.id === o.reason)?.name.toLowerCase() ?? o.reason}.`;
  } else {
    [title, line] = {
      escaped: [`${name} got out.`, `Watch his stamina. A tired ${name} can't dodge.`],
      out_of_tools: ['Out of tools.', `Every tool spent and ${name} still standing.`],
      stuck: [`${name} gives up waiting.`, 'He was stuck and you let him be. That counts as his win.'],
    }[o.reason];
  }
  if (custom) return showOverlay(`<div class="card"><h2>${esc(title)}</h2><p>${esc(line)}</p><div class="row"><button class="primary" data-again>Retry</button><button data-edit>Back to the editor</button></div></div>`);
  const next = openLevels(data, beaten())[i + 1] ? i + 1 : null;
  world = null;
  showOverlay(`<div class="card"><h2>${esc(title)}</h2><p>${esc(line)}</p>
    <div class="row">
      ${o.result === 'won' && next !== null ? `<button class="primary" data-level="${next}">Next level</button>` : ''}
      <button ${o.result === 'won' && next !== null ? '' : 'class="primary"'} data-level="${i}">Retry</button>
      <button data-menu>Levels</button>
    </div></div>`);
}

overlay.addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) return;
  sound.play('tick');
  if (b.dataset.set) { settings.flip(b.dataset.set); b.textContent = settings.text(b.dataset.set, name); }
  else if (b.dataset.level !== undefined) startLevel(+b.dataset.level);
  else if (b.dataset.world) { world = b.dataset.world; showMenu(); overlay.querySelector(`[data-world="${world}"]`).focus({ preventScroll: true }); }
  else if (b.hasAttribute('data-again')) startLevel(0, custom);
  else if (b.hasAttribute('data-edit')) showEditor();
  else if (b.hasAttribute('data-book')) showBook();
  else if (b.hasAttribute('data-menu')) showMenu();
});

function startLevel(i, made = null) { // `made` = a level from the editor
  clearTimeout(resultTimer);
  resultTimer = null;
  const seed = (Math.random() * 2 ** 32) >>> 0;
  custom = made;
  game = custom ? makeGame(custom, data, seed) : createGame(data, i, seed);
  barker = createBarker(barks, game.tun); bubble = null;
  effects = []; pips = createPips(game.tun); phase = 0;
  selected = Object.keys(game.tools)[0];
  if (!custom) store.addTo('played', game.level.id);
  closePrompt();
  prompts = !custom && beaten().includes(game.level.id) ? null : createPrompts(game.level); // only until you have beaten it
  $('levelName').textContent = custom ? custom.name : `${levelCode(data, i)} · ${game.level.name}`;
  buildToolbar();
  buildPanel();
  hideOverlay();
  $('lock').hidden = false;
  cam = null;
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

function select(id) { if (prompt && !prompt.do) nextPrompt(); if (game?.tools[id]) { if (selected !== id) sound.play('tick'); selected = id; syncToolbar(); } }

function syncToolbar() {
  if (!game) return;
  for (const btn of toolbar.children) {
    const s = game.tools[btn.dataset.tool];
    btn.classList.toggle('sel', btn.dataset.tool === selected);
    btn.classList.toggle('empty', s.uses <= 0);
    btn.querySelector('.u').textContent = s.uses <= 0 ? 'none left' : `${s.uses} left${s.cooldown > 0 ? ` · ${s.cooldown.toFixed(1)}s` : ''}`;
    btn.querySelector('.cd').style.transform = `scaleX(${s.cooldownMax ? s.cooldown / s.cooldownMax : 0})`;
  }
  $('hint').textContent = (game.tools[selected]?.def.hint ?? '').replaceAll('{bob}', name) + (TOUCH && !custom && worldOf(data, game.levelIndex) === worlds[0] ? ' Hold a tool for more.' : '');
}

// Hover, hold or focus a tool for the full story. Holding on touch also stops the clock: your finger is busy.
let reading = false;
attachTips(toolbar, $('tip'), { delay: tunables.tip_delay_ms, hold(on) { reading = on; },
  html: id => `<dl>${toolEntry(game.tools[id].def, esc(name))}</dl>` });

function deny(id) {
  sound.play('deny');
  const btn = toolbar.querySelector(`[data-tool="${id}"]`);
  if (!btn) return;
  btn.classList.remove('denied'); void btn.offsetWidth; btn.classList.add('denied');
}

// ---------- tutorial prompts: the game is frozen while one is up ----------
function openPrompt(pr) {
  prompt = pr;
  if (pr.do) select(pr.do);
  const box = $('prompt');
  box.innerHTML = `<p>${esc(pr.text.replaceAll('{bob}', name))}</p><div class="row">
    ${pr.do ? '' : '<button class="primary" data-next>Next</button>'}<button data-skip>Skip tips</button></div>`;
  box.hidden = false;
  const [kind, id] = (pr.show || '').split(':');
  if (kind === 'tool') toolbar.querySelector(`[data-tool="${id}"]`)?.classList.add('lit');
  const spot = promptSpot(pr, game);
  if (spot) { cam.lock = true; }
}
function closePrompt() {
  prompt = null;
  $('prompt').hidden = true;
  toolbar.querySelector('.lit')?.classList.remove('lit');
}
function nextPrompt() { closePrompt(); advancePrompt(prompts); }
// A tap on the level while a prompt is up: carry on, or do what it asked (taps near the light count as on it).
function answerPrompt(sx, sy) {
  if (!prompt.do) return nextPrompt();
  const spot = promptSpot(prompt, game), p = toWorld(cam, sx, sy);
  if (Math.hypot(p.x - spot.x, p.y - spot.y) > spot.r + tunables.prompt_forgive_px) return deny(prompt.do);
  if (useTool(game, prompt.do, spot.x, spot.y).ok) nextPrompt();
}
$('prompt').addEventListener('click', e => {
  if (e.target.closest('[data-next]')) nextPrompt();
  if (e.target.closest('[data-skip]')) { closePrompt(); prompts = null; }
});

// ---------- Bob's stats panel: reading Bob is the skill ----------
function movesText() { // the newest few: older ones are in the knowledge book
  const n = tunables.panel_moves, all = game.moves.map(m => m.label.toLowerCase());
  return (all.slice(-n).join(' · ') || 'none yet') + (all.length > n ? ` · +${all.length - n} more` : '');
}
function buildPanel() {
  panel.innerHTML = `<div><b class="who">${esc(name)}</b> <span class="state"></span></div>
    <div><span class="lbl">HEALTH</span><span class="hp"></span></div>
    <div class="mv"><span class="lbl">MOVES</span><span class="moves">${movesText()}</span></div>
    <div class="warn">${esc(name).toUpperCase()} IS OVERWHELMED</div>`;
  panel.hidden = false;
}

const STATE_TEXT = { Run: 'running', Think: 'thinking…', Dodge: 'dodging', Dead: 'dead', Exit: 'escaped' };
function syncPanel() {
  const b = game.bob;
  const col = P[STATE_COLOUR[b.state]];
  const st = panel.querySelector('.state');
  st.textContent = game.prep > 0 ? 'on his way' : b.state === 'Panic' ? (b.panicMode === 'flee' ? 'panic: fleeing' : 'panic: blind') : STATE_TEXT[b.state];
  st.style.color = col;
  panel.querySelector('.hp').textContent = '♥'.repeat(Math.max(0, b.health)) + '♡'.repeat(Math.max(0, game.tun.bob_health - b.health));
  panel.classList.toggle('out', b.state !== 'Dead' && b.state !== 'Exit' && overwhelmed(game));
}

// ---------- input ----------
const input = attachInput(canvas, tunables, {
  active: () => !!game && overlay.hidden,
  place(sx, sy, from) {
    if (game.outcome) return;
    if (prompt) return answerPrompt(sx, sy);
    const p = toWorld(cam, sx, sy);
    if (poke(game, p.x, p.y)) return;
    const res = useTool(game, selected, p.x, p.y);
    if (from === 'touch') hover = null;
    if (!res.ok) deny(selected);
  },
  hover(sx, sy) { hover = sx === null ? null : { x: sx, y: sy }; if (hover && game) game.cursor = toWorld(cam, sx, sy); },
  pan(dx, dy) { pan(cam, dx, dy); syncLock(); },
  zoom(f, sx, sy) { zoomBy(cam, f, sx, sy); },
  toggleLock,
  skip(on) { return setSkip(on); },
  tool(n) { const id = Object.keys(game.tools)[n]; if (id) select(id); },
  restart() { startLevel(game.levelIndex, custom); },
});

// ---------- setup clock ----------
function setSkip(on) {
  if (!game || !(game.prep > 0)) return false;
  game.skip = on;
  $('skip').classList.toggle('held', on);
  return true;
}
$('skip').addEventListener('pointerdown', e => { e.preventDefault(); $('skip').setPointerCapture(e.pointerId); setSkip(true); });
for (const ev of ['pointerup', 'pointercancel', 'contextmenu']) $('skip').addEventListener(ev, e => { e.preventDefault(); setSkip(false); });
$('skip').addEventListener('keydown', e => { if (e.code === 'Enter') setSkip(true); });
$('skip').addEventListener('keyup', () => setSkip(false));
function syncPrep() {
  const box = $('prep'), on = game?.prep > 0;
  if (box.hidden === on) { box.hidden = !on; $('skip').classList.remove('held'); }
  if (on) $('prepText').textContent = `${name} clocks in: ${Math.ceil(game.prep)}`;
}

function toggleLock() { cam.lock = !cam.lock; syncLock(); }
function syncLock() {
  const btn = $('lock');
  btn.setAttribute('aria-pressed', cam.lock);
  btn.textContent = cam.lock ? `Following ${name}` : `Follow ${name}`;
}
$('lock').addEventListener('click', () => { toggleLock(); $('lock').blur(); });

// Look a little ahead of him, the way he is heading.
const lookAt = g => (g.prep > 0 ? { x: g.map.w / 2, y: g.bob.y - tunables.camera_lift_px } : { x: g.bob.x + g.bob.w / 2 + g.bob.dir * Math.min(tunables.camera_lead_px, cam.vw / cam.zoom * 0.2), y: g.bob.y - tunables.camera_lift_px });

// ---------- layout ----------
function fit() {
  if (!game) return;
  const cssW = Math.min($('app').clientWidth - 16, tunables.stage_max_w_px);
  const below = toolbar.offsetHeight + $('hint').offsetHeight + $('bar').offsetHeight;
  const cssH = Math.round(Math.max(200, Math.min(innerHeight - below - 52, cssW * tunables.stage_max_aspect)));
  const dpr = devicePixelRatio || 1;
  canvas.style.width = `${cssW}px`;
  canvas.style.height = `${cssH}px`;
  canvas.width = Math.round(cssW * dpr);
  canvas.height = Math.round(cssH * dpr);
  if (!cam) { cam = createCamera(tunables, game.map, cssW, cssH); snapTo(cam, lookAt(game)); syncLock(); }
  else resizeCamera(cam, cssW, cssH);
}
addEventListener('resize', fit);

// ---------- effects ----------
function consumeEvents(dt) {
  const b = game.bob;
  for (const ev of game.events) {
    sound.play(ev.type);
    if (ev.type === 'impact') effects.push({ kind: 'ring', x: ev.x, y: ev.y, color: P.muted, t: 0, life: 0.4 });
    if (ev.type === 'explode') effects.push({ kind: 'ring', x: ev.x, y: ev.y, r: ev.r, color: P.think, t: 0, life: 0.45 });
    if (ev.type === 'dig') for (let i = 0; i < 6; i++) effects.push({ kind: 'bit', x: ev.x, y: ev.y, vx: (Math.random() - 0.5) * 160, vy: -Math.random() * 180, color: P.soft_edge, t: 0, life: 0.6 });
    if (ev.type === 'hit' || ev.type === 'dead') effects.push({ kind: 'ring', x: b.x + b.w / 2, y: b.y + b.h / 2, color: P.panic, t: 0, life: 0.6 });
    if (ev.type === 'dodge') effects.push({ kind: 'text', text: bob.moves.find(m => m.id === ev.move)?.label.toLowerCase() ?? 'dodge', x: b.x + b.w / 2, y: b.y - 32, color: P.dodge, t: 0, life: 0.8 });
    if (ev.type === 'move') effects.push({ kind: 'text', text: bob.moves.find(m => m.id === ev.move)?.label.toLowerCase(), x: b.x + b.w / 2, y: b.y - 32, color: P.dodge, t: 0, life: 0.8 });
    if (ev.type === 'squash') for (let i = 0; i < 8; i++) effects.push({ kind: 'bit', x: ev.x, y: ev.y, vx: (Math.random() - 0.5) * 220, vy: -Math.random() * 200, color: game.toolDefs[ev.tool].color, t: 0, life: 0.6 });
    if (ev.type === 'smash') effects.push({ kind: 'ring', x: ev.x, y: ev.y, r: 34, color: P.text, t: 0, life: 0.25 });
    if (ev.type === 'deflect') effects.push({ kind: 'ring', x: ev.x, y: ev.y, color: P.dodge, t: 0, life: 0.3 });
    if (ev.type === 'hold') effects.push({ kind: 'text', text: ev.why === 'bait' ? 'smells bait' : 'watching you', x: b.x + b.w / 2, y: b.y - 32, color: P.think, t: 0, life: 1.2 });
    if (ev.type === 'clock_in') { cam.lock = true; syncLock(); }
    if (ev.type === 'panic') effects.push({ kind: 'text', text: ev.panicMode === 'flee' ? 'runs away' : 'panics', x: b.x + b.w / 2, y: b.y - 32, color: P.panic, t: 0, life: 0.9 });
  }
  game.events.length = 0;
  for (const f of effects) f.t += dt;
  effects = effects.filter(f => f.t < f.life);
}

// Mouse only: a dim preview of where the selected tool would land.
function ghost() {
  if (!hover || game.outcome || !(game.tools[selected]?.uses > 0)) return null;
  const p = toWorld(cam, hover.x, hover.y);
  return previewPlacement(game, selected, p.x, p.y);
}

// ---------- loop ----------
function frame(now) {
  const dt = Math.min((now - last) / 1000, 0.1);
  last = now;
  if (game) {
    input.update(dt);
    if (!prompt && !reading) step(game, dt);
    if (prompts) notePromptEvents(prompts, game.events);
    const said = !prompt && !reading && bark(barker, game, dt, name);
    if (said && settings.on('barks')) bubble = { text: said.text, t: 0 };
    if (bubble && (bubble.t += dt) > tunables.bark_show_s) bubble = null;
    consumeEvents(dt);
    const due = !prompt && prompts && duePrompt(prompts, game);
    if (due) openPrompt(due);
    updateCamera(cam, lookAt(game), dt);
    phase += Math.abs(game.bob.vx) * dt * tunables.run_cycle_rad_per_px;
    syncToolbar();
    syncPanel();
    syncPrep();
    drawGame(ctx, game, { cam, dpr: canvas.width / cam.vw, ghost: ghost(), bubble: prompt ? null : bubble, noGo: noGoX(game), effects, pips, phase, dt, tunables, spot: prompt && (promptSpot(prompt, game) || { x: 0, y: 0, r: 0 }) });
    if (game.outcome && !resultTimer) resultTimer = setTimeout(finish, tunables.result_delay_ms);
  }
  requestAnimationFrame(frame);
}
showMenu();
requestAnimationFrame(frame);

// Debug/test hook: read-only access to the live game from the console or Playwright.
window.__killbob = () => game;
window.__killbobCam = () => cam;

window.DDGDMenu?.setup({ playing: () => !!game, settings: settings.ids.map(id => ({ label: () => settings.text(id, name), click: () => settings.flip(id) })) });
