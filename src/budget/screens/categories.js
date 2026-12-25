// Categories, groups and auto-file rules.
import { parseMoneyOr0, roundCents } from '../money.js';
import { readBudgetField } from './budget.js';
import { readSetting, writeSetting } from '../../device.js';
import { txRowHTML } from './activity.js';
import { avg, budgetFor, catBy, catSpent, curYm, expGroups, groupOf, isLive } from './calc.js';
import { barChart, tickLabel } from './charts.js';
import { askConfirm } from './confirm.js';
import { $, esc, focusField, sheetHTML, tile, toast } from './dom.js';
import { openDrill } from './drill.js';
import { mName, mShort, money, monthsBack, shiftMonth } from './format.js';
import { EDIT } from './icons.js';
import { chosenIcon, nameWithIcon, openIconSheet } from './iconPicker.js';
import { closeLayer, closeOv, openOv } from './overlays.js';
import { refresh } from './shell.js';
import { GPAL, SIDE, data, pushUndo, ui } from './state.js';
import { catOp, enqueue, scheduleSync } from './sync.js';

function billsCandidates() {
  if (data.groups.some((g) => g.g === 'Bills')) return [];
  return data.cats.filter(
    (c) =>
      groupOf(c.group).k === 'expense' &&
      /utilit|hydro|electric|phone|internet|insurance|bills?\b/i.test(c.name) &&
      !/home insurance/i.test(c.name),
  );
}

export function catDetailHTML(name) {
  const c = catBy(name);
  if (!c) return `<div class="empty">That category no longer exists.</div>`;
  const ms = monthsBack(ui.month, 12);
  const vals = ms.map((ym) => catSpent(ym, name));
  const ly = ms.map((ym) => catSpent(shiftMonth(ym, -12), name));
  const act = vals.filter((v) => v);
  const av = avg(act);
  const all = data.txns.filter((t) => t.cat === name).sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);
  const b = budgetFor(ui.month, name);
  const isExp = groupOf(c.group).k === 'expense';
  let h = `<div class="crumbs">${c.group === 'Transfers' ? '' : iconButton(c)}<span class="pill"><i class="dot" style="background:${c.color}"></i><span>${esc(c.group)}</span></span><span class="sp"></span><button class="btn sm" data-a="go" data-c="${esc(name)}" data-t="activity">See all ${all.length} in Activity</button><button class="btn sm" data-a="manage">Rename or merge</button></div>`;
  h += `<div class="kpis"><div class="card stat"><span class="l">${mName(ui.month, true)}</span><span class="v">${money(vals[11], false)}</span>${isExp ? `<span class="s">budget ${money(b, false)}</span>` : ''}</div><div class="card stat"><span class="l">12-month avg</span><span class="v">${money(av, false)}</span><span class="s">months with spending</span></div><div class="card stat"><span class="l">Last 12 months</span><span class="v">${money(
    vals.reduce((x, y) => x + y, 0),
    false,
  )}</span>${
    ly.some((v) => v)
      ? `<span class="s">year before: ${money(
          ly.reduce((x, y) => x + y, 0),
          false,
        )}</span>`
      : ''
  }</div></div>`;
  const series = [{ k: 't', name: 'This year', color: c.color, vals }];
  if (ly.some((v) => v)) series.push({ k: 'l', name: 'Year before', color: 'var(--chart-muted)', vals: ly });
  h += `<div class="card chart"><div class="ch-head"><div><h4>By month</h4><span class="sub">tap a month to see its transactions</span></div></div>${series.length > 1 ? `<div class="legend"><span><b style="background:${c.color}"></b>12 months to ${mShort(ui.month)}</span><span><b style="background:var(--chart-muted)"></b>Year before</span></div>` : ''}${barChart(
    {
      drill: (i) => openDrill({ ym: ms[i], cats: [name], cmp: ly[i] ? shiftMonth(ms[i], -12) : '' }),
      labels: tickLabel(ms),
      tips: ms.map((x) => mName(x)),
      h: 200,
      sel: 11,
      aria: name + ' by month',
      series,
      extra: isExp
        ? (i) => {
            const bb = budgetFor(ms[i], name);
            return bb > 0 ? `<div class="r"><span>Budget</span><span class="num">${money(bb, false)}</span></div>` : '';
          }
        : null,
    },
  )}</div>`;
  const mine = all.filter((t) => t.date.slice(0, 7) === ui.month);
  h += `<div class="h4"><h3>${esc(mName(ui.month))}</h3><span class="note">${mine.length} · tap one to edit</span></div>`;
  h += mine.length
    ? `<div class="list">${mine.map((t) => txRowHTML(t, false)).join('')}</div>`
    : `<div class="empty">Nothing in ${esc(name)} in ${esc(mName(ui.month))}.</div>`;
  if (all.length > mine.length)
    h += `<button class="btn wide" data-a="go" data-c="${esc(name)}" data-t="activity">See all ${all.length} ${esc(name)} transactions</button>`;
  return h;
}

