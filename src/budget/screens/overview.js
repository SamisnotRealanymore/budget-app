// Overview: where the month stands and what needs attention.
import { amtHTML } from './activity.js';
import { catBy, catSpent, curYm, firstYm, hasData, isFixedCat, median, projectMonth, stats, txTitle } from './calc.js';
import { barChart, tickLabel } from './charts.js';
import { bar, esc, tile } from './dom.js';
import { dName, kfmt, mName, money, monthsBack, pct, shiftMonth } from './format.js';
import { sumMonths } from './insights.js';
import { refresh } from './shell.js';
import { data, ui } from './state.js';

function ovMonths() {
  const m = ui.month;
  if (ui.ovr === 'm') return [m];
  if (ui.ovr === 'ytd') {
    const y = m.slice(0, 4);
    return Array.from({ length: +m.slice(5, 7) }, (_, i) => y + '-' + String(i + 1).padStart(2, '0'));
  }
  if (ui.ovr === 'all') {
    const end = curYm() > m ? curYm() : m;
    let n = 1,
      x = end;
    const f0 = firstYm();
    while (x > f0 && n < 600) {
      x = shiftMonth(x, -1);
      n++;
    }
    return monthsBack(end, n);
  }
  return monthsBack(m, +ui.ovr);
}

export function renderOverview() {
  const chips = [
    ['m', 'Month'],
    ['3', '3M'],
    ['6', '6M'],
    ['12', '1Y'],
    ['ytd', 'YTD'],
    ['all', 'All'],
  ];
  const seg = `<div class="seg mini" role="group" aria-label="Summary period">${chips.map(([k, l]) => `<button aria-selected="${ui.ovr === k}" data-a="ovr" data-v="${k}">${l}</button>`).join('')}</div>`;
  const rym = ui.month === curYm() && hasData(shiftMonth(ui.month, -1)) ? shiftMonth(ui.month, -1) : ui.month;
  const welcome = data.txns.length
    ? ''
    : `<button class="cl rlink welcome" data-a="tab" data-t="help"><span class="cl-n">${tile('?', 'var(--accent)')}New here? Start with the guide</span><span class="cl-v">›</span><span class="cl-s">Install on your phone, turn on Face ID, and set up bank alerts so purchases show up by themselves.</span></button>`;
  return (
    `<div class="story">` +
    welcome +
    (ui.ovr === 'm' ? storyMonth(seg) : storyPeriod(seg)) +
    (hasData(rym)
      ? `<button class="cl rlink" data-a="report" data-m="${rym}"><span class="cl-n">${tile('Report', 'var(--accent)', 'pie')}${esc(mName(rym))} report</span><span class="cl-v">›</span><span class="cl-s">Budget vs actual, trends, habits, and a plan for next month.</span></button>`
      : '') +
    `</div>`
  );
}

/* ================= home: one story, top to bottom =================
   1. Where you stand (one number + one sentence)   2. What needs you now (max 3)
   3. How to spend less (concrete, with $/yr)        4. Where it's going (top categories, pace)
   5. The rest of the picture (income, net, saved)   6. Latest transactions                      */
function stSec(label, body, link) {
  return `<section class="st-sec"><div class="st-h"><h3>${label}</h3>${link || ''}</div>${body}</section>`;
}

function stLink(txt, attrs) {
  return `<button class="st-link" ${attrs}>${txt} →</button>`;
}

function paceBar(spent, budget, expect) {
  if (!(budget > 0)) return '';
  const p = Math.min(100, (spent / budget) * 100),
    e = expect != null ? Math.min(100, (expect / budget) * 100) : null;
  const cls = spent > budget ? 'over' : expect != null && spent > expect * 1.05 ? 'ahead' : '';
  return `<div class="pbar ${cls}"><i style="width:${p}%"></i>${e != null ? `<b style="left:${e}%" title="Where an even pace would be today"></b>` : ''}</div>`;
}

