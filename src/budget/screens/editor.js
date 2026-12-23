// Adding and editing one transaction.
import { drawActList, renderBulk } from './activity.js';
import {
  catBy,
  freshDay,
  genericBank,
  isLive,
  kindOfCat,
  kindOfTx,
  matchRule,
  norm,
  quickFor,
  storeKey,
  topCats,
  transferHint,
} from './calc.js';
import { armOnce } from './confirm.js';
import { $, esc } from './dom.js';
import { money } from './format.js';
import { CLOSE } from './icons.js';
import { closeLayer } from './overlays.js';
import { closeSideOverlay } from './shell.js';
import { ctx, data, ui } from './state.js';
import { commit } from './sync.js';

export function openEdit(id, focusCat) {
  const t = id ? data.txns.find((x) => x.id === id) : null;
  if (id && !t) return;
  ui.draft = t
    ? { ...t, orig: t, dir: dirOf(t), abs: Math.abs(t.amount) }
    : {
        id: null,
        dir: 'out',
        date: (freshDay(), data.today),
        cat: '',
        desc: '',
        abs: '',
        account: (data.accounts.includes(ctx.prefs().defAcct) ? ctx.prefs().defAcct : data.accounts[0]) || '',
        bank: '',
        notes: '',
        source: 'Manual',
      };
  ui.draft._rule = false;
  drawEdit(focusCat);
  if (!t) setTimeout(() => $('#e-amt')?.focus(), 60);
}

/* money in or out, whatever the category: the person can always flip it */
function dirOf(t) {
  const k = kindOfTx(t);
  if (k === 'income') return t.amount < 0 ? 'out' : 'in';
  if (k === 'savings') return t.amount < 0 ? 'in' : 'out';
  if (k === 'transfer' || !t.cat) return t.notes === 'Money in' ? 'in' : 'out';
  return t.amount < 0 || t.notes === 'Refund' ? 'in' : 'out';
}

export function setDraftCat(c) {
  const was = ui.draft.cat ? kindOfCat(ui.draft.cat) : '';
  ui.draft.cat = c;
  const k = c ? kindOfCat(c) : '';
  if (k === 'income') ui.draft.dir = 'in';
  else if (k === 'expense' && was === 'income') ui.draft.dir = 'out';
}

