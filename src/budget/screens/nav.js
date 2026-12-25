// Going back and forward, keyboard shortcuts, and peeking at the sidebar.
import { closeConfirm, isAsking } from './confirm.js';
import { $, closest, isDesk } from './dom.js';
import { openEdit } from './editor.js';
import { drawFind, find, openFind } from './find.js';
import { STANDALONE } from './install.js';
import { backOv, closeLayer, closeOv, pageBehind } from './overlays.js';
import { closeSideOverlay, refresh } from './shell.js';
import { PAGE_SIZE, ui } from './state.js';
import { listenForSwipes } from './swipe.js';
import { pauseMotion } from '../../motion.js';

const navHistory = { back: [], fwd: [] };
let navPre = null;
const describeNav = () =>
  JSON.stringify({
    tab: ui.tab,
    month: ui.month,
    ovr: ui.ovr,
    ins: ui.ins,
    range: ui.range,
    bview: ui.bview,
    act: ui.tab === 'activity' ? ui.act : null,
  });

/** How many screens back a picture is kept, for swiping back to it. */
const PICTURES = 8;
/** Where the person is now, how it looks and how far it is scrolled. Take it before going somewhere else. */
export const snapNav = () => ({ nav: describeNav(), picture: [...$('#main').children], y: window.scrollY });

function setNav({ nav, y }) {
  const o = JSON.parse(nav);
  ui.tab = o.tab;
  ui.month = o.month;
  ui.ovr = o.ovr;
  ui.ins = o.ins;
  ui.range = o.range;
  ui.bview = o.bview || 'budget';
  if (o.act) ui.act = Object.assign({}, ui.act, o.act);
  ui.sel.clear();
  ui.selecting = false;
  ui.shown = PAGE_SIZE;
  closeOv();
  closeLayer();
  refresh();
  window.scrollTo(0, y); // back to where they were on it
}

function goHist(d) {
  const from = d < 0 ? navHistory.back : navHistory.fwd,
    to = d < 0 ? navHistory.fwd : navHistory.back;
  if (!from.length) return;
  to.push(snapNav());
  setNav(from.pop());
  updHist();
}

export function updHist() {
  const b = $('#hback'),
    f = $('#hfwd');
  if (b) b.disabled = !navHistory.back.length;
  if (f) f.disabled = !navHistory.fwd.length;
}

export function noteNav(pre) {
  if (!ui.loaded || pre == null) return;
  if (describeNav() !== pre.nav) {
    navHistory.back.push(pre);
    const old = navHistory.back.at(-1 - PICTURES);
    if (old) old.picture = undefined;
    if (navHistory.back.length > 60) navHistory.back.shift();
    navHistory.fwd.length = 0;
    if (!STANDALONE) {
      try {
        history.pushState({ budget: 1 }, '');
        pushedStates++;
      } catch (e) {
        // some browsers limit how often a page may add history entries
        console.warn('Could not add a history entry', e);
      }
    }
  }
  updHist();
}

let pushedStates = 0;
/** The app's own back button was pressed, not the browser's. */
let ownBack = false;
function doBack() {
  if (isAsking()) {
    closeConfirm();
    return;
  }
  if ($('#layer').innerHTML) {
    closeLayer();
    return;
  }
  if ($('#side') && document.body.classList.contains('sideopen')) {
    closeSideOverlay();
    return;
  }
  if (ui.ov) {
    backOv();
    return;
  }
  goHist(-1);
}

/** What each data-a button does. */
export const actions = {
  back() {
    if (pushedStates > 0) {
      ownBack = true;
      history.back();
    } else goHist(-1);
  },
  fwd() {
    goHist(1);
  },
};

export function listen() {
  addEventListener('popstate', (e) => {
    if (pushedStates > 0) pushedStates--;
    // Safari's own swipe has already moved the page: moving it again would show it twice
    const alreadyMoved = e.hasUAVisualTransition || (!ownBack && matchMedia('(pointer: coarse)').matches);
    ownBack = false;
    if (!ui.loaded) return;
    if (alreadyMoved) pauseMotion(doBack);
    else doBack();
  });
  if (STANDALONE)
    listenForSwipes({
      covered: () => !ui.loaded || isAsking() || !!$('#layer').innerHTML,
      behind() {
        if (ui.ov) return { moves: 'page', ...pageBehind() };
        const before = navHistory.back.at(-1);
        return before ? { moves: 'screen', picture: before.picture, y: before.y } : null;
      },
      back: doBack,
    });
  document.addEventListener(
    'click',
    (e) => {
      const el = closest(e, '[data-a]');
      navPre = el && !['back', 'fwd'].includes(el.dataset.a) && ui.loaded ? snapNav() : null;
    },
    true,
  );
  document.addEventListener('click', () => {
    if (navPre != null) {
      noteNav(navPre);
      navPre = null;
    }
  });
  document.addEventListener('keydown', (e) => {
    const target = /** @type {HTMLElement} */ (e.target);
    const typing = /INPUT|TEXTAREA|SELECT/.test(target.tagName) || target.isContentEditable;
    const mod = e.metaKey || e.ctrlKey;
    if (target.id === 'findq') {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const n = find.res.length;
        if (n) {
          find.i = (find.i + (e.key === 'ArrowDown' ? 1 : -1) + n) % n;
          drawFind();
        }
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        const r = find.res[find.i];
        if (r) {
          closeLayer();
          r.run();
        }
        return;
      }
    }
    if (!ui.loaded || isAsking()) return;
    if (mod && (e.key === 'k' || e.key === 'K')) {
      e.preventDefault();
      if ($('#findq')) closeLayer();
      else {
        closeSideOverlay();
        openFind();
      }
      return;
    }
    if (mod && e.key === '\\') {
      e.preventDefault();
      const b = $('[data-a=pin]');
      if (isDesk() && b) b.click();
      return;
    }
    if ((mod && e.key === '[') || (e.altKey && e.key === 'ArrowLeft')) {
      e.preventDefault();
      goHist(-1);
      return;
    }
    if ((mod && e.key === ']') || (e.altKey && e.key === 'ArrowRight')) {
      e.preventDefault();
      goHist(1);
      return;
    }
    if (typing || mod || e.altKey || $('#layer').innerHTML) return;
    if (e.key === 'n' || e.key === 'N') {
      e.preventDefault();
      openEdit(null);
    } else if (e.key === '/') {
      e.preventDefault();
      openFind();
    }
  });
  /* hover the left edge to peek at the sidebar when it's hidden (like Notion) */
  (function () {
    let t = null;
    const hot = document.querySelector('.sidehot'),
      side = document.querySelector('#side');
    if (!hot || !side) return;
    const open = () => {
      if (ui.pinned || !isDesk()) return;
      clearTimeout(t);
      document.body.classList.add('sideopen', 'peek');
    };
    const close = () => {
      clearTimeout(t);
      t = setTimeout(() => {
        if (document.body.classList.contains('peek')) document.body.classList.remove('sideopen', 'peek');
      }, 260);
    };
    hot.addEventListener('mouseenter', open);
    hot.addEventListener('mouseleave', close);
    side.addEventListener('mouseenter', () => {
      if (document.body.classList.contains('peek')) clearTimeout(t);
    });
    side.addEventListener('mouseleave', close);
  })();
}
