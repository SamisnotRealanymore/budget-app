// Shared state of the budget screens. `data` is the budget itself; `ui` is what the
// person is looking at. Screens read both and change them, then call refresh().

import { readSetting } from '../../device.js';

/** What the app gave us when it opened: the backend, preferences, alerts (see openApp in main.js). */
export let ctx = null;
export function setContext(value) {
  ctx = value;
}

/**
 * Someone looking around without an account asked for something that needs one: offer to sign up.
 * @param {string} reason a full sentence
 * @returns {boolean} true when it can't go on
 */
export function needsAccount(reason) {
  if (!ctx.trial) return false;
  ctx.trial.signUp(reason);
  return true;
}

/** The person's budget, as last read from the backend. */
export const data = {
  debts: [],
  /** Project budgets, as Projects.all() in ../projects.js gives them. */
  projects: [],
  receiptsWaiting: { ids: [], problem: '' },
  setupDone: true,
  prefs: {},
  budgetStart: '',
  today: '',
  accounts: [],
  months: [],
  groups: [],
  cats: [],
  txns: [],
  budgets: {},
  defaults: {},
  rules: [],
  goals: [],
  trash: [],
  slots: {},
};

/** Transactions shown before "Show more". */
export const PAGE_SIZE = 300;
/** The group for categories that are tracked but not counted as spending. */
export const SIDE = 'On the side';
/** Colours given to spending groups, in order. */
export const GPAL = ['var(--c1)', 'var(--c2)', 'var(--c4)', 'var(--c5)', 'var(--c3)', 'var(--c6)'];

export const ui = {
  month: '',
  tab: 'overview',
  act: { when: 'month', kind: 'all', uncat: false, q: '', cat: '', sort: 'date_desc' },
  selecting: false,
  sel: new Set(),
  ov: null,
  bdraft: {},
  bnote: null,
  bedit: false,
  ovr: 'm',
  ins: 'month',
  /** The category on the phone's chart, the lists opened in full, and the cut being tried out. */
  focusCat: '',
  more: new Set(),
  cutCat: '',
  cutPct: 20,
  bview: 'budget',
  /** @type {number | 'all'} months shown on Insights */
  range: 12,
  cmp: '',
  cmpYear: 0,
  cmpA: '',
  cmpB: '',
  overlay: {},
  hidden: {},
  loaded: false,
  lastSig: '',
  activeChart: null,
  shown: PAGE_SIZE,
  draft: null,
  onPick: null,
  unread: [],
  /** Sidebar kept open on wide screens. */
  pinned: readSetting('budget-side') !== 'hidden',
  sideYears: null,
};

/** Changes that can be undone, newest last. A change that can't be undone clears it. */
export const undoStack = [];
export const clearUndo = () => {
  undoStack.length = 0;
};
export const pushUndo = (u) => {
  undoStack.push(u);
  if (undoStack.length > 20) undoStack.shift();
};

/**
 * A number for each transaction, for data-id attributes and for sorting same-day rows. The same record
 * keeps its number for as long as the app is open, so undo and selections still point at the right
 * transaction after new ones arrive.
 */
const numbers = new Map();
export function numberOf(recordId) {
  if (!numbers.has(recordId)) numbers.set(recordId, numbers.size + 1);
  return numbers.get(recordId);
}
