// Budget: planning each month, and what is kept on the side.
import { parseMoney, parseMoneyOr0, roundCents } from '../money.js';
import { txRowHTML } from './activity.js';
import { budgetFor, catBy, catSpent, expCats, expGroups, fullMonthsBefore, groupOf, stats } from './calc.js';
import { renderCategories } from './categories.js';
import { debtBudgetCard } from './debts.js';
import { $, bar, esc, toast } from './dom.js';
import { mName, money, shiftMonth } from './format.js';
import { catRowHTML } from './overview.js';
import { refresh, renderSide } from './shell.js';
import { GPAL, SIDE, data, pushUndo, ui } from './state.js';
import { catOp, enqueue } from './sync.js';

const bval = (ym, c) => {
  const d = ui.bdraft[ym];
  return d && c in d ? d[c] : budgetFor(ym, c);
};
export const bdirty = (ym) => {
  const d = ui.bdraft[ym];
  return !!d && Object.keys(d).some((c) => d[c] !== budgetFor(ym, c));
};
function budgetSeg() {
  return `<div class="seg" role="tablist">${[
    ['budget', `${mName(ui.month)} budget`],
    ['cats', 'Categories & rules'],
  ]
    .map(([k, l]) => `<button role="tab" aria-selected="${ui.bview === k}" data-a="bview" data-v="${k}">${l}</button>`)
    .join('')}</div>`;
}

export function renderBudget() {
  if (ui.bview === 'cats') return budgetSeg() + renderCategories();
  const st = stats(ui.month);
  const ed = ui.bedit;
  const total = expCats().reduce((s, c) => s + bval(ui.month, c.name), 0);
  const left = total - st.spent;
  let h =
    budgetSeg() +
    `<div class="h4"><h3>${mName(ui.month)}</h3><button class="btn ${ed ? 'on' : ''}" data-a="bedit">${ed ? 'Done editing' : 'Edit budgets'}</button></div>`;
  h += `<div class="card trio"><div><span class="l">Budget</span><span class="v num" id="btotal">${money(total, false)}</span></div><div><span class="l">Spent</span><span class="v num">${money(st.spent, false)}</span></div><div><span class="l">${left >= 0 ? 'Left' : 'Over'}</span><span class="v num ${left < 0 ? 'over' : ''}">${money(Math.abs(left), false)}</span></div></div>`;
  if (ed)
    h += `<div class="row2"><button class="btn on" data-a="estimate">Estimate from previous months</button><button class="btn" data-a="copy-budget">Copy ${mName(shiftMonth(ui.month, -1), true)}</button><button class="btn" data-a="default-budget" ${bdirty(ui.month) ? 'disabled title="Save first"' : ''}>Make these my defaults</button></div>${ui.bnote && ui.bnote.m === ui.month ? `<div class="notebox">${ui.bnote.t}</div>` : ''}`;
  h += debtBudgetCard();
  h += `<div class="gridcards">`;
  expGroups().forEach((gr) => {
    const g = gr.g;
    const cs = Object.values(st.cats).filter(
      (c) => c.group === g && (c.spent || !catBy(c.name)?.archived || ui.month < catBy(c.name).archived),
    );
    if (!cs.length) return;
    const gs = cs.reduce((s, c) => s + c.spent, 0),
      gb = cs.reduce((s, c) => s + bval(ui.month, c.name), 0);
    h += `<div class="col"><div class="h4"><h3>${esc(g)}</h3><span class="note num">${money(gs, false)} of ${money(gb, false)}</span></div><div class="card ${ed ? 'blist' : 'clist'}">`;
    if (!ed) {
      const sorted = cs.slice().sort((a, b) => {
        const pa = a.budget > 0 ? a.spent / a.budget : a.spent > 0 ? 9 : 0,
          pb = b.budget > 0 ? b.spent / b.budget : b.spent > 0 ? 9 : 0;
        return pb - pa;
      });
      h += sorted.map(catRowHTML).join('');
    } else
      cs.forEach((c) => {
        const b = bval(ui.month, c.name);
        const changed = b !== c.budget;
        const over = b > 0 && c.spent > b;
        h += `<div class="brow"><span class="bname"><i class="dot" style="background:${c.color}"></i>${esc(c.name)}${changed ? ' <span class="tag was">was ' + money(c.budget, false) + '</span>' : ''}</span>
        <label class="binput ${changed ? 'changed' : ''}"><span class="num" aria-hidden="true">$</span><input class="num" id="b-${esc(c.name)}" inputmode="decimal" data-a="budget" data-c="${esc(c.name)}" value="${Math.round(b)}" aria-label="${esc(c.name)} budget"></label>
        <span class="bnums">${money(c.spent)} spent · ${over ? `<span class="over">${money(c.spent - b)} over</span>` : `${money(Math.max(0, b - c.spent))} left`}</span>${bar(c.spent, b)}</div>`;
      });
    h += `</div></div>`;
  });
  h += `</div>`;
  h += sideHTML();
  return h;
}

