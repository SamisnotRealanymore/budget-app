// Insights: trends, comparisons, patterns and ways to spend less.
import {
  SMALL,
  agg,
  avg,
  catBy,
  catSpent,
  curYm,
  expCats,
  firstYm,
  fullMonthsBefore,
  genericBank,
  hasData,
  isFixedCat,
  isNeedGroup,
  kindOfTx,
  median,
  placeKey,
  rangeMonths,
  stats,
  totals,
} from './calc.js';
import { chartCard } from './charts.js';
import { esc } from './dom.js';
import { mName, mShort, money, monthsBack, shiftMonth } from './format.js';
import { refresh } from './shell.js';
import { data, ui } from './state.js';

/* ================= What's changed: patterns that are hard to see by eye =================
   Looks at the last 6 full months (3 recent vs 3 before) plus this month so far. Only non-essential
   categories get flagged; rent, groceries, bills, debt, transport and health are context, never "cut this". */
const isEssential = (n) => {
  const c = catBy(n);
  return (
    !!c &&
    (isFixedCat(n) ||
      isNeedGroup(c.group) ||
      /grocer|phone|bill|utilit|insur|internet|hydro|transport|transit|health|medic|pharm|tuition/i.test(n))
  );
};
let changesCache = null;
function spendingChanges() {
  if (changesCache && changesCache.at === totals) return changesCache;
  const R = curYm(),
    F = fullMonthsBefore(R, 6),
    L3 = F.slice(3),
    P3 = F.slice(0, 3),
    n = F.filter(hasData).length;
  const out = { at: agg(), F, n, flags: [], ess: [], down: [] };
  if (n < 4) return (changesCache = out);
  const day = +data.today.slice(8),
    pm = shiftMonth(R, -1),
    win = new Set(F.concat([R]));
  const mer = {},
    wd = {},
    small = {},
    smallAmt = {};
  data.txns.forEach((t) => {
    const ym = t.date.slice(0, 7);
    if (!win.has(ym) || kindOfTx(t) !== 'expense' || t.amount <= 0) return;
    const k = placeKey(t);
    if (k && !genericBank(k)) {
      const key = t.cat + '|' + k.toLowerCase();
      const o = mer[key] || (mer[key] = { name: k, cat: t.cat, by: {}, amts: {} });
      o.by[ym] = (o.by[ym] || 0) + t.amount;
      (o.amts[ym] = o.amts[ym] || []).push(t.amount);
    }
    if (ym === R) return;
    const w = wd[t.cat] || (wd[t.cat] = { n: 0, amt: 0, fs: 0 });
    const dw = new Date(t.date + 'T12:00:00').getDay();
    w.n++;
    w.amt += t.amount;
    if (dw === 5 || dw === 6) w.fs += t.amount;
    if (t.amount < SMALL && !isEssential(t.cat)) {
      small[ym] = (small[ym] || 0) + 1;
      smallAmt[ym] = (smallAmt[ym] || 0) + t.amount;
      const sc = small[t.cat + '|'] || (small[t.cat + '|'] = {});
      sc[ym] = (sc[ym] || 0) + 1;
    }
  });
  const cnt = (ym, c) => agg()[ym]?.cnt[c] || 0,
    mAvg = (o, ms) => avg(ms.map((ym) => o.by[ym] || 0));
  expCats().forEach((c) => {
    const nm = c.name,
      E = isEssential(nm);
    const v = F.map((ym) => catSpent(ym, nm));
    const a3 = avg(v.slice(3)),
      p3 = avg(v.slice(0, 3)),
      d = a3 - p3;
    const rising =
      (p3 > 0 && a3 > p3 * 1.2 && d >= 20) || (p3 < 5 && a3 >= 40 && v.slice(3).filter((x) => x > 0).length >= 2);
    if (rising && E) out.ess.push({ c, a3, p3 });
    else if (rising) {
      const run = v[3] > 0 && v[3] < v[4] && v[4] < v[5];
      const n3 = avg(L3.map((ym) => cnt(ym, nm))),
        np = avg(P3.map((ym) => cnt(ym, nm))),
        t3 = n3 ? a3 / n3 : 0,
        tp = np ? p3 / np : 0;
      let why = '';
      if (np >= 1 && n3 >= np * 1.25 && t3 <= tp * 1.15)
        why = `You're going more often: about ${Math.round(n3)} times a month vs ${Math.round(np)}, at roughly ${money(t3, false)} each.`;
      else if (np >= 1 && t3 >= tp * 1.2 && n3 <= np * 1.15)
        why = `Each purchase got bigger: about ${money(t3, false)} vs ${money(tp, false)}, same number of times.`;
      else if (np >= 1)
        why = `Both went up: ${Math.round(np)} → ${Math.round(n3)} times a month, ${money(tp, false)} → ${money(t3, false)} each.`;
      const top = Object.values(mer)
        .filter((o) => o.cat === nm)
        .map((o) => ({ o, d: mAvg(o, L3) - mAvg(o, P3) }))
        .sort((x, y) => y.d - x.d)[0];
      const store = top && top.d >= 15 && top.d >= d * 0.5 ? top : null;
      out.flags.push({
        type: 'up',
        c,
        score: d * 12,
        title: run
          ? `${nm} has gone up 3 months in a row`
          : p3 >= 5
            ? `${nm} is up ${Math.round((d / p3) * 100)}%`
            : `${nm} is new spending`,
        nums: run
          ? v
              .slice(3)
              .map((x) => money(x, false))
              .join(' → ')
          : `${money(p3, false)} → ${money(a3, false)} a month`,
        lines: [
          why,
          store
            ? `Mostly ${esc(store.o.name)}: ${money(mAvg(store.o, P3), false)} → ${money(mAvg(store.o, L3), false)} a month.`
            : '',
        ].filter(Boolean),
        drill: { ym: F[5], cats: [nm], cmp: F[2] },
      });
    } else if (!E && p3 >= 40 && a3 < p3 * 0.75) out.down.push({ c, a3, p3 });
    if (!E && day >= 3 && day < 28) {
      const upTo = (ym) =>
        data.txns
          .filter((t) => t.cat === nm && t.date.startsWith(ym) && +t.date.slice(8) <= day)
          .reduce((s, t) => s + t.amount, 0);
      const cur = upTo(R),
        prev = upTo(pm);
      if (cur - prev >= 25 && cur > prev * 1.4 && !out.flags.some((f) => f.c === c))
        out.flags.push({
          type: 'now',
          c,
          score: (cur - prev) * 6,
          title: `${nm} is running ahead of last month`,
          nums: `${money(cur, false)} by day ${day} vs ${money(prev, false)} at this point in ${mName(pm, true)}`,
          lines: [],
          drill: { ym: R, cats: [nm], cmp: pm },
        });
    }
  });
  Object.values(mer).forEach((o) => {
    const c = catBy(o.cat);
    if (!c) return;
    const has = (ym) => (o.by[ym] || 0) > 0;
    if (!isEssential(o.cat) && L3.every(has) && !P3.some(has)) {
      const vals = L3.map((ym) => o.by[ym]);
      if (Math.max(...vals) <= Math.min(...vals) * 1.25) {
        const m = median(vals);
        out.flags.push({
          type: 'newrec',
          c,
          score: m * 12,
          title: `New repeat charge: ${o.name}`,
          nums: `about ${money(m)} a month since ${mName(L3[0], true)}`,
          lines: [`${money(m * 12, false)} a year if it keeps going. Still using it?`],
          drill: { ym: F[5], cats: [o.cat], q: o.name },
        });
      }
    }
    const one = F.filter((ym) => (o.amts[ym] || []).length === 1).map((ym) => o.amts[ym][0]);
    const bills = /phone|bill|utilit|insur|internet|hydro|subscri|membership|gym|streaming/i.test(o.cat);
    if (
      one.length >= 4 &&
      F.slice(4).every(has) &&
      (bills || !isEssential(o.cat)) &&
      (() => {
        const e = one.slice(0, -2);
        return Math.max(...e) <= Math.min(...e) * 1.06;
      })()
    ) {
      const old = median(one.slice(0, -2)),
        nw = one[one.length - 1];
      if (nw > old * 1.04 && nw - old >= 1)
        out.flags.push({
          type: 'price',
          c,
          score: (nw - old) * 12,
          title: `${o.name} costs more now`,
          nums: `${money(old)} → ${money(nw)} a month`,
          lines: [`Same charge, ${money((nw - old) * 12, false)} more a year.`],
          drill: { ym: F[5], cats: [o.cat], q: o.name },
        });
    }
  });
  const s3 = avg(L3.map((ym) => small[ym] || 0)),
    sp = avg(P3.map((ym) => small[ym] || 0)),
    sa3 = avg(L3.map((ym) => smallAmt[ym] || 0)),
    sap = avg(P3.map((ym) => smallAmt[ym] || 0));
  /* skip if one category already flagged explains most of the jump (no double counting) */
  const explained = out.flags.some(
    (f) =>
      f.type === 'up' &&
      (() => {
        const sc = small[f.c.name + '|'] || {};
        return avg(L3.map((ym) => sc[ym] || 0)) - avg(P3.map((ym) => sc[ym] || 0)) >= (s3 - sp) * 0.7;
      })(),
  );
  if (!explained && s3 >= sp * 1.3 && s3 - sp >= 4)
    out.flags.push({
      type: 'small',
      c: { name: '', color: 'var(--c9)' },
      score: Math.max(0, sa3 - sap) * 12,
      title: 'Small purchases are piling up',
      nums: `${Math.round(sp)} → ${Math.round(s3)} a month under ${money(SMALL, false)}`,
      lines: [`Each one is tiny; together it's ${money(sa3, false)} a month now vs ${money(sap, false)}.`],
      drill: { ym: F[5], kinds: ['expense'], max: SMALL },
    });
  Object.entries(wd)
    .filter(([nm, w]) => catBy(nm) && !isEssential(nm) && w.n >= 8 && w.fs / w.amt >= 0.6)
    .sort((a, b) => b[1].amt - a[1].amt)
    .slice(0, 2)
    .forEach(([nm, w]) =>
      out.flags.push({
        type: 'when',
        c: catBy(nm),
        score: 0,
        title: `${nm} is mostly a weekend thing`,
        nums: `${Math.round((w.fs / w.amt) * 100)}% of it on Fridays and Saturdays`,
        lines: ["That's 2 days out of 7, so that's where a limit would actually bite."],
        drill: { ym: F[5], cats: [nm] },
      }),
    );
  out.flags = out.flags.filter((f) => f.c).sort((a, b) => b.score - a.score);
  return (changesCache = out);
}

