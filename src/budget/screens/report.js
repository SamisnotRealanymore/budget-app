// The monthly report, on screen and as a download.
import {
  SMALL,
  avg,
  budgetFor,
  curYm,
  expCats,
  fullMonthsBefore,
  goalAdded,
  goalPlan,
  hasData,
  isFixedCat,
  isNeedGroup,
  kindOfTx,
  stats,
  storeKey,
  txTitle,
} from './calc.js';
import { saveFile } from '../../device.js';
import { $, esc, toast } from './dom.js';
import { MON, dName, kfmt, mName, money, pct, shiftMonth } from './format.js';
import { closeLayer, drawOv, openOv } from './overlays.js';
import { closeSideOverlay } from './shell.js';
import { data, ui } from './state.js';

function reportData(ym) {
  const st = stats(ym),
    prev = stats(shiftMonth(ym, -1)),
    back3 = fullMonthsBefore(ym, 3).map(stats);
  const mt = data.txns.filter((t) => t.date.slice(0, 7) === ym);
  const exp = mt.filter((t) => kindOfTx(t) === 'expense');
  const net = st.income - st.spent;
  const rate = st.income > 0 ? (net / st.income) * 100 : null;
  const rows = Object.values(st.cats)
    .filter((c) => c.spent || c.budget)
    .map((c) => {
      const left = c.budget - c.spent;
      const status =
        c.budget <= 0
          ? c.spent
            ? 'No budget'
            : 'OK'
          : c.spent > c.budget
            ? 'Over'
            : c.spent >= c.budget * 0.9
              ? 'Close'
              : 'OK';
      const pv = prev.cats[c.name]?.spent || 0;
      const a3 = avg(back3.map((s) => s.cats[c.name]?.spent || 0));
      return { ...c, left, status, pv, a3, dPrev: c.spent - pv, dAvg: c.spent - a3 };
    })
    .sort((a, b) => b.spent - a.spent);
  const movers = rows
    .filter((r) => Math.abs(r.dAvg) >= 10)
    .sort((a, b) => Math.abs(b.dAvg) - Math.abs(a.dAvg))
    .slice(0, 6);
  const groups = {};
  rows.forEach((r) => {
    const k = isFixedCat(r.name) ? 'Debt and fixed bills' : isNeedGroup(r.group) ? 'Essentials' : 'Lifestyle';
    groups[k] = (groups[k] || 0) + r.spent;
  });
  // recurring: the same store in this month and in at least 2 of the 3 months before, at a similar amount
  const keyOf = (t) => storeKey(t.bank || t.desc || '') || txTitle(t).toUpperCase();
  const before = fullMonthsBefore(ym, 3);
  const seenIn = {};
  data.txns.forEach((t) => {
    const m = t.date.slice(0, 7);
    if (!before.includes(m) || kindOfTx(t) !== 'expense') return;
    const k = keyOf(t);
    seenIn[k] = seenIn[k] || {};
    (seenIn[k][m] = seenIn[k][m] || []).push(t.amount);
  });
  const recurring = [];
  const rk = new Set();
  exp.forEach((t) => {
    const k = keyOf(t);
    if (rk.has(k) || !seenIn[k]) return;
    const ms = Object.values(seenIn[k]);
    if (ms.length < 2) return;
    const close = ms.filter((a) => a.some((x) => Math.abs(x - t.amount) <= Math.max(2, t.amount * 0.15))).length;
    if (close < 2) return;
    rk.add(k);
    recurring.push({ name: txTitle(t), cat: t.cat, amount: t.amount });
  });
  recurring.sort((a, b) => b.amount - a.amount);
  const stores = {};
  exp.forEach((t) => {
    if (t.amount <= 0) return;
    const n = txTitle(t);
    const o = stores[n] || (stores[n] = { name: n, n: 0, amt: 0 });
    o.n++;
    o.amt += t.amount;
  });
  const topStores = Object.values(stores)
    .sort((a, b) => b.amt - a.amt)
    .slice(0, 6);
  const biggest = exp
    .filter((t) => t.amount > 0)
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 5);
  const small = exp.filter((t) => t.amount > 0 && t.amount < SMALL);
  const dow = [0, 0, 0, 0, 0, 0, 0];
  exp.forEach((t) => {
    if (t.amount > 0) dow[new Date(t.date + 'T12:00:00').getDay()] += t.amount;
  });
  const weekend = dow[0] + dow[5] + dow[6];
  const gl = data.goals.map((g) => ({
    name: g.name,
    added: goalAdded(g, ym),
    bal: goalPlan(g).bal,
    target: g.target,
    monthly: g.monthly,
  }));
  const next = shiftMonth(ym, 1);
  const nextBudget = expCats().reduce((s, c) => s + budgetFor(next, c.name), 0);
  const stretch = nextBudget + data.goals.reduce((s, g) => s + (g.monthly || 0), 0);
  const wins = [];
  if (st.budget > 0 && st.spent <= st.budget) wins.push(`Stayed ${money(st.budget - st.spent, false)} under budget.`);
  rows
    .filter((r) => r.budget > 0 && r.spent <= r.budget * 0.8 && r.spent > 0)
    .slice(0, 3)
    .forEach((r) => wins.push(`${r.name}: ${money(r.left, false)} left of ${money(r.budget, false)}.`));
  rows
    .filter((r) => r.pv > 0 && r.spent < r.pv * 0.75 && r.pv - r.spent >= 20)
    .slice(0, 2)
    .forEach((r) => wins.push(`${r.name} down ${money(r.pv - r.spent, false)} from last month.`));
  if (rate != null && rate > 0) wins.push(`Kept ${pct(rate)} of what came in.`);
  const cuts = rows
    .filter((r) => !isFixedCat(r.name) && !isNeedGroup(r.group) && r.spent > 0)
    .slice(0, 3)
    .map((r) => ({ name: r.name, amt: Math.max(5, Math.round((r.spent * 0.15) / 5) * 5), spent: r.spent }));
  const uncat = mt.filter((t) => !t.cat);
  const unbudgeted = rows.filter((r) => r.budget <= 0 && r.spent > 0);
  let verdict;
  if (!st.spent) verdict = 'Nothing spent this month yet.';
  else if (st.budget <= 0) verdict = `You spent ${money(st.spent, false)}. There was no budget set for this month.`;
  else if (st.spent <= st.budget)
    verdict = `You spent ${money(st.spent, false)}, ${money(st.budget - st.spent, false)} under your ${money(st.budget, false)} budget.`;
  else
    verdict = `You spent ${money(st.spent, false)}, ${money(st.spent - st.budget, false)} over your ${money(st.budget, false)} budget${
      unbudgeted.length
        ? `, partly from things with no budget (${unbudgeted
            .slice(0, 2)
            .map((r) => r.name)
            .join(', ')})`
        : ''
    }.`;
  return {
    ym,
    st,
    prev,
    net,
    prevNet: prev.income - prev.spent,
    rate,
    prevRate: prev.income > 0 ? ((prev.income - prev.spent) / prev.income) * 100 : null,
    rows,
    movers,
    groups,
    recurring,
    topStores,
    biggest,
    small,
    dow,
    weekend,
    gl,
    next,
    nextBudget,
    stretch,
    wins,
    cuts,
    uncat,
    unbudgeted,
    verdict,
  };
}

