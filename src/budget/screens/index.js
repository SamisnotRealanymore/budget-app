// The budget screens. Everything here runs on the device, on decrypted data.
import * as sync from './sync.js';
import * as charts from './charts.js';
import * as install from './install.js';
import * as events from './events.js';
import * as nav from './nav.js';
import * as find from './find.js';
import { startMotion } from '../../motion.js';
import { alertStatus, loadUnread, pullAlerts } from './alerts.js';
import { freshDay } from './calc.js';
import { showClashes } from './clashes.js';
import { isAsking } from './confirm.js';
import { $, isDesk } from './dom.js';
import { closeSideOverlay, refresh } from './shell.js';
import { ctx, setContext, ui } from './state.js';
import { busy, busyUI, queue, resync, scheduleSync } from './sync.js';

/** Draw the budget into the page and keep it up to date. Called once, after unlocking. */
export function mountBudget(context) {
  setContext(context);
  sync.listen();
  charts.listen();
  install.listen();
  events.listen();
  nav.listen();
  find.listen();
  startMotion();

  let rsz = null;
  let lastW = document.documentElement.clientWidth;
  window.addEventListener('resize', () => {
    clearTimeout(rsz);
    rsz = setTimeout(() => {
      const w = document.documentElement.clientWidth;
      if (!isDesk()) closeSideOverlay();
      if (Math.abs(w - lastW) > 40 && ui.loaded && !busyUI()) {
        lastW = w;
        refresh();
      }
    }, 250);
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && ui.loaded) {
      if (freshDay()) refresh();
      scheduleSync(100);
      pullAlerts();
    }
  });
  setTimeout(() => {
    alertStatus();
    loadUnread();
    pullAlerts();
  }, 1500);
  setInterval(() => {
    if (ui.loaded && !document.hidden) pullAlerts();
  }, 120000);
  setInterval(() => {
    if (ui.loaded && !document.hidden && freshDay()) refresh();
  }, 60000);
  window.addEventListener('beforeunload', (e) => {
    if (queue.length || busy) {
      e.preventDefault();
      e.returnValue = '';
    }
  });
  resync(true);
  ctx.onStoreChange(() => {
    scheduleSync(600);
    showClashes();
  });
  setInterval(showClashes, 5000); // one that arrived while a window was open
  return {
    /** Run something once nothing else is open over the budget, like the first-time tour. */
    whenClear(fn) {
      const timer = setInterval(() => {
        if (!ui.loaded || isAsking() || $('#layer').innerHTML) return;
        clearInterval(timer);
        fn();
      }, 400);
    },
  };
}
