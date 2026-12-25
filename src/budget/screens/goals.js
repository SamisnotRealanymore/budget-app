// Goals: savings targets and moving money in or out of them.
import { parseMoney, parseMoneyOr0, roundCents } from '../money.js';
import { txRowHTML } from './activity.js';
import { catBy, curYm, goalAdded, goalBal, goalBy, goalPlan, goalTx, savingsAcct } from './calc.js';
import { iconButton } from './categories.js';
import { lineChart, tickLabel } from './charts.js';
import { askConfirm } from './confirm.js';
import { $, esc, focusField, tile, toast } from './dom.js';
import { mName, mShort, money, monthDiff, monthsBack, pct } from './format.js';
import { CLOSE } from './icons.js';
import { closeLayer, closeOv, openOv } from './overlays.js';
import { refresh } from './shell.js';
import { clearUndo, data, ui } from './state.js';
import { catOp, commit, newRecord, enqueue, scheduleSync } from './sync.js';

export function renderGoals() {
  const tot = data.goals.reduce((s, g) => s + goalBal(g), 0),
    added = data.goals.reduce((s, g) => s + goalAdded(g, curYm()), 0),
    planned = data.goals.reduce((s, g) => s + g.monthly, 0);
  let h = `<section class="hero"><span class="lbl">Saved toward your goals</span><span class="big">${money(tot)}</span><span class="sub">${added >= 0 ? '+' : ''}${money(added)} in ${mName(curYm(), true)}${planned ? ` · ${money(planned, false)}/mo planned` : ''}</span></section>`;
  if (!data.goals.length)
    h += `<div class="card empty">No goals yet. Start one for anything — a trip to Montreal, new gear, a cushion — and put a little in each month.</div>`;
  h += `<div class="gridcards">${data.goals.map(goalCard).join('')}</div>`;
  h += `<button class="btn wide" data-a="newgoal">+ New goal</button>`;
  return h;
}

function goalStatus(g, p) {
  if (p.done) return `<span class="good">Goal reached</span>`;
  const bits = [];
  if (p.need) bits.push(`${money(p.need, false)}/mo gets you there by ${mShort(g.due)}`);
  if (p.when)
    bits.push(
      `At ${money(p.rate, false)}/mo${p.fromPlan ? '' : ' (your recent pace)'} you'll reach it in ${mShort(p.when)}`,
    );
  else if (g.target > 0) bits.push("Set a monthly amount to see when you'll get there");
  return bits.join(' · ');
}

function goalCard(g) {
  const p = goalPlan(g);
  const pc = g.target > 0 ? Math.min(100, (p.bal / g.target) * 100) : 0;
  const thisM = goalAdded(g, curYm());
  const quick = [...new Set([5, 10, g.monthly].filter((v) => v > 0))].sort((a, b) => a - b);
  return `<div class="card goal"><button class="gt" data-a="goal" data-g="${esc(g.name)}"><span class="gname2">${tile(g.name, catBy(g.name)?.color || 'var(--accent)')}<b>${esc(g.name)}</b></span><span class="sub">${g.target > 0 ? pct(pc) : ''} ›</span></button>
    <div class="gbal">${money(p.bal)}${g.target > 0 ? `<small>of ${money(g.target, false)}</small>` : ''}</div>
    ${g.target > 0 ? `<div class="meter"><i style="width:${pc}%"></i></div>` : ''}
    <span class="sub">${goalStatus(g, p)}</span>
    ${g.monthly > 0 && !p.done ? `<span class="sub">${thisM >= g.monthly ? `<span class="good">This month's ${money(g.monthly, false)} is in.</span>` : `${money(Math.max(0, g.monthly - thisM))} to go this month.`}</span>` : ''}
    <div class="gbtns">${quick.map((v) => `<button class="${v === g.monthly ? 'main' : ''}" data-a="gquick" data-g="${esc(g.name)}" data-v="${v}">+ ${money(v, v % 1 !== 0)}</button>`).join('')}<button data-a="gmove" data-g="${esc(g.name)}" data-dir="in">Other amount</button></div></div>`;
}