function flagHTML(f) {
  return `<button class="idea" data-a="drillspec" data-spec="${esc(JSON.stringify(f.drill))}"><i class="dot" style="background:${f.c.color}"></i><span><b>${esc(f.title)}</b><span>${f.nums}</span>${f.lines.map((l) => `<span>${l}</span>`).join('')}</span><span class="amt num">${f.score >= 12 ? `+${money(f.score, false)}<small>/yr</small>` : ''}</span></button>`;
}

function insChanges() {
  const r = spendingChanges();
  if (r.n < 4)
    return `<div class="card empty">This needs about 4 months of history to spot patterns. You have ${r.n} so far.</div>`;
  let h = `<p class="sub" style="margin:0">${mShort(r.F[3])} – ${mShort(r.F[5])} compared with the 3 months before, plus ${mName(curYm())} so far. The $/yr is how much more each one costs you if it keeps going. Rent, groceries, bills, debt, transport and health aren't flagged.</p>`;
  h += `<div class="h4"><h3>Worth a look</h3><span class="note">${r.flags.length} · biggest yearly impact first · tap for transactions</span></div>`;
  h += r.flags.length
    ? `<div class="ideas">${r.flags.map(flagHTML).join('')}</div>`
    : `<div class="card empty">Nothing non-essential has crept up lately.</div>`;
  const rows = (list, dir) =>
    `<div class="card">${list.map((x) => `<button class="ins insb" data-a="catdetail" data-c="${esc(x.c.name)}"><span class="t"><span><i class="dot" style="background:${x.c.color};margin-right:6px"></i>${esc(x.c.name)}</span><span class="num ${dir}">${money(x.p3, false)} → ${money(x.a3, false)}<span class="sub">/mo</span></span></span></button>`).join('')}</div>`;
  if (r.ess.length)
    h +=
      `<div class="h4"><h3>Essentials that went up</h3><span class="note">not something to cut, just so you know</span></div>` +
      rows(r.ess, 'up');
  if (r.down.length)
    h +=
      `<div class="h4"><h3>Going down</h3><span class="note">recent 3 months vs the 3 before</span></div>` +
      rows(r.down, 'down');
  return h;
}

