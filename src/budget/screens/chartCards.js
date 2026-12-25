// The charts themselves: what each one shows.
import {
  avg,
  catSpent,
  cumulative,
  curYm,
  expCats,
  hasData,
  isFixedCat,
  kindOfTx,
  median,
  paceText,
  rangeMonths,
  stats,
} from './calc.js';
import { barChart, chgPct, hiddenSet, legendHTML, lineChart, ovK, ovYears, overlaySel, tickLabel } from './charts.js';
import { esc, isPhone } from './dom.js';
import { openDrill } from './drill.js';
import { mName, mShort, money, pct, shiftMonth } from './format.js';
import { data, ui } from './state.js';

export const CHARTS = {
  cashflow: {
    title: 'Spending vs income',
    sub: () =>
      `${rangeMonths().length} months to ${mShort(ui.month)}${isPhone() ? '' : ' · click a month to see its transactions'}`,
    render(big) {
      const ms = rangeMonths();
      const sp = ms.map((ym) => stats(ym).spent),
        inc = ms.map((ym) => stats(ym).income),
        sv = ms.map((ym) => stats(ym).saved);
      const k = ovK('cashflow', ms),
        yl = k ? ovYears(ms, k) : '';
      const back = (ym) => shiftMonth(ym, -12 * k);
      const series = [{ k: 'sp', name: 'Spent', color: 'var(--fg)', vals: sp }];
      if (k)
        series.push({
          k: 'sp0',
          name: 'Spent · ' + yl,
          color: 'var(--fg)',
          op: 0.28,
          vals: ms.map((ym) => stats(back(ym)).spent),
        });
      series.push({ k: 'in', name: 'Income', color: 'var(--income)', vals: inc });
      if (k)
        series.push({
          k: 'in0',
          name: 'Income · ' + yl,
          color: 'var(--income)',
          op: 0.28,
          vals: ms.map((ym) => stats(back(ym)).income),
        });
      return (
        `<div class="chtools"><div class="legend"><span><b style="background:var(--fg)"></b>Spent</span><span><b style="background:var(--income)"></b>Income</span>${k ? `<span><b style="background:var(--fg);opacity:.28"></b>faded = ${esc(yl)}</span>` : ''}</div>${overlaySel('cashflow', ms)}</div>` +
        barChart({
          drill: (i) => openDrill({ ym: ms[i], kinds: ['expense', 'income'], month: true, cmp: k ? back(ms[i]) : '' }),
          labels: tickLabel(ms),
          tips: ms.map((x) => mName(x)),
          h: big ? 360 : 210,
          sel: k ? null : ms.indexOf(ui.month),
          aria: 'Spending and income by month',
          series,
          extra: (i) => {
            const net = inc[i] - sp[i] - sv[i];
            const rate = inc[i] > 0 ? ((inc[i] - sp[i]) / inc[i]) * 100 : null;
            const p = k ? stats(back(ms[i])).spent : 0;
            return `<div class="r"><span>Net after saving</span><span class="num">${money(net)}</span></div>${rate != null ? `<div class="r"><span>Savings rate</span><span class="num">${pct(rate)}</span></div>` : ''}${k && p ? `<div class="r"><span>Spent vs ${esc(mShort(back(ms[i])))}</span><span class="num">${chgPct(sp[i], p)}</span></div>` : ''}`;
          },
        })
      );
    },
  },
  cattrend: {
    title: 'Categories over time',
    sub: () => (isPhone() ? '' : 'Click a name to show or hide it, or a month to see its transactions'),
    render(big) {
      const ms = rangeMonths();
      let series = expCats()
        .map((c) => ({ k: c.name, name: c.name, color: c.color, vals: ms.map((ym) => catSpent(ym, c.name)) }))
        .filter((s) => s.vals.some((v) => v));
      if (!ui.hiddenInit && series.length) {
        ui.hiddenInit = true;
        const avgs = series.map((s) => avg(s.vals));
        const md = median(avgs);
        series.forEach((s, i) => {
          if (avgs[i] > Math.max(3 * md, 1)) hiddenSet('cattrend').add(s.k);
        });
      }
      if (!series.length) return `<div class="sub">No spending in this period.</div>`;
      // a dozen lines can't be told apart on a phone: one category at a time there, all of them full screen
      const one = isPhone() && !big;
      // what someone decides on day by day comes first, then the fixed bills
      const names = [...series].sort((a, b) => +isFixedCat(a.k) - +isFixedCat(b.k) || avg(b.vals) - avg(a.vals));
      if (one) series = [names.find((s) => s.k === ui.focusCat) || names[0]];
      const k = ovK('cattrend', ms),
        yl = k ? ovYears(ms, k) : '';
      const back = (ym) => shiftMonth(ym, -12 * k);
      const all = k
        ? series.concat(
            series.map((s) => ({
              k: s.k + '|prev',
              of: s.k,
              name: s.name + ' · ' + yl,
              color: s.color,
              dash: true,
              w: 1.4,
              vals: ms.map((ym) => catSpent(back(ym), s.k)),
            })),
          )
        : series;
      return (
        `<div class="chtools">${
          one
            ? `<div class="lg one" role="group" aria-label="Category">${names.map((s) => `<button data-a="chartfocus" data-c="${esc(s.k)}" aria-pressed="${s.k === series[0].k}"><i class="dot" style="background:${s.color}"></i>${esc(s.name)}</button>`).join('')}</div>`
            : legendHTML(
                'cattrend',
                series,
                `<button class="lgx" data-a="lgall" data-key="cattrend">All</button><button class="lgx" data-a="lgnone" data-key="cattrend">None</button>`,
              )
        }${overlaySel('cattrend', ms)}</div>` +
        (k ? `<p class="sub" style="margin:-4px 0 10px">Dashed lines = the same months in ${esc(yl)}</p>` : '') +
        lineChart({
          key: one ? undefined : 'cattrend',
          area: one && !k,
          labels: tickLabel(ms),
          tips: ms.map((x) => mName(x)),
          series: all,
          h: big ? 380 : 230,
          aria: 'Spending by category over time',
          drill: (i, hl, vis) => {
            const names = hl ? [String(hl).replace(/\|prev$/, '')] : [...new Set(vis.map((s) => s.of || s.k))];
            openDrill({ ym: ms[i], cats: names, cmp: k ? back(ms[i]) : '' });
          },
        })
      );
    },
  },
  pace: {
    title: "This month's pace",
    sub: () => paceText(),
    render(big) {
      const ym = ui.month,
        st = stats(ym),
        dim = st.dim;
      const labels = Array.from({ length: dim }, (_, i) => String(i + 1));
      const today = st.isCurrent ? +data.today.slice(8) : dim;
      const pm = shiftMonth(ym, -1),
        ly = shiftMonth(ym, -12);
      const series = [
        {
          k: 'cur',
          name: mShort(ym),
          color: 'var(--accent)',
          vals: cumulative(ym, dim).map((v, i) => (i < today ? v : null)),
          w: 2.6,
        },
      ];
      if (hasData(pm))
        series.push({ k: 'pm', name: mShort(pm), color: 'var(--chart-muted)', vals: cumulative(pm, dim), w: 2 });
      if (hasData(ly))
        series.push({ k: 'ly', name: mShort(ly), color: 'var(--c2)', vals: cumulative(ly, dim), w: 1.6 });
      if (st.budget > 0)
        series.push({
          k: 'bud',
          name: 'Even budget pace',
          color: 'var(--fg)',
          vals: labels.map((_, i) => (st.budget * (i + 1)) / dim),
          dash: true,
          w: 1.3,
        });
      return (
        legendHTML('pace', series) +
        lineChart({
          key: 'pace',
          labels,
          tips: labels.map((d) => mName(ym, true) + ' ' + d),
          series,
          h: big ? 360 : 220,
          aria: 'Cumulative spending this month',
        })
      );
    },
  },
  dow: {
    title: 'Flexible spending by weekday',
    sub: () => 'Average per day · rent and debt payments left out',
    render(big) {
      const ms = new Set(rangeMonths());
      const sum = Array(7).fill(0),
        days = Array(7).fill(0);
      ms.forEach((ym) => {
        const [y, m] = ym.split('-').map(Number);
        const dim = new Date(y, m, 0).getDate();
        const lim = ym === curYm() ? +data.today.slice(8) : ym > curYm() ? 0 : dim;
        for (let d = 1; d <= lim; d++) days[new Date(y, m - 1, d).getDay()]++;
      });
      data.txns.forEach((t) => {
        if (ms.has(t.date.slice(0, 7)) && kindOfTx(t) === 'expense' && t.amount > 0 && !isFixedCat(t.cat))
          sum[new Date(t.date + 'T12:00:00').getDay()] += t.amount;
      });
      const order = [1, 2, 3, 4, 5, 6, 0],
        names = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
        full = ['Sundays', 'Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays'];
      const vals = order.map((d) => (days[d] ? sum[d] / days[d] : 0));
      return barChart({
        labels: order.map((d) => names[d]),
        tips: order.map((d) => full[d]),
        h: big ? 320 : 190,
        start: vals.indexOf(Math.max(...vals)),
        aria: 'Average spending by weekday',
        series: [{ k: 'd', name: 'Average', color: 'var(--c6)', vals }],
      });
    },
  },
  srate: {
    title: 'Savings rate',
    sub: () => "Share of income you didn't spend",
    render(big) {
      const ms = rangeMonths();
      const vals = ms.map((ym) => {
        const s = stats(ym);
        return s.income > 0 ? ((s.income - s.spent) / s.income) * 100 : null;
      });
      if (!vals.some((v) => v != null)) return `<div class="sub">No income logged in this period.</div>`;
      return lineChart({
        labels: tickLabel(ms),
        tips: ms.map((x) => mName(x)),
        h: big ? 320 : 190,
        yfmt: pct,
        tfmt: pct,
        area: true,
        aria: 'Savings rate by month',
        series: [{ k: 'r', name: 'Savings rate', color: 'var(--accent)', vals, w: 2.2 }],
      });
    },
  },
};
