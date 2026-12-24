// Importing a bank statement (CSV).
import { roundCents } from '../money.js';
import { catBy, matchRule } from './calc.js';
import { parseAmount, parseCSV, parseDate } from './csv.js';
import { $, esc, toast } from './dom.js';
import { dayNum, money } from './format.js';
import { closeOv, drawOv, openOv } from './overlays.js';
import { data, needsAccount } from './state.js';
import { enqueue, scheduleSync } from './sync.js';

let statement = { raw: [], cols: 0, acct: '__pick__', header: true, d: 0, s: 1, a: 2, sign: 'neg' };
export function importHTML() {
  let h = `<div class="field"><label for="iacct">Account this statement is from</label><select class="in" id="iacct"><option value="__pick__">Choose the account…</option>${data.accounts.map((a) => `<option ${statement.acct === a ? 'selected' : ''}>${esc(a)}</option>`).join('')}<option value="" ${statement.acct === '' ? 'selected' : ''}>(none)</option></select></div>
   <label class="filebtn" for="ifile">${statement.raw.length ? 'Choose a different CSV file' : 'Tap to choose a CSV file'}<input type="file" id="ifile" accept=".csv,.txt,text/csv"></label>`;
  if (!statement.raw.length)
    return (
      h +
      `<p class="sub">Export the statement as a CSV file from your bank's website. Purchases already logged from bank alerts are recognised and skipped (they pick up the real store name). Your auto-file rules run first; anything that looks like a card payment and matches no rule comes in as a Transfer.</p>`
    );
  const opts = (sel) =>
    Array.from({ length: statement.cols }, (_, i) => {
      const nm = statement.header ? String(statement.raw[0][i] || '').trim() : '';
      return `<option value="${i}" ${i === sel ? 'selected' : ''}>${esc(nm || 'Column ' + (i + 1))}</option>`;
    }).join('');
  h += `<label class="checkline"><input type="checkbox" id="ihead" ${statement.header ? 'checked' : ''}><span>First row is column names</span></label>
   <div class="two"><div class="field"><label for="id">Date column</label><select class="in" id="id">${opts(statement.d)}</select></div><div class="field"><label for="is">Description</label><select class="in" id="is">${opts(statement.s)}</select></div></div>
   <div class="two"><div class="field"><label for="ia">Amount column</label><select class="in" id="ia">${opts(statement.a)}</select></div><div class="field"><label for="isign">Purchases are</label><select class="in" id="isign"><option value="neg" ${statement.sign === 'neg' ? 'selected' : ''}>Negative</option><option value="pos" ${statement.sign === 'pos' ? 'selected' : ''}>Positive</option></select></div></div>`;
  const plan = importPlan();
  h += `<div class="notebox"><b>${plan.rows.length}</b> rows${plan.range ? ' · ' + plan.range : ''} · out ${money(plan.out)} · in ${money(plan.inn)}<br>about ${plan.add} new · ${plan.dupe} look already logged${plan.bad ? ` · <span class="over">${plan.bad} unreadable rows skipped</span>` : ''}</div>`;
  h += `<div class="card tablewrap preview"><table class="mt"><tr><th>Date</th><th>Description</th><th>Amount</th><th>Will become</th></tr>${plan.rows
    .slice(0, 60)
    .map(
      (r) =>
        `<tr><td class="num">${r.date.slice(5)}</td><td>${esc(r.desc)}</td><td class="num">${r.amount > 0 ? '−' : '+'}${money(Math.abs(r.amount))}</td><td>${r.match ? '<span class="tag">already logged</span>' : r.cat && catBy(r.cat) ? `<span class="pill"><i class="dot" style="background:${catBy(r.cat).color}"></i><span>${esc(r.cat)}</span></span>` : '<span class="pill need"><span>Needs category</span></span>'}</td></tr>`,
    )
    .join('')}</table></div>`;
  h += `<button class="btn primary wide" data-a="doimport" ${plan.rows.length ? '' : 'disabled'}>Import</button>`;
  return h;
}

