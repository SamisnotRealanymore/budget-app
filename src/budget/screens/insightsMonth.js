// Insights, first page: what is safe to spend, what is about to be charged, and how the month compares.
import { catBy, curYm, hasData, txTitle } from './calc.js';
import { chartCard } from './charts.js';
import { debtInfo } from './debts.js';
import { esc } from './dom.js';
import { openDrill } from './drill.js';
import { dName, kfmt, mName, money } from './format.js';
import { againstUsual, dailySpending, safeToSpend, upcomingBills, worthChecking } from './insightsMath.js';
import { listHTML } from './insightsParts.js';
import { data, ui } from './state.js';

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

function safeHTML() {
  const s = safeToSpend();
  if (!s)
    return `<div class="card empty">Set a budget for ${esc(mName(curYm()))} and this shows how much is safe to spend each week.<br><br><button class="btn sm" data-a="go" data-t="budget">Set a budget</button></div>`;
  const bills = s.pending >= 1 ? `${money(s.pending, false)} kept aside for fixed bills` : 'Fixed bills are all in';
  if (s.free <= 0)
    return `<div class="hero ovhero insafe"><span class="lbl">Safe to spend</span><span class="ovbig"><b class="num">${money(0, false)}</b></span><span class="ovfoot"><span>${s.free > -1 ? 'The budget is used up' : `${money(-s.free, false)} past the budget once bills are in`}</span><span>${plural(s.daysLeft, 'day')} to go</span></span></div>`;
  const until = s.days === s.daysLeft ? 'this month' : 'until Sunday';
  return `<div class="hero ovhero insafe"><span class="lbl">Safe to spend ${until}</span><span class="ovbig"><b class="num">${money(s.week, false)}</b><small>${money(s.perDay, false)} a day</small></span><span class="ovfoot"><span>${money(s.free, false)} left for ${plural(s.daysLeft, 'day')}</span><span>${bills}</span></span></div>`;
}

const whenText = (b) =>
  b.late
    ? `<span class="late">Usually here by ${dName(b.date)}</span>`
    : b.inDays === 0
      ? 'Today'
      : b.inDays === 1
        ? 'Tomorrow'
        : `${dName(b.date)} · in ${b.inDays} days`;

function billsHTML() {
  const debts = data.debts
    .map((d) => ({ d, i: debtInfo(d) }))
    .filter(({ i }) => i.dueDay && !i.paidOff && i.pay > 0)
    .map(({ d, i }) => ({ name: d.name, cat: d.cat, day: d.due, amount: i.pay, paid: i.left <= 0 }));
  const bills = upcomingBills(debts);
  const total = bills.reduce((sum, b) => sum + b.amount, 0);
  return (
    `<div class="h4"><h3>Coming up</h3><span class="note num">${bills.length ? `about ${money(total, false)} in 30 days` : ''}</span></div>` +
    listHTML(
      'bills',
      bills.map((b) => ({
        attrs: `data-a="searchfor" data-q="${esc(b.name)}"`,
        color: catBy(b.cat)?.color || 'var(--c9)',
        name: b.name,
        sub: whenText(b),
        value: money(b.amount, false),
      })),
      'Once a bill has come 3 months in a row, the next one shows up here.',
      4,
    )
  );
}

function usualHTML(ym) {
  const u = againstUsual(ym);
  if (!u) return '';
  const live = ym === curYm();
  const diff = u.spent - u.usual;
  const same = Math.abs(diff) < Math.max(10, u.usual * 0.02);
  const text = same
    ? 'about the same as usual'
    : `<b class="${diff > 0 ? 'up' : 'down'}">${money(Math.abs(diff), false)} ${diff > 0 ? 'more' : 'less'}</b> than usual`;
  const rows = u.cats.slice(0, 5).map((x) => ({
    attrs: `data-a="drillspec" data-spec="${esc(JSON.stringify({ ym, cats: [x.c.name] }))}"`,
    color: x.c.color,
    name: x.c.name,
    sub: `${money(x.spent, false)}, usually ${money(x.usual, false)}`,
    value: `<span class="${x.diff > 0 ? 'up' : 'down'}">${x.diff > 0 ? '+' : '−'}${money(Math.abs(x.diff), false)}</span>`,
  }));
  return (
    `<div class="h4"><h3>Against a usual month</h3></div><p class="sub inslede">You've spent ${money(u.spent, false)}${live ? ` by day ${u.day}` : ''}, ${text}${live ? ' at this point' : ''}. Usual is the middle of the last ${plural(u.months, 'month')}.</p>` +
    listHTML('usual', rows, 'Every category is close to its usual amount.')
  );
}

function checkHTML(ym) {
  const found = worthChecking(ym);
  if (!found.length) return '';
  return (
    `<div class="h4"><h3>Worth checking</h3><span class="note">tap to open</span></div>` +
    listHTML(
      'check',
      found.map(({ type, t, typical }) => ({
        attrs: `data-a="row" data-id="${t.id}"`,
        color: catBy(t.cat)?.color,
        name: txTitle(t),
        sub:
          type === 'twice'
            ? `Same amount twice on ${dName(t.date)}. Charged twice?`
            : `${dName(t.date)} · ${esc(t.cat)} is usually about ${money(typical, false)}`,
        value: money(t.amount, false),
      })),
      '',
      3,
    )
  );
}

function calendarHTML(ym) {
  const cal = dailySpending(ym);
  const cells = cal.days.map((d) => {
    const date = `${ym}-${String(d.day).padStart(2, '0')}`;
    const today = date === data.today ? ' today' : '';
    if (d.ahead) return `<span class="cday ahead">${d.day}</span>`;
    if (!d.amount) return `<span class="cday l0${today}" aria-label="${dName(date)}: nothing spent">${d.day}</span>`;
    return `<button class="cday l${d.level}${today}" data-a="insday" data-d="${date}" aria-label="${dName(date)}: ${money(d.amount)}">${d.day}<small>${kfmt(d.amount)}</small></button>`;
  });
  const run = cal.longest > 1 ? ` · longest run ${cal.longest}` : '';
  return `<div class="card chart"><div class="ch-head"><div><h4>Day by day</h4><span class="sub">${plural(cal.free, 'day')} without spending${run} · fixed bills left out</span></div></div><div class="cal">${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => `<i>${d}</i>`).join('')}${'<span></span>'.repeat(cal.offset)}${cells.join('')}</div></div>`;
}

export function insMonth() {
  const ym = ui.month;
  const live = ym === curYm();
  if (!live && !hasData(ym)) return `<div class="card empty">Nothing in ${esc(mName(ym))} yet.</div>`;
  if (!data.txns.length)
    return `<div class="card empty">Add a few purchases and this page starts telling you what's safe to spend, which bills are coming and what changed.</div>`;
  const left = (live ? safeHTML() + billsHTML() : '') + checkHTML(ym);
  return `<div class="insmonth"><div class="col">${left}${usualHTML(ym)}</div><div class="col">${calendarHTML(ym)}</div></div>${chartCard('pace')}`;
}

/** What each data-a button does. */
export const actions = {
  insday({ el }) {
    openDrill({ ym: el.dataset.d.slice(0, 7), day: el.dataset.d, flexible: true });
  },
};
