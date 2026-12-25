// Choosing an icon: a searchable grid of the app's own icons, in a window of its own or inside a form.
import { LIBRARY, iconFor, iconName, iconSVG, searchIcons } from '../iconLibrary.js';
import { $, esc, focusField, sheetHTML, tile } from './dom.js';
import { EDIT } from './icons.js';
import { closeLayer } from './overlays.js';
import { ui } from './state.js';

const SEARCH =
  '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>';

const panelHTML = () =>
  `<div class="icpanel"><label class="search">${SEARCH}<input class="icq" type="search" placeholder="Find an icon, like coffee or car" aria-label="Find an icon" autocomplete="off"></label><div class="icgrid"></div></div>`;

const section = (title, ids, picked) =>
  `<section><h3>${esc(title)}</h3><div class="icons">${ids
    .map(
      (id) =>
        `<button type="button" data-i="${id}" aria-label="${esc(iconName(id))}" title="${esc(iconName(id))}" aria-pressed="${id === picked}">${iconSVG(id)}</button>`,
    )
    .join('')}</div></section>`;

/**
 * Make a drawn panel work.
 * @param {HTMLElement} panel
 * @param {{ picked: string, auto: string, onPick: (id: string) => void }} options `picked` is the icon the
 *   person chose ('' for none), `auto` the one that fits the name. Picking '' goes back to that one.
 */
function startPanel(panel, { picked, auto, onPick }) {
  const search = /** @type {HTMLInputElement} */ (panel.querySelector('.icq'));
  const grid = panel.querySelector('.icgrid');
  const draw = () => {
    const q = search.value.trim();
    if (q) {
      const found = searchIcons(q);
      grid.innerHTML = found.length
        ? section(`${found.length} found`, found, picked)
        : `<div class="empty">No icon for that. Try a simpler word, like “food” or “home”.</div>`;
      return;
    }
    const reset = picked
      ? `<button type="button" class="btn sm icauto" data-i="">${auto ? `<span class="icmini">${iconSVG(auto)}</span>` : ''}Match the name instead</button>`
      : '';
    grid.innerHTML =
      reset +
      LIBRARY.map(([group, icons]) =>
        section(
          group,
          icons.map(([id]) => id),
          picked || auto,
        ),
      ).join('');
  };
  search.addEventListener('input', () => {
    draw();
    grid.scrollTop = 0;
  });
  search.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault(); // Enter takes the first result, and must not send the form around it
    const first = search.value.trim() && searchIcons(search.value)[0];
    if (first) onPick(first);
  });
  grid.addEventListener('click', (e) => {
    const button = /** @type {HTMLElement} */ (e.target).closest('button');
    if (button) onPick(button.dataset.i);
  });
  draw();
}

/** A window to change the icon of something that exists. It saves as soon as one is picked. */
export function openIconSheet({ name, picked, save }) {
  ui.draft = null;
  $('#layer').innerHTML = sheetHTML(`Icon for ${name}`, panelHTML(), 'iconsheet').replace(
    'sheet small',
    'sheet icsheet',
  );
  startPanel($('#layer .icpanel'), {
    picked,
    auto: iconFor(name),
    onPick(id) {
      closeLayer();
      if (id !== picked) save(id);
    },
  });
  if (matchMedia('(pointer: fine)').matches) focusField('#layer .icq'); // on a phone it would open the keyboard
}

const FIELD_COLOR = 'var(--accent)';

/** A name field with its icon in front, for forms that make something new or edit it. */
export function nameWithIcon({ id, label, value = '', placeholder, icon = '' }) {
  return `<div class="field"><label for="${id}">${esc(label)}</label><div class="icname"><button type="button" class="icbtn" data-a="iconopen" data-icon="${esc(icon)}" aria-label="Choose an icon" aria-expanded="false">${tile(value, FIELD_COLOR, icon)}${EDIT}</button><input class="in" id="${id}" value="${esc(value)}" placeholder="${esc(placeholder)}" autocomplete="off" data-a="iconname"></div><div class="icslot"></div></div>`;
}

/** The icon chosen in a nameWithIcon field, or '' when it should follow the name. */
export const chosenIcon = () => $('#layer .icname .icbtn')?.dataset.icon || '';

const nameField = () => $('#layer .icname input');
function redrawButton() {
  $('#layer .icname .icbtn').innerHTML = tile(nameField().value, FIELD_COLOR, chosenIcon()) + EDIT;
}

/** What each data-a button does. */
export const actions = {
  iconopen({ el }) {
    const slot = $('#layer .icslot');
    const open = !slot.firstChild;
    el.setAttribute('aria-expanded', String(open));
    slot.innerHTML = open ? panelHTML() : '';
    if (!open) return;
    startPanel(slot.firstElementChild, {
      picked: el.dataset.icon,
      auto: iconFor(nameField().value),
      onPick(id) {
        el.dataset.icon = id;
        redrawButton();
        slot.innerHTML = '';
        el.setAttribute('aria-expanded', 'false');
        el.focus();
      },
    });
  },
};

/** What each data-a field does while typing. */
export const inputs = {
  iconname() {
    if (!chosenIcon()) redrawButton();
  },
};
