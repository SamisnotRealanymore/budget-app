// The "are you sure" step before anything is lost.
import { $, esc, sheetHTML } from './dom.js';
import { closeLayer } from './overlays.js';
import { ui } from './state.js';

/* Anything that deletes for good: a clear warning, then an extra step. The big ones also need a tick. */
let pending = null;
export function askGone(o) {
  pending = o;
  ui.draft = null;
  $('#layer').innerHTML = sheetHTML(
    o.title,
    `<div class="gone"><p class="gonewarn">⚠️ <b>This can't be undone.</b></p>${o.lines.map((l) => `<p>${l}</p>`).join('')}
   ${o.sure ? `<label class="gonesure"><input type="checkbox" id="gone-sure"> ${esc(o.sure)}</label>` : ''}</div>
   <div class="btnrow"><button class="btn" type="button" data-a="close">Keep it</button><button class="btn danger" type="button" data-a="gonego" ${o.sure ? 'disabled' : ''}>${esc(o.button)}</button></div>`,
    'goneform',
  );
}

export function reclick(el) {
  el.dataset.ok = '1';
  const away = !el.isConnected;
  if (away) {
    el.hidden = true;
    document.body.appendChild(el);
  }
  el.click();
  if (away) el.remove();
  else delete el.dataset.ok;
}

export function armOnce(el, label) {
  if (el.classList.contains('armed')) return true;
  el.classList.add('armed');
  const old = el.textContent;
  el.textContent = label;
  setTimeout(() => {
    if (el.isConnected) {
      el.classList.remove('armed');
      el.textContent = old;
    }
  }, 4000);
  return false;
}

/** What each data-a button does. */
export const actions = {
  gonego() {
    const o = pending;
    pending = null;
    closeLayer();
    if (o) o.run();
  },
};
