// The "are you sure" step before anything is lost. It opens above whatever is on screen, so choosing
// to keep things goes straight back to where the person was.
import { $, esc, sheetHTML } from './dom.js';

let pending = null;

/**
 * Ask before a change that removes something.
 * @param {object} ask
 * @param {string} ask.title
 * @param {string[]} ask.lines what will happen, as safe HTML
 * @param {string} ask.button the button that goes ahead
 * @param {() => void} ask.run
 * @param {string} [ask.keep] the button that doesn't
 * @param {string} [ask.sure] for the big ones: a sentence to tick first
 * @param {boolean} [ask.canUndo] true when it can be brought back, so the warning isn't overstated
 */
export function askConfirm(ask) {
  pending = ask;
  $('#ask').innerHTML = sheetHTML(
    ask.title,
    `<div class="gone">${ask.canUndo ? '' : `<p class="gonewarn"><span aria-hidden="true">⚠️</span> <b>This can't be undone.</b></p>`}${ask.lines.map((l) => `<p>${l}</p>`).join('')}
   ${ask.sure ? `<label class="gonesure"><input type="checkbox" id="gone-sure"> ${esc(ask.sure)}</label>` : ''}</div>
   <div class="btnrow"><button class="btn" type="button" data-a="keep">${esc(ask.keep || 'Keep it')}</button><button class="btn danger" type="button" data-a="confirm" ${ask.sure ? 'disabled' : ''}>${esc(ask.button)}</button></div>`,
    'confirmform',
    'keep',
  );
}

export const isAsking = () => !!pending;

export function closeConfirm() {
  pending = null;
  $('#ask').innerHTML = '';
}

/** What each data-a button does. */
export const actions = {
  keep() {
    closeConfirm();
  },
  confirm() {
    const ask = pending;
    closeConfirm();
    ask?.run();
  },
};

/** What each data-a field, or #id field, does when changed. */
export const changes = {
  '#gone-sure'({ el }) {
    $('#ask [data-a=confirm]').disabled = !el.checked;
  },
};
