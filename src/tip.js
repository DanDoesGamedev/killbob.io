// Help on a tool button: hover with a mouse, press and hold on touch, or keyboard focus.
export function attachTips(bar, tip, { html, hold, delay }) {
  let timer = null, held = false;
  const button = e => e.target.closest?.('.tool');
  const show = b => { tip.innerHTML = html(b.dataset.tool); tip.hidden = false; };
  const hide = () => { clearTimeout(timer); tip.hidden = true; if (held) hold(false); };

  bar.addEventListener('pointerover', e => { const b = button(e); if (b && e.pointerType === 'mouse') { clearTimeout(timer); timer = setTimeout(show, delay, b); } });
  bar.addEventListener('pointerout', e => { if (e.pointerType === 'mouse' && !button(e)?.contains(e.relatedTarget)) hide(); });
  bar.addEventListener('pointerdown', e => {
    held = false;
    const b = button(e);
    if (!b) return;
    if (e.pointerType === 'mouse') return hide();
    timer = setTimeout(() => { held = true; hold(true); show(b); }, delay);
  });
  for (const ev of ['pointerup', 'pointercancel']) addEventListener(ev, e => { if (e.pointerType !== 'mouse') hide(); });
  bar.addEventListener('contextmenu', e => e.preventDefault());
  // Letting go after reading must not also pick the tool.
  bar.addEventListener('click', e => { if (held) { held = false; e.stopImmediatePropagation(); } }, true);
  bar.addEventListener('focusin', e => { const b = button(e); if (b?.matches(':focus-visible')) show(b); });
  bar.addEventListener('focusout', hide);
}