function sideHTML() {
  return data.cats
    .filter((c) => groupOf(c.group).k === 'side')
    .map((c) => {
      const tx = data.txns.filter((t) => t.cat === c.name).sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);
      if (!tx.length) return '';
      const school = /tuition|school|course/i.test(c.name);
      const yr = (d) => {
        const y = +d.slice(0, 4),
          m = +d.slice(5, 7);
        if (!school) return String(y);
        const s = m >= 9 ? y : y - 1;
        return `${s}–${String(s + 1).slice(2)}`;
      };
      const by = {};
      tx.forEach((t) => {
        const k = yr(t.date);
        by[k] = (by[k] || 0) + t.amount;
      });
      const total = tx.reduce((s, t) => s + t.amount, 0);
      const cur = yr(data.today);
      return `<div class="h4"><h3>${esc(c.name)}</h3><span class="note">tracked on the side · not counted in spending</span></div>
     <div class="card trio"><div><span class="l">All time</span><span class="v num">${money(total, false)}</span></div><div><span class="l">${school ? 'School year ' + cur : 'This year'}</span><span class="v num">${money(by[cur] || 0, false)}</span></div><div><span class="l">Payments</span><span class="v num">${tx.length}</span></div></div>
     ${
       Object.keys(by).length > 1
         ? `<div class="card tablewrap"><table class="mt"><tr><th>${school ? 'School year (Sep–Aug)' : 'Year'}</th><th>Paid</th></tr>${Object.keys(
             by,
           )
             .sort()
             .reverse()
             .map((k) => `<tr><td>${k}</td><td class="num">${money(by[k])}</td></tr>`)
             .join('')}</table></div>`
         : ''
     }
     <div class="list">${tx
       .slice(0, 50)
       .map((t) => txRowHTML(t, false))
       .join('')}</div>`;
    })
    .join('');
}

export function renderSaveBar() {
  document.querySelectorAll('.savebar').forEach((n) => n.remove());
  if (ui.tab !== 'budget' || !bdirty(ui.month)) return;
  const d = ui.bdraft[ui.month];
  const n = Object.keys(d).filter((c) => d[c] !== budgetFor(ui.month, c)).length;
  const el = document.createElement('div');
  el.className = 'bulkbar savebar';
  el.innerHTML = `<b>${n} unsaved change${n > 1 ? 's' : ''}</b><button data-a="bdiscard">Discard</button><button class="solid" data-a="bsave">Save budget</button>`;
  document.body.appendChild(el);
}

/** A budget typed into a field, or null (with a message) when it isn't a usable amount. */
export function readBudgetField(el) {
  const amount = roundCents(parseMoney(el.value));
  if (!Number.isNaN(parseMoney(el.value)) && amount >= 0) return amount;
  toast('Budgets need a number, like 250');
  return null;
}

function estimate() {
  const prev = fullMonthsBefore(ui.month, 3).filter((ym) => stats(ym).spent > 0);
  const d = (ui.bdraft[ui.month] = ui.bdraft[ui.month] || {});
  expCats().forEach((c) => {
    const v = prev.length
      ? prev.reduce((s, ym) => s + catSpent(ym, c.name), 0) / prev.length
      : data.defaults[c.name] || 0;
    d[c.name] = Math.max(0, Math.round(v / 5) * 5);
  });
  ui.bnote = {
    m: ui.month,
    t: prev.length
      ? `Filled in from the average of ${prev.map((m) => mName(m, true)).join(', ')}. Nothing is saved until you tap Save.`
      : 'No spending history before this month yet, so these are your defaults. Nothing is saved until you tap Save.',
  };
  refresh();
}