export function rangeChips() {
  const R = [
    [3, '3M'],
    [6, '6M'],
    [12, '1Y'],
    [24, '2Y'],
    [48, '4Y'],
    ['all', 'All'],
  ];
  return `<div class="scope" role="group" aria-label="Time range">${R.map(([v, l]) => `<button class="chip" aria-pressed="${ui.range === v}" data-a="range" data-r="${v}">${l}</button>`).join('')}</div>`;
}

export function renderInsights() {
  const segs = [
    ['trends', 'Trends'],
    ['save', "What's changed"],
    ['compare', 'Compare'],
    ['patterns', 'Patterns'],
  ];
  const h = `<div class="seg" role="tablist">${segs.map(([k, l]) => `<button role="tab" aria-selected="${ui.ins === k}" data-a="ins" data-v="${k}">${l}</button>`).join('')}</div>`;
  return (
    h + ({ trends: insTrends, compare: insCompare, patterns: insPatterns, save: insChanges }[ui.ins] || insTrends)()
  );
}

function insTrends() {
  let h = rangeChips() + chartCard('cashflow') + chartCard('cattrend');
  const series = expCats()
    .map((c) => {
      const vals = monthsBack(ui.month, 12).map((ym) => catSpent(ym, c.name));
      const act = vals.filter((v) => v > 0);
      return { c, vals, avg: avg(act) };
    })
    .filter((x) => x.vals.some((v) => v > 0));
  h += `<div class="h4"><h3>Every category, last 12 months</h3><span class="note">avg counts months with spending</span></div><div class="card clist">`;
  series
    .sort((a, b) => b.vals[11] - a.vals[11])
    .forEach((x) => {
      const last = x.vals[11],
        diff = x.avg > 0 ? (last - x.avg) / x.avg : 0;
      h += `<button class="crow" data-a="catdetail" data-c="${esc(x.c.name)}"><div class="sparkrow"><div><span class="name"><i class="dot" style="background:${x.c.color}"></i>${esc(x.c.name)}</span><span class="sub">avg ${money(x.avg, false)}/mo${x.avg > 0.01 ? ` · ${mName(ui.month, true)} <span class="${diff > 0.05 ? 'up' : diff < -0.05 ? 'down' : ''}">${diff >= 0 ? '+' : ''}${Math.round(diff * 100)}%</span> vs avg` : ''}</span></div>${spark(x.vals, x.c.color)}</div></button>`;
    });
  if (!series.length) h += `<div class="empty">Not enough history yet.</div>`;
  return h + `</div>`;
}

