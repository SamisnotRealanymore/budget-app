// Projects: a budget for one thing (an album, a renovation, a trip), kept apart from the monthly budget.
import { askConfirm } from './confirm.js';
import { $, esc, isDesk, tile, toast } from './dom.js';
import { MON, dName, money } from './format.js';
import { ICONS } from './icons.js';
import { closeOv, drawOv, openOv } from './overlays.js';
import { closeSideOverlay } from './shell.js';
import { clearUndo, data, pushUndo } from './state.js';
import { enqueue, resync } from './sync.js';
import { exportSheet } from './projectExport.js';
import { openLineSheet, openProjectSheet, openSpendSheet, pickReceipt } from './projectForms.js';

export const projectBy = (id) => data.projects.find((p) => p.id === id);
const cents = (n) => Math.round(n * 100) / 100;
const sum = (list, value) => cents(list.reduce((s, x) => s + value(x), 0));
const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;

/** Save something and show it as soon as it is saved. */
export function save(fn, args, message, canUndo = false) {
  enqueue(fn, args, () => {
    resync(true);
    if (message) toast(message, canUndo);
  });
}

/** What a project adds up to. The pot is the money it has, or the plan when that isn't filled in. */
export function totals(p) {
  const planned = sum(p.lines, (l) => l.planned);
  const spent = sum(p.spends, (s) => s.amount);
  const pot = p.total || planned;
  const noReceipt = p.spends.filter((s) => !s.receipts.length).length;
  return { planned, spent, pot, left: cents(pot - spent), unplanned: cents(p.total - planned), noReceipt };
}
export const spentOn = (p, lineId) =>
  sum(
    p.spends.filter((s) => s.line === lineId),
    (s) => s.amount,
  );
export const categoriesOf = (p) => [...new Set(p.lines.map((l) => l.cat))];
const colorOf = (p, cat) => `var(--c${(categoriesOf(p).indexOf(cat) % 10) + 1})`;

const meter = (spent, of) => {
  const share = of > 0 ? spent / of : spent > 0 ? 1 : 0;
  const tone = of > 0 && spent > of + 0.005 ? 'red' : share >= 0.9 && share < 1 ? 'amber' : '';
  return `<div class="meter"><i class="${tone}" style="width:${Math.max(0, Math.min(100, share * 100))}%"></i></div>`;
};
const leftText = (left) => (left < 0 ? `<span class="over">${money(-left)} over</span>` : `${money(left)} left`);

// ---------------------------------------------------------------------------
// all projects

export function renderProjects() {
  const open = data.projects.filter((p) => !p.archived);
  const put = data.projects.filter((p) => p.archived);
  const head = `<div class="pagehead"><div><h2>Projects</h2><p class="sub">A budget and receipts for one thing, like an album, a trip or a renovation. Kept apart from your monthly budget.</p></div><button class="btn primary" data-a="pjnew">+ New project</button></div>`;
  if (!data.projects.length)
    return `${head}<div class="empty card">${ICONS.projects}<b>No projects yet</b><span class="sub">Say how much money it has, plan what it goes to, then add receipts as you spend. When it's done, download everything in one file.</span></div>`;
  return `${head}${waitingNote()}<div class="gridcards">${open.map(card).join('')}</div>${open.length ? '' : '<div class="card empty">Every project is finished.</div>'}${put.length ? `<h3 class="pjsec">Finished</h3><div class="gridcards">${put.map(card).join('')}</div>` : ''}`;
}

function card(p) {
  const t = totals(p);
  return `<button class="card pjcard" data-a="pjopen" data-p="${esc(p.id)}"><span class="pjname">${projectTile(p)}<b>${esc(p.name)}</b></span><span class="gbal">${money(t.spent)}<small>${t.pot ? `of ${money(t.pot, false)}` : 'spent'}</small></span>${meter(t.spent, t.pot)}<span class="sub">${t.pot ? leftText(t.left) : 'No budget yet'}${t.noReceipt ? ` · ${plural(t.noReceipt, 'missing receipt')}` : ''}</span></button>`;
}
const projectTile = (p) =>
  p.emoji
    ? `<i class="tile emo" style="--cc:var(--c1)" aria-hidden="true">${esc(p.emoji)}</i>`
    : tile(p.name, 'var(--c1)');

/** Receipts that aren't online yet, and why. */
function waitingNote() {
  const { ids, problem } = data.receiptsWaiting;
  const mine = new Set(data.projects.flatMap((p) => p.spends.flatMap((s) => s.receipts.map((r) => r.id))));
  const n = ids.filter((id) => mine.has(id)).length;
  if (!n) return '';
  const why =
    problem === 'full'
      ? 'There is no online space left for receipts. Download a finished project, then delete it to make room.'
      : 'They are sent as soon as there is a connection.';
  return `<p class="pjwait">${plural(n, 'receipt')} only on this device so far. ${why}</p>`;
}

