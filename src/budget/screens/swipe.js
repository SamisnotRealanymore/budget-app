// Swiping back from the left edge, in the app on the home screen. (In a browser tab the browser has its
// own.) Like on an iPhone, the page follows the finger, the one it came from waits underneath, and letting
// go either finishes the move or puts the page back. The header and the tabs stay where they are.
import { pauseMotion } from '../../motion.js';
import { $ } from './dom.js';

/** How close to the left edge a swipe starts. */
const EDGE = 24;
/** The page underneath starts this far to the left, as a part of the width. */
const PARALLAX = 0.3;
const DIM = 0.14;
const EASE = 'cubic-bezier(0.32, 0.72, 0, 1)';

const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * @typedef {object} Behind what going back would show
 * @property {'page' | 'screen'} moves a full-screen page, or the main screen
 * @property {Element[]} [picture] how the screen or page before it looked, to show underneath
 * @property {number} [y] how far that was scrolled
 */

/** A copy of what was there. It can be seen, not used or found. */
function pictureOf(behind, main) {
  const box = document.createElement('div');
  box.className = 'behind';
  box.inert = true;
  box.setAttribute('aria-hidden', 'true');
  const page = document.createElement('div');
  page.className = 'behindpage';
  if (behind.picture) {
    if (behind.moves === 'screen') {
      const frame = main.getBoundingClientRect();
      const inner = main.cloneNode(false);
      const wrap = main.firstElementChild.cloneNode(false);
      wrap.classList.add('mainpic');
      wrap.append(...behind.picture);
      inner.append(wrap);
      Object.assign(inner.style, {
        position: 'absolute',
        left: `${frame.left}px`,
        width: `${frame.width}px`,
        top: `${frame.top + scrollY - (behind.y || 0)}px`,
      });
      page.append(inner);
    } else page.append(...behind.picture);
    for (const el of page.querySelectorAll('*'))
      for (const name of ['id', 'data-a', 'role', 'name']) el.removeAttribute(name);
  }
  const shade = document.createElement('div');
  shade.className = 'behindshade';
  box.append(page, shade);
  return { box, page, shade };
}

/**
 * @param {object} options
 * @param {() => Behind | null} options.behind null when there's nothing to go back to
 * @param {() => boolean} options.covered a window is open, which closes in its own way
 * @param {() => void} options.back
 */
export function listenForSwipes({ behind, covered, back }) {
  /** @type {any} the swipe that is going on */
  let swipe = null;

  function begin(x) {
    const target = behind();
    if (!target) return false;
    const main = $('#shell main');
    const front = target.moves === 'page' ? $('#ov .ov') : main;
    const under = pictureOf(target, main);
    under.box.dataset.moves = target.moves;
    document.body.append(under.box);
    if (target.moves === 'page' && target.picture) under.page.firstElementChild.scrollTop = target.y || 0;
    // with only the main screen underneath, that screen itself is what moves
    const beneath = target.moves === 'page' && !target.picture ? main : under.page;
    front.classList.add('swiping');
    Object.assign(swipe, { front, under, beneath, width: front.offsetWidth || innerWidth, x });
    return true;
  }

  function place(dx) {
    const part = Math.min(1, Math.max(0, dx / swipe.width));
    swipe.dx = part * swipe.width;
    swipe.front.style.translate = `${swipe.dx}px`;
    swipe.beneath.style.translate = `${(part - 1) * PARALLAX * swipe.width}px`;
    swipe.under.shade.style.opacity = String((1 - part) * DIM);
  }

  /** Move on from where the finger left it, at about the speed the finger had. */
  async function settle(done) {
    const { front, beneath, under, width, dx, speed } = swipe;
    const left = done ? width - dx : dx;
    const duration = still() ? 0 : Math.min(320, Math.max(140, (left / Math.max(Math.abs(speed), 0.9)) * 1.6));
    const options = { duration, easing: EASE, fill: /** @type {const} */ ('forwards') };
    const moves = [
      front.animate({ translate: done ? `${width}px` : '0px' }, options),
      beneath.animate({ translate: done ? '0px' : `${-PARALLAX * width}px` }, options),
      under.shade.animate({ opacity: done ? 0 : DIM }, options),
    ];
    await Promise.allSettled(moves.map((move) => move.finished));
    // all in one go, so the picture is swapped for the real thing without a flicker
    if (done) pauseMotion(back);
    moves.forEach((move) => move.cancel());
    front.classList.remove('swiping');
    front.style.translate = '';
    beneath.style.translate = '';
    under.box.remove();
    swipe = null;
  }

  document.addEventListener(
    'touchstart',
    (e) => {
      if (swipe) {
        // a second finger puts the page back
        if (swipe.front && !swipe.settling) finish(false);
        else if (!swipe.settling) swipe = null;
        return;
      }
      const t = e.touches[0];
      if (e.touches.length > 1 || t.clientX > EDGE) return;
      swipe = { startX: t.clientX, startY: t.clientY, lastX: t.clientX, lastTime: e.timeStamp, speed: 0, dx: 0 };
      swipe.covered = covered();
    },
    { passive: true },
  );

  document.addEventListener(
    'touchmove',
    (e) => {
      if (!swipe || swipe.settling) return;
      const t = e.touches[0];
      const dx = t.clientX - swipe.startX;
      if (!swipe.front && !swipe.ready) {
        const dy = Math.abs(t.clientY - swipe.startY);
        if (Math.max(Math.abs(dx), dy) < 8) return;
        if (dx <= dy) {
          swipe = null; // scrolling
          return;
        }
        if (swipe.covered || still()) swipe.ready = true;
        else if (!begin(t.clientX)) {
          swipe = null;
          return;
        }
      }
      if (e.cancelable) e.preventDefault(); // no scrolling while the page is being dragged
      const time = e.timeStamp - swipe.lastTime;
      if (time > 0) swipe.speed = swipe.speed * 0.4 + ((t.clientX - swipe.lastX) / time) * 0.6;
      swipe.lastX = t.clientX;
      swipe.lastTime = e.timeStamp;
      if (swipe.front) place(t.clientX - swipe.x);
      else swipe.dx = dx;
    },
    { passive: false },
  );

  function finish(may, time = 0) {
    if (time - swipe.lastTime > 80) swipe.speed = 0; // the finger had stopped
    if (!swipe.front) {
      const go = may && swipe.ready && swipe.dx > 70;
      swipe = null;
      if (go) back();
      return;
    }
    swipe.settling = true;
    settle(may && swipe.speed > -0.2 && (swipe.speed > 0.3 || swipe.dx > swipe.width * 0.42));
  }
  document.addEventListener('touchend', (e) => swipe && !swipe.settling && finish(true, e.timeStamp), {
    passive: true,
  });
  document.addEventListener('touchcancel', () => swipe && !swipe.settling && finish(false), { passive: true });
}