const slotFull = (k) => data.slots[k] && data.slots[k].used >= data.slots[k].total;
const FULL_NOTE = "You have a lot of categories here. Merge or remove ones you don't use.";
function catUsage() {
  const m = {};
  const y0 = shiftMonth(curYm(), -11);
  data.txns.forEach((t) => {
    if (!t.cat) return;
    const o = m[t.cat] || (m[t.cat] = { n: 0, yr: 0, last: '' });
    o.n++;
    if (t.date.slice(0, 7) >= y0) o.yr += Math.abs(t.amount);
    if (t.date > o.last) o.last = t.date;
  });
  return m;
}

/** The category's icon as a button that opens the icon library. */
export const iconButton = (c) =>
  `<button type="button" class="icbtn" data-a="caticon" data-c="${esc(c.name)}" aria-label="Change the icon of ${esc(c.name)}" title="Change icon">${tile(c.name, c.color)}${EDIT}</button>`;

export function renderCategories() {
  const use = catUsage();
  const groupOpts = (sel) =>
    expGroups()
      .map((g) => `<option ${g.g === sel ? 'selected' : ''}>${esc(g.g)}</option>`)
      .join('') + `<option value="__new">+ New group…</option>`;
  const others = (c) => data.cats.filter((x) => x.name !== c.name && groupOf(x.group).k !== 'savings');
  const row = (c) => {
    const k = groupOf(c.group).k;
    const u = use[c.name] || { n: 0, yr: 0 };
    const fixed = c.name === 'Transfer';
    const def = data.defaults[c.name] || 0;
    return `<div class="crow2">${fixed ? `<span class="icbtn">${tile(c.name, c.color)}</span>` : iconButton(c)}
      <input class="cname" value="${esc(c.name)}" data-a="rename" data-c="${esc(c.name)}" aria-label="Name of ${esc(c.name)}" ${fixed ? 'disabled' : ''}>
      ${k === 'expense' ? `<label class="cdef"><span>$</span><input inputmode="decimal" value="${def ? Math.round(def * 100) / 100 : ''}" placeholder="0" data-a="cdef" data-c="${esc(c.name)}" aria-label="Default monthly budget for ${esc(c.name)}"><small>/mo</small></label>` : `<span></span>`}
      <button class="cuse" data-a="catdetail" data-c="${esc(c.name)}" title="Open ${esc(c.name)}">${u.n} txn${u.n === 1 ? '' : 's'}${u.yr ? ` · ${money(u.yr, false)}/yr` : ''}</button>
      <span class="cmore">${k === 'expense' ? `<select data-a="regroup" data-c="${esc(c.name)}" aria-label="Group for ${esc(c.name)}">${groupOpts(c.group)}</select><button class="minibtn ${c.fixed ? 'on' : ''}" data-a="cfixed" data-c="${esc(c.name)}" aria-pressed="${!!c.fixed}" title="Fixed bills cost about the same every month (rent, insurance, loan payments)">${c.fixed ? '✓ Fixed bill' : 'Fixed bill?'}</button><button class="minibtn" data-a="cside" data-c="${esc(c.name)}" data-v="1" title="Track it, but leave it out of spending totals (like tuition)">Keep on the side</button>` : k === 'side' ? `<button class="minibtn" data-a="cside" data-c="${esc(c.name)}" data-v="0">Count in spending</button>` : ''}
      ${
        fixed
          ? ''
          : `<select data-a="merge" data-c="${esc(c.name)}" aria-label="Merge ${esc(c.name)} into another category"><option value="">Merge into…</option>${others(
              c,
            )
              .map((o) => `<option>${esc(o.name)}</option>`)
              .join(
                '',
              )}</select><button class="minibtn" data-a="delcat" data-c="${esc(c.name)}">${u.n && (k === 'expense' || k === 'side') ? 'Stop using' : 'Remove'}</button>`
      }</span></div>`;
  };
  let h = `<div class="pagehead"><div><p class="sub">Rename, regroup, merge or add. Every change applies everywhere: past transactions, budgets, rules and charts. The $ amount is each category's default monthly budget.</p></div><button class="btn primary" data-a="newcatin" data-g="${esc(expGroups()[0]?.g || '')}" data-k="expense">+ New category</button></div>`;
  if (slotFull('expense')) h += `<div class="notice">${FULL_NOTE}</div>`;
  {
    const bc = billsCandidates();
    const off = readSetting('budget.billsTip') === 'no';
    if (bc.length && !off)
      h += `<div class="notebox billstip"><b>Keep bills apart from housing?</b> Move ${bc.map((c) => esc(c.name)).join(', ')} into a new <b>Bills</b> group, so Housing is just rent. Nothing else changes.<div class="row2"><button class="btn primary sm" data-a="billsyes">Make a Bills group</button><button class="btn sm" data-a="billsno">No thanks</button></div></div>`;
  }
  expGroups().forEach((g) => {
    const cs = data.cats.filter((c) => c.group === g.g && isLive(c));
    if (!cs.length) return;
    const b = cs.reduce((s, c) => s + (data.defaults[c.name] || 0), 0);
    h += `<section class="cgroup"><div class="cgh"><h3>${esc(g.g)}</h3><span class="sub">${cs.length} · ${money(b, false)}/mo default budget</span><span class="sp"></span><button class="minibtn" data-a="grename" data-g="${esc(g.g)}">Rename</button>${expGroups().length > 1 ? `<button class="minibtn" data-a="gremove" data-g="${esc(g.g)}">Remove</button>` : ''}<button class="minibtn acc" data-a="newcatin" data-g="${esc(g.g)}" data-k="expense">+ Add</button></div><div class="card flushcard">${cs.map(row).join('')}</div></section>`;
  });
  [
    [SIDE, 'side', 'Tracked, but not counted in spending (like tuition)'],
    ['Income', 'income', 'Money coming in'],
    ['Transfers', 'transfer', 'Moves between your own accounts · never counted'],
  ].forEach(([g, k, note]) => {
    const cs = data.cats.filter((c) => c.group === g && isLive(c));
    if (!cs.length && k !== 'income') return;
    h += `<section class="cgroup"><div class="cgh"><h3>${g}</h3><span class="sub">${note}</span><span class="sp"></span>${k === 'income' ? `<button class="minibtn acc" data-a="newcatin" data-k="income">+ Add</button>` : ''}</div><div class="card flushcard">${cs.map(row).join('')}</div></section>`;
  });
  h += `<section class="cgroup"><div class="cgh"><h3>Savings goals</h3><span class="sub">${data.goals.length} goals</span><span class="sp"></span><button class="minibtn acc" data-a="tab" data-t="goals">Manage in Goals →</button></div></section>`;
  {
    const ar = data.cats.filter((c) => c.archived);
    if (ar.length)
      h += `<section class="cgroup"><div class="cgh"><h3>No longer used</h3><span class="sub">Kept for your history. Old transactions and past months still show them.</span></div><div class="card flushcard">${ar
        .map((c) => {
          const u = use[c.name] || { n: 0 };
          return `<div class="mrow" style="grid-template-columns:1fr auto auto"><span><i class="dot" style="background:${c.color}"></i> ${esc(c.name)} <span class="sub">· since ${mShort(c.archived)}</span></span><button class="cuse" data-a="catdetail" data-c="${esc(c.name)}">${u.n} txn${u.n === 1 ? '' : 's'}</button><button class="minibtn" data-a="catback" data-c="${esc(c.name)}">Use again</button></div>`;
        })
        .join('')}</div></section>`;
  }
  // rules
  h += `<section class="cgroup"><div class="cgh"><h3>Auto-file rules</h3><span class="sub">Statement rows containing the text get that category</span><span class="sp"></span><button class="minibtn acc" data-a="reapply">Re-apply to uncategorized</button></div><div class="card flushcard">`;
  if (!data.rules.length)
    h += `<div class="empty">No rules yet. Tick “always file” when you categorize a transaction.</div>`;
  data.rules.forEach((r) => {
    h += `<div class="mrow" style="grid-template-columns:minmax(0,1fr) auto auto"><span style="overflow-wrap:anywhere"><code class="num">${esc(r.kw)}</code>${r.rename ? ` <span class="sub">→ ${esc(r.rename)}</span>` : ''}</span><button class="pill" data-a="catdetail" data-c="${esc(r.cat)}"><i class="dot" style="background:${catBy(r.cat)?.color || 'var(--c9)'}"></i><span>${esc(r.cat)}</span></button><button class="minibtn" data-a="delrule" data-r="${esc(r.row)}">Remove</button></div>`;
  });
  return h + `</div></section>`;
}