export function reportHTML(ym) {
  const R = reportData(ym),
    st = R.st,
    pv = R.prev;
  const sgn = (v) => (v > 0 ? '+' : v < 0 ? '−' : '') + money(Math.abs(v), false);
  const row = (l, a, b, fmt = (v) => money(v, false)) =>
    `<tr><th>${l}</th><td>${a == null ? '–' : fmt(a)}</td><td>${b == null ? '–' : fmt(b)}</td><td>${a == null || b == null ? '–' : fmt === pct ? (a - b >= 0 ? '+' : '−') + Math.abs(Math.round(a - b)) + ' pts' : sgn(a - b)}</td></tr>`;
  const sec = (n, t, body) => `<section class="rsec"><h3><span>${n}</span>${t}</h3>${body}</section>`;
  const list = (a) =>
    a.length ? `<ul>${a.map((x) => `<li>${x}</li>`).join('')}</ul>` : `<p class="sub">Nothing to show.</p>`;
  const D = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  let h = `<div class="report"><p class="rverdict">${esc(R.verdict)}</p>`;
  h += sec(
    1,
    'Snapshot',
    `<table class="rtab"><thead><tr><th></th><th>${MON[+ym.slice(5) - 1]}</th><th>${MON[+shiftMonth(ym, -1).slice(5) - 1]}</th><th>Change</th></tr></thead><tbody>${row('Spent', st.spent, pv.spent)}${row('Budget', st.budget, pv.budget)}${row('Income', st.income, pv.income)}${row('Net (income − spent)', R.net, R.prevNet)}${row('Kept', R.rate, R.prevRate, pct)}</tbody></table>`,
  );
  h += sec(
    2,
    'Budget vs actual',
    R.rows.length
      ? `<table class="rtab"><thead><tr><th>Category</th><th>Budget</th><th>Spent</th><th>Left</th><th></th></tr></thead><tbody>${R.rows.map((r) => `<tr><th>${esc(r.name)}</th><td>${money(r.budget, false)}</td><td>${money(r.spent, false)}</td><td class="${r.left < 0 ? 'over' : ''}">${sgn(r.left)}</td><td><span class="rst ${r.status.replace(/ /g, '').toLowerCase()}">${r.status}</span></td></tr>`).join('')}</tbody></table>`
      : `<p class="sub">No spending yet.</p>`,
  );
  h += sec(
    3,
    'Trends',
    list(
      R.movers.map(
        (r) =>
          `<b>${esc(r.name)}</b> ${money(r.spent, false)}: ${sgn(r.dPrev)} vs last month, ${sgn(r.dAvg)} vs the 3-month average${r.dAvg > 0 && r.dPrev > 0 ? ' (creeping up)' : ''}.`,
      ),
    ),
  );
  h += sec(
    4,
    'Fixed vs flexible',
    list(
      Object.entries(R.groups)
        .sort((a, b) => b[1] - a[1])
        .map(([k, v]) => `<b>${k}</b>: ${money(v, false)} (${pct(st.spent ? (v / st.spent) * 100 : 0)})`),
    ) + `<p class="sub">The room to squeeze is in Lifestyle.</p>`,
  );
  h += sec(
    5,
    'Recurring costs and subscriptions',
    list(R.recurring.map((r) => `<b>${esc(r.name)}</b> ${money(r.amount)}${r.cat ? ` · ${esc(r.cat)}` : ''}`)) +
      `<p class="sub">Things that also came up in at least 2 of the last 3 months. Keep, cut, or downgrade?</p>`,
  );
  h += sec(
    6,
    'Where the money went',
    `<h4>Top stores</h4>${list(R.topStores.map((s) => `<b>${esc(s.name)}</b> ${money(s.amt, false)} · ${s.n} time${s.n === 1 ? '' : 's'}`))}<h4>5 biggest purchases</h4>${list(R.biggest.map((t) => `<b>${esc(txTitle(t))}</b> ${money(t.amount)} · ${dName(t.date)}${t.cat ? ` · ${esc(t.cat)}` : ''}`))}`,
  );
  const mx = Math.max(...R.dow, 1);
  h += sec(
    7,
    'Habit watch',
    `${list([
      `Small purchases under ${money(SMALL, false)}: <b>${R.small.length}</b>, adding up to <b>${money(
        R.small.reduce((s, t) => s + t.amount, 0),
        false,
      )}</b>.`,
      `Fri to Sun: <b>${money(R.weekend, false)}</b> (${pct(st.spent ? (R.weekend / st.spent) * 100 : 0)} of spending).`,
    ])}<div class="rdow">${R.dow.map((v, i) => `<div><i style="height:${Math.round((v / mx) * 100)}%"></i><span>${D[i]}</span><small>${v ? kfmt(v) : ''}</small></div>`).join('')}</div>`,
  );
  h += sec(
    8,
    'Goals',
    list(
      R.gl.map(
        (g) =>
          `<b>${esc(g.name)}</b>: ${g.added ? sgn(g.added) + ' this month, ' : 'nothing added this month, '}${money(g.bal, false)} saved${g.target ? ` of ${money(g.target, false)}` : ''}.`,
      ),
    ),
  );
  h += sec(9, 'Wins', list(R.wins.map(esc)));
  h += sec(
    10,
    `Plan for ${mName(R.next)}`,
    `${list(R.cuts.map((c) => `Spend ${money(c.amt, false)} less on <b>${esc(c.name)}</b> (was ${money(c.spent, false)}).`))}<p><b>Need to earn:</b> ${money(R.nextBudget, false)} (next month's budget; debt payments are already in it).<br><b>Stretch goal:</b> ${money(R.stretch, false)} (budget plus savings targets; savings only get money when there's extra).</p>`,
  );
  h += sec(
    11,
    'Data notes',
    list([
      ...(R.uncat.length
        ? [
            `${R.uncat.length} transaction${R.uncat.length === 1 ? '' : 's'} without a category (${money(
              R.uncat.reduce((s, t) => s + Math.abs(t.amount), 0),
              false,
            )}). Sort them so the numbers are complete.`,
          ]
        : []),
      ...R.unbudgeted.map((r) => `${esc(r.name)} had spending (${money(r.spent, false)}) but no budget.`),
    ]),
  );
  return h + `</div>`;
}