// ---------------------------------------------------------------------------
// one project

let view = 'budget';
let onlyMissing = false;
const VIEWS = [
  ['budget', 'Budget'],
  ['spending', 'Spending'],
  ['changes', 'Changes'],
];
const GONE = '<div class="card empty">This was removed.</div>';

export const projectTitle = (id) => projectBy(id)?.name || 'Project';

export function projectHTML(id) {
  const p = projectBy(id);
  if (!p) return GONE;
  const t = totals(p);
  const day = (d) => `${MON[+d.slice(5, 7) - 1]} ${+d.slice(8)}, ${d.slice(0, 4)}`;
  const when =
    p.from && p.until
      ? `${day(p.from)} to ${day(p.until)}`
      : p.from
        ? `From ${day(p.from)}`
        : p.until
          ? `Until ${day(p.until)}`
          : '';
  const about = [when, p.note].filter(Boolean).map(esc).join(' · ');
  return `<div class="pjpage">
    <section class="hero"><span class="lbl">${t.left < 0 ? 'Over budget' : 'Left to spend'}</span><span class="big">${money(Math.abs(t.left))}</span>${meter(t.spent, t.pot)}<span class="sub">${money(t.spent)} spent of ${money(t.pot)}</span></section>
    <div class="card trio"><div><span class="l">Planned</span><span class="v num">${money(t.planned, false)}</span></div><div><span class="l">${t.unplanned < 0 ? 'Over-planned' : 'Unplanned'}</span><span class="v num ${t.unplanned < 0 && p.total ? 'over' : ''}">${p.total ? money(Math.abs(t.unplanned), false) : '–'}</span></div><div><span class="l">Receipts</span><span class="v num">${p.spends.length - t.noReceipt}<small> of ${p.spends.length}</small></span></div></div>
    ${about ? `<p class="sub pjabout">${about}</p>` : ''}
    ${p.archived ? `<p class="pjwait">Finished on ${dName(p.archived)} ${p.archived.slice(0, 4)}. <button class="link" data-a="pjreopen" data-p="${esc(id)}">Open it again</button></p>` : addButtons(id, '')}
    ${waitingNote()}
    <div class="seg" role="group" aria-label="Show">${VIEWS.map(([k, l]) => `<button data-a="pjview" data-v="${k}" aria-pressed="${view === k}">${l}</button>`).join('')}</div>
    ${{ budget: budgetView, spending: spendingView, changes: changesView }[view](p, t)}
    <div class="pjfoot"><button class="btn wide" data-a="pjexport" data-p="${esc(id)}">Download everything</button><button class="btn" data-a="pjedit" data-p="${esc(id)}">Edit project</button>${p.archived ? '' : `<button class="btn" data-a="pjfinish" data-p="${esc(id)}">Mark as finished</button>`}</div></div>`;
}

const addButtons = (pid, line) =>
  `<div class="pjadd"><button class="btn primary" data-a="pjreceipt" data-p="${esc(pid)}" data-l="${esc(line)}">${ICONS.camera}Add a receipt</button><button class="btn" data-a="pjspend" data-p="${esc(pid)}" data-l="${esc(line)}">Add without one</button></div>`;

function budgetView(p) {
  const add = `<button class="btn wide" data-a="pjlinenew" data-p="${esc(p.id)}">+ Add a budget line</button>`;
  const loose = spentOn(p, '');
  if (!p.lines.length && !loose)
    return `<div class="card empty">Plan where the money goes. Add a line for each thing you'll pay for, like Studio rental or Paint.</div>${add}`;
  const groups = categoriesOf(p).map((cat) => {
    const lines = p.lines.filter((l) => l.cat === cat);
    const planned = sum(lines, (l) => l.planned);
    const spent = sum(lines, (l) => spentOn(p, l.id));
    return `<section><div class="cgh pjgroup"><h3>${esc(cat)}</h3><span class="sub num">${money(spent, false)} of ${money(planned, false)}</span></div><div class="card clist">${lines.map((l) => lineRow(p, l)).join('')}</div></section>`;
  });
  if (loose)
    groups.push(
      `<section><div class="cgh pjgroup"><h3>Not in the budget</h3></div><div class="card clist"><button class="crow" data-a="pjline" data-p="${esc(p.id)}" data-l=""><div class="top"><span class="name">${tile('?', 'var(--c9)')}Spending without a budget line</span><span class="num">${money(loose)}</span></div></button></div></section>`,
    );
  return groups.join('') + add;
}

