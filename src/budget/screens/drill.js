// Tapping a month on a chart opens the transactions behind that number.
import { txRowHTML } from './activity.js';
import { catBy, isFixedCat, kindOfCat, kindOfTx, placeKey } from './calc.js';
import { chgPct } from './charts.js';
import { esc } from './dom.js';
import { dName, mName, mShort, money } from './format.js';
import { openOv } from './overlays.js';
import { data } from './state.js';

/* click a month on a chart → the transactions behind that number */
export function openDrill(sp) {
  openOv('drill', sp);
}

function drillTx(sp, ym) {
  const set = sp.cats ? new Set(sp.cats) : null;
  const kinds = sp.kinds || ['expense'];
  const q = sp.q ? sp.q.toLowerCase() : '';
  return data.txns
    .filter(
      (t) =>
        t.date.startsWith(sp.day && ym === sp.ym ? sp.day : ym) &&
        t.cat &&
        (set ? set.has(t.cat) : kinds.includes(kindOfTx(t))) &&
        (!q || placeKey(t).toLowerCase().includes(q)) &&
        (!sp.flexible || !isFixedCat(t.cat)) &&
        (!sp.max || (t.amount > 0 && t.amount < sp.max)),
    )
    .sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);
}

/** The day or month being looked at. */
const when = (sp) => (sp.day ? dName(sp.day) : mName(sp.ym));
const tsum = (l) => l.reduce((s, t) => s + t.amount, 0);
export function drillTitle(sp) {
  return (
    (sp.q
      ? sp.q + ' · '
      : sp.max
        ? 'Under ' + money(sp.max, false) + ' · '
        : sp.cats && sp.cats.length === 1
          ? sp.cats[0] + ' · '
          : '') + when(sp)
  );
}

function drillGroups(tx) {
  const by = {};
  tx.forEach((t) => (by[t.cat] = by[t.cat] || []).push(t));
  return Object.keys(by)
    .sort((a, b) => Math.abs(tsum(by[b])) - Math.abs(tsum(by[a])))
    .map((k) => {
      const c = catBy(k);
      const inc = kindOfCat(k) === 'income';
      const v = tsum(by[k]);
      return `<div class="mdiv"><button class="mlink" data-a="catdetail" data-c="${esc(k)}" title="Open ${esc(k)}"><i class="dot" style="background:${c ? c.color : 'var(--c9)'}"></i>${esc(k)} · ${by[k].length} ›</button><span class="num">${inc ? '+' : ''}${money(v)}</span></div><div class="list">${by[k].map((t) => txRowHTML(t, false)).join('')}</div>`;
    })
    .join('');
}

export function drillHTML(sp) {
  const tx = drillTx(sp, sp.ym);
  const both = !sp.cats && (sp.kinds || []).includes('income');
  const one = sp.cats && sp.cats.length === 1 ? sp.cats[0] : '';
  const spent = tsum(tx.filter((t) => kindOfTx(t) === 'expense')),
    inc = tsum(tx.filter((t) => kindOfTx(t) === 'income'));
  const ctx = sp.cmp ? drillTx(sp, sp.cmp) : null;
  const cspent = ctx ? tsum(ctx.filter((t) => kindOfTx(t) === 'expense')) : 0,
    cinc = ctx ? tsum(ctx.filter((t) => kindOfTx(t) === 'income')) : 0;
  const cells = both
    ? [
        ['Spent', money(spent)],
        ['Income', `<span class="incv">${money(inc)}</span>`],
        ['Left over', money(inc - spent)],
      ]
    : [
        [one ? 'Total' : "Total of what's shown", money(spent + inc)],
        ['Transactions', String(tx.length)],
      ].concat(ctx ? [[mShort(sp.cmp), `${money(cspent + cinc)} ${chgPct(spent + inc, cspent + cinc)}`]] : []);
  let h = `<div class="crumbs">${sp.cats && sp.cats.length > 1 ? `<span class="sub">${sp.cats.length} categories shown on the chart</span>` : ''}<span class="sp"></span>${sp.month ? `<button class="btn sm" data-a="go" data-t="overview" data-o="m" data-m="${sp.ym}">Open ${esc(mName(sp.ym))} overview</button>` : ''}<button class="btn sm" data-a="actopen" data-m="${sp.ym}"${one ? ` data-c="${esc(one)}"` : ''}>Open in Activity</button></div>`;
  h += `<div class="card trio">${cells.map(([l, v]) => `<div><span class="l">${l}</span><span class="v num">${v}</span></div>`).join('')}</div>`;
  if (ctx && both)
    h += `<div class="notebox">${esc(mName(sp.cmp))}: spent ${money(cspent)} ${chgPct(spent, cspent)}, income ${money(cinc)}.</div>`;
  h += `<div class="h4"><h3>${esc(when(sp))}</h3><span class="note">${tx.length} · tap one to edit</span></div>`;
  h += tx.length ? drillGroups(tx) : `<div class="card empty">Nothing here for ${esc(when(sp))}.</div>`;
  if (ctx) {
    h += `<div class="h4" style="margin-top:14px"><h3>Same in ${esc(mName(sp.cmp))}</h3><span class="note">${ctx.length}</span></div>`;
    h += ctx.length ? drillGroups(ctx) : `<div class="card empty">Nothing in ${esc(mName(sp.cmp))}.</div>`;
  }
  return h;
}

/** What each data-a button does. */
export const actions = {
  drillspec({ el }) {
    openDrill(JSON.parse(el.dataset.spec));
  },
};