function spark(vals, color) {
  const W = 120,
    H = 34,
    max = Math.max(1, ...vals);
  const y = (v) => (H - (Math.max(0, v) / max) * H * 0.85 - 2).toFixed(1);
  const pts = vals.map((v, i) => `${((i / 11) * W).toFixed(1)},${y(v)}`);
  return `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" style="overflow:visible;flex:none"><polyline points="${pts.join(' ')}" fill="none" style="stroke:${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><circle cx="${W}" cy="${y(vals[11])}" r="3" style="fill:${color}"/></svg>`;
}

export function sumMonths(ms, avgIt, cut) {
  const r = { spent: 0, income: 0, saved: 0, cats: {}, n: ms.length, has: ms.some(hasData) };
  if (cut) {
    const set = new Set(ms);
    data.txns.forEach((t) => {
      const ym = t.date.slice(0, 7);
      if (!set.has(ym) || !t.cat) return;
      if (cut[ym] && +t.date.slice(8) > cut[ym]) return;
      const k = kindOfTx(t);
      if (k === 'expense') {
        r.spent += t.amount;
        r.cats[t.cat] = (r.cats[t.cat] || 0) + t.amount;
      } else if (k === 'income') r.income += t.amount;
      else if (k === 'savings') r.saved += t.amount;
    });
  } else
    ms.forEach((ym) => {
      const st = stats(ym);
      r.spent += st.spent;
      r.income += st.income;
      r.saved += st.saved;
      Object.values(st.cats).forEach((c) => {
        r.cats[c.name] = (r.cats[c.name] || 0) + c.spent;
      });
    });
  if (avgIt && ms.length) {
    const k = ms.filter(hasData).length || 1;
    r.spent /= k;
    r.income /= k;
    r.saved /= k;
    for (const c in r.cats) r.cats[c] /= k;
  }
  return r;
}

