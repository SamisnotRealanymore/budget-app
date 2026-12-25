// The windows for a project, a budget line and one purchase with its receipts.
import { saveFile } from '../../device.js';
import { newId } from '../../store.js';
import { parseMoney, parseMoneyOr0, roundCents } from '../money.js';
import { askConfirm } from './confirm.js';
import { $, esc, focusField, sheetHTML, toast, toastError } from './dom.js';
import { money } from './format.js';
import { backOv, closeLayer } from './overlays.js';
import { askDeleteProject, categoriesOf, projectBy, save, spentOn } from './projects.js';
import { ctx, data, pushUndo, ui } from './state.js';

const amountValue = (n) => (n ? n.toFixed(2) : '');
const open = (html) => {
  ui.draft = null;
  $('#layer').innerHTML = html;
};
const buttons = (saveLabel, remove = '') =>
  `<div class="actions">${remove}<div class="grow"><button class="btn" type="button" data-a="close">Cancel</button><button class="btn primary" type="submit">${saveLabel}</button></div></div>`;

/** Read an amount box. Says what's wrong and returns null when it can't be read. */
function readAmount(selector, { required = false } = {}) {
  const field = $(selector);
  if (!field.value.trim() && !required) return 0;
  const n = roundCents(parseMoney(field.value));
  if (Number.isFinite(parseMoney(field.value)) && (n || !required)) return n;
  toast('Enter an amount, like 12.50');
  field.focus();
  return null;
}
function readName(selector, message) {
  const name = $(selector).value.trim();
  if (name) return name;
  toast(message);
  $(selector).focus();
  return '';
}

// ---------------------------------------------------------------------------
// project

const EMOJI = ['🎵', '🎬', '🎨', '🏠', '✈️', '🎉', '💼', '🌱'];

export function openProjectSheet(p) {
  open(
    sheetHTML(
      p ? 'Edit project' : 'New project',
      `<input type="hidden" id="pj-id" value="${esc(p?.id || '')}">
   <div class="field"><label for="pj-name">Name</label><input class="in" id="pj-name" value="${esc(p?.name || '')}" placeholder="e.g. Our album, Kitchen, Japan trip" autocomplete="off"></div>
   <div class="field"><label for="pj-total">Money for the project ($)</label><input class="in num" id="pj-total" inputmode="decimal" value="${amountValue(p?.total)}" placeholder="5000"><small class="sub">A grant, savings, or the most you want to spend.</small></div>
   <div class="field"><span class="flabel">Picture</span><div class="pjemoji" role="group" aria-label="Picture">${EMOJI.map((e) => `<button type="button" data-a="pjemoji" data-e="${e}" aria-pressed="${p?.emoji === e}">${e}</button>`).join('')}</div></div>
   <div class="two"><div class="field"><label for="pj-from">Starts (optional)</label><input class="in" type="date" id="pj-from" value="${p?.from || ''}"></div><div class="field"><label for="pj-until">Ends (optional)</label><input class="in" type="date" id="pj-until" value="${p?.until || ''}"></div></div>
   <div class="field"><label for="pj-note">Note (optional)</label><input class="in" id="pj-note" value="${esc(p?.note || '')}" autocomplete="off"></div>
   ${buttons(p ? 'Save' : 'Create project', p ? `<button type="button" class="btn danger" data-a="pjdelete">Delete</button>` : '')}`,
      'pjform',
    ),
  );
  if (!p) focusField('#pj-name');
}

function saveProject() {
  const id = $('#pj-id').value || null;
  const name = readName('#pj-name', 'Give the project a name');
  if (!name) return;
  const total = readAmount('#pj-total');
  if (total == null) return;
  const from = $('#pj-from').value;
  const until = $('#pj-until').value;
  if (from && until && until < from) {
    toast('The end is before the start');
    return;
  }
  const emoji = $('.pjemoji [aria-pressed=true]')?.dataset.e || '';
  const fields = { name, total, emoji, note: $('#pj-note').value, from, until };
  closeLayer();
  save('saveProject', [id, fields], id ? 'Project saved' : `${name} is ready. Open it to plan the budget.`);
}

// ---------------------------------------------------------------------------
// budget line

