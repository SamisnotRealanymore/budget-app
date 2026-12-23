// Activity: the list of transactions, its filters, and picking several at once.
import { catBy, genericBank, isIn, kindOfTx, quickFor, transferHint, txTitle } from './calc.js';
import { askConfirm } from './confirm.js';
import { $, esc, tile } from './dom.js';
import { setCats } from './editor.js';
import { dName, mName, mShort, money, shiftMonth } from './format.js';
import { closeLayer, closeOv } from './overlays.js';
import { openPicker } from './picker.js';
import { refresh } from './shell.js';
import { PAGE_SIZE, data, ui } from './state.js';
import { commit } from './sync.js';

export function amtHTML(t) {
  const k = kindOfTx(t);
  if (k === 'income')
    return t.amount < 0
      ? `<span class="amt">−${money(-t.amount)}</span>`
      : `<span class="amt inc">+${money(t.amount)}</span>`;
  if (k === 'transfer') return `<span class="amt xfer">⇄ ${money(Math.abs(t.amount))}</span>`;
  if (k === 'side') return `<span class="amt xfer">−${money(t.amount)}</span>`;
  if (k === 'savings')
    return `<span class="amt xfer">${t.amount < 0 ? 'from goal ' : 'to goal '}${money(Math.abs(t.amount))}</span>`;
  if (t.amount < 0) return `<span class="amt inc">+${money(-t.amount)} back</span>`;
  if (!t.cat && t.notes === 'Money in') return `<span class="amt inc">+${money(t.amount)}</span>`;
  return `<span class="amt">−${money(t.amount)}</span>`;
}