const cmpYr = () => {
  const own = +ui.month.slice(0, 4);
  return ui.cmpYear && ui.cmpYear !== own ? ui.cmpYear : own - 1;
};
function cmpYears() {
  const own = +ui.month.slice(0, 4),
    f = +firstYm().slice(0, 4),
    out = [];
  for (let y = Math.max(own, +curYm().slice(0, 4)); y >= Math.min(f, own - 1); y--) if (y !== own) out.push(y);
  return out;
}

function cmpSpec() {
  const m = ui.month,
    Y = cmpYr(),
    inY = (ym) => Y + ym.slice(4);
  switch (ui.cmp) {
    case 'lastmonth':
      return { a: [m], b: [shiftMonth(m, -1)], al: mShort(m), bl: mShort(shiftMonth(m, -1)) };
    case 'avg3':
      return { a: [m], b: fullMonthsBefore(m, 3), avgB: true, al: mShort(m), bl: '3-month average' };
    case 'avg12':
      return { a: [m], b: fullMonthsBefore(m, 12), avgB: true, al: mShort(m), bl: '12-month average' };
    case 'ytd': {
      const y = +m.slice(0, 4),
        mo = +m.slice(5, 7);
      const a = Array.from({ length: mo }, (_, i) => y + '-' + String(i + 1).padStart(2, '0'));
      const b = a.map(inY);
      return { a, b, al: `Jan–${mName(m, true)} ${y}`, bl: `Jan–${mName(m, true)} ${Y}`, ah: String(y), bh: String(Y) };
    }
    case 'pick': {
      const A = ui.cmpA || m,
        B = ui.cmpB || shiftMonth(A, -1);
      return { a: [A], b: [B], al: mShort(A), bl: mShort(B) };
    }
    default:
      return { a: [m], b: [inY(m)], al: mShort(m), bl: mShort(inY(m)) };
  }
}

