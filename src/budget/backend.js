// The budget's "server", running on this device. It does what the Google
// Sheet's Apps Script used to do (Code.gs), but over encrypted records in the
// Store. Every function here takes and returns the same shapes the screens
// were built for, so the screens didn't need to change.
//
// Record kinds (all encrypted; the server only sees random ids):
//   tx       { date, cat, desc, amount, account, notes, source, bank }
//   trash    { tid, at, ...tx fields }
//   cat      { name, type: expense|income|savings, group, def, order, side?, icon? }  (side: tracked, kept out of spending)
//   budget   { month: 'YYYY-MM', values: { [cat]: amount } }   (id derived from the month)
//   rule     { kw, cat, rename, order }
//   goal     { name, target, monthly, due, start }
//   debt     { name, balance, asOf: 'YYYY-MM-DD', rate, min, due: day of month, cat }  (cat: the budget category its payments go to)
//   settings { accounts: [], budgetStart: 'YYYY-MM' }           (id derived)
// Project budgets have their own kinds, in projects.js.
import { isIcon } from './iconLibrary.js';
import { MAX_AMOUNT, roundCents as money } from './money.js';
import { derivedId } from '../crypto.js';
import { mergeRecord } from '../merge.js';
import { newId } from '../store.js';
import { PROJECT_OPS, Projects, isProjectRecord } from './projects.js';
import { clean as cleanPrefs } from '../theme.js';

const TYPES = ['expense', 'income', 'savings'];
import { localDay, localStamp } from './dates.js';
export { localDay, localStamp };
const today = () => localDay();
const ymOf = (d) => String(d).slice(0, 7);
const addMonths = (ym, n) => {
  const [y, m] = ym.split('-').map(Number);
  const i = y * 12 + m - 1 + n;
  return `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`;
};
const clean = (s) => String(s ?? '').trim();
/** Budgets and balances are never below zero. */
const budgetAmount = (n) => Math.max(0, money(n));
// Older accounts (from the Sheet) kept tuition on the side by its name; now it's a setting on each category.
// Fixed bills cost the same every month (rent, insurance, loan payments). Everything else is flexible.
// It's a setting on each category; this guess only fills in categories that never had it set.
const isFixed = (c) =>
  c.fixed == null
    ? /debt|school/i.test(c.group || '') ||
      /housing|rent\b|mortgage|insurance|loan|tuition|utilit|hydro|electric|phone|internet|subscri|bills?\b|car payment|childcare|payment/i.test(
        c.name || '',
      )
    : !!c.fixed;
const isSide = (c) => (c.side == null ? /tuition/i.test(c.name || '') : !!c.side);
const fail = (msg) => {
  throw new Error(msg);
};