function catLine(c, st) {
  const day = st.isCurrent ? +data.today.slice(8) : st.dim;
  const flex = !isFixedCat(c.name);
  const exp = st.isCurrent && flex && c.budget > 0 ? (c.budget * day) / st.dim : null;
  const left = c.budget - c.spent;
  let note;
  if (c.budget <= 0)
    note = `${c.count} purchase${c.count === 1 ? '' : 's'} · ${pct(st.spent ? (c.spent / st.spent) * 100 : 0)} of spending`;
  else if (left < 0) note = `<span class="over">${money(-left, false)} over</span>`;
  else if (st.isCurrent && st.daysLeft > 0 && flex)
    note = `${money(left, false)} left · about ${money(left / st.daysLeft, false)}/day`;
  else note = `${money(left, false)} left`;
  return `<button class="cl" data-a="catdetail" data-c="${esc(c.name)}"><span class="cl-n">${tile(c.name, c.color)}${esc(c.name)}</span><span class="cl-v num">${money(c.spent, false)}${c.budget > 0 ? ` <span class="sub">/ ${money(c.budget, false)}</span>` : ''}</span>${c.budget > 0 ? paceBar(c.spent, c.budget, exp) : `<div class="pbar share"><i style="width:${st.spent ? Math.min(100, (c.spent / st.spent) * 100) : 0}%;background:${c.color}"></i></div>`}<span class="cl-s">${note}</span></button>`;
}