/* two filter rows that work together: WHEN (a month, stepped with ‹ ›, or all time) × WHAT (type), plus a "needs a category" toggle */
export function renderActivity() {
  const A = ui.act;
  const need = data.txns.filter((t) => !t.cat && (A.when !== 'month' || t.date.startsWith(ui.month))).length;
  const when = `<button class="chip mnav" data-a="actmonth" data-d="-1" aria-label="Previous month">‹</button><button class="chip" aria-pressed="${A.when === 'month'}" data-a="actwhen" data-w="month">${mShort(ui.month)}</button><button class="chip mnav" data-a="actmonth" data-d="1" aria-label="Next month">›</button><button class="chip" aria-pressed="${A.when === 'all'}" data-a="actwhen" data-w="all">All time</button>`;
  const kinds = [
    ['all', 'Everything'],
    ['expense', 'Expenses'],
    ['income', 'Income'],
    ['transfer', 'Transfers'],
  ];
  const what =
    kinds
      .map(
        ([k, l]) => `<button class="chip" aria-pressed="${A.kind === k}" data-a="actkind" data-k="${k}">${l}</button>`,
      )
      .join('') +
    `<span class="chipsep" aria-hidden="true"></span><button class="chip" aria-pressed="${A.uncat}" data-a="actuncat">Needs a category <span class="cnt">${need}</span></button>`;
  return `<div class="filters"><div class="scope" role="group" aria-label="When">${when}</div><div class="scope" role="group" aria-label="Type">${what}</div>
   <div class="row2"><label class="search"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><input id="q" type="search" placeholder="Search description, store, amount" value="${esc(A.q)}" aria-label="Search"></label>
    <button class="btn ${ui.selecting ? 'on' : ''}" data-a="select-toggle">${ui.selecting ? 'Done' : 'Select'}</button><button class="btn" data-a="add" aria-label="Add a transaction">Add</button></div>
   <div class="row2"><select class="sel" id="fcat" aria-label="Category filter"><option value="">All categories</option>${data.groups
     .map((g) => {
       const cs = data.cats.filter((c) => c.group === g.g);
       return cs.length
         ? `<optgroup label="${esc(g.g)}">${cs.map((c) => `<option ${A.cat === c.name ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</optgroup>`
         : '';
     })
     .join('')}</select>
    <select class="sel" id="fsort" aria-label="Sort">${[
      ['date_desc', 'Newest first'],
      ['date_asc', 'Oldest first'],
      ['amt_desc', 'Amount: high to low'],
      ['amt_asc', 'Amount: low to high'],
    ]
      .map(([v, l]) => `<option value="${v}" ${A.sort === v ? 'selected' : ''}>${l}</option>`)
      .join('')}</select></div></div>
   <div id="actlist"></div>`;
}

function actRows() {
  const A = ui.act;
  const q = A.q.toLowerCase();
  const list = data.txns.filter((t) => {
    if (A.when === 'month' && !t.date.startsWith(ui.month)) return false;
    if (A.uncat && t.cat) return false;
    if (A.kind !== 'all') {
      if (t.cat) {
        if (kindOfTx(t) !== A.kind) return false;
      } else if (!A.uncat || A.kind === 'transfer' || (A.kind === 'income') !== isIn(t))
        return false; /* uncategorized: guess money in vs out */
    }
    if (A.cat && t.cat !== A.cat) return false;
    if (
      q &&
      ![t.desc, t.bank, t.cat, t.notes, t.account, Math.abs(t.amount).toFixed(2)].join(' ').toLowerCase().includes(q)
    )
      return false;
    return true;
  });
  const s = A.sort;
  list.sort((a, b) =>
    s === 'date_desc'
      ? b.date.localeCompare(a.date) || b.id - a.id
      : s === 'date_asc'
        ? a.date.localeCompare(b.date) || a.id - b.id
        : s === 'amt_desc'
          ? Math.abs(b.amount) - Math.abs(a.amount)
          : Math.abs(a.amount) - Math.abs(b.amount),
  );
  return list;
}

export function txRowHTML(t, quick) {
  const c = catBy(t.cat);
  const picked = ui.sel.has(t.id);
  const pill = c
    ? `<i class="dot" style="background:${c.color}"></i><span>${esc(c.name)}</span>`
    : t.cat
      ? `<i class="dot" style="background:var(--c9)"></i><span>${esc(t.cat)}?</span>`
      : '<span>Pick category</span>';
  const hint = quick && !t.cat && !ui.selecting ? transferHint(t) : '';
  return `<div class="tx ${picked ? 'picked' : ''}" data-a="row" data-id="${t.id}" tabindex="0">
    <div>${ui.selecting && quick ? `<span class="check" aria-hidden="true">✓</span>` : tile(c ? c.name : t.cat || '?', c ? c.color : t.cat ? 'var(--c9)' : 'var(--warn)')}</div>
    <div class="main"><span class="desc">${esc(txTitle(t))}</span><span class="meta">${dName(t.date)} · ${esc(t.account || 'no account')}${t.bank && t.bank !== t.desc && !genericBank(t.bank) ? ` · ${esc(t.bank)}` : ''}${t.notes && t.notes !== 'Money in' ? ` · ${esc(t.notes)}` : ''}</span></div>
    <div class="right">${amtHTML(t)}<button class="pill ${t.cat ? '' : 'need'}" data-a="pick" data-id="${t.id}">${pill}</button></div>
    ${hint ? `<div class="hintline">${esc(hint)}</div>` : !t.cat && t.notes === 'Money in' && quick ? `<div class="moneyin">Money in: income, a refund, or a transfer from your own account?</div>` : ''}
    ${
      quick && !t.cat && !ui.selecting
        ? `<div class="quick">${quickFor(t)
            .map(
              (qc) =>
                `<button class="qchip" data-a="quick" data-id="${t.id}" data-c="${esc(qc)}"><i class="dot" style="background:${catBy(qc).color}"></i>${esc(qc)}</button>`,
            )
            .join('')}</div>`
        : ''
    }
  </div>`;
}

export function drawActList() {
  const box = $('#actlist');
  if (!box) return;
  const all = actRows();
  const A = ui.act;
  if (!all.length) {
    box.innerHTML = `<div class="list"><div class="empty">${A.q || A.cat ? 'Nothing matches that search.' : A.uncat ? 'Everything here has a category.' : `No ${A.kind === 'all' ? 'transactions' : { expense: 'expenses', income: 'income', transfer: 'transfers' }[A.kind]} ${A.when === 'month' ? 'in ' + mName(ui.month) : 'yet'}.`}</div></div>`;
    return;
  }
  const list = all.slice(0, ui.shown);
  const sumK = (arr, k) => arr.filter((t) => kindOfTx(t) === k).reduce((s, t) => s + t.amount, 0);
  const inc = sumK(all, 'income'),
    out = sumK(all, 'expense');
  const lbl = [
    A.when === 'month' ? mName(ui.month) : 'All time',
    A.kind !== 'all' ? { expense: 'Expenses', income: 'Income', transfer: 'Transfers' }[A.kind] : '',
    A.uncat ? 'Needs a category' : '',
    A.cat,
  ]
    .filter(Boolean)
    .join(' · ');
  let h = `<div class="actsum"><b>${esc(lbl)}</b><span><b class="num">${all.length}</b> transaction${all.length === 1 ? '' : 's'}</span>${inc ? `<span>In <b class="num incv">+${money(inc)}</b></span>` : ''}${out ? `<span>Spent <b class="num">${money(out)}</b></span>` : ''}${A.cat && catBy(A.cat) ? `<button class="st-link" style="font-size:.82rem;padding:0" data-a="catdetail" data-c="${esc(A.cat)}">${esc(A.cat)} trends →</button>` : ''}${A.cat || A.q || A.uncat || A.kind !== 'all' ? `<button class="st-link" style="font-size:.82rem;padding:0;color:var(--muted)" data-a="actclear">Clear filters</button>` : ''}</div>`;
  if (A.sort.startsWith('date')) {
    const gk = A.when === 'month' ? (t) => t.date : (t) => t.date.slice(0, 7);
    const groups = [];
    list.forEach((t) => {
      const k = gk(t);
      const g = groups[groups.length - 1];
      if (g && g.k === k) g.items.push(t);
      else groups.push({ k, items: [t] });
    });
    groups.forEach((g) => {
      const o = sumK(g.items, 'expense'),
        i = sumK(g.items, 'income');
      const tot = A.kind === 'income' ? (i ? '+' + money(i) : '') : o ? '−' + money(o) : i ? '+' + money(i) : '';
      h += `<div class="mdiv"><span>${A.when === 'month' ? dName(g.k) : mName(g.k)}</span><span class="num">${tot}</span></div><div class="list">${g.items.map((t) => txRowHTML(t, true)).join('')}</div>`;
    });
  } else h += `<div class="list" style="margin-top:8px">${list.map((t) => txRowHTML(t, true)).join('')}</div>`;
  if (all.length > ui.shown)
    h += `<button class="btn wide" style="margin-top:12px" data-a="more">Show more (${all.length - ui.shown} left)</button>`;
  box.innerHTML = h;
}

export function renderBulk() {
  document.querySelectorAll('.bulkbar:not(.savebar)').forEach((n) => n.remove());
  if (!(ui.tab === 'activity' && ui.selecting)) return;
  const n = ui.sel.size;
  const el = document.createElement('div');
  el.className = 'bulkbar';
  el.innerHTML = `<b>${n} selected</b><button data-a="selall">Select all</button><button class="solid" data-a="bulkcat" ${n ? '' : 'disabled'}>Set category</button><button data-a="bulkdel" ${n ? '' : 'disabled'}>Delete</button>`;
  document.body.appendChild(el);
}

/** What each data-a button does. */
export const actions = {
  needs() {
    ui.tab = 'activity';
    Object.assign(ui.act, { when: 'month', kind: 'all', uncat: true, cat: '', q: '' });
    ui.shown = PAGE_SIZE;
    refresh();
    window.scrollTo(0, 0);
  },
  actwhen({ el }) {
    ui.act.when = el.dataset.w;
    ui.sel.clear();
    ui.shown = PAGE_SIZE;
    refresh();
  },
  actkind({ el }) {
    ui.act.kind = el.dataset.k;
    ui.sel.clear();
    ui.shown = PAGE_SIZE;
    refresh();
  },
  actclear() {
    Object.assign(ui.act, { kind: 'all', uncat: false, cat: '', q: '' });
    ui.sel.clear();
    ui.shown = PAGE_SIZE;
    refresh();
  },
  actuncat() {
    ui.act.uncat = !ui.act.uncat;
    ui.sel.clear();
    ui.shown = PAGE_SIZE;
    refresh();
  },
  actmonth({ el }) {
    ui.month = shiftMonth(ui.month, +el.dataset.d);
    ui.act.when = 'month';
    ui.sel.clear();
    ui.shown = PAGE_SIZE;
    refresh();
  },
  actopen({ el }) {
    const d = el.dataset;
    closeOv();
    closeLayer();
    ui.tab = 'activity';
    if (d.m) ui.month = d.m;
    Object.assign(ui.act, { when: 'month', kind: d.k || 'all', uncat: false, cat: d.c || '', q: '' });
    ui.selecting = false;
    ui.sel.clear();
    ui.shown = PAGE_SIZE;
    refresh();
    window.scrollTo(0, 0);
  },
  go({ el }) {
    const d = el.dataset;
    closeOv();
    closeLayer();
    if (d.t) ui.tab = d.t;
    if (d.t === 'budget') ui.bview = 'budget';
    if (d.s) Object.assign(ui.act, { when: 'month', kind: d.s, uncat: false, cat: '', q: '' });
    if (d.c) Object.assign(ui.act, { when: 'all', kind: 'all', uncat: false, cat: d.c, q: '' });
    if (d.i) ui.ins = d.i;
    if (d.m) ui.month = d.m;
    if (d.o) ui.ovr = d.o;
    ui.shown = PAGE_SIZE;
    refresh();
    window.scrollTo(0, 0);
  },
  searchfor({ el }) {
    closeOv();
    ui.tab = 'activity';
    ui.act = { when: 'all', kind: 'all', uncat: false, q: el.dataset.q, cat: '', sort: 'date_desc' };
    refresh();
    window.scrollTo(0, 0);
  },
  more() {
    ui.shown += PAGE_SIZE;
    drawActList();
  },
  'select-toggle'() {
    ui.selecting = !ui.selecting;
    ui.sel.clear();
    refresh();
  },
  selall() {
    const vis = actRows()
      .slice(0, ui.shown)
      .map((t) => t.id);
    const all = vis.every((v) => ui.sel.has(v));
    vis.forEach((v) => (all ? ui.sel.delete(v) : ui.sel.add(v)));
    drawActList();
    renderBulk();
  },
  bulkcat() {
    openPicker(`Set category for ${ui.sel.size}`, (c) => {
      const ids = [...ui.sel];
      ui.sel.clear();
      ui.selecting = false;
      setCats(ids, c, `${ids.length} filed as ${c}`);
    });
  },
  bulkdel() {
    const ids = new Set(ui.sel);
    const what = `${ids.size} transaction${ids.size === 1 ? '' : 's'}`;
    askConfirm({
      title: `Delete ${what}?`,
      lines: [
        `${ids.size === 1 ? 'It moves' : 'They move'} to Trash, where you can restore ${ids.size === 1 ? 'it' : 'them'}.`,
      ],
      keep: 'Keep them',
      button: 'Delete',
      canUndo: true,
      run() {
        ui.sel.clear();
        ui.selecting = false;
        commit(
          data.txns.filter((t) => ids.has(t.id)).map((t) => ({ before: t, after: null })),
          `Deleted ${ids.size}`,
        );
      },
    });
  },
};

/** What each data-a field, or #id field, does while typing. */
export const inputs = {
  '#q'({ el }) {
    ui.act.q = el.value;
    ui.shown = PAGE_SIZE;
    drawActList();
  },
};

/** What each data-a field, or #id field, does when changed. */
export const changes = {
  '#fcat'({ el }) {
    ui.act.cat = el.value;
    ui.shown = PAGE_SIZE;
    drawActList();
  },
  '#fsort'({ el }) {
    ui.act.sort = el.value;
    drawActList();
  },
};