const REPORT_CSS = `body{font:15px/1.5 system-ui,-apple-system,sans-serif;color:#2A2522;background:#F4F1ED;max-width:760px;margin:0 auto;padding:28px 18px}h1{font-size:1.6rem;margin:0 0 4px}.sub{color:#857B72;font-size:.85rem}.rverdict{font-size:1.1rem;font-weight:600}.rsec{background:#fff;border-radius:18px;padding:16px 18px;margin:12px 0}.rsec h3{margin:0 0 8px;font-size:1.05rem}.rsec h3 span{color:#857B72;margin-right:8px}h4{margin:10px 0 4px;font-size:.9rem}table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}th,td{text-align:right;padding:6px 4px;border-bottom:1px solid #EEE8E1;font-size:.88rem}th:first-child{text-align:left;font-weight:600}thead th{color:#857B72;font-weight:600}.over{color:#B4452F}.rst{font-size:.75rem;padding:2px 8px;border-radius:99px;background:#EEE8E1}.rst.over{background:#F6DCD5}.rst.close{background:#F4E6C8}ul{margin:4px 0;padding-left:20px}.rdow{display:flex;gap:6px;height:110px;align-items:flex-end;margin-top:10px}.rdow div{flex:1;display:flex;flex-direction:column;align-items:center;height:100%;justify-content:flex-end;font-size:.72rem;color:#857B72}.rdow i{display:block;width:100%;background:#7A6A5B;border-radius:6px 6px 2px 2px;min-height:2px}@media print{body{background:#fff}.rsec{break-inside:avoid;border:1px solid #EEE8E1}}`;
function reportFile(ym) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(mName(ym))} budget report</title><style>${REPORT_CSS}</style></head><body><h1>${esc(mName(ym))} report</h1><p class="sub">Made by your Budget app on ${esc(dName(data.today))}. Not encrypted: keep it somewhere private.</p>${reportHTML(ym)}</body></html>`;
}

function reportCSV(ym) {
  const R = reportData(ym);
  const q = (v) => {
    v = String(v ?? '');
    return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
  };
  const rows = [
    ['Month', 'Category', 'Group', 'Budget', 'Spent', 'Left', 'Status', 'Last month', '3-month average', 'Purchases'],
    ...R.rows.map((r) => [
      ym,
      r.name,
      r.group,
      r.budget.toFixed(2),
      r.spent.toFixed(2),
      r.left.toFixed(2),
      r.status,
      r.pv.toFixed(2),
      r.a3.toFixed(2),
      r.count,
    ]),
  ];
  rows.push(
    [],
    ['Month', 'Total spent', 'Budget', 'Income', 'Net'],
    [ym, R.st.spent.toFixed(2), R.st.budget.toFixed(2), R.st.income.toFixed(2), R.net.toFixed(2)],
  );
  return rows.map((r) => r.map(q).join(',')).join('\n');
}

/** What each data-a button does. */
export const actions = {
  report({ el }) {
    closeLayer();
    closeSideOverlay();
    openOv(
      'report',
      el.dataset.m || (ui.month === curYm() && hasData(shiftMonth(ui.month, -1)) ? shiftMonth(ui.month, -1) : ui.month),
    );
  },
  rpmonth({ el }) {
    ui.ov.arg = el.dataset.m;
    $('#ov .ov') && ($('#ov .ov').scrollTop = 0);
    drawOv();
  },
  rpdl({ el }) {
    saveFile(`budget-report-${el.dataset.m}.html`, reportFile(el.dataset.m), 'text/html');
    toast('Report downloaded');
  },
  rpcsv({ el }) {
    saveFile(`budget-report-${el.dataset.m}.csv`, reportCSV(el.dataset.m), 'text/csv');
    toast('Spreadsheet downloaded');
  },
};
