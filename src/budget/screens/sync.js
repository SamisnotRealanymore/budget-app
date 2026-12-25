// Saving and refreshing. Changes show right away, then go one at a time to the backend
// (src/budget/backend.js); undo and trash live here too.
import { newId } from '../../store.js';
import { localStamp } from '../dates.js';
import { LATEST } from '../whatsnew.js';
import { catBy, curYm, invalidate } from './calc.js';
import { isAsking } from './confirm.js';
import { $, toast, toastError } from './dom.js';
import { setFormat } from './format.js';
import { seenVersion, showWhatsNew } from './news.js';
import { openSetup } from './setup.js';
import { refresh, showLoadError } from './shell.js';
import { GPAL, SIDE, clearUndo, ctx, data, numberOf, pushUndo, ui, undoStack } from './state.js';

let NEWS_SHOWN = false;
let SETUP_OFFERED = false;
function ingest(d) {
  data.today = d.today;
  data.accounts = d.accounts || [];
  data.budgetStart = d.budgetStart || '';
  if (d.prefs && d.prefs.theme && JSON.stringify(d.prefs) !== JSON.stringify(data.prefs)) {
    data.prefs = ctx.applyPrefs(d.prefs);
  }
  setFormat(ctx.prefs());
  data.months = d.window || [];
  data.defaults = d.defaults || {};
  data.budgets = d.budgets || {};
  data.rules = d.rules || [];
  const isSide = (c) => c.kind === 'expense' && !!c.side; /* e.g. tuition: recorded, but kept out of spending */
  const eg = [];
  d.cats.forEach((c) => {
    if (c.kind === 'expense' && !isSide(c) && !eg.includes(c.group)) eg.push(c.group);
  });
  data.groups = [
    ...eg.map((g, i) => ({ g, k: 'expense', color: GPAL[i % GPAL.length] })),
    { g: SIDE, k: 'side' },
    { g: 'Savings goals', k: 'savings' },
    { g: 'Income', k: 'income' },
    { g: 'Transfers', k: 'transfer' },
  ];
  data.debts = d.debts || [];
  data.projects = d.projects || [];
  data.receiptsWaiting = d.receiptsWaiting || { ids: [], problem: '' };
  data.setupDone = d.setupDone !== false;
  data.cats = d.cats.map((c, i) => ({
    name: c.name,
    icon: c.icon || '',
    fixed: !!c.fixed,
    archived: c.archived || '',
    realGroup: c.group,
    group: isSide(c)
      ? SIDE
      : c.kind === 'expense'
        ? c.group
        : c.kind === 'income'
          ? 'Income'
          : c.kind === 'savings'
            ? 'Savings goals'
            : 'Transfers',
    color: 'var(--c' + ((i % 10) + 1) + ')',
  }));
  data.goals = [];
  (d.goals || []).forEach((g) => {
    if (data.cats.some((c) => c.name === g.name && c.group === 'Savings goals'))
      data.goals.push({
        name: g.name,
        target: +g.target || 0,
        monthly: +g.monthly || 0,
        due: g.due || '',
        start: +g.start || 0,
      });
  });
  data.cats
    .filter((c) => c.group === 'Savings goals')
    .forEach((c) => {
      if (!data.goals.find((g) => g.name === c.name))
        data.goals.push({ name: c.name, target: 0, monthly: 0, due: '', start: 0 });
    });
  data.txns = d.tx.map((r) => ({
    id: numberOf(r[0]),
    row: r[0],
    date: r[1],
    cat: r[2],
    desc: r[3],
    amount: r[4],
    account: r[5],
    notes: r[6],
    source: r[7],
    bank: r[8],
  }));
  data.trash = (d.trash || []).map((r) => ({
    tid: r[0],
    at: r[1],
    date: r[2],
    cat: r[3],
    desc: r[4],
    amount: r[5],
    account: r[6],
    notes: r[7],
    source: r[8],
    bank: r[9],
  }));
  data.slots = d.slots || {};
  if (!ui.month) ui.month = data.today.slice(0, 7);
  // keep what's ticked, minus anything that's gone
  const present = new Set(data.txns.map((t) => t.id));
  ui.sel.forEach((id) => present.has(id) || ui.sel.delete(id));
}

export const queue = [];
export let busy = false;
let syncing = false;
let syncTimer = null;
let gen = 0;
let pendingData = null;
function callBackend(fn, args) {
  return ctx.backend.call(fn, args);
}

export function enqueue(fn, args, onOk) {
  gen++;
  ui.lastSig = '';
  queue.push({ fn, args, onOk });
  setStatus();
  pump();
}

