// Budget math: totals, budgets, goals and guesses. Reads the shared data and draws nothing,
// so tests/calc.test.js can check it without a browser.
import { localDay } from '../dates.js';
import { roundCents } from '../money.js';
import { dName, dayNum, mName, money, monthDiff, monthsBack, shiftMonth } from './format.js';
import { data, ui } from './state.js';

export const groupOf = (n) => data.groups.find((x) => x.g === n) || { g: n, k: 'expense', color: 'var(--c9)' };
export const catBy = (n) => data.cats.find((c) => c.name === n);
export const isLive = (c) => !c.archived; /* archived: no longer used from that month on, but its history stays */
export const kindOfCat = (n) => {
  const c = catBy(n);
  return c ? groupOf(c.group).k : '';
};
export const kindOfTx = (t) => (t.cat ? kindOfCat(t.cat) : '');
export const curYm = () => data.today.slice(0, 7);
/* the app can stay open past midnight: keep "today" on the device's own clock */
export function freshDay() {
  const t = localDay();
  if (t === data.today) return false;
  data.today = t;
  return true;
}

export const txTitle = (t) => t.desc || t.bank || '(no description)';
export const budgetFor = (ym, c) => {
  const a = catBy(c)?.archived;
  if (a && ym >= a) return 0;
  const b = data.budgets[ym];
  if (b && c in b) return b[c];
  if (data.months.length && ym < data.months[0]) return 0;
  return data.defaults[c] ?? 0;
}; /* past months: only budgets you actually set */
export const expCats = () => data.cats.filter((c) => groupOf(c.group).k === 'expense');
export const expGroups = () => data.groups.filter((g) => g.k === 'expense');
export const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
export const median = (a) => {
  if (!a.length) return 0;
  const s = [...a].sort((x, y) => x - y);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
export const isIn = (t) => {
  const k = kindOfTx(t);
  return k === 'income' || t.amount < 0 || (!t.cat && t.notes === 'Money in');
};
export const isNeedGroup = (g) => /essential|debt|school|need/i.test(g) && !/^non\b|^non-?ess/i.test(g);
export const isFixedCat = (n) =>
  !!catBy(n)?.fixed; /* each category's own "fixed bill" setting (rent, insurance, loan payments) */
export const SMALL = 10;
/* one pass over all transactions, cached until the next change — keeps every screen fast */
export let totals = null;
const STATS = {};
export function agg() {
  if (totals) return totals;
  const m = {};
  for (const t of data.txns) {
    const ym = t.date.slice(0, 7);
    const o = m[ym] || (m[ym] = { n: 0, need: 0, cat: {}, cnt: {} });
    o.n++;
    if (!t.cat) o.need++;
    else {
      o.cat[t.cat] = (o.cat[t.cat] || 0) + t.amount;
      o.cnt[t.cat] = (o.cnt[t.cat] || 0) + 1;
    }
  }
  // cents added up as fractions drift (0.1 + 0.2), so every total is rounded once here
  for (const o of Object.values(m)) for (const name in o.cat) o.cat[name] = roundCents(o.cat[name]);
  return (totals = m);
}

export function invalidate() {
  totals = null;
  for (const k in STATS) delete STATS[k];
}

export function stats(ym) {
  if (STATS[ym]) return STATS[ym];
  const a = agg()[ym] || { need: 0, cat: {}, cnt: {} };
  const st = { spent: 0, income: 0, saved: 0, need: a.need, cats: {} };
  expCats().forEach((c) => {
    const sp = a.cat[c.name] || 0;
    st.cats[c.name] = {
      name: c.name,
      group: c.group,
      color: c.color,
      spent: sp,
      count: a.cnt[c.name] || 0,
      budget: budgetFor(ym, c.name),
    };
    st.spent += sp;
  });
  data.cats.forEach((c) => {
    const k = groupOf(c.group).k;
    const v = a.cat[c.name] || 0;
    if (k === 'income') st.income += v;
    else if (k === 'savings') st.saved += v;
  });
  st.budget = roundCents(Object.values(st.cats).reduce((s, c) => s + c.budget, 0));
  for (const k of ['spent', 'income', 'saved']) st[k] = roundCents(st[k]);
  const [y, m] = ym.split('-').map(Number);
  st.dim = new Date(y, m, 0).getDate();
  st.isCurrent = ym === curYm();
  st.daysLeft = st.isCurrent ? st.dim - Number(data.today.slice(8)) + 1 : 0;
  return (STATS[ym] = st);
}

export const catSpent = (ym, name) => agg()[ym]?.cat[name] || 0;
export const hasData = (ym) => !!agg()[ym];
export const needIn = (ym) => agg()[ym]?.need || 0;
export const firstYm = () => Object.keys(agg()).sort()[0] || ui.month;
export function rangeMonths() {
  if (ui.range === 'all') {
    let n = 1,
      m = ui.month;
    const f = firstYm();
    while (m > f && n < 600) {
      m = shiftMonth(m, -1);
      n++;
    }
    return monthsBack(ui.month, Math.max(2, n));
  }
  const f = firstYm();
  let ms = monthsBack(ui.month, ui.range).filter((x) => x >= f);
  if (ms.length < 2) ms = monthsBack(ui.month, 2);
  return ms;
}

export const fullMonthsBefore = (ym, n) => monthsBack(shiftMonth(ym, -1), n);
export const norm = (s) => String(s).toUpperCase().replace(/\*/g, ' ').replace(/\s+/g, ' ');
export const matchRule = (d) => {
  const x = ' ' + norm(d).trim() + ' ';
  return data.rules.find((r) => x.includes(norm(r.kw)));
};
export const genericBank = (b) =>
  !b || /^(interac debit|e-?transfer|abm|purchase|deposit|bill payment|refund|interac)$/i.test(String(b).trim());
export const storeKey = (b) =>
  String(b)
    .toUpperCase()
    .replace(/[#].*$/, '')
    .replace(/\*/g, ' ')
    .replace(/\d+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .slice(0, 2)
    .join(' ');
export const placeKey = (t) => {
  const s = (t.desc && !genericBank(t.desc) ? t.desc : t.bank || t.desc || '').replace(/\s+#?\d{2,}.*$/, '').trim();
  return s;
};
export const topCats = () => {
  const f = {};
  data.txns.slice(-300).forEach((t) => {
    if (t.cat && kindOfTx(t) === 'expense') f[t.cat] = (f[t.cat] || 0) + 1;
  });
  return Object.keys(f)
    .sort((a, b) => f[b] - f[a])
    .slice(0, 5);
};
export function transferHint(t) {
  const txt = (t.desc + ' ' + t.bank).toLowerCase();
  if (
    /\b(tfr|transfer to|transfer from|from savings|to savings|from chequing|to chequing|mb-?transfer|between accounts)\b/.test(
      txt,
    )
  )
    return 'Looks like money moved between your own accounts';
  const a = Math.abs(t.amount).toFixed(2),
    d = dayNum(t.date),
    inn = isIn(t);
  const m = data.txns.find(
    (u) =>
      u.id !== t.id &&
      Math.abs(u.amount).toFixed(2) === a &&
      u.account !== t.account &&
      Math.abs(dayNum(u.date) - d) <= 2 &&
      isIn(u) !== inn,
  );
  return m
    ? `Same amount ${inn ? 'left' : 'arrived in'} ${m.account || 'another account'} on ${dName(m.date)} — probably a transfer`
    : '';
}

export function quickFor(t) {
  const inc = data.cats.filter((c) => groupOf(c.group).k === 'income').map((c) => c.name);
  let list = isIn(t) ? ['Transfer', ...inc] : topCats();
  if (!isIn(t) && transferHint(t)) list = ['Transfer', ...list.filter((x) => x !== 'Transfer')];
  return list.filter((n) => catBy(n)).slice(0, 6);
}

/* goals */
export const goalBy = (n) => data.goals.find((g) => g.name === n);
export const goalTx = (g) => data.txns.filter((t) => t.cat === g.name);
export const goalBal = (g) => roundCents(goalTx(g).reduce((s, t) => s + t.amount, g.start));
export const goalAdded = (g, ym) => catSpent(ym, g.name);
export function goalPlan(g) {
  const bal = goalBal(g),
    rem = g.target - bal;
  const recent = avg(fullMonthsBefore(curYm(), 3).map((ym) => Math.max(0, goalAdded(g, ym))));
  const rate = g.monthly || recent;
  const o = { bal, rem, rate, fromPlan: !!g.monthly };
  if (g.target > 0 && rem <= 0) o.done = true;
  else if (g.target > 0 && rate > 0) {
    o.months = Math.ceil(rem / rate);
    o.when = shiftMonth(curYm(), o.months);
  }
  if (g.due && g.target > 0 && rem > 0) {
    const ml = Math.max(1, monthDiff(curYm(), g.due) + 1);
    o.need = rem / ml;
    o.dueLeft = ml;
  }
  return o;
}

export const savingsAcct = () => data.accounts.find((a) => /sav/i.test(a)) || data.accounts[0] || '';
export function cumulative(ym, len) {
  const daily = Array(31).fill(0);
  data.txns.forEach((t) => {
    if (t.date.startsWith(ym) && kindOfTx(t) === 'expense') daily[+t.date.slice(8) - 1] += t.amount;
  });
  const out = [];
  let s = 0;
  for (let i = 0; i < len; i++) {
    s += daily[i];
    out.push(s);
  }
  return out;
}

/* Where the month will land. Flexible spending keeps its daily pace; fixed bills (rent, debt, school) count at
   their budget until they're paid — or the real amount if more was paid. No budget set → your usual amount. */
export function projectMonth(ym) {
  const st = stats(ym);
  if (!st.isCurrent) return { proj: st.spent, pending: 0 };
  const day = +data.today.slice(8);
  const past = monthsBack(shiftMonth(ym, -1), 6).filter(hasData);
  let proj = 0,
    pending = 0;
  Object.values(st.cats).forEach((c) => {
    if (isFixedCat(c.name)) {
      const exp = c.budget > 0 ? c.budget : past.length ? median(past.map((m) => catSpent(m, c.name))) : 0;
      const v = Math.max(c.spent, exp);
      pending += v - c.spent;
      proj += v;
    } else proj += (c.spent / Math.max(1, day)) * st.dim;
  });
  return { proj, pending };
}

export function paceText() {
  const st = stats(ui.month);
  if (!st.isCurrent)
    return `${mName(ui.month)} finished at ${money(st.spent, false)}${st.budget ? ` of ${money(st.budget, false)}` : ''}`;
  const proj = projectMonth(ui.month).proj;
  return `On pace for ${money(proj, false)} by the ${st.dim}${st.dim === 31 ? 'st' : 'th'}${st.budget ? ` · budget ${money(st.budget, false)}` : ''}`;
}