export function openCatSheet(group, kind) {
  ui.draft = null;
  const full = slotFull(kind === 'income' ? 'income' : 'expense');
  $('#layer').innerHTML = sheetHTML(
    'New category',
    `${nameWithIcon({ id: 'nc-name', label: 'Icon and name', placeholder: 'e.g. Studio gear' })}
   <div class="field"><label for="nc-kind">Type</label><select class="in" id="nc-kind"><option value="expense" ${kind !== 'income' ? 'selected' : ''}>Spending</option><option value="income" ${kind === 'income' ? 'selected' : ''}>Income</option></select></div>
   <div class="field" id="nc-gwrap" ${kind === 'income' ? 'hidden' : ''}><label for="nc-group">Group</label><select class="in" id="nc-group">${expGroups()
     .map((g) => `<option ${g.g === group ? 'selected' : ''}>${esc(g.g)}</option>`)
     .join(
       '',
     )}<option value="__new">+ New group…</option></select><input class="in" id="nc-newgroup" placeholder="New group name" hidden style="margin-top:6px"></div>
   <div class="field" id="nc-bwrap" ${kind === 'income' ? 'hidden' : ''}><label for="nc-budget">Default monthly budget</label><input class="in" id="nc-budget" inputmode="decimal" placeholder="0"></div>
   ${full ? `<div class="notice">${FULL_NOTE}</div>` : ''}
   <div class="btnrow"><button class="btn" type="button" data-a="close">Cancel</button><button class="btn primary" type="submit">Add category</button></div>`,
    'newcatform',
  );
  focusField('#nc-name');
}

