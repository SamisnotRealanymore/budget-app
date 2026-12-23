// The "app was updated" note, shown once after each update.
import { LATEST, WHATS_NEW } from '../whatsnew.js';
import { $, esc, sheetHTML } from './dom.js';
import { ui } from './state.js';

/* "The app was updated": shown once per update, on each device */
export function seenVersion(v) {
  try {
    if (v) localStorage.setItem('budget.seenVersion', v);
    return localStorage.getItem('budget.seenVersion') || '';
  } catch {
    return LATEST;
  }
}

function newsHTML(list) {
  return list
    .map(
      (n) =>
        `<section class="newsitem"><h3>${esc(n.title)}</h3><ul>${n.items.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></section>`,
    )
    .join('');
}

export function showWhatsNew(all) {
  const seen = all ? '' : seenVersion();
  if (!all && seen === LATEST) return;
  let list = all ? WHATS_NEW : WHATS_NEW.filter((n) => n.v > seen);
  if (!all && !seen) list = WHATS_NEW.slice(0, 1);
  if (!list.length) return;
  if (!all && $('#layer').innerHTML.trim()) {
    setTimeout(() => showWhatsNew(), 1500);
    return;
  }
  seenVersion(LATEST);
  ui.draft = null;
  $('#layer').innerHTML = sheetHTML(
    all ? "What's new" : 'The app was updated',
    `<div class="news">${newsHTML(list.slice(0, all ? 20 : 4))}</div><div class="btnrow"><button class="btn primary" type="button" data-a="close">Got it</button></div>`,
    'newsform',
  );
}

/** What each data-a button does. */
export const actions = {
  news() {
    showWhatsNew(true);
  },
};