function lineRow(p, l) {
  const spent = spentOn(p, l.id);
  const notes = [leftText(cents(l.planned - spent)), l.buffer && 'Buffer', l.quote && 'Has a quote'].filter(Boolean);
  return `<button class="crow" data-a="pjline" data-p="${esc(p.id)}" data-l="${esc(l.id)}"><div class="top"><span class="name">${tile(l.name, colorOf(p, l.cat))}<span>${esc(l.name)}</span></span><span class="num">${money(spent, false)} <span class="sub">/ ${money(l.planned, false)}</span></span></div>${meter(spent, l.planned)}<span class="sub">${notes.join(' · ')}</span></button>`;
}

function spendingView(p, t) {
  if (!p.spends.length && !p.deleted.length)
    return `<div class="card empty">Nothing spent yet. Take a photo of a receipt and the app fills in the amount, date and shop.</div>`;
  const missing = onlyMissing && t.noReceipt > 0;
  const filter = t.noReceipt
    ? `<div class="chips"><button class="chip" data-a="pjmissing" aria-pressed="${missing}">Missing a receipt <span class="cnt">${t.noReceipt}</span></button></div>`
    : '';
  const list = spendList(p, missing ? p.spends.filter((s) => !s.receipts.length) : p.spends);
  return filter + list + (p.deleted.length ? deletedList(p) : '');
}

function spendList(p, spends) {
  const lines = new Map(p.lines.map((l) => [l.id, l]));
  return `<div class="list">${spends
    .map((s) => {
      const line = lines.get(s.line);
      const n = s.receipts.length;
      return `<button class="tx pjspend" data-a="pjspendedit" data-p="${esc(p.id)}" data-s="${esc(s.id)}">${tile(line?.name || '?', line ? colorOf(p, line.cat) : 'var(--c9)')}<span class="main"><span class="desc">${esc(s.desc || 'Spending')}</span><span class="meta">${dName(s.date)} · ${esc(line?.name || 'Not in the budget')}</span></span><span class="right"><span class="amt">${money(s.amount)}</span>${n ? `<span class="pill2 ok">${n > 1 ? plural(n, 'receipt') : 'Receipt'}</span>` : '<span class="pill2 warn">No receipt</span>'}</span></button>`;
    })
    .join('')}</div>`;
}

function deletedList(p) {
  return `<details class="card pjdeleted"><summary>Deleted (${p.deleted.length})</summary>${p.deleted
    .map(
      (s) =>
        `<div class="pjgone"><span><b>${esc(s.desc || 'Spending')}</b><small>${dName(s.date)} · ${money(s.amount)}${s.receipts.length ? ` · ${plural(s.receipts.length, 'receipt')}` : ''}</small></span><button class="btn sm" data-a="pjrestore" data-s="${esc(s.id)}">Restore</button><button class="minibtn" data-a="pjpurge" data-p="${esc(p.id)}" data-s="${esc(s.id)}">Delete forever</button></div>`,
    )
    .join('')}</details>`;
}

const CHANGES = {
  Add: 'Added',
  Edit: 'Changed',
  Rename: 'Renamed',
  Remove: 'Removed',
  Spend: 'Spent',
  Delete: 'Deleted',
  Restore: 'Restored',
};
function changesView(p) {
  if (!p.log.length)
    return `<div class="card empty">Every change to the budget is listed here, with what it was before.</div>`;
  const amount = (c) => {
    if (c.before != null && c.after != null) return `${money(c.before)} → ${money(c.after)}`;
    const only = c.after ?? c.before;
    return only == null ? '' : money(only);
  };
  return `<div class="card pjlog">${p.log
    .slice(0, 200)
    .map(
      (c) =>
        `<div><span><b>${CHANGES[c.action] || esc(c.action)}</b> ${esc(c.what)}<small>${dName(c.at.slice(0, 10))} ${c.at.slice(0, 4)}, ${c.at.slice(11, 16)}</small></span><span class="num">${amount(c)}</span></div>`,
    )
    .join('')}</div>`;
}

// ---------------------------------------------------------------------------
// one budget line

export const lineTitle = ({ pid, line }) =>
  projectBy(pid)?.lines.find((l) => l.id === line)?.name || 'Not in the budget';

