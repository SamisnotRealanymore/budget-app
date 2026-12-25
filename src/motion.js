// Movement: screens, windows and bars glide instead of jumping.
//
// The screens redraw by replacing HTML, so a CSS transition has nothing to start from, and an opening
// animation would play again on every redraw. This compares what is on the page before and after a
// redraw, and only moves what really changed. Everything here is decoration: the page is already in its
// final state when an animation starts, so nothing waits for one and nothing breaks without them.
//
// Only `translate`, `scale` and `opacity` are animated. The browser can do those without laying the page
// out again, which is what keeps them smooth on a phone.

const EASE = 'cubic-bezier(0.32, 0.72, 0, 1)';
const QUICK = 160;
const NORMAL = 240;
const SLOW = 480;

const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const isPhone = () => !matchMedia('(min-width: 640px)').matches;

/** @returns {HTMLElement | null} */
const one = (/** @type {string} */ selector, /** @type {ParentNode} */ root = document) => root.querySelector(selector);
/** @returns {HTMLElement[]} */
const all = (/** @type {string} */ selector, /** @type {ParentNode} */ root = document) =>
  Array.from(/** @type {NodeListOf<HTMLElement>} */ (root.querySelectorAll(selector)));

/**
 * @param {Element | null | undefined} el
 * @param {Keyframe[]} frames
 * @param {KeyframeAnimationOptions} [options]
 */
function move(el, frames, options = {}) {
  if (!el?.animate || reduced.matches || paused) return null;
  return el.animate(frames, { duration: NORMAL, easing: EASE, fill: 'backwards', ...options });
}

let paused = false;
/**
 * Change the page without any movement, for when the person already saw it move under their finger.
 * @param {() => void} change
 */
export function pauseMotion(change) {
  paused = true;
  try {
    change();
  } finally {
    queueMicrotask(() => (paused = false)); // after the watchers below, which run in the same moment
  }
}

// ---------------------------------------------------------------------------
// closing: what was removed stays a moment longer, as a picture that can't be used

/** Scroll positions, because an element forgets its own when it leaves the page. */
const scrolled = new WeakMap();

function ghostBox() {
  let box = one('#ghosts');
  if (!box) {
    box = document.createElement('div');
    box.id = 'ghosts';
    box.inert = true;
    box.setAttribute('aria-hidden', 'true');
    document.body.appendChild(box);
  }
  return box;
}

/**
 * Put removed elements back while they move away.
 * @param {Element[]} gone
 * @param {(el: Element) => Animation | null} leave
 * @param {string} [from] the container they were in, for its styles
 */
function sayGoodbye(gone, leave, from = '') {
  if (reduced.matches || paused || !gone.length) return;
  const wrap = document.createElement('div');
  wrap.dataset.from = from;
  wrap.append(...gone);
  // nothing may find or press these any more
  for (const el of all('*', wrap)) {
    el.removeAttribute('id');
    el.removeAttribute('data-a');
    el.removeAttribute('role');
    if (scrolled.has(el)) el.dataset.scrolled = '';
  }
  ghostBox().appendChild(wrap);
  for (const el of all('[data-scrolled]', wrap)) el.scrollTop = scrolled.get(el);
  const leaving = gone.map(leave).filter(Boolean);
  Promise.allSettled(leaving.map((animation) => animation.finished)).then(() => wrap.remove());
}

const LEAVE = { duration: QUICK + 40, fill: /** @type {const} */ ('forwards') };

/** How a window, page or its dark backdrop goes away. */
function leaveWindow(el) {
  if (el.matches('.scrim')) return move(el, [{ opacity: 1 }, { opacity: 0 }], LEAVE);
  if (el.matches('.drawer')) return move(el, [{ translate: '0' }, { translate: '-105%' }], LEAVE);
  if (el.matches('.ov') && isPhone()) return move(el, [{ translate: '0' }, { translate: '100%' }], LEAVE);
  if (el.matches('.ov')) return move(el, [{ opacity: 1 }, { opacity: 0, translate: '40px' }], LEAVE);
  if (el.matches('.sheetwrap') && isPhone()) return move(el, [{ translate: '0' }, { translate: '0 100%' }], LEAVE);
  if (el.matches('.sheetwrap')) return move(el, [{ opacity: 1 }, { opacity: 0, scale: 0.98 }], LEAVE);
  return move(el, [{ opacity: 1 }, { opacity: 0 }], LEAVE);
}

// ---------------------------------------------------------------------------
// windows

