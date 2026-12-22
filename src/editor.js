// Level editor screen: paint tiles, set tools, test, copy the JSON out. Rules are in editor-model.js.
import { groupsInOrder } from './level.js';
import { esc, store } from './progress.js';
import { BRUSHES, abilitiesFor, blankLevel, clone, lookAhead, paint, problems, readLevel, resize, setTool, slug, writeLevel } from './editor-model.js';

export function openEditor(root, data, { name, play, back }) {
  const tun = data.tunables, P = tun.palette, CELL = tun.editor_cell_px;
  let lv = readLevel(JSON.stringify(store.read('draft', null)), data).level ?? blankLevel(), brush = '#', undo = [];

  root.innerHTML = `<div class="card editor">
    <div class="row head"><h2>Level editor</h2><button class="primary" data-play>Play this</button><button data-back>Back</button></div>
    <div class="row brushes" role="group" aria-label="Brush"><button data-brush="move">Scroll</button>${BRUSHES.map(([ch, label]) => `<button data-brush="${ch}">${label}</button>`).join('')}<button data-undo>Undo</button></div>
    <div class="grid" tabindex="0" aria-label="Level"><canvas></canvas></div>
    <p class="say" role="status"></p>
    <div class="fields">
      <label>Name <input data-f="name" maxlength="24"></label>
      <label>What ${esc(name)} knows <select data-f="group">${groupsInOrder(data).map(g => {
        const m = abilitiesFor(data, g.id); return `<option value="${g.id}">${m.length ? `${m.length} move${m.length > 1 ? 's' : ''}, newest ${newest(data, g.id)}` : 'nothing'}</option>`; }).join('')}</select></label>
      ${step2('cols', 'Width')}${step2('rows', 'Height')}
    </div>
    <h3>Tools <small>uses of each</small></h3>
    <div class="fields">${data.tools.map(t => step2(t.id, t.name)).join('')}</div>
    <h3>JSON <small>a row for data/levels.json</small></h3>
    <textarea spellcheck="false" rows="8" aria-label="Level JSON"></textarea>
    <div class="row"><button data-copy>Copy</button><button data-save>Download</button><button data-load>Load the text above</button><button data-new>New level</button></div>
  </div>`;
  const $ = q => root.querySelector(q), canvas = $('canvas'), ctx = canvas.getContext('2d'), grid = $('.grid'), text = $('textarea'), say = $('.say');

  const remember = () => { undo.push(clone(lv)); if (undo.length > tun.editor_undo) undo.shift(); };
  function tell(msg, bad) { say.textContent = msg; say.classList.toggle('bad', !!bad); }
  function check() {
    const errors = problems(lv, data);
    if (errors.length) return tell(`Fix first: ${errors.join('; ')}.`, true);
    const { how, time } = lookAhead(lv, data);
    tell({ escaped: `Left alone, ${name} is out in ${Math.round(time)} seconds.`, died: `Left alone, ${name} dies by himself. Too easy?`, stuck: `Left alone, ${name} never finds the door.` }[how], how !== 'escaped');
  }
  function draw() {
    const cols = lv.tiles[0].length, rows = lv.tiles.length, d = devicePixelRatio || 1;
    canvas.width = cols * CELL * d; canvas.height = rows * CELL * d;
    canvas.style.width = `${cols * CELL}px`; canvas.style.height = `${rows * CELL}px`;
    ctx.setTransform(d, 0, 0, d, 0, 0);
    ctx.font = `700 ${CELL * 0.6}px ui-monospace, Menlo, Consolas, monospace`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    lv.tiles.forEach((row, r) => [...row].forEach((ch, c) => {
      const x = c * CELL, y = r * CELL;
      ctx.fillStyle = ch === '#' ? P.tile_edge : ch === '%' ? P.soft_edge : tun.background;
      ctx.fillRect(x, y, CELL, CELL);
      if (ch === '=') { ctx.fillStyle = P.tile_edge; ctx.fillRect(x, y, CELL, CELL / 2); }
      if (ch === 'o') { ctx.strokeStyle = P.think; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x + CELL / 2, y + CELL / 2, 6, 0, 7); ctx.stroke(); }
      if (ch === 'S' || ch === 'E') { ctx.fillStyle = ch === 'S' ? P.bob : P.exit; ctx.fillRect(x + 3, y + 1, CELL - 6, CELL - 1); ctx.fillStyle = tun.background; ctx.fillText(ch, x + CELL / 2, y + CELL / 2 + 1); }
      ctx.strokeStyle = P.tile; ctx.lineWidth = 1; ctx.strokeRect(x + 0.5, y + 0.5, CELL, CELL);
    }));
  }
  function sync() { // everything but the drawing
    for (const b of root.querySelectorAll('[data-brush]')) b.setAttribute('aria-pressed', b.dataset.brush === brush);
    canvas.style.touchAction = brush === 'move' ? 'auto' : 'none';
    canvas.style.cursor = brush === 'move' ? 'default' : 'crosshair';
    $('[data-undo]').disabled = !undo.length;
    if (document.activeElement !== $('[data-f=name]')) $('[data-f=name]').value = lv.name;
    $('[data-f=group]').value = lv.group;
    const n = { cols: lv.tiles[0].length, rows: lv.tiles.length };
    for (const o of root.querySelectorAll('output')) o.textContent = n[o.dataset.n] ?? lv.tools[o.dataset.n] ?? 0;
    text.value = writeLevel(lv);
    store.write('draft', lv);
  }
  const refresh = () => { draw(); sync(); check(); };

  // ---------- painting: press and drag ----------
  let last = null;
  const cell = e => { const r = canvas.getBoundingClientRect(); return { c: Math.floor((e.clientX - r.left) / CELL), r: Math.floor((e.clientY - r.top) / CELL) }; };
  function stroke(to) { // fill in the cells a quick drag skipped
    const n = Math.max(Math.abs(to.c - last.c), Math.abs(to.r - last.r), 1);
    let hit = false;
    for (let i = 0; i <= n; i++) hit = paint(lv, Math.round(last.c + (to.c - last.c) * i / n), Math.round(last.r + (to.r - last.r) * i / n), brush) || hit;
    last = to;
    if (hit) draw();
  }
  canvas.addEventListener('pointerdown', e => {
    if (brush === 'move' || e.button > 0 || last) return;
    e.preventDefault();
    try { canvas.setPointerCapture(e.pointerId); } catch {}
    remember(); last = cell(e); stroke(last);
  });
  canvas.addEventListener('pointermove', e => { if (last) stroke(cell(e)); });
  for (const ev of ['pointerup', 'pointercancel']) canvas.addEventListener(ev, () => {
    if (!last) return;
    last = null;
    if (writeLevel(undo.at(-1)) === writeLevel(lv)) undo.pop();
    sync(); check();
  });

  // ---------- buttons and fields ----------
  const card = root.firstElementChild;
  card.addEventListener('click', async e => {
    const b = e.target.closest('button');
    if (!b) return;
    e.stopPropagation(); // this screen handles its own buttons
    const d = b.dataset;
    if (d.brush) { brush = d.brush; sync(); }
    else if ('undo' in d) { if (undo.length) { lv = undo.pop(); refresh(); } }
    else if (d.step) {
      remember();
      const by = +d.by;
      if (d.step === 'cols' || d.step === 'rows') resize(lv, lv.tiles[0].length + (d.step === 'cols' ? by * 2 : 0), lv.tiles.length + (d.step === 'rows' ? by : 0), tun);
      else setTool(lv, data, d.step, (lv.tools[d.step] ?? 0) + by);
      refresh();
    }
    else if ('new' in d) { remember(); lv = blankLevel(); refresh(); grid.scrollLeft = 0; tell('New level. Undo brings the old one back.'); }
    else if ('load' in d) { const res = readLevel(text.value, data); if (res.errors) tell(res.errors.join(' '), true); else { remember(); lv = res.level; refresh(); } grid.scrollIntoView({ block: 'nearest' }); }
    else if ('copy' in d) { text.select(); try { await navigator.clipboard.writeText(text.value); b.textContent = 'Copied'; } catch { b.textContent = 'Selected: copy it'; } setTimeout(() => { b.textContent = 'Copy'; }, 1500); }
    else if ('save' in d) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([writeLevel(lv)], { type: 'application/json' })); a.download = `${lv.id}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); }
    else if ('play' in d) { if (problems(lv, data).length) { check(); grid.scrollIntoView({ block: 'nearest' }); } else play(clone(lv)); }
    else if ('back' in d) back();
  });
  card.addEventListener('input', e => {
    const f = e.target.dataset.f;
    if (f === 'name') { lv.name = e.target.value.trim() || 'My level'; lv.id = slug(lv.name); }
    else if (f === 'group') lv.group = e.target.value;
    else return;
    sync(); if (f === 'group') check();
  });
  refresh();
  root.hidden = false; root.scrollTop = 0;
  grid.scrollTop = grid.scrollHeight;
}

const newest = (data, group) => { const order = groupsInOrder(data).map(g => g.id), at = m => order.indexOf(m.unlock_group); return abilitiesFor(data, group).reduce((a, m) => (at(m) >= at(a) ? m : a)).label; };
const step2 = (id, label) => `<div class="step"><span>${label}</span><button data-step="${id}" data-by="-1" aria-label="${label}: less">−</button><output data-n="${id}"></output><button data-step="${id}" data-by="1" aria-label="${label}: more">+</button></div>`;