export function goalDetailHTML(name) {
  const g = goalBy(name);
  if (!g) return `<div class="empty">That goal no longer exists.</div>`;
  const p = goalPlan(g);
  const pc = g.target > 0 ? Math.min(100, (p.bal / g.target) * 100) : 0;
  const tx = goalTx(g).sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);
  const c = catBy(name);
  let h = `${c ? `<div class="crumbs">${iconButton(c)}<span class="sub">Tap the icon to change it</span></div>` : ''}<div class="card goal"><div class="gbal">${money(p.bal)}${g.target > 0 ? `<small>of ${money(g.target, false)} · ${pct(pc)}</small>` : ''}</div>${g.target > 0 ? `<div class="meter"><i style="width:${pc}%"></i></div>` : ''}<span class="sub">${goalStatus(g, p)}</span>
    <div class="gbtns"><button class="main" data-a="gmove" data-g="${esc(g.name)}" data-dir="in">Put money in</button><button data-a="gmove" data-g="${esc(g.name)}" data-dir="out">Take money out</button></div></div>`;
  if (tx.length) {
    const first = tx[tx.length - 1].date.slice(0, 7);
    let n = monthDiff(first, curYm()) + 1;
    n = Math.max(2, Math.min(n, 120));
    const ms = monthsBack(curYm(), n);
    let run = g.start;
    const byM = {};
    tx.forEach((t) => {
      byM[t.date.slice(0, 7)] = (byM[t.date.slice(0, 7)] || 0) + t.amount;
    });
    const before = tx.filter((t) => t.date.slice(0, 7) < ms[0]).reduce((s, t) => s + t.amount, 0);
    run += before;
    const vals = ms.map((ym) => (run += byM[ym] || 0));
    h += `<div class="card chart"><div class="ch-head"><div><h4>Balance over time</h4></div></div>${lineChart({ labels: tickLabel(ms), tips: ms.map((x) => mName(x)), area: true, h: 200, aria: 'Goal balance over time', series: [{ k: 'b', name: 'Balance', color: 'var(--accent)', vals, w: 2.2 }] })}</div>`;
  }
  h += `<div class="h4"><h3>Goal settings</h3></div><form class="card" data-a="goalform" data-g="${esc(g.name)}" style="padding:14px 16px;display:flex;flex-direction:column;gap:10px">${goalFields(g)}<div class="actions"><button type="button" class="btn danger" data-a="gdel" data-g="${esc(g.name)}">Delete goal</button><div class="grow"><button class="btn primary" type="submit">Save changes</button></div></div></form>`;
  h += `<div class="h4"><h3>History</h3><span class="note">${tx.length} · tap one to edit</span></div>`;
  h += tx.length
    ? `<div class="list">${tx
        .slice(0, 300)
        .map((t) => txRowHTML(t, false))
        .join('')}</div>`
    : `<div class="empty">Nothing put in yet.</div>`;
  return h;
}

function goalFields(g) {
  g = g || { name: '', target: '', monthly: '', due: '', start: '' };
  return `<div class="field"><label for="g-name">Name</label><input class="in" id="g-name" value="${esc(g.name)}" placeholder="e.g. Trip to Montreal" required></div>
  <div class="two"><div class="field"><label for="g-target">Target ($)</label><input class="in num" id="g-target" inputmode="decimal" value="${g.target || ''}" placeholder="600"></div><div class="field"><label for="g-monthly">Each month ($)</label><input class="in num" id="g-monthly" inputmode="decimal" value="${g.monthly || ''}" placeholder="10"></div></div>
  <div class="two"><div class="field"><label for="g-due">Reach it by (optional)</label><input class="in" id="g-due" type="month" value="${esc(g.due || '')}"></div><div class="field"><label for="g-start">Already saved ($)</label><input class="in num" id="g-start" inputmode="decimal" value="${g.start || ''}" placeholder="0"></div></div>`;
}

function readGoalFields() {
  const n = (v) => roundCents(parseMoneyOr0(v));
  return {
    name: $('#g-name').value.trim(),
    target: n($('#g-target').value),
    monthly: n($('#g-monthly').value),
    due: $('#g-due').value || '',
    start: n($('#g-start').value),
  };
}

function saveGoalFrom(orig) {
  const g = readGoalFields();
  if (!g.name) {
    toast('Give the goal a name');
    $('#g-name').focus();
    return false;
  }
  if (g.name !== orig && catBy(g.name)) {
    toast(`${g.name} is already a category or goal`);
    return false;
  }
  if (orig) {
    const old = goalBy(orig);
    Object.assign(old, g);
    if (orig !== g.name) {
      const c = catBy(orig);
      if (c) c.name = g.name;
      data.txns = data.txns.map((t) => (t.cat === orig ? { ...t, cat: g.name } : t));
      if (ui.ov && ui.ov.type === 'goal') ui.ov.arg = g.name;
    }
  } else {
    data.goals.push(g);
    data.cats.push({ name: g.name, group: 'Savings goals', color: 'var(--c' + ((data.cats.length % 10) + 1) + ')' });
  }
  clearUndo();
  enqueue('saveGoal', [orig || null, g], () => scheduleSync(300));
  refresh();
  toast(orig ? 'Goal saved' : `Goal "${g.name}" created`);
  return true;
}

function goalMove(name, amount, dir, date, account) {
  const g = goalBy(name);
  if (!g || !(amount > 0)) return;
  if (dir === 'out') {
    const bal = goalBal(g);
    if (amount > bal + 0.005) {
      toast(bal > 0 ? `Only ${money(bal)} is in ${g.name}` : `${g.name} is empty`);
      return;
    }
  }
  const t = {
    ...newRecord(),
    date: date || data.today,
    cat: g.name,
    desc: dir === 'out' ? `Took from ${g.name}` : `Saved to ${g.name}`,
    amount: dir === 'out' ? -amount : amount,
    account: account || savingsAcct(),
    notes: '',
    source: 'Manual',
    bank: '',
  };
  commit(
    [{ before: null, after: t }],
    dir === 'out' ? `Took ${money(amount)} from ${g.name}` : `Put ${money(amount)} into ${g.name}`,
  );
}