function catOptions(sel) {
  return (
    `<option value="">Pick a category…</option>` +
    data.groups
      .map((g) => {
        const cs = data.cats.filter((c) => c.group === g.g && (isLive(c) || c.name === sel));
        return cs.length
          ? `<optgroup label="${esc(g.g)}">${cs.map((c) => `<option ${c.name === sel ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</optgroup>`
          : '';
      })
      .join('')
  );
}

export function drawEdit(focusCat) {
  const t = ui.draft;
  const k = t.cat ? kindOfCat(t.cat) : '';
  const inn = t.dir === 'in';
  const sign = inn ? '+' : '−';
  const dirHelp =
    k === 'expense' && inn
      ? `Money back: takes it off ${esc(t.cat)}.`
      : k === 'income' && !inn
        ? 'Money out on an income category lowers that income. For spending, pick a spending category.'
        : k === 'savings'
          ? inn
            ? 'Taken out of this goal.'
            : 'Put into this goal.'
          : '';
  const hint = t.orig && !t.cat ? transferHint(t.orig) : '';
  const sugg = (t.orig && !t.cat ? quickFor(t.orig) : topCats()).filter((n) => catBy(n)).slice(0, 6);
  const descs = [
    ...new Set(
      data.txns
        .slice(-800)
        .map((x) => x.desc)
        .filter((d) => d && !genericBank(d)),
    ),
  ];
  const showRule = t.bank && !genericBank(t.bank) && t.cat && !matchRule(t.bank);
  $('#layer').innerHTML =
    `<div class="scrim lite" data-a="close"></div><div class="sheetwrap peekwrap"><div class="sheet" role="dialog" aria-modal="true" aria-label="${t.id ? 'Edit' : 'Add'} transaction">
   <div class="sheethead"><h2>${t.id ? 'Edit transaction' : 'Add transaction'}</h2><button class="x" data-a="close" aria-label="Close">${CLOSE}</button></div>
   <div class="seg dirseg" role="group" aria-label="Money in or out"><button type="button" class="${inn ? '' : 'on'}" data-a="edir" data-v="out" aria-pressed="${!inn}">Money out</button><button type="button" class="${inn ? 'on' : ''}" data-a="edir" data-v="in" aria-pressed="${inn}">Money in</button></div>
   <div class="amountbox"><span class="sign">${sign}</span><input id="e-amt" inputmode="decimal" placeholder="0.00" value="${t.abs === '' ? '' : Number(t.abs).toFixed(2)}" aria-label="Amount"></div>
   <input class="in" id="e-desc" list="descs" value="${esc(genericBank(t.desc) ? '' : t.desc)}" placeholder="${t.bank ? esc(t.bank) + ' — what was it?' : 'Description, e.g. Coffee at Tims'}" autocomplete="off" aria-label="Description"><datalist id="descs">${descs.map((d) => `<option value="${esc(d)}">`).join('')}</datalist>
   <select class="in ${t.cat ? '' : 'need'}" id="e-cat" aria-label="Category">${catOptions(t.cat)}</select>
   ${sugg.length ? `<div class="sugg">${sugg.map((n) => `<button class="qchip ${n === t.cat ? 'on' : ''}" data-a="ecat" data-c="${esc(n)}"><i class="dot" style="background:${catBy(n).color}"></i>${esc(n)}</button>`).join('')}</div>` : ''}
   ${hint ? `<p class="hint">${esc(hint)}</p>` : ''}
   <div class="two"><input class="in" id="e-date" type="date" value="${t.date}" aria-label="Date"><select class="in" id="e-acct" aria-label="Account"><option value="">No account</option>${data.accounts.map((a) => `<option ${a === t.account ? 'selected' : ''}>${esc(a)}</option>`).join('')}${t.account && !data.accounts.includes(t.account) ? `<option selected>${esc(t.account)}</option>` : ''}</select></div>
   <input class="in" id="e-notes" value="${esc(['Money in', 'Refund', 'Card payment'].includes(t.notes) ? '' : t.notes)}" placeholder="Note (optional)" aria-label="Note">
   ${dirHelp ? `<p class="hint">${dirHelp}</p>` : ''}
   ${showRule ? `<label class="checkline rule"><input type="checkbox" id="e-rule" ${t._rule ? 'checked' : ''}><span>Always file <b>${esc(storeKey(t.bank))}</b> as <b>${esc(t.cat)}</b></span></label>` : ''}
   ${t.bank ? `<div class="bankline">From ${/Import/.test(t.source) ? 'statement' : 'bank alert'}: <code>${esc(t.bank)}</code></div>` : ''}
   <p id="e-err" class="over" style="margin:0" hidden></p>
   <div class="actions">${t.id ? `<button class="btn danger" data-a="edel">Delete</button>` : ''}
     <div class="grow"><button class="btn" data-a="close">Cancel</button><button class="btn primary" data-a="esave">${t.id ? 'Save' : 'Add'}</button></div></div>
  </div></div>`;
  if (focusCat) {
    const s = $('#e-cat');
    s.classList.add('pulse');
    s.focus();
  }
}

export function readDraft() {
  if (!$('#e-amt')) return;
  const typed = $('#e-desc').value.trim();
  ui.draft.abs = $('#e-amt').value;
  ui.draft.desc = typed || (genericBank(ui.draft.desc) ? ui.draft.desc : '');
  ui.draft.date = $('#e-date').value;
  ui.draft.account = $('#e-acct').value;
  const n = $('#e-notes').value.trim();
  ui.draft.notes = n || (['Money in', 'Refund', 'Card payment'].includes(ui.draft.notes) ? ui.draft.notes : '');
  const r = $('#e-rule');
  ui.draft._rule = r ? r.checked : false;
}

export function saveDraft() {
  readDraft();
  const unreadId = ui.draft._unread;
  const amt = parseFloat(String(ui.draft.abs).replace(/[$,\s]/g, ''));
  const err = $('#e-err');
  if (!(amt > 0)) {
    err.textContent = 'Enter an amount above zero, like 12.50.';
    err.hidden = false;
    $('#e-amt').focus();
    return;
  }
  if (!ui.draft.date) {
    err.textContent = 'Pick a date.';
    err.hidden = false;
    return;
  }
  const k = ui.draft.cat ? kindOfCat(ui.draft.cat) : '';
  const inn = ui.draft.dir === 'in';
  let notes = ['Money in', 'Refund'].includes(ui.draft.notes) ? '' : ui.draft.notes,
    amount = amt;
  if (k === 'expense') {
    if (inn) {
      amount = -amt;
      if (!notes) notes = 'Refund';
    }
  } else if (k === 'income') {
    if (!inn) amount = -amt;
  } else if (k === 'savings') {
    if (inn) amount = -amt;
  } else if (inn && notes !== 'Card payment') notes = notes || 'Money in';
  else if (inn) notes = 'Money in';
  const after = {
    id: ui.draft.id || data.nextId++,
    row: ui.draft.orig ? ui.draft.orig.row : 0,
    date: ui.draft.date,
    cat: ui.draft.cat,
    desc: ui.draft.desc,
    amount: Math.round(amount * 100) / 100,
    account: ui.draft.account,
    notes,
    source: ui.draft.source || 'Manual',
    bank: ui.draft.bank,
  };
  const changes = [{ before: ui.draft.orig || null, after }];
  let learn = null,
    extra = 0;
  if (ui.draft._rule) {
    const kw = storeKey(after.bank);
    learn = { kw, cat: after.cat, rename: '' };
    data.txns.forEach((t) => {
      if (t.id !== after.id && !t.cat && t.bank && norm(t.bank).includes(norm(kw))) {
        changes.push({ before: t, after: withCat(t, after.cat) });
        extra++;
      }
    });
  }
  const msg = ui.draft.orig ? 'Saved' : `Added ${after.cat || 'transaction'} ${money(Math.abs(after.amount))}`;
  if (!ui.draft.orig) ui.month = after.date.slice(0, 7);
  if (unreadId) {
    ui.unread = ui.unread.filter((m) => m.id !== unreadId);
    ctx.backend.call('dismissUnread', [[unreadId]]);
  }
  closeLayer();
  commit(changes, msg + (learn ? (extra ? ` · rule filed ${extra} more` : ' · rule added') : ''), learn);
}

function withCat(t, cat) {
  const k = kindOfCat(cat);
  const a = { ...t, cat };
  if (t.notes === 'Money in' || t.notes === 'Refund') {
    const inc = k === 'income' || k === 'transfer';
    a.amount = inc ? Math.abs(t.amount) : -Math.abs(t.amount);
    a.notes = inc ? 'Money in' : 'Refund';
  }
  return a;
}

export function setCats(ids, cat, msg) {
  const changes = ids
    .map((id) => data.txns.find((t) => t.id === id))
    .filter(Boolean)
    .map((t) => ({ before: t, after: withCat(t, cat) }));
  if (changes.length) commit(changes, msg);
}

/** What each data-a button does. */
export const actions = {
  add() {
    if (!ui.pinned) closeSideOverlay();
    openEdit(null);
  },
  row({ id }) {
    if (ui.selecting && !ui.ov) {
      ui.sel.has(id) ? ui.sel.delete(id) : ui.sel.add(id);
      drawActList();
      renderBulk();
    } else openEdit(id);
  },
  pick({ id, event }) {
    event.stopPropagation();
    if (ui.selecting && !ui.ov) {
      ui.sel.has(id) ? ui.sel.delete(id) : ui.sel.add(id);
      drawActList();
      renderBulk();
    } else openEdit(id, true);
  },
  quick({ el, id, event }) {
    event.stopPropagation();
    setCats([id], el.dataset.c, `Filed as ${el.dataset.c}`);
  },
  ecat({ el }) {
    readDraft();
    setDraftCat(ui.draft.cat === el.dataset.c ? '' : el.dataset.c);
    drawEdit();
  },
  edir({ el }) {
    readDraft();
    ui.draft.dir = el.dataset.v;
    drawEdit();
  },
  esave() {
    saveDraft();
  },
  edel({ el }) {
    if (!armOnce(el, 'Tap again to delete')) return;
    {
      const o = ui.draft.orig;
      closeLayer();
      commit([{ before: o, after: null }], 'Deleted');
    }
  },
};