// ---- matching helpers (same rules as Code.gs) ----
const norm = (s) => String(s).toUpperCase().replace(/\*/g, ' ').replace(/\s+/g, ' ');
export function matchRule(desc, rules) {
  const d = ' ' + norm(desc).trim() + ' ';
  for (const r of rules) if (r.kw && d.indexOf(norm(r.kw)) !== -1) return r;
  return null;
}
export function cleanName(s) {
  const base = String(s)
    .replace(/\s+/g, ' ')
    .replace(/\s#?\d{3,}.*$/, '')
    .trim();
  const t = base.toLowerCase().replace(/(^|[\s\-/&(])([a-z])/g, (m, p, c) => p + c.toUpperCase());
  return t || String(s).trim();
}
export function signedAmount(absAmt, type, moneyIn) {
  if (type === 'income' || type === 'transfer') return absAmt;
  return moneyIn ? -absAmt : absAmt;
}
const CARD_PAYMENT_RE = new RegExp(
  [
    'credit card\\s*/?\\s*loc pay',
    'mb-?\\s*credit card',
    'payment\\s*-?\\s*thank you',
    'payment from\\s*-?\\s*[*\\d]{4,}',
    '\\b(visa|mastercard|master card|amex|american express|credit card)\\b[^0-9]{0,30}\\b(payment|pmt|pymt)\\b',
    '\\b(payment|pmt|pymt)\\b[^0-9]{0,30}\\b(visa|mastercard|master card|amex|american express|credit card)\\b',
  ].join('|'),
  'i',
);
export const isCardPayment = (text) => CARD_PAYMENT_RE.test(String(text || ''));
const dayNum = (iso) => {
  const [y, m, d] = String(iso).split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 864e5);
};
const amtKey = (n) => Math.abs(Number(n) || 0).toFixed(2);
function sameAccount(a, b, accts) {
  a = clean(a);
  b = clean(b);
  if (!a || !b || a === b) return true;
  return accts.indexOf(a) < 0 || accts.indexOf(b) < 0;
}

// A new account starts with a simple, editable set of categories.
/** Which of the person's accounts an alert belongs to: a credit card or a
 *  bank (debit) account, preferring one named after the bank. Blank if unsure. */
export function alertAccount(kind, bank, accts) {
  if (!kind || !accts?.length) return '';
  const want =
    kind === 'Credit'
      ? /visa|master ?card|amex|american express|credit|card/i
      : /chequing|checking|debit|bank account|savings?/i;
  const avoid = kind === 'Credit' ? /chequing|checking|savings?/i : /visa|master ?card|amex|credit/i;
  const fits = accts.filter((a) => want.test(a) && !avoid.test(a));
  const b = String(bank || '')
    .toLowerCase()
    .replace(/bank$/, '')
    .trim();
  const named = b ? fits.filter((a) => a.toLowerCase().includes(b)) : [];
  if (named.length === 1) return named[0];
  if (fits.length === 1) return fits[0];
  return named[0] || '';
}

const STARTER = {
  accounts: ['Chequing', 'Credit card', 'Savings'],
  expense: [
    ['Rent', 'Housing'],
    ['Utilities', 'Bills'],
    ['Phone & internet', 'Bills'],
    ['Groceries', 'Essentials'],
    ['Transportation', 'Essentials'],
    ['Eating out', 'Non-essentials'],
    ['Shopping', 'Non-essentials'],
    ['Entertainment', 'Non-essentials'],
    ['Subscriptions', 'Non-essentials'],
    ['Health', 'Other'],
    ['Gifts', 'Other'],
    ['Miscellaneous', 'Other'],
  ],
  income: ['Paycheque', 'Other income'],
  savings: ['Emergency fund'],
};

export class Backend {
  constructor(store) {
    this.store = store;
    this.projects = new Projects(store);
  }

  id(label) {
    return derivedId(this.store.dataKey, label);
  }
  settings() {
    return this.store.get(this.id('settings')) || null;
  }
  cats() {
    return this.store.all('cat').sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  }
  rules() {
    return this.store.all('rule').sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  }
  txs() {
    return this.store.all('tx');
  }
  findCat(name) {
    return this.cats().find((c) => c.name === name) || null;
  }
  /** Names are unique ignoring case ("Food" and "food" would be confusing). */
  taken(name, except) {
    const n = clean(name).toLowerCase();
    return n === 'transfer' || this.cats().some((c) => c.name.toLowerCase() === n && c.name !== except);
  }
  typeOf(name) {
    if (name === 'Transfer') return 'transfer';
    return this.findCat(name)?.type || '';
  }
  nextOrder(list) {
    return list.reduce((m, x) => Math.max(m, x.order ?? 0), 0) + 1;
  }

  /** First open on a brand-new account: create settings and starter categories. */
  async ensureSetup() {
    if (this.settings()) return false;
    // accounts from before the screens existed may hold test transactions but no categories yet
    if (this.store.all('cat').length) {
      await this.store.batch([
        {
          id: this.id('settings'),
          value: { kind: 'settings', accounts: STARTER.accounts, budgetStart: ymOf(today()) },
        },
      ]);
      return false;
    }
    /** @type {{ id: string, value: object }[]} */
    const puts = [
      { id: this.id('settings'), value: { kind: 'settings', accounts: STARTER.accounts, budgetStart: ymOf(today()) } },
    ];
    let order = 1;
    STARTER.expense.forEach(([name, group]) =>
      puts.push({ id: newId(), value: { kind: 'cat', name, type: 'expense', group, def: 0, order: order++ } }),
    );
    STARTER.income.forEach((name) =>
      puts.push({ id: newId(), value: { kind: 'cat', name, type: 'income', group: '', def: 0, order: order++ } }),
    );
    STARTER.savings.forEach((name) =>
      puts.push({ id: newId(), value: { kind: 'cat', name, type: 'savings', group: '', def: 0, order: order++ } }),
    );
    await this.store.batch(puts);
    return true;
  }

  // ------------------------------------------------------------ getAll
  getAll() {
    const st = this.settings() || { accounts: [], budgetStart: ymOf(today()) };
    const t = today();
    const cats = [],
      defaults = {};
    const all = this.cats();
    all
      .filter((c) => c.type === 'expense')
      .forEach((c) => {
        cats.push({
          name: c.name,
          kind: 'expense',
          icon: c.icon || '',
          group: c.group || 'Other',
          side: isSide(c),
          fixed: isFixed(c),
          archived: c.archived || '',
        });
        defaults[c.name] = Number(c.def) || 0;
      });
    all
      .filter((c) => c.type === 'savings')
      .forEach((c) => cats.push({ name: c.name, kind: 'savings', icon: c.icon || '' }));
    all
      .filter((c) => c.type === 'income')
      .forEach((c) => cats.push({ name: c.name, kind: 'income', icon: c.icon || '' }));
    cats.push({ name: 'Transfer', kind: 'transfer' });

    const budgets = {};
    this.store.all('budget').forEach((b) => {
      budgets[b.month] = { ...(budgets[b.month] || {}), ...(b.values || {}) };
    });
    // months you can plan: from the budget start to a year past this month
    const window = [];
    const end = addMonths(ymOf(t), 12);
    for (let m = st.budgetStart || ymOf(t); m <= end && window.length < 600; m = addMonths(m, 1)) window.push(m);

    const tx = this.txs()
      .sort((a, b) => a.date.localeCompare(b.date) || (a.at || 0) - (b.at || 0))
      .map((r) => [
        r.id,
        r.date,
        clean(r.cat),
        String(r.desc || ''),
        Number(r.amount) || 0,
        clean(r.account),
        String(r.notes || ''),
        String(r.source || ''),
        String(r.bank || ''),
      ]);
    const rules = this.rules().map((r) => ({ row: r.id, kw: r.kw, cat: r.cat, rename: r.rename || '' }));
    const goals = this.store.all('goal').map((g) => ({
      row: g.id,
      name: g.name,
      target: +g.target || 0,
      monthly: +g.monthly || 0,
      due: g.due || '',
      start: +g.start || 0,
    }));
    const trash = this.store
      .all('trash')
      .sort((a, b) => String(b.at).localeCompare(String(a.at)))
      .map((r) => [
        r.tid,
        r.at,
        r.date,
        clean(r.cat),
        String(r.desc || ''),
        Number(r.amount) || 0,
        clean(r.account),
        String(r.notes || ''),
        String(r.source || ''),
        String(r.bank || ''),
      ]);
    const used = (k) => all.filter((c) => c.type === k).length;
    const slots = Object.fromEntries(TYPES.map((k) => [k, { total: 500, used: used(k) }]));
    const debts = this.store
      .all('debt')
      .map((d) => ({
        row: d.id,
        name: d.name,
        balance: +d.balance || 0,
        asOf: d.asOf || '',
        rate: +d.rate || 0,
        min: +d.min || 0,
        due: +d.due || 0,
        cat: d.cat || '',
      }))
      .sort((a, b) => b.balance - a.balance);
    return {
      today: t,
      accounts: st.accounts || [],
      budgetStart: st.budgetStart || '',
      prefs: st.prefs || null,
      cats,
      defaults,
      budgets,
      window,
      rules,
      tx,
      goals,
      trash,
      slots,
      debts,
      projects: this.projects.all(),
      receiptsWaiting: { ids: [...(this.store.files?.waiting.keys() || [])], problem: this.store.files?.problem || '' },
      setupDone: !!st.setupDone || this.txs().length > 0,
    };
  }

  // ------------------------------------------------------------ transactions
  // list: [{ ref: {row,date,amount,account,bank,desc} | null, tx: {row,...} | null, tid }]
  // `row` is the record id. For a new transaction the screen picks it, so it can be undone right away.
  async applyChanges(list, learn) {
    const txs = this.txs();
    const used = new Set();
    const find = (ref) => {
      if (ref.row && typeof ref.row === 'string') {
        const r = txs.find((x) => x.id === ref.row);
        if (r && !used.has(r.id)) {
          used.add(r.id);
          return r;
        }
      }
      const k = [ref.date, Number(ref.amount).toFixed(2), clean(ref.account)].join('|');
      const cands = txs.filter(
        (r) => !used.has(r.id) && [r.date, (Number(r.amount) || 0).toFixed(2), clean(r.account)].join('|') === k,
      );
      if (!cands.length)
        fail('NOT_FOUND: a transaction changed on another device. The app has reloaded, please try again.');
      const pick =
        cands.find(
          (r) => String(r.bank || '') === String(ref.bank || '') && String(r.desc || '') === String(ref.desc || ''),
        ) ||
        cands.find((r) => String(r.bank || '') === String(ref.bank || '')) ||
        cands[0];
      used.add(pick.id);
      return pick;
    };
    const checkTx = (t, before) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(t.date))) fail('A transaction needs a date.');
      const amount = Number(t.amount);
      // zero-dollar rows can come in from the Google Sheet; those can still be edited
      const wasZero = before && Number(before.amount) === 0;
      if (!Number.isFinite(amount) || Math.abs(amount) > MAX_AMOUNT || (money(amount) === 0 && !wasZero))
        fail('A transaction needs an amount, like 12.50.');
    };
    const toTx = (t) => ({
      kind: 'tx',
      date: String(t.date),
      cat: clean(t.cat),
      desc: String(t.desc || ''),
      amount: money(t.amount),
      account: clean(t.account),
      notes: String(t.notes || ''),
      source: String(t.source || 'Manual'),
      bank: String(t.bank || ''),
      at: Date.now(),
    });
    // The edit may have started before another device's change arrived, so only what this edit
    // changed is taken from it; the rest of the record stays as it is now.
    const applyEdit = ({ id, ...current }, before, after) => {
      const kept = { at: current.at || 0, ...(current.aid ? { aid: current.aid } : {}) };
      const { value, clashes } = mergeRecord(
        { ...toTx({ ...current, ...before }), ...kept },
        { ...toTx(after), ...kept },
        { ...current, ...kept },
      );
      if (clashes.length) this.store.reportClash(value, clashes);
      return value;
    };
    const puts = [],
      removes = [];
    const now = localStamp();
    list.forEach((c) => {
      if (c.tx) checkTx(c.tx, c.ref);
      if (c.ref) {
        const r = find(c.ref);
        if (c.tx) puts.push({ id: r.id, value: applyEdit(r, c.ref, c.tx) });
        else {
          removes.push(r.id);
          const { id, kind, ...fields } = r;
          puts.push({
            id: newId(),
            value: {
              ...fields,
              kind: 'trash',
              tid: c.tid || 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
              at: now,
            },
          });
        }
      } else if (c.tx) puts.push({ id: c.tx.row || newId(), value: toTx(c.tx) });
    });
    if (learn && learn.kw && learn.cat) {
      const r = this.ruleFor(learn.kw, learn.cat, learn.rename);
      if (r) puts.push(r);
    }
    await this.store.batch(puts, removes);
    return true;
  }

  ruleFor(kw, cat, rename) {
    kw = clean(kw).toUpperCase();
    const rules = this.rules();
    if (!kw || rules.some((r) => clean(r.kw).toUpperCase() === kw)) return null;
    return { id: newId(), value: { kind: 'rule', kw, cat, rename: rename || '', order: this.nextOrder(rules) } };
  }

  async restoreFromTrash(ids) {
    const want = new Set(ids || []);
    const back = this.store.all('trash').filter((t) => want.has(t.tid));
    const puts = back.map(({ id, kind, tid, at, ...f }) => ({
      id: newId(),
      value: { ...f, kind: 'tx', at: Date.now() },
    }));
    await this.store.batch(
      puts,
      back.map((t) => t.id),
    );
    return back.length;
  }

  async purgeTrash(ids) {
    const all = this.store.all('trash');
    const gone = ids ? all.filter((t) => ids.includes(t.tid)) : all;
    await this.store.batch(
      [],
      gone.map((t) => t.id),
    );
    return gone.length;
  }

  // ------------------------------------------------------------ rules
  async deleteRule(row) {
    if (!this.store.get(row)) fail('NOT_FOUND: that rule was already removed.');
    await this.store.batch([], [row]);
    return true;
  }

  async reapplyRulesApp() {
    const rules = this.rules();
    const puts = [];
    this.txs().forEach((r) => {
      if (clean(r.cat)) return;
      const rule = matchRule(r.bank || r.desc, rules);
      if (!rule) return;
      const t = this.typeOf(rule.cat) || 'expense';
      const moneyIn = r.notes === 'Money in';
      const { id, ...v } = r;
      v.cat = rule.cat;
      if (rule.rename) v.desc = rule.rename;
      v.amount = signedAmount(Math.abs(Number(r.amount)), t, moneyIn);
      if (moneyIn && t !== 'income' && t !== 'transfer') v.notes = 'Refund';
      puts.push({ id, value: v });
    });
    await this.store.batch(puts);
    return puts.length;
  }

  // ------------------------------------------------------------ budgets
  async saveBudgetApp(month, categories) {
    if (!/^\d{4}-\d{2}$/.test(month)) fail('Pick a month first.');
    const id = this.id('budget/' + month);
    const cur = this.store.get(id);
    const values = { ...(cur?.values || {}) };
    Object.entries(categories || {}).forEach(([k, v]) => {
      const n = Number(v);
      if (Number.isFinite(n)) values[k] = budgetAmount(n);
    });
    await this.store.batch([{ id, value: { kind: 'budget', month, values } }]);
    return true;
  }

  async setDefaultBudgets(map) {
    const puts = [];
    this.cats().forEach((c) => {
      if (c.type === 'expense' && Object.prototype.hasOwnProperty.call(map, c.name)) {
        const { id, ...v } = c;
        puts.push({ id, value: { ...v, def: budgetAmount(map[c.name]) } });
      }
    });
    await this.store.batch(puts);
    return true;
  }

  // ------------------------------------------------------------ categories
  /** Changes every place a category name appears (transactions, rules, budgets, goals). */
  renameEverywhere(from, to, { dropRules = false } = {}) {
    const puts = [],
      removes = [];
    this.txs().forEach(({ id, ...v }) => {
      if (clean(v.cat) === from) puts.push({ id, value: { ...v, cat: to } });
    });
    this.rules().forEach(({ id, ...v }) => {
      if (clean(v.cat) !== from) return;
      if (dropRules || !to) removes.push(id);
      else puts.push({ id, value: { ...v, cat: to } });
    });
    this.store.all('budget').forEach(({ id, ...v }) => {
      if (!v.values || !(from in v.values)) return;
      const values = { ...v.values };
      if (to) values[to] = money((values[to] || 0) + values[from]);
      delete values[from];
      puts.push({ id, value: { ...v, values } });
    });
    if (to)
      this.store.all('debt').forEach(({ id, ...v }) => {
        if (v.cat === from) puts.push({ id, value: { ...v, cat: to } });
      });
    return { puts, removes };
  }

  addCat(name, kind, group, icon = '') {
    name = clean(name);
    if (!name) fail('A category needs a name.');
    if (!TYPES.includes(kind)) fail('Unknown kind of category.');
    if (this.taken(name)) fail(name + ' already exists.');
    return {
      id: newId(),
      value: {
        kind: 'cat',
        name,
        type: kind,
        group: kind === 'expense' ? clean(group) || 'Other' : '',
        def: 0,
        ...(isIcon(icon) ? { icon } : {}),
        order: this.nextOrder(this.cats()),
      },
    };
  }

  async addCategory(name, kind, group, icon) {
    await this.store.batch([this.addCat(name, kind, group, icon)]);
    return true;
  }

  async renameCategory(oldName, newName) {
    oldName = clean(oldName);
    newName = clean(newName);
    if (!newName) fail('A category needs a name.');
    if (oldName === 'Transfer') fail("Transfer is built in and can't be renamed.");
    if (newName === oldName) return true;
    if (this.taken(newName, oldName)) fail(newName + ' already exists.');
    const c = this.findCat(oldName) || fail("Couldn't find " + oldName + '.');
    const { puts, removes } = this.renameEverywhere(oldName, newName);
    const { id, ...v } = c;
    puts.push({ id, value: { ...v, name: newName } });
    this.store.all('goal').forEach(({ id: gid, ...g }) => {
      if (g.name === oldName) puts.push({ id: gid, value: { ...g, name: newName } });
    });
    await this.store.batch(puts, removes);
    return true;
  }

  /** The icon someone picked for a category or a savings goal. '' goes back to one that fits its name. */
  async setCategoryIcon(name, icon) {
    const { id, ...v } = this.findCat(name) || fail("Couldn't find " + name + '.');
    if (icon && !isIcon(icon)) fail('Unknown icon.');
    await this.store.batch([{ id, value: { ...v, icon: icon || '' } }]);
    return true;
  }

  async setCategoryGroup(name, group) {
    const c = this.findCat(name);
    if (!c || c.type !== 'expense') fail('Only spending categories have a group.');
    const { id, ...v } = c;
    await this.store.batch([{ id, value: { ...v, group: clean(group) || 'Other' } }]);
    return true;
  }

  /**
   * Stop using a category from this month on, without touching the past: its old
   * transactions, rules and budgets for earlier months stay exactly as they were.
   * on=false brings it back.
   */
  async archiveCategory(name, on = true) {
    const c = this.findCat(name);
    if (!c || c.type !== 'expense') fail('Only spending categories can be archived.');
    const { id, ...v } = c;
    const from = ymOf(today());
    const puts = [{ id, value: on ? { ...v, archived: from } : (({ archived, ...rest }) => rest)(v) }];
    if (on)
      this.store.all('budget').forEach(({ id: bid, ...b }) => {
        if (b.month >= from && b.values && name in b.values) {
          const values = { ...b.values };
          delete values[name];
          puts.push({ id: bid, value: { ...b, values } });
        }
      });
    await this.store.batch(puts);
    return true;
  }

  async deleteCategory(name) {
    if (name === 'Transfer') fail("Transfer is built in and can't be removed.");
    const c = this.findCat(name) || fail("Couldn't find " + name + '.');
    const { puts } = this.renameEverywhere(name, '', { dropRules: true });
    // keep the month budgets as they were (like the Sheet did); only transactions and rules change
    const txPuts = puts.filter((p) => p.value.kind === 'tx');
    const ruleIds = this.rules()
      .filter((r) => clean(r.cat) === name)
      .map((r) => r.id);
    await this.store.batch(txPuts, [c.id, ...ruleIds]);
    return true;
  }

  async mergeCategory(from, to) {
    from = clean(from);
    to = clean(to);
    if (!from || !to || from === to) fail('Pick two different categories.');
    if (from === 'Transfer') fail("Transfer is built in and can't be merged away.");
    const c = this.findCat(from) || fail("Couldn't find " + from + '.');
    if (to !== 'Transfer' && !this.findCat(to)) fail("Couldn't find " + to + '.');
    const { puts, removes } = this.renameEverywhere(from, to);
    const n = puts.filter((p) => p.value.kind === 'tx').length;
    const goal = this.store.all('goal').find((g) => g.name === from);
    await this.store.batch(puts, [...removes, c.id, ...(goal ? [goal.id] : [])]);
    return n;
  }

  /** Keep a category out of spending totals (like tuition), or count it again. */
  async setCategorySide(name, side) {
    const c = this.findCat(name);
    if (!c || c.type !== 'expense') fail('Only spending categories can be kept on the side.');
    const { id, ...v } = c;
    await this.store.batch([{ id, value: { ...v, side: !!side } }]);
    return true;
  }

  /** Mark a category as a fixed bill (same every month) or flexible. */
  async setCategoryFixed(name, fixed) {
    const c = this.findCat(name);
    if (!c || c.type !== 'expense') fail('Only spending categories can be fixed bills.');
    const { id, ...v } = c;
    await this.store.batch([{ id, value: { ...v, fixed: !!fixed } }]);
    return true;
  }

  /**
   * First-time setup: the categories a person picked. Picked ones are added or updated;
   * starter ones they didn't pick are removed unless a transaction already uses them.
   * plan = { cats: [{ name, group, def, side, fixed }], income: [names] } or null to skip.
   */
  async applySetup(plan) {
    const puts = [],
      removes = [];
    if (plan) {
      const used = new Set(this.txs().map((t) => clean(t.cat)));
      const want = new Map(
        (plan.cats || []).map((c) => [clean(c.name).toLowerCase(), c]).filter(([k]) => k && k !== 'transfer'),
      );
      const incWant = new Set((plan.income || []).map((n) => clean(n).toLowerCase()).filter(Boolean));
      let order = this.nextOrder(this.cats());
      const seen = new Set();
      this.cats().forEach(({ id, ...v }) => {
        const k = v.name.toLowerCase();
        if (v.type === 'expense') {
          const w = want.get(k);
          if (w) {
            seen.add(k);
            puts.push({
              id,
              value: {
                ...v,
                group: clean(w.group) || v.group || 'Other',
                def: budgetAmount(w.def),
                side: !!w.side,
                fixed: !!w.fixed,
              },
            });
          } else if (!used.has(v.name) && !this.store.all('debt').some((d) => d.cat === v.name)) removes.push(id);
        } else if (v.type === 'income' && incWant.size) {
          if (incWant.has(k)) seen.add('inc:' + k);
          else if (!used.has(v.name)) removes.push(id);
        }
      });
      want.forEach((w, k) => {
        if (seen.has(k)) return;
        puts.push({
          id: newId(),
          value: {
            kind: 'cat',
            name: clean(w.name),
            type: 'expense',
            group: clean(w.group) || 'Other',
            def: budgetAmount(w.def),
            side: !!w.side,
            fixed: !!w.fixed,
            order: order++,
          },
        });
      });
      (plan.income || []).forEach((n) => {
        n = clean(n);
        if (n && !seen.has('inc:' + n.toLowerCase()) && !this.taken(n))
          puts.push({
            id: newId(),
            value: { kind: 'cat', name: n, type: 'income', group: '', def: 0, order: order++ },
          });
      });
    }
    const cur = this.settings() || { kind: 'settings', accounts: STARTER.accounts, budgetStart: ymOf(today()) };
    const { id: sid, ...sv } = cur;
    puts.push({ id: this.id('settings'), value: { ...sv, kind: 'settings', setupDone: true } });
    await this.store.batch(puts, removes);
    return true;
  }

  // ------------------------------------------------------------ debts
  /** Adds or changes a debt. `cat` is the budget category its payments are filed under; '+' makes one in a Debt group. */
  async saveDebt(row, d) {
    const name = clean(d.name);
    if (!name) fail('A debt needs a name.');
    const puts = [];
    let cat = clean(d.cat);
    if (cat === '+') {
      cat = this.taken(name) ? name + ' payment' : name;
      if (this.taken(cat)) fail(cat + ' already exists. Pick it from the list instead.');
      const add = this.addCat(cat, 'expense', 'Debt');
      add.value.def = money(d.min);
      puts.push(add);
    } else if (cat) {
      const c = this.findCat(cat);
      if (!c || c.type !== 'expense') fail('Pick a spending category for the payments.');
      if (!(Number(c.def) > 0) && money(d.min) > 0) {
        const { id, ...v } = c;
        puts.push({ id, value: { ...v, def: money(d.min) } });
      }
    }
    const day = Math.round(Number(d.due) || 0);
    const value = {
      kind: 'debt',
      name,
      balance: budgetAmount(d.balance),
      asOf: /^\d{4}-\d{2}-\d{2}$/.test(d.asOf || '') ? d.asOf : today(),
      rate: Math.min(100, Math.max(0, Number(d.rate) || 0)),
      min: budgetAmount(d.min),
      due: day >= 1 && day <= 31 ? day : 0,
      cat,
    };
    const existing = row && this.store.get(row)?.kind === 'debt' ? row : null;
    puts.push({ id: existing || newId(), value });
    await this.store.batch(puts);
    return true;
  }

  async deleteDebt(row) {
    if (this.store.get(row)?.kind === 'debt') await this.store.batch([], [row]);
    return true;
  }

  async renameGroup(oldName, newName) {
    newName = clean(newName);
    if (!newName) fail('A group needs a name.');
    const puts = [];
    this.cats().forEach(({ id, ...v }) => {
      if (v.type === 'expense' && clean(v.group) === oldName) puts.push({ id, value: { ...v, group: newName } });
    });
    await this.store.batch(puts);
    return puts.length;
  }

  // ------------------------------------------------------------ goals
  async saveGoal(orig, g) {
    const name = clean(g.name);
    if (!name) fail('A goal needs a name.');
    if (orig && orig !== name) await this.renameCategory(orig, name);
    const puts = [];
    if (!orig) puts.push(this.addCat(name, 'savings', ''));
    const existing = this.store.all('goal').find((x) => x.name === name);
    const value = {
      kind: 'goal',
      name,
      target: budgetAmount(g.target),
      monthly: budgetAmount(g.monthly),
      due: g.due ? String(g.due).slice(0, 7) : '',
      start: money(g.start),
    };
    puts.push({ id: existing ? existing.id : newId(), value });
    await this.store.batch(puts);
    return true;
  }

  async deleteGoal(name) {
    const goal = this.store.all('goal').find((x) => x.name === name);
    if (this.findCat(name)) await this.deleteCategory(name);
    if (goal) await this.store.batch([], [goal.id]);
    return true;
  }

  // ------------------------------------------------------------ accounts and settings
  async saveSettings(patch) {
    const allowed = {};
    if (Array.isArray(patch.accounts)) allowed.accounts = patch.accounts.map(clean).filter(Boolean).slice(0, 100);
    if (/^\d{4}-\d{2}$/.test(patch.budgetStart || '')) allowed.budgetStart = patch.budgetStart;
    if (patch.prefs && typeof patch.prefs === 'object') allowed.prefs = cleanPrefs(patch.prefs);
    patch = allowed;
    const cur = this.settings() || { kind: 'settings', accounts: [], budgetStart: ymOf(today()) };
    const { id, ...v } = cur;
    await this.store.batch([{ id: this.id('settings'), value: { ...v, kind: 'settings', ...patch } }]);
    return true;
  }

  async renameAccount(from, to) {
    from = clean(from);
    to = clean(to);
    if (!to) fail('An account needs a name.');
    const st = this.settings() || { accounts: [] };
    if (to !== from && (st.accounts || []).includes(to)) fail(to + ' is already there.');
    const accounts = (st.accounts || []).map((a) => (a === from ? to : a));
    const puts = [];
    [...this.txs(), ...this.store.all('trash')].forEach(({ id, ...v }) => {
      if (clean(v.account) === from) puts.push({ id, value: { ...v, account: to } });
    });
    const { id, ...sv } = st;
    puts.push({ id: this.id('settings'), value: { ...sv, kind: 'settings', accounts } });
    await this.store.batch(puts);
    return puts.length - 1;
  }

  // ------------------------------------------------------------ bring over the Google Sheet
  /** Replace everything with what was read from the Sheet (see sheetImport.js). Keeps theme settings and projects. */
  async replaceWithSheet(plan) {
    if (!plan || !Array.isArray(plan.tx) || !Array.isArray(plan.cats)) fail('Nothing to import.');
    const keep = this.settings();
    const removes = this.store
      .all()
      .filter((r) => !isProjectRecord(r))
      .map((r) => r.id);
    const puts = [];
    const now = Date.now();
    puts.push({
      id: this.id('settings'),
      value: {
        kind: 'settings',
        accounts: (plan.accounts || []).map(clean).filter(Boolean),
        budgetStart: /^\d{4}-\d{2}$/.test(plan.budgetStart || '') ? plan.budgetStart : ymOf(today()),
        ...(keep?.prefs ? { prefs: keep.prefs } : {}),
      },
    });
    plan.cats.forEach((c, i) =>
      puts.push({
        id: newId(),
        value: {
          kind: 'cat',
          name: clean(c.name),
          type: TYPES.includes(c.type) ? c.type : 'expense',
          group: c.type === 'expense' ? clean(c.group) || 'Other' : '',
          def: money(c.def),
          order: i + 1,
        },
      }),
    );
    Object.entries(plan.budgets || {}).forEach(([month, values]) => {
      if (/^\d{4}-\d{2}$/.test(month))
        puts.push({ id: this.id('budget/' + month), value: { kind: 'budget', month, values } });
    });
    plan.tx.forEach((t, i) =>
      puts.push({
        id: newId(),
        value: {
          kind: 'tx',
          date: t.date,
          cat: clean(t.cat),
          desc: String(t.desc || ''),
          amount: money(t.amount),
          account: clean(t.account),
          notes: String(t.notes || ''),
          source: String(t.source || ''),
          bank: String(t.bank || ''),
          at: now + i,
        },
      }),
    );
    (plan.rules || []).forEach((r, i) =>
      puts.push({
        id: newId(),
        value: {
          kind: 'rule',
          kw: clean(r.kw).toUpperCase(),
          cat: clean(r.cat),
          rename: clean(r.rename),
          order: i + 1,
        },
      }),
    );
    (plan.goals || []).forEach((g) =>
      puts.push({
        id: newId(),
        value: {
          kind: 'goal',
          name: clean(g.name),
          target: money(g.target),
          monthly: money(g.monthly),
          due: g.due || '',
          start: money(g.start),
        },
      }),
    );
    (plan.trash || []).forEach((t) =>
      puts.push({ id: newId(), value: { ...t, kind: 'trash', amount: money(t.amount) } }),
    );
    const newIds = new Set(puts.map((p) => p.id));
    await this.store.batch(
      puts,
      removes.filter((id) => !newIds.has(id)),
    );
    return { tx: plan.tx.length };
  }

  // ------------------------------------------------------------ statement import
  // Statement rows are matched to bank-alert rows (Source "Alert") so a purchase
  // is never counted twice: same amount, same direction, dates within 3 days,
  // and the same account (or one side has no real account).
  async importTransactions(payload) {
    const accts = this.settings()?.accounts || [];
    const rules = this.rules();
    const acct = clean(payload.account);
    const dirOf = (r) => {
      if (r.notes === 'Money in' || r.notes === 'Refund') return 'in';
      if (r.cat && this.typeOf(clean(r.cat)) === 'income') return 'in';
      return Number(r.amount) < 0 ? 'in' : 'out';
    };
    const seen = {},
      alerts = [];
    this.txs().forEach((r) => {
      // bank alerts, and things typed in by hand, can be the same purchase as a statement row
      const handTyped = r.source === 'Manual';
      if (String(r.source).indexOf('Alert') === 0 || handTyped) {
        alerts.push({
          r,
          day: dayNum(r.date),
          amt: amtKey(r.amount),
          dir: dirOf(r),
          acct: clean(r.account),
          used: false,
        });
        return;
      }
      if (!r.bank) return;
      const k = [r.date, clean(r.bank).toUpperCase(), amtKey(r.amount), clean(r.account)].join('|');
      seen[k] = (seen[k] || 0) + 1;
    });
    const puts = [];
    let dupes = 0,
      uncat = 0,
      added = 0;
    (payload.rows || []).forEach((row) => {
      const amt = Number(row.amount);
      if (!amt || !/^\d{4}-\d{2}-\d{2}$/.test(String(row.date))) return;
      const bank = clean(row.desc);
      const key = [row.date, bank.toUpperCase(), amtKey(amt), acct].join('|');
      if (seen[key]) {
        seen[key]--;
        dupes++;
        return;
      }
      const moneyIn = amt < 0;
      const d0 = dayNum(row.date);
      let hit = null,
        best = Infinity;
      alerts.forEach((a) => {
        if (a.used || a.amt !== amtKey(amt) || a.dir !== (moneyIn ? 'in' : 'out')) return;
        const dd = Math.abs(a.day - d0);
        if (dd > 3 || !sameAccount(a.acct, acct, accts)) return;
        const score = dd + (a.acct === acct ? 0 : 0.5);
        if (score < best) {
          best = score;
          hit = a;
        }
      });
      if (hit) {
        hit.used = true;
        dupes++;
        if (hit.r.source === 'Manual') {
          // keep what the person typed; just remember the bank's wording
          const { id, ...v } = hit.r;
          puts.push({ id, value: { ...v, bank } });
          return;
        }
        const rule = matchRule(bank, rules);
        const card = !rule && isCardPayment(bank);
        const { id, ...v } = hit.r;
        v.desc = (rule && rule.rename) || cleanName(bank);
        v.source = 'Alert ✓';
        v.bank = bank;
        if (!clean(v.cat) && (card || rule)) {
          v.cat = rule ? rule.cat : 'Transfer';
          const t = this.typeOf(v.cat) || 'expense';
          v.amount = signedAmount(Number(hit.amt), t, hit.dir === 'in');
          if (card) v.notes = 'Card payment';
          else if (hit.dir === 'in') v.notes = t === 'income' || t === 'transfer' ? 'Money in' : 'Refund';
        }
        puts.push({ id, value: v });
        return;
      }
      const rule = matchRule(bank, rules);
      const card = !rule && isCardPayment(bank);
      let cat = '',
        notes = '',
        value = Math.abs(amt);
      if (rule) {
        cat = rule.cat;
        const t = this.typeOf(cat) || 'expense';
        value = signedAmount(Math.abs(amt), t, moneyIn);
        if (moneyIn && t !== 'income' && t !== 'transfer') notes = 'Refund';
      } else if (card) {
        cat = 'Transfer';
        notes = 'Card payment';
      } else {
        uncat++;
        if (moneyIn) notes = 'Money in';
      }
      puts.push({
        id: newId(),
        value: {
          kind: 'tx',
          date: row.date,
          cat,
          desc: (rule && rule.rename) || cleanName(bank),
          amount: money(value),
          account: acct,
          notes,
          source: 'Import',
          bank,
          at: Date.now(),
        },
      });
      added++;
    });
    await this.store.batch(puts);
    return { added, dupes, uncat };
  }

  // Bank alerts that the person's own Gmail script dropped off, already opened
  // and read on this device. Each email gets an id derived from its Gmail id, so
  // the same alert can never be added twice, even if it's delivered again.
  // A statement row already in the budget for the same purchase wins (no copy).
  async addAlerts(items) {
    const rules = this.rules();
    const accts = this.settings()?.accounts || [];
    const existing = this.txs();
    const trashed = new Set(
      this.store
        .all('trash')
        .map((r) => r.aid)
        .filter(Boolean),
    );
    const puts = [];
    let added = 0,
      known = 0,
      matched = 0;
    for (const a of items || []) {
      const amt = Math.abs(Number(a.amount));
      if (!a.mid || !(amt > 0) || !/^\d{4}-\d{2}-\d{2}$/.test(String(a.date))) continue;
      const id = derivedId(this.store.dataKey, 'alert/' + a.mid);
      if (this.store.get(id) || trashed.has(id)) {
        known++;
        continue;
      }
      const moneyIn = !!a.moneyIn;
      const acct = clean(a.account) || alertAccount(a.kind, a.source, accts);
      const d0 = dayNum(a.date);
      const dup = existing.find(
        (r) =>
          r.source !== 'Manual' &&
          String(r.source).indexOf('Alert') !== 0 &&
          amtKey(r.amount) === amtKey(amt) &&
          Math.abs(dayNum(r.date) - d0) <= 3 &&
          sameAccount(clean(r.account), acct, accts) &&
          (r.notes === 'Money in' ||
            r.notes === 'Refund' ||
            this.typeOf(clean(r.cat)) === 'income' ||
            Number(r.amount) < 0) === moneyIn,
      );
      if (dup) {
        matched++;
        continue;
      }
      const bank = clean(a.bank) || clean(a.desc);
      const rule = matchRule(bank, rules);
      const card = !rule && isCardPayment(bank);
      let cat = '',
        notes = '',
        value = amt;
      if (rule) {
        cat = rule.cat;
        const t = this.typeOf(cat) || 'expense';
        value = signedAmount(amt, t, moneyIn);
        if (moneyIn && t !== 'income' && t !== 'transfer') notes = 'Refund';
      } else if (card) {
        cat = 'Transfer';
        notes = 'Card payment';
      } else if (moneyIn) notes = 'Money in';
      puts.push({
        id,
        value: {
          kind: 'tx',
          date: a.date,
          cat,
          desc: (rule && rule.rename) || clean(a.desc) || cleanName(bank),
          amount: money(value),
          account: acct,
          notes,
          source: 'Alert',
          bank,
          aid: id,
          at: Date.now(),
        },
      });
      added++;
    }
    if (puts.length) await this.store.batch(puts);
    return { added, known, matched };
  }

  // Emails from the person's bank that couldn't be read as a transaction. Kept
  // (encrypted, like everything else) so they can add it by hand or share it
  // to get the reader fixed. Only the newest 50 are kept.
  async keepUnread(list) {
    const puts = [];
    for (const m of list || []) {
      if (!m?.id) continue;
      const id = derivedId(this.store.dataKey, 'alertskip/' + m.id);
      if (this.store.get(id)) continue;
      puts.push({
        id,
        value: {
          kind: 'alertskip',
          mid: String(m.id),
          at: Number(m.at) || Date.now(),
          from: clean(m.from).slice(0, 200),
          subject: clean(m.subject).slice(0, 300),
          body: String(m.body || '').slice(0, 2000),
        },
      });
    }
    const old = this.store
      .all('alertskip')
      .sort((a, b) => b.at - a.at)
      .slice(Math.max(0, 50 - puts.length))
      .map((r) => r.id);
    if (puts.length || old.length) await this.store.batch(puts, old);
    return puts.length;
  }
  unreadAlerts() {
    return this.store.all('alertskip').sort((a, b) => b.at - a.at);
  }
  async dismissUnread(ids) {
    await this.store.batch(
      [],
      (ids || []).filter((id) => this.store.get(id)?.kind === 'alertskip'),
    );
  }

  /** Same calling style the screens used with the Sheet: call(name, args). */
  call(fn, args) {
    const ops = [
      'getAll',
      'applyChanges',
      'restoreFromTrash',
      'purgeTrash',
      'saveBudgetApp',
      'setDefaultBudgets',
      'saveGoal',
      'deleteGoal',
      'addCategory',
      'deleteCategory',
      'renameCategory',
      'setCategoryGroup',
      'setCategoryIcon',
      'mergeCategory',
      'renameGroup',
      'deleteRule',
      'reapplyRulesApp',
      'importTransactions',
      'saveSettings',
      'renameAccount',
      'replaceWithSheet',
      'unreadAlerts',
      'dismissUnread',
      'setCategorySide',
      'archiveCategory',
      'setCategoryFixed',
      'applySetup',
      'saveDebt',
      'deleteDebt',
    ];
    const owner = PROJECT_OPS.includes(fn) ? this.projects : ops.includes(fn) ? this : null;
    if (!owner) return Promise.reject(new Error('Unknown action ' + fn));
    try {
      return Promise.resolve(owner[fn](...(args || [])));
    } catch (e) {
      return Promise.reject(e);
    }
  }
}
