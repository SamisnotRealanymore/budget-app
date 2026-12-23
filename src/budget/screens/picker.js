// Picking a category for several transactions at once.
import { isLive } from './calc.js';
import { $, esc } from './dom.js';
import { CLOSE } from './icons.js';
import { closeLayer } from './overlays.js';
import { data, ui } from './state.js';

export function openPicker(title, cb) {
  ui.onPick = cb;
  ui.draft = null;
  $('#layer').innerHTML =
    `<div class="scrim" data-a="close"></div><div class="sheetwrap"><div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(title)}">
   <div class="sheethead"><h2>${esc(title)}</h2><button class="x" data-a="close" aria-label="Close">${CLOSE}</button></div>
   <label class="search"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><input id="pq" type="search" placeholder="Find a category" aria-label="Find a category"></label>
   <div class="pickerlist" id="plist"></div></div></div>`;
  const draw = (q) => {
    $('#plist').innerHTML =
      data.groups
        .map((g) => {
          const cs = data.cats.filter((c) => c.group === g.g && isLive(c) && c.name.toLowerCase().includes(q));
          return cs.length
            ? `<span class="gname">${esc(g.g)}</span>` +
                cs
                  .map(
                    (c) =>
                      `<button data-a="pickcat" data-c="${esc(c.name)}"><i class="dot" style="background:${c.color}"></i>${esc(c.name)}</button>`,
                  )
                  .join('')
            : '';
        })
        .join('') || `<div class="empty">No category called that.</div>`;
  };
  draw('');
  $('#pq').addEventListener('input', (e) => draw(e.target.value.toLowerCase()));
}

/** What each data-a button does. */
export const actions = {
  pickcat({ el }) {
    const cb = ui.onPick;
    closeLayer();
    cb && cb(el.dataset.c);
  },
};