function pump() {
  if (busy || !queue.length) return;
  busy = true;
  const job = queue[0];
  setStatus();
  callBackend(job.fn, job.args)
    .then((r) => {
      queue.shift();
      busy = false;
      try {
        job.onOk?.(r);
      } catch (e) {
        // the save itself worked, so carry on with the queue
        console.error('A follow-up after saving failed', e);
      }
      setStatus();
      if (queue.length) pump();
      else scheduleSync(1500);
    })
    .catch((e) => {
      console.error('Saving failed', job.fn, e);
      busy = false;
      queue.length = 0;
      const m = String((e && e.message) || e).replace(/^.*?NOT_FOUND:\s*/, '');
      toastError("Couldn't save: " + m);
      clearUndo();
      resync(true);
    });
}

export function scheduleSync(ms) {
  clearTimeout(syncTimer);
  syncTimer = setTimeout(() => resync(false), ms);
}

let lastScroll = 0;
let scrollT = null;
const scrolling = () => Date.now() - lastScroll < 900;
export function busyUI() {
  const a = document.activeElement;
  return (
    isAsking() ||
    !!$('#layer').innerHTML ||
    !!$('.swiping') ||
    (a && /INPUT|SELECT|TEXTAREA/.test(a.tagName)) ||
    scrolling()
  );
}

export function resync(force) {
  if (queue.length || busy) {
    scheduleSync(1500);
    return;
  }
  if (!force && busyUI()) {
    scheduleSync(2500);
    return;
  }
  syncing = true;
  setStatus();
  const g0 = gen;
  callBackend('getAll', [])
    .then((d) => {
      syncing = false;
      if (queue.length || busy || gen !== g0) {
        scheduleSync(1500);
        setStatus();
        return;
      }
      if (ui.loaded && busyUI()) {
        pendingData = { d, g: g0 };
        setStatus();
        return;
      }
      applyData(d);
    })
    .catch((e) => {
      console.error('Reading the budget failed', e);
      syncing = false;
      setStatus();
      if (!ui.loaded) showLoadError(e);
    });
}

function applyData(d) {
  pendingData = null;
  const sig = JSON.stringify(d);
  if (ui.loaded && sig === ui.lastSig) {
    setStatus();
    return;
  } /* nothing changed in the sheet: leave the page alone */
  ui.lastSig = sig;
  ingest(d);
  ui.loaded = true;
  invalidate();
  refresh();
  setStatus();
  if (!data.setupDone && !SETUP_OFFERED) {
    SETUP_OFFERED = true;
    seenVersion(LATEST);
    openSetup();
  } else if (data.setupDone && !NEWS_SHOWN && !ctx.trial) {
    NEWS_SHOWN = true;
    showWhatsNew();
  }
}

export function tryPending() {
  if (pendingData)
    setTimeout(() => {
      const p = pendingData;
      if (!p || busyUI()) return;
      if (queue.length || busy || gen !== p.g) {
        pendingData = null;
        scheduleSync(1500);
        return;
      }
      applyData(p.d);
    }, 0);
}

/** Identity for a transaction made on this device: its record id is chosen here, not by the backend. */
export function newRecord() {
  const row = newId();
  return { id: numberOf(row), row };
}

function payload(t) {
  return {
    row: t.row,
    date: t.date,
    cat: t.cat,
    desc: t.desc,
    amount: t.amount,
    account: t.account,
    notes: t.notes,
    source: t.source,
    bank: t.bank,
  };
}

/* changes: [{before, after}] — before null = new, after null = delete */
export function commit(changes, msg, learn, noUndo) {
  changes.forEach((c) => {
    if (c.before && c.after) {
      const i = data.txns.findIndex((t) => t.id === c.before.id);
      if (i >= 0) data.txns[i] = c.after;
    } else if (!c.before) data.txns.push(c.after);
    else data.txns = data.txns.filter((t) => t.id !== c.before.id);
  });
  const nowIso = localStamp();
  changes.forEach((c) => {
    if (c.before && !c.after) {
      c.tid = c.tid || 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
      data.trash.unshift({ ...payload(c.before), tid: c.tid, at: nowIso });
    }
  });
  const list = changes.map((c) => ({
    ref: c.before ? payload(c.before) : null,
    tx: c.after ? payload(c.after) : null,
    tid: c.tid || null,
  }));
  if (learn) data.rules.push({ row: 0, kw: learn.kw, cat: learn.cat, rename: learn.rename || '' });
  const onlyDel = changes.length && changes.every((c) => c.before && !c.after);
  if (!noUndo)
    pushUndo(
      onlyDel
        ? { restore: changes.map((c) => c.tid), msg }
        : { tx: changes.map((c) => ({ before: c.after, after: c.before })), msg },
    );
  enqueue('applyChanges', [list, learn || null]);
  refresh();
  if (msg) toast(msg, !noUndo);
}