function loadCSV(text) {
  statement.raw = parseCSV(text);
  statement.cols = statement.raw.reduce((m, r) => Math.max(m, r.length), 0);
  if (!statement.raw.length) {
    toast('That file looks empty.');
    return;
  }
  statement.header = !statement.raw[0].some((v) => parseDate(v));
  const hdr = (statement.raw[0] || []).map((x) => String(x).toLowerCase());
  const body = statement.header ? statement.raw.slice(1) : statement.raw;
  const find = (re) => (statement.header ? hdr.findIndex((h) => re.test(h)) : -1);
  const best = (fn) => {
    let b = 0,
      bs = -1;
    for (let i = 0; i < statement.cols; i++) {
      const s = body.slice(0, 30).reduce((a, r) => a + fn(r[i]), 0);
      if (s > bs) {
        bs = s;
        b = i;
      }
    }
    return b;
  };
  statement.d = find(/date|posted/);
  if (statement.d < 0) statement.d = best((v) => (parseDate(v) ? 1 : 0));
  statement.s = find(/desc|merchant|detail|payee|name|memo/);
  if (statement.s < 0)
    statement.s = best((v) => {
      v = String(v || '');
      return isNaN(parseFloat(v)) && !parseDate(v) ? v.length : 0;
    });
  statement.a = find(/amount|amt/);
  if (statement.a < 0) statement.a = best((v) => (!isNaN(parseAmount(v)) && !parseDate(v) ? 1 : 0));
  let neg = 0,
    pos = 0;
  body.forEach((r) => {
    const n = parseAmount(r[statement.a]);
    if (n < 0) neg++;
    else if (n > 0) pos++;
  });
  statement.sign = neg >= pos ? 'neg' : 'pos';
  drawOv();
}

const CARD_PAY =
  /credit card\s*\/?\s*loc pay|mb-?\s*credit card|payment\s*-?\s*thank you|payment from\s*-?\s*[*\d]{4,}/i;
function importPlan() {
  const body = statement.header ? statement.raw.slice(1) : statement.raw;
  const rows = [];
  let bad = 0,
    out = 0,
    inn = 0;
  const used = new Set();
  const acct = statement.acct === '__pick__' ? '' : statement.acct;
  body.forEach((r) => {
    const d = parseDate(r[statement.d]);
    const n = parseAmount(r[statement.a]);
    if (!d || isNaN(n) || !n) {
      bad++;
      return;
    }
    const amount = roundCents(statement.sign === 'neg' ? -n : n);
    const desc = String(r[statement.s] || '').trim();
    if (amount > 0) out += amount;
    else inn -= amount;
    const dn = dayNum(d);
    const match = data.txns.find(
      (t) =>
        !used.has(t.id) &&
        Math.abs(t.amount).toFixed(2) === Math.abs(amount).toFixed(2) &&
        (!t.account || !acct || t.account === acct) &&
        Math.abs(dayNum(t.date) - dn) <= 3,
    );
    if (match) used.add(match.id);
    const rl = matchRule(desc);
    const cat = rl ? rl.cat : CARD_PAY.test(desc) ? 'Transfer' : '';
    rows.push({ date: d, desc, amount, match, cat });
  });
  const dates = rows.map((r) => r.date).sort();
  return {
    rows,
    bad,
    out,
    inn,
    dupe: rows.filter((r) => r.match).length,
    add: rows.filter((r) => !r.match).length,
    range: dates.length ? `${dates[0]} to ${dates[dates.length - 1]}` : '',
  };
}

function doImport() {
  if (statement.acct === '__pick__') {
    toast('Pick which account this statement is from first');
    $('#iacct')?.focus();
    return;
  }
  const plan = importPlan();
  const rows = plan.rows.map((r) => ({ date: r.date, desc: r.desc, amount: r.amount }));
  const acct = statement.acct;
  statement = { raw: [], cols: 0, acct: '__pick__', header: true, d: 0, s: 1, a: 2, sign: 'neg' };
  closeOv();
  toast(`Importing ${rows.length} rows…`);
  enqueue('importTransactions', [{ account: acct, rows }], (r) => {
    toast(`Added ${r.added}, skipped ${r.dupes} already logged${r.uncat ? `, ${r.uncat} need a category` : ''}`);
    scheduleSync(200);
  });
}

export function bindImport() {
  const f = $('#ifile');
  f?.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const rd = new FileReader();
    rd.onload = () => loadCSV(rd.result);
    rd.onerror = () => toast("That file couldn't be read. Try downloading it again.");
    rd.readAsText(file);
  });
}

/** What each data-a button does. */
export const actions = {
  import() {
    if (needsAccount('Your real transactions belong in your own budget, so importing needs an account.')) return;
    openOv('import');
  },
  doimport() {
    doImport();
  },
};

/** One of the import choices changed: remember it and redraw the preview. */
const choose = (key, read) => (event) => {
  statement[key] = read(event.el);
  drawOv();
};

/** What each data-a field, or #id field, does when changed. */
export const changes = {
  '#iacct': choose('acct', (el) => el.value),
  '#ihead': choose('header', (el) => el.checked),
  '#id': choose('d', (el) => +el.value),
  '#is': choose('s', (el) => +el.value),
  '#ia': choose('a', (el) => +el.value),
  '#isign': choose('sign', (el) => el.value),
};