function openGroupRemove(g) {
  const others = expGroups().filter((x) => x.g !== g.g && x.g !== g);
  const n = data.cats.filter((c) => c.group === g).length;
  ui.draft = null;
  $('#layer').innerHTML = sheetHTML(
    'Remove group',
    `<input type="hidden" id="gx-old" value="${esc(g)}"><p style="margin:0">Move the ${n} categor${n === 1 ? 'y' : 'ies'} in <b>${esc(g)}</b> to another group. Nothing else changes: transactions and budgets stay as they are. To drop a category too, use its Remove button.</p><div class="field"><label for="gx-to">Move them to</label><select class="in" id="gx-to">${others.map((x) => `<option>${esc(x.g)}</option>`).join('')}</select></div><div class="btnrow"><button class="btn" type="button" data-a="close">Cancel</button><button class="btn primary" type="submit">Remove group</button></div>`,
    'gremoveform',
  );
}

function openGroupSheet(g) {
  ui.draft = null;
  $('#layer').innerHTML = sheetHTML(
    'Rename group',
    `<div class="field"><label for="gr-name">Group name</label><input class="in" id="gr-name" value="${esc(g)}" data-old="${esc(g)}" autocomplete="off"></div><p class="sub" style="margin:0">All ${data.cats.filter((c) => c.group === g).length} categories in it move with it.</p><div class="btnrow"><button class="btn" type="button" data-a="close">Cancel</button><button class="btn primary" type="submit">Save</button></div>`,
    'groupform',
  );
  focusField('#gr-name');
}