export function restoreTrash(tids, msg) {
  const set = new Set(tids);
  const back = data.trash.filter((t) => set.has(t.tid));
  if (!back.length) return;
  data.trash = data.trash.filter((t) => !set.has(t.tid));
  back.forEach((t) =>
    data.txns.push({
      ...newRecord(),
      date: t.date,
      cat: t.cat,
      desc: t.desc,
      amount: t.amount,
      account: t.account,
      notes: t.notes,
      source: t.source,
      bank: t.bank,
    }),
  );
  clearUndo();
  enqueue('restoreFromTrash', [tids], () => scheduleSync(400));
  refresh();
  toast(msg || `Restored ${back.length} transaction${back.length > 1 ? 's' : ''}`);
}

export function purgeTrashNow(tids) {
  const n = tids ? tids.length : data.trash.length;
  if (!n) return;
  if (tids) {
    const s = new Set(tids);
    data.trash = data.trash.filter((t) => !s.has(t.tid));
  } else data.trash = [];
  clearUndo();
  enqueue('purgeTrash', [tids || null]);
  refresh();
  toast(tids ? `Deleted for good` : `Trash emptied`);
}

function undo() {
  const u = undoStack.pop();
  if (!u) return;
  const rest = undoStack.slice();
  const after = () => {
    undoStack.length = 0;
    undoStack.push(...rest);
    if (undoStack.length)
      toast(`Undone. Tap Undo again for: ${undoStack[undoStack.length - 1].msg || 'the change before'}`, true);
  };
  if (u.tx) {
    commit(u.tx, 'Undone', null, true);
    after();
    return;
  }
  if (u.restore) {
    restoreTrash(u.restore, 'Undone');
    after();
    return;
  }
  if (u.call) {
    enqueue(...u.call, () => resync(true));
    toast('Undone');
    after();
    return;
  }
  if (u.arch) {
    const c = catBy(u.arch);
    if (c) {
      c.archived = '';
      refresh();
      toast(`${c.name} is back`);
      enqueue('archiveCategory', [c.name, false], () => scheduleSync(300));
    }
    after();
    return;
  }
  if (u.readd) {
    const r = u.readd;
    data.cats.push({
      name: r.name,
      icon: r.icon,
      fixed: r.fixed,
      archived: '',
      realGroup: r.group,
      group: r.group,
      color: r.color,
    });
    if (r.def) data.defaults[r.name] = r.def;
    refresh();
    toast(`${r.name} is back`);
    enqueue('addCategory', [r.name, 'expense', r.group, r.icon], () => {
      if (r.def) enqueue('setDefaultBudgets', [{ [r.name]: r.def }]);
      scheduleSync(300);
    });
    after();
    return;
  }
  if (u.budget) {
    data.budgets[u.budget.m] = Object.assign(data.budgets[u.budget.m] || {}, u.budget.prev);
    enqueue('saveBudgetApp', [u.budget.m, u.budget.prev]);
    refresh();
    toast('Undone');
    after();
  }
}

export function setStatus() {
  const el = $('#mlabel small');
  if (!el) return;
  if (queue.length || busy) {
    el.textContent = 'Saving…';
    el.className = 'saving';
    return;
  }
  if (syncing && ui.loaded) {
    el.textContent = 'Updating…';
    el.className = '';
    return;
  }
  {
    const ss = ctx.syncState();
    if (ss === 'offline') {
      el.textContent = 'offline · saved on this device';
      el.className = '';
      return;
    }
    if (ss === 'error') {
      el.textContent = "can't reach the server · retrying";
      el.className = 'saving';
      return;
    }
  }
  el.className = '';
  el.textContent = ui.month === curYm() ? 'current month' : 'tap to change month';
}

export function catOp(fn, args, localApply, msg) {
  localApply();
  clearUndo();
  refresh();
  if (msg) toast(msg);
  enqueue(fn, args, () => scheduleSync(300));
}

/** What each data-a button does. */
export const actions = {
  undo() {
    undo();
  },
};

export function listen() {
  document.addEventListener(
    'scroll',
    () => {
      lastScroll = Date.now();
      clearTimeout(scrollT);
      scrollT = setTimeout(tryPending, 1000);
    },
    { passive: true, capture: true },
  );
  document.addEventListener('focusout', () => setTimeout(tryPending, 50));
}
