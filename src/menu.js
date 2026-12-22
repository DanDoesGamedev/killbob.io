// The title screen, stage select and knowledge book, as HTML strings. game.js puts them on screen and handles the taps.
import { levelCode, levelsOf, worldOf } from './level.js';
import { NAME_MAX, esc, known, nextLevel, openLevels } from './progress.js';

export const worldsWithLevels = data => data.worlds.filter(w => levelsOf(data, w).length);

export function menuHtml(data, { beaten, name, world, settings }) {
  const open = openLevels(data, beaten), next = nextLevel(data, beaten), worlds = worldsWithLevels(data);
  const w = worlds.find(x => x.id === world) ?? worldOf(data, next), list = levelsOf(data, w);
  const kills = list.filter(i => beaten.includes(data.levels[i].id)).length;
  return `<div class="card">
    <h1>KiLL<span>BOB</span></h1>
    <p><span data-name>${esc(name)}</span> runs the level. You are the level. Stop him before he reaches the door.</p>
    <label class="name">His name <input id="bobName" maxlength="${NAME_MAX}" value="${esc(name)}" placeholder="Bob" autocomplete="off" spellcheck="false" enterkeyhint="done"></label>
    <div class="worlds" role="tablist" aria-label="Worlds">${worlds.map(x => {
      const ls = levelsOf(data, x), shut = !ls.some(i => open[i]), done = ls.every(i => beaten.includes(data.levels[i].id));
      return `<button role="tab" data-world="${x.id}" aria-selected="${x === w}" class="${shut ? 'shut' : ''}" aria-label="World ${data.worlds.indexOf(x) + 1}: ${x.name}${shut ? ', locked' : ''}">${data.worlds.indexOf(x) + 1}${done ? '<i>✓</i>' : ''}</button>`;
    }).join('')}</div>
    <h3>${w.name} <small>${kills} of ${list.length} killed</small></h3>
    <p>${w.blurb}</p>
    <ol class="levels">${list.map(i => `<li><button data-level="${i}" ${open[i] ? '' : 'disabled'} class="${i === next ? 'next' : ''}"><b>${levelCode(data, i)}</b>${data.levels[i].name}
      ${beaten.includes(data.levels[i].id) ? '<span class="done">✓ killed</span>' : open[i] ? '' : '<span class="shut">locked</span>'}</button></li>`).join('')}</ol>
    <div class="row"><button data-book>Knowledge book</button><button data-edit>Level editor</button><a class="ddgd-quit" href="/">Quit game</a></div>
    ${settings ? `<div class="row small">${settings.ids.map(id => `<button data-set="${id}">${esc(settings.text(id, name))}</button>`).join('')}</div>` : ''}
  </div>`;
}

export function bookHtml(data, { beaten, played, name }) {
  const k = known(data, beaten, played), n = esc(name);
  const more = (all, seen) => (all > seen ? `<p>${all - seen} more to discover.</p>` : '');
  const cost = m => (m.stamina_cost > 0 ? `${m.stamina_cost} stamina` : 'free');
  return `<div class="card book">
    <h2>Knowledge book</h2>
    <div class="row"><button data-menu>Back</button></div>
    <h3>Your tools</h3>
    ${k.tools.length ? `<dl>${k.tools.map(t => toolEntry(t, n)).join('')}</dl>` : '<p>Play a level to meet your first tool.</p>'}
    ${more(data.tools.length, k.tools.length)}
    <h3>What ${n} can do</h3>
    ${k.moves.length ? `<dl>${k.moves.map(m => `<dt>${m.label} <small>${cost(m)}</small></dt><dd>${m.about[0].toUpperCase() + m.about.slice(1)}.</dd>`).join('')}</dl>` : `<p>Nothing yet. ${n} just walks.</p>`}
    ${more(data.bob.moves.length, k.moves.length)}
  </div>`;
}

// One tool explained: how to use it, then how it behaves. Shared by the book and the toolbar tip.
export const toolEntry = (t, name) => `<dt style="--c:${t.color}">${t.name} <small>cools ${t.cooldown} s</small></dt><dd>${t.hint.replaceAll('{bob}', name)}</dd><dd class="does">${t.about.replaceAll('{bob}', name)}</dd>`;