export function lineHTML({ pid, line }) {
  const p = projectBy(pid);
  const l = p?.lines.find((x) => x.id === line);
  if (!p || (line && !l)) return GONE;
  const spends = p.spends.filter((s) => s.line === line);
  const spent = spentOn(p, line);
  const left = cents((l?.planned || 0) - spent);
  const facts = l
    ? [l.cat, l.approved != null && `${money(l.approved)} approved`, l.quote && 'has a quote', l.buffer && 'buffer']
    : ['Give each one a budget line, or leave it here.'];
  return `<div class="pjpage"><section class="hero"><span class="lbl">${!l ? 'Spent' : left < 0 ? 'Over plan' : 'Left'}</span><span class="big">${money(l ? Math.abs(left) : spent)}</span>${l ? meter(spent, l.planned) + `<span class="sub">${money(spent)} spent of ${money(l.planned)} planned</span>` : ''}</section>
    <p class="sub pjabout">${facts.filter(Boolean).map(esc).join(' · ')}${l?.notes ? `<br>${esc(l.notes)}` : ''}</p>
    ${p.archived ? '' : addButtons(pid, line)}
    ${spends.length ? spendList(p, spends) : '<div class="card empty">Nothing spent on this yet.</div>'}
    ${l ? `<button class="btn wide" data-a="pjlineedit" data-p="${esc(pid)}" data-l="${esc(line)}">Edit this budget line</button>` : ''}</div>`;
}

/** What each data-a button does. */
export const actions = {
  pjnew() {
    openProjectSheet(null);
  },
  pjopen({ el }) {
    view = 'budget';
    onlyMissing = false;
    if (!isDesk()) closeSideOverlay();
    openOv('project', el.dataset.p);
  },
  pjview({ el }) {
    view = el.dataset.v;
    drawOv();
  },
  pjmissing() {
    onlyMissing = !onlyMissing;
    drawOv();
  },
  pjedit({ el }) {
    openProjectSheet(projectBy(el.dataset.p));
  },
  pjline({ el }) {
    openOv('pjline', { pid: el.dataset.p, line: el.dataset.l });
  },
  pjlinenew({ el }) {
    openLineSheet(projectBy(el.dataset.p), null);
  },
  pjlineedit({ el }) {
    const p = projectBy(el.dataset.p);
    openLineSheet(
      p,
      p.lines.find((l) => l.id === el.dataset.l),
    );
  },
  pjreceipt({ el }) {
    pickReceipt((file) => openSpendSheet(projectBy(el.dataset.p), null, { line: el.dataset.l, file }));
  },
  pjspend({ el }) {
    openSpendSheet(projectBy(el.dataset.p), null, { line: el.dataset.l });
  },
  pjspendedit({ el }) {
    const p = projectBy(el.dataset.p);
    openSpendSheet(
      p,
      p.spends.find((s) => s.id === el.dataset.s),
    );
  },
  pjrestore({ el }) {
    save('deleteSpend', [el.dataset.s, false], 'Restored');
  },
  pjpurge({ el }) {
    const s = projectBy(el.dataset.p).deleted.find((x) => x.id === el.dataset.s);
    const n = s.receipts.length;
    askConfirm({
      title: 'Delete forever?',
      lines: [
        `<b>${esc(s.desc || 'Spending')}</b> · ${money(s.amount)}${n ? ` and its ${plural(n, 'receipt')}` : ''} will be gone for good.`,
      ],
      button: 'Delete forever',
      run: () => save('purgeSpend', [s.id], 'Deleted for good'),
    });
  },
  pjexport({ el }) {
    exportSheet(projectBy(el.dataset.p));
  },
  pjfinish({ el }) {
    const id = el.dataset.p;
    pushUndo({ call: ['archiveProject', [id, false]], msg: 'Finished' });
    save('archiveProject', [id, true], 'Moved to Finished. Everything in it is kept.', true);
  },
  pjreopen({ el }) {
    save('archiveProject', [el.dataset.p, false], 'Open again');
  },
};

/** Ask, then remove a project and everything in it. */
export function askDeleteProject(p) {
  const n = p.spends.concat(p.deleted).reduce((count, s) => count + s.receipts.length, 0);
  askConfirm({
    title: 'Delete this project?',
    lines: [
      `<b>${esc(p.name)}</b> will be deleted with its ${plural(p.lines.length, 'budget line')}, ${plural(p.spends.length, 'purchase')} and ${plural(n, 'receipt')}.`,
      'Use “Download everything” first if you may need the receipts. To just put it away, choose “Mark as finished”.',
    ],
    sure: `Yes, delete ${p.name} and its receipts for good`,
    button: 'Delete project',
    run() {
      $('#layer').innerHTML = '';
      closeOv();
      clearUndo();
      save('deleteProject', [p.id], 'Project deleted');
    },
  });
}