/** Where windows are drawn. The opening animations themselves are in the stylesheet. */
const WINDOWS = ['#ov', '#layer', '#ask', '#acctmodal'];

/** The part of a window that scrolls. */
const scroller = (box) => one('.ov, .sheet, .onb', box);

/** Tells one window from another, and one step of the tour or set-up from the next. */
function describeWindow(box) {
  const dialog = one('[role=dialog], .drawer', box);
  if (!dialog) return '';
  const dots = all('.dots i', dialog).findIndex((dot) => dot.matches('.on'));
  return [
    dialog.getAttribute('aria-label') || one('h3', dialog)?.textContent,
    one('.sustep', dialog)?.textContent,
    dots,
  ]
    .filter((part) => part != null)
    .join('|');
}

function watchWindows(selector) {
  const box = one(selector);
  if (!box) return;
  const look = () => ({
    parts: [...box.children],
    name: describeWindow(box),
    depth: Number(one('.ov', box)?.dataset.depth || 0),
    bars: measureBars(box),
    thumbs: measureThumbs(box),
  });
  let before = look();

  new MutationObserver(() => {
    const now = look();
    const was = before;
    before = now;
    const wasOpen = was.parts.length > 0;
    const isOpen = now.parts.length > 0;
    if (!isOpen) {
      if (wasOpen) sayGoodbye(was.parts, leaveWindow, selector.slice(1));
      return;
    }
    if (paused) {
      now.parts.forEach((el) => el.classList.add('still'));
      return;
    }
    if (!wasOpen) {
      growBars(box, new Map());
      return; // the stylesheet opens it
    }
    if (now.depth > was.depth) {
      // a page on top of a page: the old one stays underneath until the new one has arrived
      sayGoodbye(was.parts, (el) => move(el, [{ opacity: 1 }, { opacity: 1 }], LEAVE), 'under');
      return;
    }
    now.parts.forEach((el) => el.classList.add('still'));
    if (now.depth < was.depth) {
      sayGoodbye(was.parts, leaveWindow, selector.slice(1));
      return;
    }
    if (now.name === was.name) {
      // the same window drew itself again: stay where the person was
      const [old, el] = [was.parts, now.parts].map((parts) => parts.map((part) => findScroller(part)).find(Boolean));
      if (old && el && !el.scrollTop && scrolled.get(old)) el.scrollTop = scrolled.get(old);
      growBars(box, was.bars);
      slideThumbs(box, was.thumbs);
      return;
    }
    growBars(box, was.bars);
    const inside = one('.onbin, .ov .body, .sheet, .panel', box);
    const parts = inside?.matches('.onbin') ? [...inside.children].filter((el) => !el.matches(FIXED_STEPS)) : [inside];
    parts.forEach((el) =>
      move(el, [
        { opacity: 0, translate: '0 6px' },
        { opacity: 1, translate: '0' },
      ]),
    );
  }).observe(box, { childList: true });
}

/** What keeps its place from one step of the tour or set-up to the next. */
const FIXED_STEPS = '.onbtop, .suprog, .onbbtns';
const findScroller = (part) => (part.matches('.ov, .sheet, .onb') ? part : scroller(part));

// ---------------------------------------------------------------------------
// bars that fill up, and the highlight in a row of choices

const BARS = '.meter > i, .pbar > i';

/** Each bar's length, by the category or place it belongs to. */
function measureBars(root) {
  const lengths = new Map();
  const seen = {};
  for (const el of all(BARS, root)) {
    const owner = /** @type {HTMLElement | null} */ (el.closest('[data-c], [data-g], [data-a]'));
    const place = owner?.dataset.c || owner?.dataset.g || owner?.dataset.a || '';
    seen[place] = (seen[place] || 0) + 1;
    lengths.set(`${place}#${seen[place]}`, { el, size: parseFloat(el.style.width) || 0 });
  }
  return lengths;
}

function growBars(root, before) {
  const changed = [...measureBars(root)]
    .map(([place, { el, size }]) => ({ el, size, from: before.get(place)?.size ?? 0 }))
    .filter(
      ({ el, size, from }) => size && Math.abs(from - size) >= 0.5 && el.getBoundingClientRect().top < innerHeight,
    );
  for (const { el, size, from } of changed)
    move(
      el,
      [
        { scale: `${from / size} 1`, transformOrigin: 'left' },
        { scale: '1 1', transformOrigin: 'left' },
      ],
      {
        duration: SLOW,
      },
    );
}