function insCompare() {
  const modes = [
    ['year', 'Same month, another year'],
    ['lastmonth', 'Last month'],
    ['avg3', '3-month average'],
    ['avg12', '12-month average'],
    ['ytd', 'Year to date'],
    ['pick', 'Pick two months'],
  ];
  const sp = cmpSpec();
  const lastA = sp.a[sp.a.length - 1];
  const live = lastA === curYm() && !sp.avgB && sp.b[sp.b.length - 1] < lastA;
  const day = +data.today.slice(8);
  let cutB = null;
  if (live) {
    cutB = {};
    cutB[sp.b[sp.b.length - 1]] = day;
  }
  const A = sumMonths(sp.a),
    B = sumMonths(sp.b, sp.avgB, cutB);
  let h = `<div class="scope" role="group" aria-label="Compare with">${modes.map(([k, l]) => `<button class="chip" aria-pressed="${ui.cmp === k || (k === 'year' && ui.cmp === 'lastyear')}" data-a="cmp" data-v="${k}">${l}</button>`).join('')}</div>`;
  if (ui.cmp === 'year' || ui.cmp === 'lastyear' || ui.cmp === 'ytd')
    h += `<label class="ovsel" style="margin:0"><span>Compare with</span><select id="cmpyear" aria-label="Year to compare with">${cmpYears()
      .map((y) => `<option ${y === cmpYr() ? 'selected' : ''}>${y}</option>`)
      .join('')}</select></label>`;
  if (ui.cmp === 'pick')
    h += `<div class="row2"><label class="ovsel" style="margin:0"><span>Month</span><input type="month" id="cmpa" value="${sp.a[0]}"></label><label class="ovsel" style="margin:0"><span>vs</span><input type="month" id="cmpb" value="${sp.b[0]}"></label></div>`;
  h += `<p class="sub" style="margin:-6px 0 0">${esc(sp.al)} compared with ${esc(sp.bl)}${live ? `, both up to day ${day} so it's a fair match` : lastA === curYm() ? ` (this month is still in progress)` : ''}.${ui.cmp === 'pick' ? '' : ' Change the month from ☰.'}</p>`;
  if (!B.has)
    return (
      h +
      `<div class="card empty">No transactions for ${esc(sp.bl)} yet. Once you import past statements, this fills in.</div>`
    );
  const kpi = (l, a, b, goodUp) => {
    const d = a - b;
    const p = b ? (d / Math.abs(b)) * 100 : null;
    const cls = Math.abs(d) < 1 ? '' : d > 0 === goodUp ? 'down' : 'up';
    return `<div class="card stat"><span class="l">${l}</span><span class="v">${money(a, false)}</span><span class="s">vs ${money(b, false)} · <span class="${cls}">${d >= 0 ? '+' : '−'}${money(Math.abs(d), false)}${p != null && isFinite(p) ? ` (${d >= 0 ? '+' : ''}${Math.round(p)}%)` : ''}</span></span></div>`;
  };
  h += `<div class="kpis">${kpi('Spent', A.spent, B.spent, false)}${kpi('Income', A.income, B.income, true)}${kpi('Saved to goals', A.saved, B.saved, true)}</div>`;
  const rows = expCats()
    .map((c) => ({ c, a: A.cats[c.name] || 0, b: B.cats[c.name] || 0 }))
    .filter((r) => r.a || r.b)
    .map((r) => ({ ...r, d: r.a - r.b }))
    .sort((x, y) => Math.abs(y.d) - Math.abs(x.d));
  const mx = Math.max(1, ...rows.map((r) => Math.abs(r.d)));
  h +=
    `<div class="h4"><h3>By category</h3><span class="note">biggest changes first</span></div><div class="card tablewrap"><table class="mt"><tr><th>Category</th><th>${esc(sp.ah || mName(sp.a[0], true) + ' ’' + sp.a[0].slice(2, 4))}</th><th>${esc(sp.avgB ? 'Avg' : sp.bh || mName(sp.b[0], true) + ' ’' + sp.b[0].slice(2, 4))}</th><th>Change</th><th></th></tr>` +
    rows
      .map((r) => {
        const w = (Math.abs(r.d) / mx) * 50;
        return `<tr class="click" data-a="catdetail" data-c="${esc(r.c.name)}"><td><i class="dot" style="background:${r.c.color};margin-right:6px"></i>${esc(r.c.name)}</td><td class="num">${money(r.a, false)}</td><td class="num">${money(r.b, false)}</td><td class="num ${r.d > 0.5 ? 'up' : r.d < -0.5 ? 'down' : ''}">${r.d >= 0 ? '+' : '−'}${money(Math.abs(r.d), false)}</td><td><span class="dbar"><i style="${r.d >= 0 ? `left:50%;width:${w}%;background:var(--danger)` : `right:50%;width:${w}%;background:var(--accent)`}"></i></span></td></tr>`;
      })
      .join('') +
    `</table></div>`;
  return h;
}

function placesIn(ms) {
  const set = new Set(ms);
  const m = {};
  data.txns.forEach((t) => {
    if (!set.has(t.date.slice(0, 7)) || kindOfTx(t) !== 'expense' || t.amount <= 0) return;
    const k = placeKey(t);
    if (!k || genericBank(k)) return;
    const key = k.toLowerCase();
    const o = m[key] || (m[key] = { name: k, total: 0, n: 0, cats: {} });
    o.total += t.amount;
    o.n++;
    o.cats[t.cat] = (o.cats[t.cat] || 0) + 1;
  });
  return Object.values(m).sort((a, b) => b.total - a.total);
}

function recurring() {
  const ms = monthsBack(curYm(), 5);
  const set = new Set(ms);
  const m = {};
  data.txns.forEach((t) => {
    if (!set.has(t.date.slice(0, 7)) || kindOfTx(t) !== 'expense' || t.amount <= 0) return;
    const k = placeKey(t);
    if (!k || genericBank(k)) return;
    const key = k.toLowerCase();
    const o = m[key] || (m[key] = { name: k, cat: t.cat, by: {} });
    o.by[t.date.slice(0, 7)] = (o.by[t.date.slice(0, 7)] || 0) + t.amount;
  });
  return Object.values(m)
    .map((o) => {
      const vals = Object.values(o.by);
      const full = fullMonthsBefore(curYm(), 4).filter((ym) => o.by[ym]).length;
      const mn = Math.min(...vals),
        mx = Math.max(...vals);
      return { ...o, months: full, monthly: median(vals), steady: mx <= mn * 1.6 };
    })
    .filter((o) => o.months >= 3 && o.steady)
    .sort((a, b) => b.monthly - a.monthly);
}

