// What the Insights screens work out from the transactions. Draws nothing, so tests/insights.test.js can
// check it without a browser.
import {
  avg,
  curYm,
  expCats,
  fullMonthsBefore,
  genericBank,
  goalPlan,
  hasData,
  isFixedCat,
  kindOfTx,
  median,
  placeKey,
  projectMonth,
  stats,
} from './calc.js';
import { dayNum, shiftMonth } from './format.js';
import { data } from './state.js';

const daysIn = (ym) => {
  const [y, m] = ym.split('-').map(Number);
  return new Date(y, m, 0).getDate();
};
const weekday = (date) => new Date(date + 'T12:00:00').getDay();
const onDay = (ym, day) => `${ym}-${String(Math.min(day, daysIn(ym))).padStart(2, '0')}`;
const isPurchase = (t) => kindOfTx(t) === 'expense' && t.amount > 0;

/**
 * What can still be spent this month once the fixed bills that haven't come yet are set aside, and the
 * share of it that belongs to the rest of this week (weeks end on Sunday). Null without a budget.
 */
export function safeToSpend() {
  const ym = curYm();
  const st = stats(ym);
  if (!(st.budget > 0)) return null;
  const { pending } = projectMonth(ym);
  const free = st.budget - st.spent - pending;
  const toSunday = ((7 - weekday(data.today)) % 7) + 1;
  const days = Math.min(toSunday, st.daysLeft);
  const perDay = Math.max(0, free) / st.daysLeft;
  return { free, pending, days, perDay, week: perDay * days, daysLeft: st.daysLeft, budget: st.budget };
}

/**
 * Charges that come once a month at about the same price: rent, phone, subscriptions. A shop visited
 * every week isn't one. Two subscriptions from the same company are told apart by their price.
 */
export function monthlyCharges() {
  const cur = curYm();
  const full = fullMonthsBefore(cur, 4);
  const months = new Set([...full, cur]);
  const places = {};
  data.txns.forEach((t) => {
    if (!months.has(t.date.slice(0, 7)) || !isPurchase(t)) return;
    const name = placeKey(t);
    if (!name || genericBank(name)) return;
    (places[name.toLowerCase()] ||= []).push(t);
  });

  const found = [];
  const read = (list) => {
    const by = {};
    list.forEach((t) => (by[t.date.slice(0, 7)] ||= []).push(t));
    const seen = full.filter((ym) => by[ym]);
    if (seen.length < 3) return null;
    // it has to still be going: here last month, or already again this month
    if (!by[full[3]] && !by[cur]) return null;
    if (Object.values(by).some((ts) => ts.length > 1)) return null;
    const amounts = Object.values(by).map((ts) => ts[0].amount);
    if (Math.max(...amounts) > Math.min(...amounts) * 1.6) return null;
    const last = list.reduce((a, b) => (b.date > a.date ? b : a));
    return {
      name: placeKey(last),
      cat: last.cat,
      monthly: median(amounts),
      day: Math.round(median(seen.map((ym) => +by[ym][0].date.slice(8)))),
      paid: !!by[cur],
    };
  };
  Object.values(places).forEach((list) => {
    const one = read(list);
    if (one) {
      found.push(one);
      return;
    }
    const byPrice = {};
    list.forEach((t) => (byPrice[t.amount.toFixed(2)] ||= []).push(t));
    const priced = Object.values(byPrice).filter((ts) => read(ts));
    // a café where the same coffee turns up now and then is not a subscription
    if (priced.flat().length >= list.length * 0.7) priced.forEach((ts) => found.push(read(ts)));
  });
  return found.sort((a, b) => b.monthly - a.monthly);
}

/**
 * Bills expected in the next 30 days, soonest first. One that should have come within the last week but
 * hasn't is still listed, marked late.
 * @param {{ name: string, cat: string, day: number, amount: number, paid: boolean }[]} [debts] payments due
 */
export function upcomingBills(debts = []) {
  const cur = curYm();
  const today = dayNum(data.today);
  const charges = monthlyCharges();
  const known = new Set(charges.map((c) => c.cat));
  const all = [
    ...charges.map((c) => ({ name: c.name, cat: c.cat, day: c.day, amount: c.monthly, paid: c.paid })),
    // a debt whose payment already shows up as a monthly charge is only listed once
    ...debts.filter((d) => !known.has(d.cat)),
  ];
  const out = [];
  all.forEach((bill) =>
    [cur, shiftMonth(cur, 1)].forEach((ym) => {
      if (ym === cur && bill.paid) return;
      const date = onDay(ym, bill.day);
      const inDays = dayNum(date) - today;
      if (inDays < -7 || inDays > 30) return;
      out.push({ name: bill.name, cat: bill.cat, amount: bill.amount, date, inDays, late: inDays < 0 });
    }),
  );
  return out.sort((a, b) => a.date.localeCompare(b.date) || b.amount - a.amount);
}

