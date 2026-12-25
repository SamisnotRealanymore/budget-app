// The rows the Insights lists are made of: a name with a line under it, and an amount.
import { catBy } from './calc.js';
import { esc, tile } from './dom.js';
import { refresh } from './shell.js';
import { ui } from './state.js';

/**
 * @typedef {object} Row
 * @property {string} name shown as is (it gets escaped here)
 * @property {string} sub HTML
 * @property {string} value HTML
 * @property {string} [attrs] what a tap does; without it the row is only text
 * @property {string} [cat] the category whose tile goes in front
 * @property {string} [valueSub] HTML
 * @property {string} [below] HTML across the full width
 */

/** @param {Row} row */
function rowHTML(row) {
  const tag = row.attrs ? 'button' : 'div';
  return `<${tag} class="irow" ${row.attrs || ''}>${row.cat ? tile(row.cat, catBy(row.cat)?.color || 'var(--c9)') : ''}<span class="irow-n"><b>${esc(row.name)}</b><small>${row.sub}</small></span><span class="irow-v num">${row.value}${row.valueSub ? `<small>${row.valueSub}</small>` : ''}</span>${row.below || ''}</${tag}>`;
}

/**
 * Rows, each its own bubble; long lists start short, with a button for the rest.
 * @param {string} key names the list, to remember that it was opened
 * @param {Row[]} rows
 * @param {string} empty what to say without any
 */
export function listHTML(key, rows, empty, short = 5) {
  if (!rows.length) return `<div class="card empty">${empty}</div>`;
  const all = ui.more.has(key) || rows.length <= short + 1;
  return `<div class="card ilist">${rows
    .slice(0, all ? undefined : short)
    .map(rowHTML)
    .join(
      '',
    )}${rows.length > short + 1 ? `<button class="imore" data-a="insmore" data-k="${key}" aria-expanded="${all}">${all ? 'Show less' : `Show all ${rows.length}`}</button>` : ''}</div>`;
}

/** What each data-a button does. */
export const actions = {
  insmore({ el }) {
    const key = el.dataset.k;
    if (!ui.more.delete(key)) ui.more.add(key);
    refresh();
  },
};