function openGoalMove(name, dir) {
  const g = goalBy(name);
  if (!g) return;
  ui.draft = null;
  $('#layer').innerHTML =
    `<div class="scrim" data-a="close"></div><div class="sheetwrap"><form class="sheet" data-a="gmoveform" data-g="${esc(name)}" data-dir="${dir}" role="dialog" aria-modal="true" aria-label="${dir === 'out' ? 'Take money out' : 'Put money in'}">
   <div class="sheethead"><h2>${dir === 'out' ? 'Take from' : 'Put into'} ${esc(name)}</h2><button type="button" class="x" data-a="close" aria-label="Close">${CLOSE}</button></div>
      <div class="amountbox"><span class="sign">${dir === 'out' ? '−' : '+'}</span><input id="m-amt" inputmode="decimal" placeholder="0.00" value="${dir === 'in' && g.monthly ? g.monthly.toFixed(2) : ''}" aria-label="Amount"></div>
   <div class="sugg">${[5, 10, 25, 50, 100].map((v) => `<button type="button" class="qchip" data-a="mset" data-v="${v}">${money(v, false)}</button>`).join('')}</div>
   <div class="two"><input class="in" id="m-date" type="date" value="${data.today}" aria-label="Date"><select class="in" id="m-acct" aria-label="Account">${data.accounts.map((a) => `<option ${a === savingsAcct() ? 'selected' : ''}>${esc(a)}</option>`).join('')}</select></div>
   <p class="sub" style="margin:0">${dir === 'out' ? "Taking money out lowers the goal's balance. Log what you spend it on as a normal purchase." : "This isn't counted as spending — it shows up as saved."}</p>
   <div class="actions"><div class="grow"><button type="button" class="btn" data-a="close">Cancel</button><button class="btn primary" type="submit">${dir === 'out' ? 'Take out' : 'Put in'}</button></div></div></form></div>`;
  focusField('#m-amt');
}

function openNewGoal() {
  ui.draft = null;
  $('#layer').innerHTML =
    `<div class="scrim" data-a="close"></div><div class="sheetwrap"><form class="sheet" data-a="newgoalform" role="dialog" aria-modal="true" aria-label="New goal">
  <div class="sheethead"><h2>New goal</h2><button type="button" class="x" data-a="close" aria-label="Close">${CLOSE}</button></div>${goalFields(null)}
  <p class="sub" style="margin:0">Even $5–10 a month adds up. The app shows when you'll get there and nudges you each month.</p>
  <div class="actions"><div class="grow"><button type="button" class="btn" data-a="close">Cancel</button><button class="btn primary" type="submit">Create goal</button></div></div></form></div>`;
  focusField('#g-name');
}

/** What each data-a button does. */
export const actions = {
  goal({ el }) {
    openOv('goal', el.dataset.g);
  },
  newgoal() {
    openNewGoal();
  },
  gquick({ el }) {
    goalMove(el.dataset.g, +el.dataset.v, 'in');
  },
  gmove({ el }) {
    openGoalMove(el.dataset.g, el.dataset.dir);
  },
  mset({ el }) {
    const i = $('#m-amt');
    if (i) {
      i.value = (+el.dataset.v).toFixed(2);
      i.focus();
    }
  },
  gdel({ el }) {
    const g = goalBy(el.dataset.g);
    const n = g ? goalTx(g).length : 0;
    askConfirm({
      title: 'Delete this goal?',
      lines: [
        `<b>${esc(el.dataset.g)}</b> and its target will be deleted.`,
        n
          ? `Its ${n} entr${n === 1 ? 'y' : 'ies'} stay, but lose their category and will need one again.`
          : 'Nothing has been put in it yet.',
      ],
      button: 'Delete goal',
      run() {
        closeOv();
        catOp(
          'deleteGoal',
          [el.dataset.g],
          () => {
            const nm = el.dataset.g;
            data.goals = data.goals.filter((x) => x.name !== nm);
            data.cats = data.cats.filter((c) => c.name !== nm);
            data.txns = data.txns.map((t) => (t.cat === nm ? { ...t, cat: '' } : t));
          },
          'Goal deleted',
        );
      },
    });
  },
};

/** What each data-a form does when submitted. */
export const forms = {
  newgoalform() {
    if (saveGoalFrom(null)) closeLayer();
  },
  goalform({ form }) {
    saveGoalFrom(form.dataset.g);
  },
  gmoveform({ form }) {
    const v = roundCents(parseMoney($('#m-amt').value));
    if (!(v > 0)) {
      toast('Enter an amount above zero');
      return;
    }
    const nm = form.dataset.g,
      dir = form.dataset.dir,
      date = $('#m-date').value || data.today,
      acct = $('#m-acct').value;
    closeLayer();
    goalMove(nm, v, dir, date, acct);
  },
};