function openNewGroup(c) {
  ui.draft = null;
  $('#layer').innerHTML = sheetHTML(
    'New group',
    `<div class="field"><label for="ng-name">Group name</label><input class="in" id="ng-name" autocomplete="off" placeholder="e.g. Creative"></div><input type="hidden" id="ng-cat" value="${esc(c.name)}"><div class="btnrow"><button class="btn" type="button" data-a="close">Cancel</button><button class="btn primary" type="submit">Move ${esc(c.name)} there</button></div>`,
    'newgroupform',
  );
  focusField('#ng-name');
}

function askMerge(from, to) {
  const n = data.txns.filter((t) => t.cat === from).length;
  askConfirm({
    title: 'Merge categories?',
    lines: [
      `${n} transaction${n === 1 ? '' : 's'} move${n === 1 ? 's' : ''} from <b>${esc(from)}</b> into <b>${esc(to)}</b>, then ${esc(from)} is removed.`,
      `Rules and month budgets for ${esc(from)} move to ${esc(to)} too. Its default budget is dropped.`,
    ],
    keep: 'Keep both',
    button: 'Merge',
    run: () => doMerge(from, to),
  });
}

function doMerge(from, to) {
  const n = data.txns.filter((t) => t.cat === from).length;
  catOp(
    'mergeCategory',
    [from, to],
    () => {
      data.txns = data.txns.map((t) => (t.cat === from ? { ...t, cat: to } : t));
      data.rules.forEach((r) => {
        if (r.cat === from) r.cat = to;
      });
      data.cats = data.cats.filter((c) => c.name !== from);
      delete data.defaults[from];
      Object.values(data.budgets).forEach((b) => {
        if (from in b) {
          b[to] = (b[to] || 0) + b[from];
          delete b[from];
        }
      });
    },
    `Merged ${from} into ${to} (${n})`,
  );
}

function addCatLocal(name, kind, group, budget, icon) {
  catOp(
    'addCategory',
    [name, kind, group, icon],
    () => {
      data.cats.push({
        name,
        icon,
        group: kind === 'expense' ? group : 'Income',
        color: 'var(--c' + ((data.cats.length % 10) + 1) + ')',
      });
      if (kind === 'expense' && !data.groups.find((g) => g.g === group)) {
        const i = data.groups.findIndex((g) => g.k !== 'expense');
        data.groups.splice(i < 0 ? data.groups.length : i, 0, {
          g: group,
          k: 'expense',
          color: GPAL[data.groups.length % GPAL.length],
        });
      }
      if (data.slots[kind]) data.slots[kind].used++;
      if (budget > 0) data.defaults[name] = budget;
    },
    `Added ${name}`,
  );
  if (kind === 'expense' && budget > 0) enqueue('setDefaultBudgets', [{ [name]: budget }]);
}

