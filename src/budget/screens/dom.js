// Small helpers for drawing: finding elements, escaping text, toasts, sheets, downloads.
import { esc } from '../../html.js';
import { saveFile } from '../../device.js';
import { CLOSE } from './icons.js';
import { undoStack } from './state.js';

export { esc };

let toastTimer = null;

export const isDesk = () =>
  window.matchMedia ? window.matchMedia('(min-width:1000px)').matches : window.innerWidth >= 1000;
/** A phone held upright: charts show their numbers underneath instead of in a floating box. */
export const isPhone = () => window.matchMedia('(max-width: 640px)').matches;
/** @returns {any} the first match; the caller knows which element its selector finds */
export const $ = (s) => document.querySelector(s);
/** The nearest matching element around an event's target, or null. @returns {HTMLElement | null} */
export const closest = (event, selector) => event.target.closest?.(selector) ?? null;
export function bar(spent, budget) {
  if (budget <= 0) return `<div class="meter"><i class="nb" style="width:${spent > 0 ? 100 : 0}%"></i></div>`;
  const p = spent / budget;
  return `<div class="meter"><i class="${p > 1 ? 'red' : p >= 0.9 ? 'amber' : ''}" style="width:${Math.min(100, Math.round(p * 100))}%"></i></div>`;
}

/** A short message at the bottom. Its container is a live region, so screen readers read it out. */
export function toast(msg, canUndo, region = '#toasts') {
  clearTimeout(toastTimer);
  document.querySelectorAll('.toast').forEach((n) => n.remove());
  const el = document.createElement('div');
  el.className = 'toast';
  el.innerHTML = `<span>${esc(msg)}</span>${canUndo && undoStack.length ? '<button data-a="undo">Undo</button>' : ''}`;
  $(region).appendChild(el);
  toastTimer = setTimeout(() => el.remove(), canUndo || region !== '#toasts' ? 6000 : 4000);
}

/** Something went wrong: stays longer, and interrupts a screen reader. */
export const toastError = (msg) => toast(msg, false, '#toasterrors');

/* a soft coloured tile with the category's first letter */
/** @type {[RegExp, string][]} */
const EMOJI = [
  [/grocer|supermarket|food/i, '🛒'],
  [/eat|restaurant|dining|take.?out|coffee|caf/i, '🍜'],
  [/transport|transit|bus|gas|fuel|car|uber|parking/i, '🚌'],
  [/rent|housing|mortgage|home/i, '🏠'],
  [/utilit|hydro|electric|water|heat/i, '💡'],
  [/phone|internet|mobile|wifi/i, '📱'],
  [/shop|cloth|amazon/i, '🛍️'],
  [/entertain|movie|fun|game|concert/i, '🎬'],
  [/subscri|stream|netflix|spotify|apple/i, '🔁'],
  [/health|medic|pharm|dental|gym|fitness/i, '🩺'],
  [/gift|donat|charit/i, '🎁'],
  [/travel|trip|flight|hotel|vacation/i, '✈️'],
  [/tuition|school|book|course|student/i, '🎓'],
  [/amex|visa|credit|debt|loan|payment/i, '💳'],
  [/insur/i, '🛡️'],
  [/pet|vet/i, '🐾'],
  [/beauty|hair|personal|care/i, '💈'],
  [/kid|child|baby/i, '🧸'],
  [/save|saving|fund|emergency/i, '🏦'],
  [/pay|salary|income|wage|bursary/i, '💵'],
  [/misc|other/i, '🧾'],
];
const emojiFor = (n) => {
  for (const [r, e] of EMOJI) if (r.test(n)) return e;
  return '';
};
export const tile = (name, color) => {
  const e = emojiFor(String(name || ''));
  return `<i class="tile${e ? ' emo' : ''}" style="--cc:${color}" aria-hidden="true">${e || esc((String(name || '?').match(/[\p{L}\p{N}]/u) || ['?'])[0].toUpperCase())}</i>`;
};
export function sheetHTML(title, body, label, closeAction = 'close') {
  return `<div class="scrim" data-a="${closeAction}"></div><div class="sheetwrap"><form class="sheet small" data-a="${label}" role="dialog" aria-modal="true" aria-label="${esc(title)}"><div class="sheethead"><h2>${esc(title)}</h2><button class="x" type="button" data-a="${closeAction}" aria-label="Close">${CLOSE}</button></div>${body}</form></div>`;
}

export async function copyText(text, what) {
  try {
    await navigator.clipboard.writeText(text);
    toast(what + ' copied');
  } catch (e) {
    console.warn('Copying was refused', e);
    saveFile(what.toLowerCase().includes('settings') ? 'appsscript.json' : 'Code.gs', text, 'text/plain');
    toast(what + " downloaded (copying isn't allowed here)");
  }
}

export const KEYMOD = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent) ? '⌘' : 'Ctrl ';

/**
 * Put the cursor in a field of a window that was just drawn. It has to wait until focus.js has made the
 * window usable, but no longer: a timer could pull the cursor back after the person started typing.
 */
export function focusField(selector) {
  queueMicrotask(() => {
    const field = $(selector);
    field?.focus();
    if (field?.value && field.matches('input')) field.select();
  });
}