export function openLineSheet(p, l) {
  const categories = [...new Set([...categoriesOf(p), 'People', 'Equipment', 'Space', 'Marketing', 'Food', 'Travel'])];
  const left = p.total ? p.total - p.lines.reduce((s, x) => s + (x === l ? 0 : x.planned), 0) : 0;
  open(
    sheetHTML(
      l ? 'Edit budget line' : 'Add a budget line',
      `<input type="hidden" id="pl-pid" value="${esc(p.id)}"><input type="hidden" id="pl-id" value="${esc(l?.id || '')}">
   <div class="field"><label for="pl-name">What is it for?</label><input class="in" id="pl-name" value="${esc(l?.name || '')}" placeholder="e.g. Studio rental" autocomplete="off"></div>
   <div class="field"><label for="pl-cat">Category</label><input class="in" id="pl-cat" list="pl-cats" value="${esc(l?.cat || p.lines.at(-1)?.cat || '')}" placeholder="Pick one or type your own" autocomplete="off"><datalist id="pl-cats">${categories.map((c) => `<option value="${esc(c)}">`).join('')}</datalist></div>
   <div class="two"><div class="field"><label for="pl-plan">Planned ($)</label><input class="in num" id="pl-plan" inputmode="decimal" value="${amountValue(l?.planned)}" placeholder="0.00"></div><div class="field"><label for="pl-appr">Approved ($)</label><input class="in num" id="pl-appr" inputmode="decimal" value="${l?.approved != null ? l.approved.toFixed(2) : ''}" placeholder="–"></div></div>
   <small class="sub">${left > 0 ? `${money(left)} of the project's money is still free. ` : ''}“Approved” is for grants: what the funder agreed to, next to what you plan now.</small>
   <label class="checkline"><input type="checkbox" id="pl-quote" ${l?.quote ? 'checked' : ''}><span>I have a quote for this</span></label>
   <label class="checkline"><input type="checkbox" id="pl-buffer" ${l?.buffer ? 'checked' : ''}><span>Buffer: kept aside in case it's needed</span></label>
   <div class="field"><label for="pl-notes">Note (optional)</label><input class="in" id="pl-notes" value="${esc(l?.notes || '')}" autocomplete="off"></div>
   ${buttons(l ? 'Save' : 'Add line', l ? `<button type="button" class="btn danger" data-a="pjlinedel">Remove</button>` : '')}`,
      'pjlineform',
    ),
  );
  if (!l) focusField('#pl-name');
}

function saveLine() {
  const name = readName('#pl-name', 'Say what the line is for');
  if (!name) return;
  const planned = readAmount('#pl-plan');
  if (planned == null) return;
  const approved = $('#pl-appr').value.trim() ? parseMoneyOr0($('#pl-appr').value) : null;
  const id = $('#pl-id').value || null;
  const fields = {
    name,
    cat: $('#pl-cat').value,
    planned,
    approved,
    quote: $('#pl-quote').checked,
    buffer: $('#pl-buffer').checked,
    notes: $('#pl-notes').value,
  };
  const pid = $('#pl-pid').value;
  closeLayer();
  save('saveLine', [pid, id, fields], id ? 'Saved' : `Added ${name}`);
}

// ---------------------------------------------------------------------------
// one purchase and its receipts

/** The purchase being added or edited: { p, spend, receipts, files, reading }. */
let draft = null;

/** Let the person take a photo, or pick a picture or PDF. */
export function pickReceipt(onFile) {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'image/*,application/pdf';
  input.className = 'pjfile';
  input.setAttribute('aria-hidden', 'true');
  input.tabIndex = -1;
  input.addEventListener('change', () => {
    input.remove();
    if (input.files[0]) onFile(input.files[0]);
  });
  input.addEventListener('cancel', () => input.remove());
  document.body.appendChild(input); // Safari ignores one that isn't on the page
  input.click();
}

function lineOptions(p, selected) {
  const groups = categoriesOf(p).map(
    (cat) =>
      `<optgroup label="${esc(cat)}">${p.lines
        .filter((l) => l.cat === cat)
        .map(
          (l) =>
            `<option value="${esc(l.id)}" ${l.id === selected ? 'selected' : ''}>${esc(l.name)} (${money(l.planned - spentOn(p, l.id), false)} left)</option>`,
        )
        .join('')}</optgroup>`,
  );
  return `<option value="" ${selected ? '' : 'selected'}>Not in the budget</option>${groups.join('')}`;
}

export function openSpendSheet(p, spend, { line = '', file = null } = {}) {
  forgetPictures();
  draft = { p, spend, receipts: [...(spend?.receipts || [])], files: new Map(), pictures: new Map(), reading: 0 };
  open(
    sheetHTML(
      spend ? 'Edit spending' : 'Add spending',
      `<div id="ps-receipts" class="pjreceipts"></div><p class="sub" id="ps-status" role="status" hidden></p>
   <div class="amountbox"><span class="sign">$</span><input id="ps-amt" inputmode="decimal" placeholder="0.00" value="${spend ? spend.amount.toFixed(2) : ''}" aria-label="Amount"></div>
   <div class="field"><label for="ps-desc">What was it?</label><input class="in" id="ps-desc" value="${esc(spend?.desc || '')}" placeholder="Shop, or what you paid for" autocomplete="off"></div>
   <div class="field"><label for="ps-line">Budget line</label><select class="in" id="ps-line">${lineOptions(p, spend ? spend.line : line)}</select></div>
   <div class="field"><label for="ps-date">Date</label><input class="in" type="date" id="ps-date" value="${spend?.date || data.today}"></div>
   <div class="field"><label for="ps-notes">Note (optional)</label><input class="in" id="ps-notes" value="${esc(spend?.notes || '')}" autocomplete="off"></div>
   ${buttons(spend ? 'Save' : 'Add', spend ? `<button type="button" class="btn danger" data-a="pjspenddel">Delete</button>` : '')}`,
      'pjspendform',
    ),
  );
  drawReceipts();
  if (file) addReceipt(file);
  else if (!spend) focusField('#ps-amt');
}

function forgetPictures() {
  draft?.pictures.forEach((url) => URL.revokeObjectURL(url));
}

function drawReceipts() {
  const box = $('#ps-receipts');
  if (!box) return;
  box.innerHTML = `${draft.receipts
    .map((r) => {
      const url = draft.pictures.get(r.id);
      const picture =
        r.type === 'application/pdf'
          ? `<span class="pjpdf">PDF</span>`
          : url
            ? `<img src="${url}" alt="Receipt">`
            : `<span class="pjpdf">…</span>`;
      return `<div class="pjreceipt"><button type="button" class="pjpic" data-a="pjzoom" data-r="${esc(r.id)}" aria-label="${r.type === 'application/pdf' ? 'Open' : 'Make bigger or smaller'}: ${esc(r.name)}">${picture}</button><span class="pjrname">${esc(r.name)}</span><button type="button" class="minibtn" data-a="pjrsave" data-r="${esc(r.id)}">Download</button><button type="button" class="minibtn" data-a="pjrdel" data-r="${esc(r.id)}">Remove</button></div>`;
    })
    .join(
      '',
    )}<button type="button" class="btn wide" data-a="pjradd">${draft.receipts.length ? '+ Another receipt or page' : '+ Add a photo or PDF of the receipt'}</button>`;
  draft.receipts.forEach(showPicture);
}

const typeOf = (id) => draft.receipts.find((r) => r.id === id)?.type;
async function bytesOf(id) {
  return draft.files.get(id) || ctx.backend.call('receipt', [id]);
}

async function showPicture({ id, type }) {
  const mine = draft;
  if (type === 'application/pdf' || mine.pictures.has(id)) return;
  mine.pictures.set(id, '');
  try {
    const bytes = await bytesOf(id);
    if (!bytes) {
      say('This receipt was added on another device that hasn’t been online since.');
      return;
    }
    mine.pictures.set(id, URL.createObjectURL(new Blob([bytes], { type })));
    if (draft === mine) drawReceipts();
  } catch (e) {
    console.warn('A receipt could not be shown', e);
    if (draft === mine) say(e.message);
  }
}

function say(text) {
  const el = $('#ps-status');
  if (!el) return;
  el.hidden = !text;
  el.textContent = text;
}

/** Add a photo or PDF to the open purchase, then fill in what it says where nothing was typed yet. */
async function addReceipt(file) {
  const mine = draft;
  const isOpen = () => draft === mine && !!$('#ps-status');
  mine.reading++;
  say('Getting the receipt ready…');
  try {
    const reader = await import('../../receipts/read.js');
    const ready = await reader.prepareReceipt(file);
    if (!isOpen()) return;
    const id = newId();
    mine.receipts.push({ id, name: ready.name, type: ready.type, size: ready.bytes.length });
    mine.files.set(id, ready.bytes);
    drawReceipts();
    say('Reading the receipt on your device…');
    let text = '';
    try {
      text = await reader.textOf(ready);
    } catch (e) {
      console.warn('The receipt could not be read', e);
    }
    if (isOpen()) await fillIn(text);
  } catch (e) {
    console.warn('The receipt could not be added', e);
    if (isOpen()) say(e.message);
  } finally {
    mine.reading--;
  }
}

async function fillIn(text) {
  const { parseReceipt } = await import('../../receipts/parse.js');
  const { total, date, shop } = parseReceipt(text, data.today);
  const { p, spend } = draft;
  const found = [];
  const amount = $('#ps-amt');
  if (total && !amount.value.trim()) {
    amount.value = total.toFixed(2);
    found.push('amount');
  }
  const desc = $('#ps-desc');
  if (shop && !desc.value.trim()) {
    desc.value = shop;
    found.push('shop');
  }
  const day = $('#ps-date');
  if (date && !spend && day.value === data.today) {
    day.value = date;
    found.push('date');
  }
  // the same shop as last time is probably for the same thing
  const line = $('#ps-line');
  const before = shop && p.spends.find((s) => s.line && s.desc.toLowerCase() === shop.toLowerCase());
  if (before && !line.value) {
    line.value = before.line;
    found.push('budget line');
  }
  if (found.length)
    say(`Filled in the ${found.join(', ').replace(/, ([^,]*)$/, ' and $1')}. Check it before you save.`);
  else say(total ? 'The receipt is added.' : 'The receipt is added, but it was too hard to read. Type in the amount.');
}

function saveSpend() {
  const { p, spend, receipts, files } = draft;
  const amount = readAmount('#ps-amt', { required: true });
  if (amount == null) return;
  const date = $('#ps-date').value;
  if (!date) {
    toast('Pick a date');
    return;
  }
  const line = $('#ps-line').value;
  const fields = { line, date, desc: $('#ps-desc').value, amount, notes: $('#ps-notes').value, receipts };
  const removed = (spend?.receipts || []).filter((r) => !receipts.includes(r));
  const added = receipts.filter((r) => files.has(r.id)).map((r) => ({ id: r.id, bytes: files.get(r.id) }));
  const name = p.lines.find((l) => l.id === line)?.name;
  const go = () => {
    closeLayer();
    const message = spend ? 'Saved' : `Added ${money(amount)}${name ? ` to ${name}` : ''}`;
    save('saveSpend', [p.id, spend?.id || newId(), fields, added, spend], message);
  };
  if (!removed.length) return go();
  askConfirm({
    title: removed.length === 1 ? 'Remove this receipt?' : `Remove ${removed.length} receipts?`,
    lines: [`${removed.map((r) => `<b>${esc(r.name)}</b>`).join(', ')} will be deleted for good. The purchase stays.`],
    button: 'Remove and save',
    run: go,
  });
}

/** What each data-a button does. */
export const actions = {
  pjemoji({ el }) {
    const on = el.getAttribute('aria-pressed') === 'true';
    document.querySelectorAll('.pjemoji button').forEach((b) => b.setAttribute('aria-pressed', 'false'));
    el.setAttribute('aria-pressed', String(!on));
  },
  pjdelete() {
    askDeleteProject(projectBy($('#pj-id').value));
  },
  pjlinedel() {
    const p = projectBy($('#pl-pid').value);
    const l = p.lines.find((x) => x.id === $('#pl-id').value);
    const n = p.spends.filter((s) => s.line === l.id).length;
    askConfirm({
      title: 'Remove this budget line?',
      lines: [
        `<b>${esc(l.name)}</b> and its ${money(l.planned)} plan will be removed.`,
        n
          ? `The ${n} purchase${n === 1 ? '' : 's'} on it stay${n === 1 ? 's' : ''}, with ${n === 1 ? 'its' : 'their'} receipts, under “Not in the budget”.`
          : 'Nothing was spent on it.',
      ],
      button: 'Remove line',
      run() {
        closeLayer();
        backOv();
        save('deleteLine', [l.id], `Removed ${l.name}`);
      },
    });
  },
  pjradd() {
    pickReceipt(addReceipt);
  },
  pjrdel({ el }) {
    draft.receipts = draft.receipts.filter((r) => r.id !== el.dataset.r);
    draft.files.delete(el.dataset.r);
    drawReceipts();
  },
  pjzoom({ el }) {
    if (typeOf(el.dataset.r) === 'application/pdf') actions.pjrsave({ el });
    else el.closest('.pjreceipt').classList.toggle('big');
  },
  async pjrsave({ el }) {
    const r = draft.receipts.find((x) => x.id === el.dataset.r);
    try {
      const bytes = await bytesOf(r.id);
      if (bytes) saveFile(r.name, bytes, r.type);
      else toast('It was added on another device that hasn’t been online since');
    } catch (e) {
      console.warn('A receipt could not be downloaded', e);
      toastError(e.message);
    }
  },
  pjspenddel() {
    const { spend } = draft;
    askConfirm({
      title: 'Delete this?',
      lines: [
        `<b>${esc(spend.desc || 'Spending')}</b> · ${money(spend.amount)}.`,
        'It moves to Deleted at the bottom of Spending, with its receipts, where you can restore it.',
      ],
      button: 'Delete',
      canUndo: true,
      run() {
        closeLayer();
        pushUndo({ call: ['deleteSpend', [spend.id, false]], msg: 'Deleted' });
        save('deleteSpend', [spend.id], 'Deleted', true);
      },
    });
  },
};

/** What each data-a form does when submitted. */
export const forms = {
  pjform: saveProject,
  pjlineform: saveLine,
  pjspendform: saveSpend,
};
