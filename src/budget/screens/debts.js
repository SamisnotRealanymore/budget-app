// Debt: what is owed, what is due and when it will be paid off.
import { budgetFor, catBy, catSpent, curYm, expGroups } from './calc.js';
import { askGone, reclick } from './confirm.js';
import { $, esc, sheetHTML, toast } from './dom.js';
import { mName, mShort, money, monthDiff, shiftMonth } from './format.js';
import { closeLayer } from './overlays.js';
import { refresh } from './shell.js';
import { GPAL, clearUndo, data, ui } from './state.js';
import { enqueue, scheduleSync } from './sync.js';

/* ---------- debts: what you owe, what's due, when it's paid off ----------
   A debt's payments are transactions in its linked budget category (e.g. "Amex payment"),
   so they're already in the budget once; nothing here adds them a second time. */
function debtShare(d) {
  return Math.max(1, data.debts.filter((x) => x.cat && x.cat === d.cat).length);
}

function debtInfo(d) {
  const cm = curYm(),
    r = d.rate / 1200;
  const since = d.asOf ? Math.max(0, monthDiff(d.asOf.slice(0, 7), cm)) : 0;
  const paid = d.cat
    ? data.txns.filter((t) => t.cat === d.cat && t.date > d.asOf).reduce((s, t) => s + t.amount, 0) / debtShare(d)
    : 0;
  const bal = Math.max(0, d.balance * Math.pow(1 + r, since) - paid);
  const planned = d.cat ? budgetFor(cm, d.cat) / debtShare(d) : 0;
  const pay = Math.max(d.min, planned);
  const paidNow = d.cat ? Math.max(0, catSpent(cm, d.cat) / debtShare(d)) : 0;
  let months = null;
  if (bal <= 0.005) months = 0;
  else if (pay > 0) {
    if (r > 0) {
      months = pay <= bal * r ? Infinity : Math.ceil(-Math.log(1 - (r * bal) / pay) / Math.log(1 + r));
    } else months = Math.ceil(bal / pay);
  }
  const interest = months != null && isFinite(months) ? Math.max(0, pay * months - bal) : null;
  const [y, m] = cm.split('-').map(Number);
  const dim = new Date(y, m, 0).getDate();
  const dueDay = d.due ? Math.min(d.due, dim) : 0;
  return {
    bal,
    pay,
    paidNow,
    months,
    interest,
    paidOff: bal <= 0.005,
    est: since > 0 || paid !== 0,
    dueDay,
    monthly: bal * r,
    payoff: months != null && isFinite(months) ? shiftMonth(cm, Math.max(0, months - 1)) : null,
    left: Math.max(0, Math.min(pay, bal) - paidNow),
  };
}

function debtTotals() {
  const xs = data.debts.map((d) => ({ d, i: debtInfo(d) }));
  const owe = xs.reduce((s, x) => s + x.i.bal, 0),
    due = xs.reduce((s, x) => s + (x.i.paidOff ? 0 : Math.min(x.i.pay, x.i.bal)), 0),
    paid = xs.reduce((s, x) => s + x.i.paidNow, 0),
    interest = xs.reduce((s, x) => s + x.i.monthly, 0);
  const open = xs.filter((x) => !x.i.paidOff);
  const never = open.some((x) => x.i.months == null || !isFinite(x.i.months));
  const free = !open.length
    ? curYm()
    : never
      ? null
      : open
          .map((x) => x.i.payoff)
          .sort()
          .pop();
  return { xs, owe, due, paid, interest, free, never };
}

export function renderDebt() {
  const T = debtTotals();
  let h = `<div class="pagehead"><div><h2>Debt</h2><p class="sub">What you owe, what's due this month, and when you'll be done.</p></div><button class="btn primary" data-a="debtnew">+ Add a debt</button></div>`;
  if (!data.debts.length)
    return (
      h +
      `<div class="card empty">No debts added. Add a credit card, student loan, car loan or anything else you're paying down. Its payments go in a budget category, so the budget and this page always agree.</div>`
    );
  h += `<section class="hero"><span class="lbl">You owe</span><span class="big">${money(T.owe)}</span><span class="sub">${T.free ? (T.owe > 0 ? `Debt-free by ${mName(T.free)} at your current payments` : 'All paid off') : "Some payments don't cover the interest yet, so there's no end date"}</span></section>`;
  h += `<div class="card trio"><div><span class="l">Due this month</span><span class="v num">${money(T.due, false)}</span></div><div><span class="l">Paid this month</span><span class="v num">${money(T.paid, false)}</span></div><div><span class="l">Interest a month</span><span class="v num ${T.interest > 0 ? 'over' : ''}">${money(T.interest, false)}</span></div></div>`;
  h += `<div class="gridcards">${T.xs.map(({ d, i }) => debtCard(d, i)).join('')}</div>`;
  h += `<p class="sub dnote">Balances are estimated: the balance you entered, plus interest each month, minus what you've filed under the debt's category since. Edit a debt any time to put in the real balance from your statement. Payments are already part of your budget through their category, so they're never counted twice.</p>`;
  return h;
}