function storyMonth(seg) {
  const st = stats(ui.month),
    cur = st.isCurrent,
    day = cur ? +data.today.slice(8) : st.dim;
  const B = st.budget,
    left = B - st.spent;
  const flexSpent = Object.values(st.cats)
      .filter((c) => !isFixedCat(c.name))
      .reduce((s, c) => s + c.spent, 0),
    fixedSpent = st.spent - flexSpent;
  const flexB = Object.values(st.cats)
    .filter((c) => !isFixedCat(c.name))
    .reduce((s, c) => s + c.budget, 0);
  const expect = cur && B > 0 ? fixedSpent + (flexB * day) / st.dim : null; // fixed bills count in full, the rest spread evenly
  const PJ = projectMonth(ui.month),
    proj = PJ.proj,
    billsNote = PJ.pending >= 1 ? ` (counting ${money(PJ.pending, false)} in fixed bills still to come)` : '';
  const past = monthsBack(shiftMonth(ui.month, -1), 6).filter(hasData);
  const usual = past.length ? median(past.map((ym) => stats(ym).spent)) : 0;
  // 1 — where you stand
  let status = '',
    lede;
  if (B > 0) {
    if (left < 0) {
      status = `<span class="pill2 bad">Over budget</span>`;
      lede = cur
        ? `You've spent ${money(st.spent, false)} of ${money(B, false)} with ${st.daysLeft} day${st.daysLeft === 1 ? '' : 's'} to go. Anything more this month adds to the gap.`
        : `${mName(ui.month)} cost ${money(st.spent, false)} against a ${money(B, false)} budget.`;
    } else if (cur) {
      const ahead = expect != null && st.spent > expect * 1.05;
      status = ahead ? `<span class="pill2 warn">Ahead of pace</span>` : `<span class="pill2 ok">On track</span>`;
      lede =
        `That's about <b>${money(left / Math.max(1, st.daysLeft), false)} a day</b> for the next ${st.daysLeft} day${st.daysLeft === 1 ? '' : 's'}. ` +
        (proj > B
          ? `At this pace you'd finish near ${money(proj, false)}${billsNote}, <span class="over">${money(proj - B, false)} over</span>.`
          : `At this pace you'll finish near ${money(proj, false)}${billsNote}, ${money(B - proj, false)} under budget.`);
    } else {
      status = `<span class="pill2 ok">Under budget</span>`;
      lede = `${mName(ui.month)} cost ${money(st.spent, false)} against a ${money(B, false)} budget${usual ? `, ${st.spent < usual ? `${money(usual - st.spent, false)} less` : `${money(st.spent - usual, false)} more`} than a typical month` : ''}.`;
    }
  } else {
    lede = `There's no budget for ${mName(ui.month)}${usual ? `. A typical month costs you about ${money(usual, false)}` : ''}.`;
  }
  // the dark card: how much is left, at a glance
  const over = B > 0 && left < 0;
  const lbl = B > 0 ? (over ? 'Over budget' : cur ? 'Left to spend' : 'Under budget') : 'Spent';
  const bigV = B > 0 ? Math.abs(left) : st.spent;
  const fill = B > 0 ? Math.min(100, (st.spent / B) * 100) : 0;
  const foot =
    B > 0
      ? `<span>${money(st.spent, false)} spent</span><span>${over ? (cur ? `${st.daysLeft} day${st.daysLeft === 1 ? '' : 's'} to go` : '') : cur ? `about ${money(left / Math.max(1, st.daysLeft), false)} a day` : ''}</span>`
      : `<span>No budget set</span><span>${usual ? `usual ${money(usual, false)}` : ''}</span>`;
  let h = `<div class="ovtop"><span class="eyebrow">${cur ? `Day ${day} of ${st.dim}` : mName(ui.month)}</span>${seg}</div>
   <button class="hero ovhero" data-a="go" data-t="budget" aria-label="Open the budget">
    <span class="lbl">${lbl}</span>
    <span class="ovbig"><b class="num ${over ? 'overv' : ''}">${money(bigV, false)}</b>${B > 0 ? `<small>${over ? `over your ${money(B, false)} budget` : `of ${money(B, false)}`}</small>` : ''}</span>
    ${B > 0 ? `<span class="meter ovmeter"><i class="${over ? 'red' : ''}" style="width:${fill}%"></i>${expect != null ? `<em style="left:${Math.min(100, (expect / B) * 100)}%" title="Even pace today"></em>` : ''}</span>` : ''}
    <span class="ovfoot">${foot}</span></button>`;
  if (B > 0 && lede) h += `<p class="st-note ovlede">${status}${lede}</p>`;
  h += `<div class="ovtiles"><button class="card ovtile" data-a="go" data-t="activity" data-s="income"><span>Income</span><b class="num incv">${money(st.income, false)}</b></button><button class="card ovtile" data-a="go" data-t="goals"><span>Saved</span><b class="num">${money(st.saved, false)}</b></button></div>`;
  // 2 — what needs you now
  const att = [];
  if (st.need)
    att.push(
      `<button class="att" data-a="needs"><span class="att-i warn">!</span><span><b>${st.need} transaction${st.need > 1 ? 's' : ''} without a category</b><span>Sort them so the numbers above are complete.</span></span><span class="go">Sort →</span></button>`,
    );
  const cs = Object.values(st.cats);
  cs.filter((c) => c.budget > 0 && c.spent > c.budget)
    .sort((a, b) => b.spent - b.budget - (a.spent - a.budget))
    .slice(0, 2)
    .forEach((c) =>
      att.push(
        `<button class="att" data-a="catdetail" data-c="${esc(c.name)}"><span class="att-i bad">↑</span><span><b>${esc(c.name)} is ${money(c.spent - c.budget, false)} over</b><span>${money(c.spent, false)} spent of ${money(c.budget, false)}.${cur ? ' Pause it for the rest of the month if you can.' : ''}</span></span><span class="go">See →</span></button>`,
      ),
    );
  if (cur && day < 28)
    cs.filter(
      (c) =>
        c.budget > 0 &&
        c.spent <= c.budget &&
        c.count >= 3 &&
        !isFixedCat(c.name) &&
        (c.spent / Math.max(1, day)) * st.dim > c.budget * 1.08,
    )
      .sort((a, b) => b.spent / b.budget - a.spent / a.budget)
      .slice(0, 2)
      .forEach((c) => {
        const p = (c.spent / Math.max(1, day)) * st.dim;
        att.push(
          `<button class="att" data-a="catdetail" data-c="${esc(c.name)}"><span class="att-i warn">→</span><span><b>${esc(c.name)} is heading for ${money(p, false)}</b><span>Budget ${money(c.budget, false)}. Keep it to ${money((c.budget - c.spent) / Math.max(1, st.daysLeft), false)} a day to stay on track.</span></span><span class="go">See →</span></button>`,
        );
      });
  if (att.length) h += stSec('Needs your attention', `<div class="attl">${att.slice(0, 3).join('')}</div>`);
  // 3 — what's changed (patterns), or for a past month what made it different
  // (the "What's changed" list lives on the Insights tab only)
  if (!cur && past.length) {
    const diffs = cs
      .map((c) => {
        const typ = median(past.map((ym) => catSpent(ym, c.name)));
        return { c, typ, d: c.spent - typ };
      })
      .filter((x) => Math.abs(x.d) >= 15);
    const up = diffs
        .filter((x) => x.d > 0)
        .sort((a, b) => b.d - a.d)
        .slice(0, 3),
      down = diffs
        .filter((x) => x.d < 0)
        .sort((a, b) => a.d - b.d)
        .slice(0, 1);
    if (up.length || down.length)
      h += stSec(
        'What made it different',
        `<p class="st-note">Each category against your typical month (the ${past.length} months before).</p><div class="ideas">${up
          .concat(down)
          .map(
            (x) =>
              `<button class="idea" data-a="catdetail" data-c="${esc(x.c.name)}"><i class="dot" style="background:${x.c.color}"></i><span><b>${esc(x.c.name)}</b><span>${money(x.c.spent, false)} vs a typical ${money(x.typ, false)}</span></span><span class="amt num ${x.d > 0 ? 'over' : 'good'}">${x.d > 0 ? '+' : '−'}${money(Math.abs(x.d), false)}</span></button>`,
          )
          .join('')}</div>`,
      );
  }
  // 4 — where it's going
  const top = cs
    .filter((c) => c.spent > 0 || c.budget > 0)
    .sort((a, b) => b.spent - a.spent)
    .slice(0, 6);
  h += stSec(
    'Categories',
    top.length
      ? `<div class="cll">${top.map((c) => catLine(c, st)).join('')}</div>`
      : `<p class="st-note">Nothing spent yet.</p>`,
    stLink(`All ${cs.length} categories`, 'data-a="go" data-t="budget"'),
  );
  // 5 — the rest of the picture
  const net = st.income - st.spent - st.saved;
  const rate = st.income > 0 ? ((st.income - st.spent) / st.income) * 100 : null;
  h += stSec(
    'The rest of the picture',
    `<div class="facts">
    <button class="fact" data-a="go" data-t="insights" data-i="trends"><span>Left after spending${st.saved ? ' & goals' : ''}</span><b class="num ${net < 0 ? 'over' : ''}">${money(net, false)}</b><small>${rate != null ? `${pct(rate)} of income kept` : ''}</small></button>
    ${(() => {
      const v = cur ? proj : st.spent,
        d = v - usual;
      return `<button class="fact" data-a="go" data-t="insights" data-i="compare" title="${cur ? "Flexible spending at today's pace, plus fixed bills at their budget" : ''}"><span>${cur ? 'On pace for' : 'Spent'}</span><b class="num">${money(v, false)}</b><small>${usual ? `<span class="${d > 0 ? 'over' : 'good'}">${money(Math.abs(d), false)} ${d > 0 ? 'more' : 'less'}</span> than your usual ${money(usual, false)}` : ''}${cur && PJ.pending >= 1 ? ` · incl. ${money(PJ.pending, false)} bills still to come` : ''}</small></button>`;
    })()}</div>` + streakHTML(),
  );
  // 6 — latest
  h += stSec('Latest', recentHTML([ui.month]), stLink('All activity', 'data-a="go" data-t="activity"'));
  return h;
}

function storyPeriod(seg) {
  const ms = ovMonths();
  const partial = ms.length > 1 && ms[ms.length - 1] === curYm();
  const mf = partial ? ms.slice(0, -1) : ms; // averages use full months only
  const A = sumMonths(mf);
  const pv =
    ui.ovr === 'all'
      ? null
      : ui.ovr === 'ytd'
        ? mf.map((x) => shiftMonth(x, -12))
        : mf.map((x) => shiftMonth(x, -mf.length));
  const P = pv ? sumMonths(pv) : null;
  const pHas = P && pv.some(hasData);
  const n = Math.max(1, mf.filter(hasData).length);
  const label = `${mName(mf[0])} – ${mName(mf[mf.length - 1])}${partial ? ` · full months` : ''}`;
  const bms = mf.filter((ym) => stats(ym).budget > 0);
  const within = bms.filter((ym) => stats(ym).spent <= stats(ym).budget).length;
  const rate = A.income > 0 ? ((A.income - A.spent) / A.income) * 100 : null;
  const vs = ui.ovr === 'ytd' ? 'the same months last year' : 'the period before';
  const d = pHas && P.spent ? ((A.spent - P.spent) / P.spent) * 100 : null;
  let h = `<header class="st-hero"><div class="st-top"><span class="eyebrow">${label}</span>${seg}</div>
   <h1 class="st-big">${money(A.spent / n, false)} a month</h1>${d != null ? `<span class="pill2 ${d > 3 ? 'bad' : d < -3 ? 'ok' : ''}">${d >= 0 ? '+' : ''}${Math.round(d)}% vs ${vs}</span>` : ''}
   <p class="lede">You spent <b>${money(A.spent, false)}</b> over ${n} month${n > 1 ? 's' : ''}${A.income ? ` and earned ${money(A.income, false)}, keeping ${rate != null ? pct(rate) : '—'} of it` : ''}.${bms.length ? ` You stayed on budget in ${within} of ${bms.length} budgeted month${bms.length > 1 ? 's' : ''}.` : ''}</p></header>`;
  // biggest changes = where to look for cuts
  if (pHas) {
    const ch = Object.keys(Object.assign({}, A.cats, P.cats))
      .map((k) => ({ k, d: (A.cats[k] || 0) - (P.cats[k] || 0), a: A.cats[k] || 0, p: P.cats[k] || 0 }))
      .filter((x) => Math.abs(x.d) >= 20);
    const up = ch
        .filter((x) => x.d > 0)
        .sort((a, b) => b.d - a.d)
        .slice(0, 3),
      down = ch
        .filter((x) => x.d < 0)
        .sort((a, b) => a.d - b.d)
        .slice(0, 2);
    const line = (x) => {
      const c = catBy(x.k);
      return `<button class="idea" data-a="catdetail" data-c="${esc(x.k)}"><i class="dot" style="background:${c ? c.color : 'var(--c9)'}"></i><span><b>${esc(x.k)}</b><span>${money(x.p / n, false)} → ${money(x.a / n, false)} a month</span></span><span class="amt num ${x.d > 0 ? 'over' : 'good'}">${x.d > 0 ? '+' : '−'}${money(Math.abs(x.d), false)}</span></button>`;
    };
    if (up.length || down.length)
      h += stSec(
        'What changed',
        `<p class="st-note">Compared with ${vs}. The ones that grew are the first place to look for savings.</p><div class="ideas">${up.map(line).join('')}${down.map(line).join('')}</div>`,
      );
  }
  const sm = ms.map(stats);
  h += stSec(
    'Month by month',
    `<div class="st-chart">${barChart({
      pick: ms,
      labels: tickLabel(ms),
      tips: ms.map((x) => mName(x)),
      h: 210,
      aria: 'Spending and income by month',
      series: [
        { k: 'sp', name: 'Spent', color: 'var(--fg)', vals: sm.map((x) => x.spent) },
        { k: 'in', name: 'Income', color: 'var(--income)', vals: sm.map((x) => x.income) },
      ],
      extra: (i) => {
        const b = sm[i].budget;
        return b > 0 ? `<div class="r"><span>Budget</span><span class="num">${money(b, false)}</span></div>` : '';
      },
    })}</div><div class="mkey"><span><i style="background:var(--fg)"></i>Spent</span><span><i style="background:var(--income)"></i>Income</span><span>Click a month to open it</span></div>`,
  );
  const top = Object.entries(A.cats)
    .filter(([, v]) => v > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6);
  h += stSec(
    'Where it went',
    `<div class="cll">${top
      .map(([k, v]) => {
        const c = catBy(k);
        const share = A.spent ? (v / A.spent) * 100 : 0;
        return `<button class="cl" data-a="catdetail" data-c="${esc(k)}"><span class="cl-n"><i class="dot" style="background:${c ? c.color : 'var(--c9)'}"></i>${esc(k)}</span><span class="cl-v num">${money(v / n, false)}<span class="sub">/mo</span></span><div class="pbar share"><i style="width:${share}%;background:${c ? c.color : 'var(--c9)'}"></i></div><span class="cl-s">${pct(share)} of spending · ${money(v, false)} total</span></button>`;
      })
      .join('')}</div>`,
    stLink('Trends', 'data-a="go" data-t="insights" data-i="trends"'),
  );
  if (bms.length)
    h += stSec(
      'Months on budget',
      `<div class="mstrip">${ms
        .map((ym) => {
          const s = stats(ym);
          const k = s.budget <= 0 ? 'nb' : s.spent <= s.budget ? 'ok' : 'bad';
          return `<button class="mcell ${k}" data-a="gomonth" data-ovr="m" data-m="${ym}" title="${mName(ym)}"><span>${mName(ym, true)}${ms[0].slice(0, 4) !== ms[ms.length - 1].slice(0, 4) ? ` ’${ym.slice(2, 4)}` : ''}</span><b class="num">${kfmt(s.spent)}</b></button>`;
        })
        .join(
          '',
        )}</div><div class="mkey"><span><i class="ok"></i>within budget</span><span><i class="bad"></i>over</span><span><i class="nb"></i>no budget</span></div>`,
    );
  return h;
}

/* ---------- dashboard building blocks ---------- */

function recentHTML(ms) {
  const set = new Set(ms);
  const list = data.txns
    .filter((t) => set.has(t.date.slice(0, 7)))
    .sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id)
    .slice(0, 7);
  if (!list.length) return `<div class="sub">No transactions yet.</div>`;
  return `<div class="rec">${list
    .map((t) => {
      const c = catBy(t.cat);
      return `<button class="recr" data-a="row" data-id="${t.id}"><i class="dot" style="background:${c ? c.color : 'var(--warn)'}"></i><span class="rd"><b>${esc(txTitle(t))}</b><span>${dName(t.date)} · ${esc(t.cat || 'needs a category')}</span></span>${amtHTML(t)}</button>`;
    })
    .join('')}</div>`;
}

function streakHTML() {
  const start = shiftMonth(ui.month, stats(ui.month).isCurrent ? -1 : 0);
  let n = 0,
    ym = start;
  while (n < 120) {
    const s = stats(ym);
    if (!(s.budget > 0) || s.spent > s.budget) break;
    n++;
    ym = shiftMonth(ym, -1);
  }
  return n >= 2 ? `<div class="streak"><b>${n} months in a row</b> on budget, up to ${mName(start)}.</div>` : '';
}

export function catRowHTML(c) {
  const left = c.budget - c.spent;
  return `<button class="crow" data-a="catdetail" data-c="${esc(c.name)}"><div class="top"><span class="name"><i class="dot" style="background:${c.color}"></i>${esc(c.name)}</span><span class="num">${money(c.spent)} <span class="sub">/ ${money(c.budget, false)}</span></span></div>${bar(c.spent, c.budget)}
   <span class="sub">${c.count} purchase${c.count === 1 ? '' : 's'} · ${c.budget <= 0 ? 'no budget' : left >= 0 ? money(left) + ' left' : '<span class="over">' + money(-left) + ' over</span>'}</span></button>`;
}

/** What each data-a button does. */
export const actions = {
  ovr({ el }) {
    ui.ovr = el.dataset.v;
    refresh();
  },
};