const CHOSEN = '[aria-selected=true], [aria-pressed=true], [aria-checked=true]';

/** Where the highlight is in each row of choices. */
function measureThumbs(root) {
  return all('.seg', root).map((seg) => {
    const el = one(CHOSEN, seg);
    return el && { el, count: seg.children.length, left: el.offsetLeft, width: el.offsetWidth };
  });
}

function slideThumbs(root, before) {
  measureThumbs(root).forEach((now, i) => {
    const was = before[i];
    if (!now || !was || was.count !== now.count || was.left === now.left || !now.width) return;
    move(
      now.el,
      [
        { transformOrigin: 'left', translate: `${was.left - now.left}px`, scale: `${was.width / now.width} 1` },
        { transformOrigin: 'left', translate: '0', scale: '1 1' },
      ],
      { pseudoElement: '::before' },
    );
  });
}

// ---------------------------------------------------------------------------
// the main screen

let drawn = null;
let lastArrival = 0;

/** The blocks a screen is made of. */
function blocks(main) {
  const inner = main.children.length === 1 ? main.firstElementChild : main;
  return /** @type {HTMLElement[]} */ ([...(inner.children.length ? inner : main).children]);
}

/**
 * Call after drawing the main screen. Coming to another tab, month or view moves; the same view with
 * newer numbers only moves its bars.
 * @param {{ tab: string, month: string, view: string }} now what the person is looking at
 */
export function screenDrawn(now) {
  if (reduced.matches) return;
  const main = one('#main');
  const was = drawn;
  drawn = { ...now, bars: measureBars(main), thumbs: measureThumbs(main) };
  const sameTab = was?.tab === now.tab;
  growBars(main, sameTab ? was.bars : new Map());
  if (sameTab) slideThumbs(main, was.thumbs);

  const sameMonth = was?.month === now.month;
  if (sameTab && sameMonth && was.view === now.view) return;
  // tapping through months quickly should show each one at once
  if (paused) return;
  const hurried = performance.now() - lastArrival < NORMAL;
  lastArrival = performance.now();
  if (hurried) return;

  if (was && !sameTab) {
    const icon = one('#nav [aria-current=page] svg');
    move(icon, [{ scale: 0.8 }, { scale: 1.08, offset: 0.6 }, { scale: 1 }], { duration: 300, easing: 'ease-out' });
  }
  const sideways = sameTab && !sameMonth ? (now.month > was.month ? 28 : -28) : 0;
  const start = sideways ? `${sideways}px` : '0 10px';
  if (sideways)
    move(one('#mlabel b'), [
      { opacity: 0, translate: `${sideways / 2}px` },
      { opacity: 1, translate: '0' },
    ]);
  const steady = sameTab ? '.seg' : '';
  blocks(main).forEach((el, i) => {
    // the row of choices that was just pressed stays put, its highlight slides
    if (steady && (el.matches(steady) || one(steady, el))) return;
    move(
      el,
      [
        { opacity: 0, translate: start },
        { opacity: 1, translate: '0' },
      ],
      {
        delay: sideways ? 0 : Math.min(i, 6) * 25,
      },
    );
  });
}

// ---------------------------------------------------------------------------
// messages and bars at the bottom

/** @param {string} parent @param {string} selector */
function watchFloating(parent, selector) {
  const box = one(parent);
  if (!box) return;
  const look = () => /** @type {HTMLElement[]} */ ([...box.children]).filter((el) => el.matches(selector));
  let before = look();
  new MutationObserver(() => {
    const now = look();
    const was = before;
    before = now;
    if (now.length && !was.length)
      now.forEach((el) =>
        move(el, [
          { opacity: 0, translate: '0 16px' },
          { opacity: 1, translate: '0' },
        ]),
      );
    if (was.length && !now.length)
      sayGoodbye(was, (el) => move(el, [{ opacity: 1 }, { opacity: 0, translate: '0 12px' }], LEAVE));
  }).observe(box, { childList: true });
}

/** Start watching. Called once, when the frame of the app is on the page. */
export function startMotion() {
  document.addEventListener(
    'scroll',
    (e) => {
      if (e.target instanceof Element) scrolled.set(e.target, e.target.scrollTop);
    },
    { capture: true, passive: true },
  );
  WINDOWS.forEach(watchWindows);
  watchFloating('#toasts', '.toast');
  watchFloating('#toasterrors', '.toast');
  watchFloating('body', '.bulkbar:not(.savebar)');
  watchFloating('body', '.savebar');
}
