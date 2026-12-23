// Keyboard and screen reader focus for everything drawn on top of the page.
//
// The screens redraw by replacing HTML, so nobody can hold on to an element. Instead this watches the
// containers that windows are drawn into. Only the topmost one that has content can be used: the rest
// is `inert`, which keeps Tab inside it and hides the page behind from screen readers. When a window
// opens, focus moves into it; when it closes, focus goes back to the button that opened it; and when
// the same screen redraws, focus stays on the control the person was using.

/** Bottom to top. The sidebar stays usable next to a full-screen page. */
const LEVELS = [['#shell', '#side'], ['#ov', '#side'], ['#layer'], ['#ask'], ['#acctmodal']];
/** Page parts that are redrawn by themselves. */
const REDRAWN = ['#main', '#nav', '#side', '#ov', '#layer', '#ask', '#acctmodal'];
const FLOATING = '.bulkbar';

/** @returns {any} the first match: only used for page parts and controls, never SVG or other odd elements */
const one = (selector) => document.querySelector(selector);

const topLevel = () => {
  for (let i = LEVELS.length - 1; i > 0; i--) if (one(LEVELS[i][0])?.firstElementChild) return i;
  return 0;
};

/** A selector that finds the same control again after a redraw. */
function describe(el) {
  if (!el || el === document.body) return '';
  if (el.id) return '#' + CSS.escape(el.id);
  if (!el.dataset?.a) return '';
  return Object.entries(el.dataset)
    .map(([key, value]) => `[data-${key.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase())}="${CSS.escape(value)}"]`)
    .join('');
}

const isTextField = (el) => el.matches('input:not([type=checkbox], [type=radio], [type=file]), textarea');
/** Focusing a text field on a phone would pop the keyboard up again. */
const canRefocus = (el) => !isTextField(el) || matchMedia('(pointer: fine)').matches;

export function manageFocus() {
  let level = 0;
  const lastUsed = LEVELS.map(() => '');

  const within = (el, i) => LEVELS[i].some((selector) => el?.closest?.(selector));

  function focusFirst(i) {
    const dialog = one(`${LEVELS[i][0]} [role=dialog], ${LEVELS[i][0]} .drawer`);
    if (!dialog) return;
    dialog.tabIndex = -1;
    dialog.focus({ preventScroll: true });
  }

  function refocus(i) {
    const el = lastUsed[i] && one(lastUsed[i]);
    if (!el || !within(el, i) || !canRefocus(el)) return false;
    el.focus({ preventScroll: true });
    return document.activeElement === el;
  }

  function update() {
    const before = level;
    level = topLevel();
    const usable = LEVELS[level];
    for (const selector of new Set(LEVELS.flat())) {
      const el = one(selector);
      if (el) el.inert = !usable.includes(selector);
    }
    document.querySelectorAll(FLOATING).forEach((el) => el.toggleAttribute('inert', level > 0));

    if (within(document.activeElement, level)) return; // a screen already placed focus itself
    if (level > before) {
      for (let i = before + 1; i <= level; i++) lastUsed[i] = '';
      focusFirst(level);
    } else if (!refocus(level) && level > 0) focusFirst(level);
  }

  document.addEventListener('focusin', (e) => {
    const selector = describe(e.target);
    if (selector && within(e.target, level)) lastUsed[level] = selector;
  });
  const observer = new MutationObserver(update);
  REDRAWN.map(one)
    .filter(Boolean)
    .forEach((el) => observer.observe(el, { childList: true }));
  update();
}