function debtCard(d, i) {
  const pc = d.balance > 0 ? Math.min(100, Math.max(0, (1 - i.bal / d.balance) * 100)) : 100;
  const ord = (n) =>
    n + (n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th');
  const dueLine = i.paidOff
    ? `<span class="good">Paid off</span>`
    : i.pay <= 0
      ? `Add a minimum payment to plan it`
      : i.left <= 0.005
        ? `<span class="good">This month's ${money(Math.min(i.pay, i.bal))} is paid.</span>`
        : `${money(i.left)} left to pay this month${i.dueDay ? ` · due the ${ord(i.dueDay)}` : ''}`;
  const endLine = i.paidOff
    ? ''
    : i.months == null
      ? ''
      : !isFinite(i.months)
        ? `<span class="over">${money(i.pay, false)}/mo doesn't cover the ${money(i.monthly)} interest</span>`
        : `Paid off by ${mName(i.payoff)}${i.interest > 0.5 ? ` · about ${money(i.interest, false)} interest to go` : ''}`;
  return `<div class="card goal debt"><button class="gt" data-a="debtedit" data-r="${esc(d.row)}"><b>${esc(d.name)}</b><span class="sub">${d.rate ? d.rate + '% · ' : ''}Edit ›</span></button>
    <div class="gbal">${money(i.bal)}${i.est ? `<small>estimated · was ${money(d.balance, false)}</small>` : ''}</div>
    <div class="meter"><i style="width:${pc}%"></i></div>
    <span class="sub">${dueLine}</span>${endLine ? `<span class="sub">${endLine}</span>` : ''}
    <span class="sub">${i.pay > 0 ? `${money(i.pay, false)}/mo${i.pay > d.min && d.min > 0 ? ` (minimum ${money(d.min, false)})` : ''} · ` : ''}${d.cat ? `payments filed under <button class="link" data-a="catdetail" data-c="${esc(d.cat)}">${esc(d.cat)}</button>` : 'not linked to a budget category'}</span></div>`;
}

export function debtBudgetCard() {
  if (!data.debts.length) return '';
  const T = debtTotals();
  return `<button class="card debtsum" data-a="tab" data-t="debt"><span><b>Debt</b><small>${money(T.owe, false)} owed${T.free && T.owe > 0 ? ` · free by ${mShort(T.free)}` : ''}</small></span><span class="num">${T.due > 0 && T.paid >= T.due - 0.005 ? "This month's payments are in" : `${money(Math.max(0, T.due - T.paid), false)} still to pay this month`} ›</span></button>`;
}

function openDebtSheet(row) {
  const d = data.debts.find((x) => x.row === row) || {
    name: '',
    balance: '',
    asOf: data.today,
    rate: '',
    min: '',
    due: '',
    cat: '+',
  };
  const opts =
    `<option value="+" ${d.cat === '+' ? 'selected' : ''}>Make a new category for it</option><option value="" ${d.cat === '' ? 'selected' : ''}>Don't link it</option>` +
    expGroups()
      .map((g) => {
        const cs = data.cats.filter((c) => c.group === g.g);
        return cs.length
          ? `<optgroup label="${esc(g.g)}">${cs.map((c) => `<option ${c.name === d.cat ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</optgroup>`
          : '';
      })
      .join('');
  ui.draft = null;
  $('#layer').innerHTML = sheetHTML(
    row ? 'Edit debt' : 'Add a debt',
    `<input type="hidden" id="d-row" value="${esc(row || '')}">
   <div class="field"><label for="d-name">Name</label><input class="in" id="d-name" value="${esc(d.name)}" placeholder="e.g. Amex, Student loan" autocomplete="off" required></div>
   <div class="two"><div class="field"><label for="d-bal">Balance ($)</label><input class="in num" id="d-bal" inputmode="decimal" value="${d.balance === '' ? '' : Math.round(debtInfo(d).bal * 100) / 100}" placeholder="2400"></div><div class="field"><label for="d-rate">Interest rate (% a year)</label><input class="in num" id="d-rate" inputmode="decimal" value="${d.rate || ''}" placeholder="20.99"></div></div>
   <div class="two"><div class="field"><label for="d-min">Minimum payment ($/mo)</label><input class="in num" id="d-min" inputmode="decimal" value="${d.min || ''}" placeholder="60"></div><div class="field"><label for="d-due">Due day of the month</label><input class="in num" id="d-due" inputmode="numeric" value="${d.due || ''}" placeholder="15"></div></div>
   <div class="field"><label for="d-cat">Payments are filed under</label><select class="in" id="d-cat">${opts}</select><small class="sub">Already budgeting for it (like Amex in Debt Management)? Pick that category, so it's counted once.</small></div>
   <div class="actions">${row ? `<button type="button" class="btn danger" data-a="debtdel" data-r="${esc(row)}">Delete</button>` : ''}<div class="grow"><button class="btn" type="button" data-a="close">Cancel</button><button class="btn primary" type="submit">${row ? 'Save' : 'Add debt'}</button></div></div>`,
    'debtform',
  );
  setTimeout(() => $('#d-name')?.focus(), 30);
}

function saveDebtForm() {
  const n = (v) => Math.max(0, parseFloat(String(v).replace(/[$,%\s]/g, '')) || 0);
  const row = $('#d-row').value || null;
  const d = {
    name: $('#d-name').value.trim(),
    balance: n($('#d-bal').value),
    asOf: data.today,
    rate: n($('#d-rate').value),
    min: n($('#d-min').value),
    due: Math.round(n($('#d-due').value)),
    cat: $('#d-cat').value,
  };
  if (!d.name) {
    toast('Give the debt a name');
    $('#d-name').focus();
    return;
  }
  if (d.due > 31) {
    toast('The due day is a day of the month, 1 to 31');
    return;
  }
  if (d.cat === '+') {
    const nm = catBy(d.name) ? d.name + ' payment' : d.name;
    if (catBy(nm)) {
      toast(`${nm} already exists. Pick it from the list.`);
      return;
    }
  }
  closeLayer();
  const old = data.debts.find((x) => x.row === row);
  if (d.cat === '+') {
    const nm = catBy(d.name) ? d.name + ' payment' : d.name;
    data.cats.push({
      name: nm,
      realGroup: 'Debt',
      group: 'Debt',
      color: 'var(--c' + ((data.cats.length % 10) + 1) + ')',
    });
    if (!data.groups.find((g) => g.g === 'Debt')) {
      const k = data.groups.findIndex((g) => g.k !== 'expense');
      data.groups.splice(k < 0 ? data.groups.length : k, 0, {
        g: 'Debt',
        k: 'expense',
        color: GPAL[data.groups.length % GPAL.length],
      });
    }
    if (!data.defaults[nm]) data.defaults[nm] = d.min;
    if (old) Object.assign(old, { ...d, cat: nm });
    else data.debts.push({ ...d, cat: nm, row: 'pending' });
  } else {
    if (d.cat && !(data.defaults[d.cat] > 0)) data.defaults[d.cat] = d.min;
    if (old) Object.assign(old, d);
    else data.debts.push({ ...d, row: 'pending' });
  }
  clearUndo();
  refresh();
  toast(row ? 'Debt saved' : `Added ${d.name}`);
  enqueue('saveDebt', [row, d], () => scheduleSync(300));
}

/** What each data-a button does. */
export const actions = {
  debtnew() {
    openDebtSheet(null);
  },
  debtedit({ el }) {
    openDebtSheet(el.dataset.r);
  },
  debtdel({ el }) {
    const r = el.dataset.r;
    const dd = data.debts.find((x) => x.row === r);
    if (!el.dataset.ok) {
      askGone({
        title: 'Delete this debt?',
        lines: [
          `<b>${esc(dd?.name || 'This debt')}</b> and its balance, rate and due date will be deleted. Its budget category and payments stay.`,
        ],
        button: 'Delete debt',
        run: () => reclick(el),
      });
      return;
    }
    data.debts = data.debts.filter((x) => x.row !== r);
    clearUndo();
    refresh();
    toast('Debt deleted. Its category and payments stay.');
    enqueue('deleteDebt', [r], () => scheduleSync(300));
  },
};

/** What each data-a form does when submitted. */
export const forms = {
  debtform() {
    saveDebtForm();
  },
};