/** A month against the usual one, up to the same day while it is still going. Null with nothing to compare. */
export function againstUsual(ym) {
  const day = ym === curYm() ? +data.today.slice(8) : 31;
  const past = fullMonthsBefore(ym, 6).filter(hasData);
  if (!past.length) return null;
  const by = {};
  data.txns.forEach((t) => {
    if (+t.date.slice(8) > day || kindOfTx(t) !== 'expense') return;
    const month = t.date.slice(0, 7);
    const cats = (by[month] ||= {});
    cats[t.cat] = (cats[t.cat] || 0) + t.amount;
  });
  const total = (month) => Object.values(by[month] || {}).reduce((s, v) => s + v, 0);
  const cats = expCats()
    .map((c) => {
      const spent = by[ym]?.[c.name] || 0;
      const usual = median(past.map((month) => by[month]?.[c.name] || 0));
      return { c, spent, usual, diff: spent - usual };
    })
    .filter((x) => Math.abs(x.diff) >= 15)
    .sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff));
  return { day, spent: total(ym), usual: median(past.map(total)), months: past.length, cats };
}

/** Purchases worth a second look: possibly charged twice, or much bigger than usual for the category. */
export function worthChecking(ym) {
  const out = [];
  const month = data.txns.filter((t) => t.date.startsWith(ym) && isPurchase(t));
  const seen = {};
  month.forEach((t) => {
    const name = placeKey(t);
    if (!name || genericBank(name) || t.amount < 5) return;
    const key = [t.date, t.account, t.amount.toFixed(2), name.toLowerCase()].join('|');
    if (seen[key]) out.push({ type: 'twice', t });
    seen[key] = true;
  });
  const before = new Set(fullMonthsBefore(ym, 6));
  const usual = {};
  data.txns.forEach((t) => {
    if (before.has(t.date.slice(0, 7)) && isPurchase(t)) (usual[t.cat] ||= []).push(t.amount);
  });
  month.forEach((t) => {
    const list = usual[t.cat] || [];
    if (list.length < 6 || isFixedCat(t.cat) || out.some((x) => x.t === t)) return;
    const typical = median(list);
    if (t.amount >= typical * 2.5 && t.amount - typical >= 40) out.push({ type: 'big', t, typical });
  });
  return out.sort((a, b) => b.t.amount - a.t.amount);
}

/**
 * Flexible spending on each day of a month, for the calendar. Fixed bills are left out: nobody decides
 * on rent day by day.
 */
export function dailySpending(ym) {
  const dim = daysIn(ym);
  const lastDay = ym === curYm() ? +data.today.slice(8) : ym < curYm() ? dim : 0;
  const spent = Array(dim).fill(0);
  data.txns.forEach((t) => {
    if (t.date.startsWith(ym) && isPurchase(t) && !isFixedCat(t.cat)) spent[+t.date.slice(8) - 1] += t.amount;
  });
  // four shades with about as many days in each, so one big day doesn't turn the rest pale
  const ranked = spent.filter((v) => v > 0).sort((a, b) => a - b);
  const level = (v) => (v > 0 ? Math.ceil(((ranked.lastIndexOf(v) + 1) / ranked.length) * 4) : 0);
  const days = spent.map((amount, i) => ({ day: i + 1, amount, level: level(amount), ahead: i + 1 > lastDay }));
  let free = 0;
  let run = 0;
  let longest = 0;
  days.slice(0, lastDay).forEach((d) => {
    run = d.amount > 0 ? 0 : run + 1;
    if (!d.amount) free++;
    longest = Math.max(longest, run);
  });
  // weeks start on Monday, like the weekday chart
  return { days, offset: (weekday(ym + '-01') + 6) % 7, free, longest, lastDay };
}

/**
 * Categories someone could spend less on, with what they cost in a usual recent month.
 * @param {(name: string) => boolean} isEssential
 */
export function cuttable(isEssential) {
  const months = fullMonthsBefore(curYm(), 3).filter(hasData);
  if (!months.length) return [];
  return expCats()
    .filter((c) => !c.archived && !isEssential(c.name))
    .map((c) => {
      const each = months.map((ym) => stats(ym).cats[c.name]);
      return { c, monthly: avg(each.map((x) => x.spent)), times: avg(each.map((x) => x.count)) };
    })
    .filter((x) => x.monthly >= 10)
    .sort((a, b) => b.monthly - a.monthly)
    .slice(0, 6);
}

/** What spending `percent` less on something is worth, and how much sooner it finishes the next goal. */
export function cutResult(item, percent) {
  const month = (item.monthly * percent) / 100;
  const result = { month, year: month * 12, fewer: Math.round((item.times * percent) / 100), goal: null };
  for (const goal of data.goals) {
    const plan = goalPlan(goal);
    if (!(goal.target > 0) || plan.done || month <= 0) continue;
    const months = Math.ceil(plan.rem / (plan.rate + month));
    const sooner = plan.months ? plan.months - months : null;
    if (sooner === 0) continue;
    if (!result.goal || (sooner ?? 0) > (result.goal.sooner ?? 0))
      result.goal = { name: goal.name, when: shiftMonth(curYm(), months), sooner };
  }
  return result;
}