function smallStats() {
  const cur = curYm();
  let n = 0,
    tot = 0;
  const per = {};
  data.txns.forEach((t) => {
    if (kindOfTx(t) !== 'expense' || t.amount <= 0 || t.amount >= SMALL) return;
    const ym = t.date.slice(0, 7);
    per[ym] = (per[ym] || 0) + t.amount;
    if (ym === cur) {
      n++;
      tot += t.amount;
    }
  });
  const past = fullMonthsBefore(cur, 6).map((ym) => per[ym] || 0);
  return { n, tot, avg: avg(past) };
}

function insPatterns() {
  let h =
    chartCard('pace') +
    rangeChips() +
    `<div class="gridcards">${chartCard('dow')}${chartCard('srate')}</div><div class="gridcards"><div class="col">`;
  const pl = placesIn(rangeMonths()).slice(0, 10);
  h += `<div class="h4"><h3>Where your money goes</h3><span class="note">top places, ${rangeMonths().length} months</span></div>`;
  h += pl.length
    ? `<div class="card tablewrap"><table class="mt"><tr><th>Place</th><th>Visits</th><th>Avg</th><th>Total</th></tr>${pl.map((p) => `<tr class="click" data-a="searchfor" data-q="${esc(p.name)}"><td>${esc(p.name)}</td><td class="num">${p.n}</td><td class="num">${money(p.total / p.n, false)}</td><td class="num">${money(p.total, false)}</td></tr>`).join('')}</table></div>`
    : `<div class="card empty">Not enough named purchases yet.</div>`;
  h += `</div><div class="col">`;
  const rc = recurring();
  const rtot = rc.reduce((s, r) => s + r.monthly, 0);
  h += `<div class="h4"><h3>Recurring charges</h3><span class="note num">${money(rtot, false)}/mo · ${money(rtot * 12, false)}/yr</span></div>`;
  h += rc.length
    ? `<div class="card tablewrap"><table class="mt"><tr><th>Charge</th><th>Monthly</th><th>Yearly</th></tr>${rc.map((r) => `<tr class="click" data-a="searchfor" data-q="${esc(r.name)}"><td>${esc(r.name)} <span class="sub">${esc(r.cat || '')}</span></td><td class="num">${money(r.monthly)}</td><td class="num">${money(r.monthly * 12, false)}</td></tr>`).join('')}</table></div>`
    : `<div class="card empty">No repeating charges found in the last few months.</div>`;
  h += `</div></div>`;
  const sm = smallStats();
  h += `<div class="h4"><h3>Small purchases</h3><span class="note">under ${money(SMALL, false)} each</span></div><div class="kpis"><div class="card stat"><span class="l">This month</span><span class="v">${money(sm.tot, false)}</span><span class="s">${sm.n} purchases</span></div><div class="card stat"><span class="l">Usual month</span><span class="v">${money(sm.avg, false)}</span><span class="s">last 6 months</span></div><div class="card stat"><span class="l">Per year</span><span class="v">${money(sm.avg * 12, false)}</span><span class="s">at that rate</span></div></div>`;
  return h;
}

/** What each data-a button does. */
export const actions = {
  ins({ el }) {
    ui.ins = el.dataset.v;
    refresh();
  },
  'ins-save'() {
    ui.tab = 'insights';
    ui.ins = 'save';
    refresh();
    window.scrollTo(0, 0);
  },
  cmp({ el }) {
    ui.cmp = el.dataset.v;
    refresh();
  },
  range({ el }) {
    ui.range = el.dataset.r === 'all' ? 'all' : +el.dataset.r;
    refresh();
  },
};

/** What each data-a field, or #id field, does when changed. */
export const changes = {
  '#cmpyear'({ el }) {
    ui.cmpYear = +el.value;
    refresh();
  },
  '#cmpa'({ el }) {
    if (!el.value) return;
    ui.cmpA = el.value;
    refresh();
  },
  '#cmpb'({ el }) {
    if (!el.value) return;
    ui.cmpB = el.value;
    refresh();
  },
};