function saveBudgetNow() {
  const m = ui.month,
    d = ui.bdraft[m];
  if (!d) return;
  const changed = {},
    prev = {};
  Object.keys(d).forEach((c) => {
    if (d[c] !== budgetFor(m, c)) {
      changed[c] = d[c];
      prev[c] = budgetFor(m, c);
    }
  });
  data.budgets[m] = Object.assign(data.budgets[m] || {}, changed);
  delete ui.bdraft[m];
  ui.bnote = null;
  ui.bedit = false;
  pushUndo({ budget: { m, prev }, msg: `budget for ${mName(m)}` });
  enqueue('saveBudgetApp', [m, changed]);
  refresh();
  toast(`Budget saved for ${mName(m)}`, true);
}

/** What each data-a button does. */
export const actions = {
  sideyear({ el }) {
    const y = el.dataset.y;
    ui.sideYears.has(y) ? ui.sideYears.delete(y) : ui.sideYears.add(y);
    renderSide();
  },
  bview({ el }) {
    if (ui.bedit && bdirty(ui.month)) {
      toast('Save or discard your budget changes first');
      return;
    }
    ui.bview = el.dataset.v;
    ui.bedit = false;
    refresh();
  },
  cside({ el }) {
    const c = catBy(el.dataset.c);
    if (!c) return;
    const on = el.dataset.v === '1';
    catOp(
      'setCategorySide',
      [c.name, on],
      () => {
        c.group = on ? SIDE : c.realGroup || expGroups()[0]?.g || 'Other';
        if (!on && !data.groups.find((x) => x.g === c.group)) {
          const k = data.groups.findIndex((x) => x.k !== 'expense');
          data.groups.splice(k < 0 ? data.groups.length : k, 0, {
            g: c.group,
            k: 'expense',
            color: GPAL[data.groups.length % GPAL.length],
          });
        }
      },
      on ? `${c.name} is kept on the side now` : `${c.name} counts in spending again`,
    );
  },
  bedit() {
    if (ui.bedit && bdirty(ui.month)) {
      toast('Save or discard your changes first');
      return;
    }
    ui.bedit = !ui.bedit;
    ui.bnote = null;
    refresh();
  },
  estimate() {
    estimate();
  },
  'copy-budget'() {
    const prev = shiftMonth(ui.month, -1);
    const d = (ui.bdraft[ui.month] = {});
    expCats().forEach((c) => (d[c.name] = budgetFor(prev, c.name)));
    ui.bnote = { m: ui.month, t: `Copied from ${mName(prev)}. Nothing is saved until you tap Save.` };
    refresh();
  },
  bsave() {
    saveBudgetNow();
  },
  bdiscard() {
    delete ui.bdraft[ui.month];
    ui.bnote = null;
    refresh();
    toast('Changes discarded');
  },
  'default-budget'() {
    const vals = {};
    expCats().forEach((c) => (vals[c.name] = budgetFor(ui.month, c.name)));
    catOp(
      'setDefaultBudgets',
      [vals],
      () => {
        Object.assign(data.defaults, vals);
      },
      'Saved as your default budgets',
    );
  },
};

/** What each data-a field, or #id field, does while typing. */
export const inputs = {
  budget() {
    /** @type {NodeListOf<HTMLInputElement>} */
    const boxes = document.querySelectorAll('input[data-a=budget]');
    $('#btotal').textContent = money(
      [...boxes].reduce((sum, box) => sum + parseMoneyOr0(box.value), 0),
      false,
    );
  },
};

/** What each data-a field, or #id field, does when changed. */
export const changes = {
  budget({ el }) {
    const amount = readBudgetField(el);
    if (amount == null) {
      el.value = Math.round(bval(ui.month, el.dataset.c));
      return;
    }
    (ui.bdraft[ui.month] = ui.bdraft[ui.month] || {})[el.dataset.c] = amount;
    refresh();
  },
};