/** What each data-a button does. */
export const actions = {
  catdetail({ el }) {
    openOv('cat', el.dataset.c);
  },
  manage() {
    closeOv();
    ui.tab = 'budget';
    ui.bview = 'cats';
    refresh();
    window.scrollTo(0, 0);
  },
  caticon({ el }) {
    const c = catBy(el.dataset.c);
    if (!c) return;
    openIconSheet({
      name: c.name,
      picked: c.icon,
      save(icon) {
        catOp(
          'setCategoryIcon',
          [c.name, icon],
          () => {
            const now = catBy(c.name); // the list may have been read again while the window was open
            if (now) now.icon = icon;
          },
          `New icon for ${c.name}`,
        );
      },
    });
  },
  newcatin({ el }) {
    openCatSheet(el.dataset.g || '', el.dataset.k || 'expense');
  },
  grename({ el }) {
    openGroupSheet(el.dataset.g);
  },
  gremove({ el }) {
    openGroupRemove(el.dataset.g);
  },
  billsyes() {
    const bc = billsCandidates();
    bc.forEach((c) => {
      catOp('setCategoryGroup', [c.name, 'Bills'], () => {
        c.group = 'Bills';
        c.realGroup = 'Bills';
        if (!data.groups.find((x) => x.g === 'Bills')) {
          const k = data.groups.findIndex((x) => x.k !== 'expense');
          data.groups.splice(k < 0 ? data.groups.length : k, 0, {
            g: 'Bills',
            k: 'expense',
            color: GPAL[data.groups.length % GPAL.length],
          });
        }
      });
    });
    toast(`Moved ${bc.length} into Bills`);
  },
  billsno() {
    writeSetting('budget.billsTip', 'no');
    refresh();
  },
  cfixed({ el }) {
    const c = catBy(el.dataset.c);
    if (!c) return;
    const on = !c.fixed;
    catOp(
      'setCategoryFixed',
      [c.name, on],
      () => {
        c.fixed = on;
      },
      on ? `${c.name} is a fixed bill now` : `${c.name} is flexible now`,
    );
  },
  delcat({ el }) {
    const c = catBy(el.dataset.c);
    if (!c) return;
    const n = data.txns.filter((t) => t.cat === c.name).length;
    const k = groupOf(c.group).k;
    if (k !== 'expense' && k !== 'side') {
      const remove = () =>
        catOp(
          'deleteCategory',
          [c.name],
          () => {
            data.txns = data.txns.map((t) => (t.cat === c.name ? { ...t, cat: '' } : t));
            data.rules = data.rules.filter((r) => r.cat !== c.name);
            data.cats = data.cats.filter((x) => x !== c);
          },
          `Removed ${c.name}`,
        );
      askConfirm({
        title: `Remove ${c.name}?`,
        lines: n
          ? [
              `Its ${n} transaction${n === 1 ? '' : 's'} stay, but lose this category and will need one again.`,
              'To keep them labelled, use “Merge into…” instead.',
            ]
          : ['Nothing is filed under it. Any auto-file rules for it are removed too.'],
        button: 'Remove',
        run: remove,
      });
      return;
    }
    if (n) {
      c.archived = curYm();
      refresh();
      pushUndo({ arch: c.name, msg: `stop using ${c.name}` });
      toast(`${c.name} is no longer used. Its ${n} old transaction${n === 1 ? '' : 's'} keep it.`, true);
      enqueue('archiveCategory', [c.name, true], () => scheduleSync(300));
      return;
    }
    const snap = {
      name: c.name,
      icon: c.icon,
      group: c.realGroup || c.group,
      fixed: c.fixed,
      color: c.color,
      def: data.defaults[c.name] || 0,
    };
    data.cats = data.cats.filter((x) => x !== c);
    delete data.defaults[c.name];
    refresh();
    pushUndo({ readd: snap, msg: `remove ${c.name}` });
    toast(`Removed ${c.name}`, true);
    enqueue('deleteCategory', [c.name], () => scheduleSync(300));
  },
  catback({ el }) {
    const c = catBy(el.dataset.c);
    if (!c) return;
    catOp(
      'archiveCategory',
      [c.name, false],
      () => {
        c.archived = '';
      },
      `${c.name} is back in your budget`,
    );
  },
  delrule({ el }) {
    const r = data.rules.find((x) => x.row === el.dataset.r);
    if (!r) {
      toast('Still saving that rule — try again in a moment.');
      return;
    }
    askConfirm({
      title: 'Remove this rule?',
      lines: [
        `New transactions with <b>${esc(r.kw)}</b> won't be filed under ${esc(r.cat)} by themselves any more. Ones already filed stay as they are.`,
      ],
      button: 'Remove rule',
      run: () =>
        catOp(
          'deleteRule',
          [r.row, r.kw],
          () => {
            data.rules = data.rules.filter((x) => x !== r);
          },
          'Rule removed',
        ),
    });
  },
  reapply() {
    enqueue('reapplyRulesApp', [], (n) => {
      toast(n ? `Rules filed ${n} transaction${n > 1 ? 's' : ''}` : 'No uncategorized rows matched a rule');
      scheduleSync(200);
    });
    toast('Applying rules…');
  },
};

/** What each data-a form does when submitted. */
export const forms = {
  gremoveform() {
    const from = $('#gx-old').value,
      to = $('#gx-to').value;
    if (!to) return;
    closeLayer();
    catOp(
      'renameGroup',
      [from, to],
      () => {
        data.cats.forEach((c) => {
          if (c.group === from) {
            c.group = to;
            c.realGroup = to;
          }
        });
        data.groups = data.groups.filter((x) => x.g !== from);
      },
      `Moved everything in ${from} to ${to}`,
    );
  },
  newcatform() {
    const name = $('#nc-name').value.trim();
    const kind = $('#nc-kind').value;
    let group = $('#nc-group').value;
    if (group === '__new') group = $('#nc-newgroup').value.trim();
    const budget = roundCents(parseMoneyOr0($('#nc-budget').value));
    if (!name) {
      toast('Give the category a name');
      $('#nc-name').focus();
      return;
    }
    if (catBy(name)) {
      toast(`${name} already exists`);
      return;
    }
    if (kind === 'expense' && !group) {
      toast('Give the new group a name');
      return;
    }
    const icon = chosenIcon();
    closeLayer();
    addCatLocal(name, kind, group, budget, icon);
  },
  newgroupform() {
    const c = catBy($('#ng-cat').value);
    const g = $('#ng-name').value.trim();
    if (!g) {
      toast('Give the group a name');
      return;
    }
    closeLayer();
    if (!c) return;
    catOp(
      'setCategoryGroup',
      [c.name, g],
      () => {
        c.group = g;
        if (!data.groups.find((x) => x.g === g)) {
          const k = data.groups.findIndex((x) => x.k !== 'expense');
          data.groups.splice(k < 0 ? data.groups.length : k, 0, {
            g,
            k: 'expense',
            color: GPAL[data.groups.length % GPAL.length],
          });
        }
      },
      `Moved ${c.name} to ${g}`,
    );
  },
  groupform() {
    const inp = $('#gr-name');
    const old = inp.dataset.old,
      nn = inp.value.trim();
    closeLayer();
    if (!nn || nn === old) return;
    if (expGroups().some((g) => g.g === nn)) {
      toast(`${nn} already exists`);
      return;
    }
    catOp(
      'renameGroup',
      [old, nn],
      () => {
        data.cats.forEach((c) => {
          if (c.group === old) c.group = nn;
        });
        data.groups.forEach((g) => {
          if (g.g === old) g.g = nn;
        });
      },
      `Group renamed to ${nn}`,
    );
  },
};

/** What each data-a field, or #id field, does when changed. */
export const changes = {
  rename({ el }) {
    const c = catBy(el.dataset.c);
    if (!c) return;
    const old = c.name;
    const nn = el.value.trim();
    if (!nn || nn === old || catBy(nn)) {
      if (nn && nn !== old) toast(`${nn} already exists`);
      el.value = old;
      return;
    }
    catOp(
      'renameCategory',
      [old, nn],
      () => {
        c.name = nn;
        data.txns = data.txns.map((t) => (t.cat === old ? { ...t, cat: nn } : t));
        data.rules.forEach((r) => {
          if (r.cat === old) r.cat = nn;
        });
        [...Object.values(data.budgets), data.defaults].forEach((b) => {
          if (old in b) {
            b[nn] = b[old];
            delete b[old];
          }
        });
      },
      `Renamed to ${nn}`,
    );
  },
  cdef({ el }) {
    const name = el.dataset.c;
    const amount = el.value.trim() === '' ? 0 : readBudgetField(el);
    if (amount == null) {
      el.value = data.defaults[name] || '';
      return;
    }
    if ((data.defaults[name] || 0) === amount) return;
    catOp(
      'setDefaultBudgets',
      [{ [name]: amount }],
      () => {
        data.defaults[name] = amount;
      },
      `${name}: ${money(amount, false)}/mo default`,
    );
  },
  merge({ el }) {
    const to = el.value;
    el.value = '';
    if (to) askMerge(el.dataset.c, to);
  },
  regroup({ el }) {
    const c = catBy(el.dataset.c);
    if (!c) return;
    const group = el.value;
    if (group === '__new') {
      el.value = c.group;
      openNewGroup(c);
      return;
    }
    catOp(
      'setCategoryGroup',
      [c.name, group],
      () => {
        c.group = group;
      },
      `Moved to ${group}`,
    );
  },
  '#nc-kind'({ el }) {
    const income = el.value === 'income';
    $('#nc-gwrap').hidden = income;
    $('#nc-bwrap').hidden = income;
  },
  '#nc-group'({ el }) {
    const field = $('#nc-newgroup');
    field.hidden = el.value !== '__new';
    if (!field.hidden) field.focus();
  },
};
