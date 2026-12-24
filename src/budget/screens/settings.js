// Settings, and downloading your data.
import { alertHealth, alerts } from './alerts.js';
import { askConfirm } from './confirm.js';
import { saveFile } from '../../device.js';
import { toCSV } from './csv.js';
import { $, esc, focusField, toast } from './dom.js';
import { mName, setFormat } from './format.js';
import { closeLayer } from './overlays.js';
import { closeSideOverlay, refresh } from './shell.js';
import { ctx, data, ui } from './state.js';
import { enqueue, scheduleSync } from './sync.js';

function securitySection(p, opt) {
  return `<section class="setsec"><h3>Security</h3><div class="card setcard">
    <div class="setrow"><label for="set-lock">Lock automatically after<small>Of not using the app. It also locks a few minutes after you switch away.</small></label><select class="in" id="set-lock" data-a="pset" data-k="lockMin">${opt(ctx.LOCK_TIMES, p.lockMin)}</select></div>
    <button class="setlink" data-a="acct">Face ID, password, recovery key, sign out<span>›</span></button></div></section>`;
}

export function renderSettings() {
  const p = ctx.prefs();
  let h = `<div class="pagehead"><div><h2>Settings</h2><p class="sub">${ctx.trial ? 'Try them out. With an account they are saved and follow you to your other devices.' : 'Saved encrypted, and they follow you to your other devices.'}</p></div></div>`;
  h += `<section class="setsec"><h3>Appearance</h3><div class="card setcard">
    <div class="setrow"><span>Light or dark</span><div class="seg mini" role="radiogroup" aria-label="Light or dark">${ctx.MODES.map(([m, l]) => `<button role="radio" aria-selected="${p.mode === m}" aria-checked="${p.mode === m}" data-a="pmode" data-v="${m}">${l}</button>`).join('')}</div></div>
    <div class="themes" role="radiogroup" aria-label="Colour theme">${ctx.THEMES.map((t) => `<button class="themeb" role="radio" aria-checked="${p.theme === t.id}" data-a="ptheme" data-v="${t.id}"><span class="sw"><i style="background:${t.sw[1]}"></i><i style="background:${t.sw[0]}"></i></span>${esc(t.name)}</button>`).join('')}</div></div></section>`;
  h += `<section class="setsec"><h3>Accounts</h3><p class="sub">The bank accounts and cards you pick from when adding a transaction or importing a statement. Renaming one updates its transactions.</p><div class="card setcard">
    ${data.accounts.map((a, i) => `<div class="setrow"><input class="in" id="acct-${i}" data-a="acctren" data-old="${esc(a)}" value="${esc(a)}" aria-label="Account name"><button class="minibtn" data-a="acctdel" data-v="${esc(a)}">Remove</button></div>`).join('') || `<p class="sub">No accounts yet.</p>`}
    <form class="setrow" data-a="acctadd"><input class="in" id="acct-new" placeholder="New account, e.g. Visa" autocomplete="off" aria-label="New account name"><button class="btn sm" type="submit">Add</button></form></div></section>`;
  const opt = (list, cur) =>
    list
      .map(([v, l]) => `<option value="${esc(v)}" ${String(v) === String(cur) ? 'selected' : ''}>${esc(l)}</option>`)
      .join('');
  h += `<section class="setsec"><h3>Money &amp; dates</h3><div class="card setcard">
    <div class="setrow"><label for="set-cur">Currency</label><select class="in" id="set-cur" data-a="pset" data-k="currency">${opt(
      ctx.CURRENCIES.map(([c, n]) => [c, c + ' · ' + n]),
      p.currency,
    )}</select></div>
    <div class="setrow"><label for="set-loc">Date &amp; number format</label><select class="in" id="set-loc" data-a="pset" data-k="locale">${opt(ctx.LOCALES, p.locale)}</select></div>
    <div class="setrow"><label for="set-acct">New transactions use<small>The account picked when you add something.</small></label><select class="in" id="set-acct" data-a="pset" data-k="defAcct"><option value="">${esc(data.accounts[0] || 'First account')}</option>${opt(
      data.accounts.slice(1).map((a) => [a, a]),
      p.defAcct,
    )}</select></div></div></section>`;
  h += `<section class="setsec"><h3>Budget</h3><div class="card setcard">
    <div class="setrow"><label for="set-start">Budgets start in<small>Months before this only count budgets you set for them.</small></label><input class="in" id="set-start" type="month" value="${esc(data.budgetStart)}"></div>
    <button class="setlink" data-a="manage">Categories, groups &amp; rules<span>›</span></button>
    <button class="setlink" data-a="tab" data-t="debt">Debts<span>›</span></button></div></section>`;
  h += `<section class="setsec"><h3>Bank alerts from Gmail</h3><p class="sub">Purchases show up by themselves a few minutes after your bank emails you. A small script in your own Gmail locks each alert so only you can read it.</p><div class="card setcard">
    <div class="setrow"><span>Status</span><span class="sub" id="alertstat">${alerts.off ? 'Not available yet' : alerts.connected == null ? 'Checking…' : alerts.connected ? 'On' + (alerts.last ? ' · last delivery ' + esc(alerts.last) : '') : 'Not set up'}</span></div>
    ${alerts.connected && alerts.st?.checkins ? alertHealth(alerts.st) : ''}
    <button class="setlink" data-a="alertsetup">${alerts.connected ? 'Set up again or change banks' : 'Set up bank alerts'}<span>›</span></button>
    ${ui.unread.length ? `<button class="setlink" data-a="unreadlist">Emails we couldn't read <span class="cnt">${ui.unread.length}</span><span>›</span></button>` : ''}
    ${alerts.connected ? `<button class="setlink" data-a="alertpull">Check for new alerts now<span>›</span></button><button class="setlink danger" data-a="alertoff">Turn off<span>›</span></button>` : ''}</div></section>`;
  h += `<section class="setsec"><h3>Your data</h3><div class="card setcard">
    <button class="setlink" data-a="sheetimp">Import from Google Sheet<span>›</span></button>
    <button class="setlink" data-a="import">Import a bank statement (CSV)<span>›</span></button>
    <button class="setlink" data-a="report">Monthly report<span>›</span></button>
    <button class="setlink" data-a="expcsv">Download all transactions (CSV)<span>›</span></button>
    <button class="setlink" data-a="expcsvm">Download ${esc(mName(ui.month))} transactions (CSV)<span>›</span></button>
    <button class="setlink" data-a="expjson">Download a full backup<span>›</span></button></div>
    <p class="sub">Downloads are not encrypted: keep them somewhere private.</p></section>`;
  h += ctx.trial
    ? `<section class="setsec"><h3>Your own budget</h3><div class="card setcard"><button class="setlink" data-a="join">Create an account<span>›</span></button></div><p class="sub">You're looking at a sample. Nothing you change here is saved.</p></section>`
    : securitySection(p, opt);
  h += `<section class="setsec"><h3>About</h3><div class="card setcard">${ctx.trial ? '' : `<div class="setrow"><span>Signed in as</span><span class="sub">${esc(ctx.email())}</span></div>`}<div class="setrow"><span>Version</span><span class="sub">${esc(ctx.version)}</span></div><a class="setlink" href="/privacy.html">Privacy<span>›</span></a><a class="setlink" href="https://github.com/SamisnotRealanymore/budget-app" target="_blank" rel="noopener noreferrer">The app's open code<span>›</span></a></div></section>`;
  return h;
}

/** What each data-a button does. */
export const actions = {
  join() {
    ctx.trial?.signUp();
  },
  acct() {
    closeLayer();
    closeSideOverlay();
    ctx.openAccount();
  },
  expcsv({ action }) {
    const one = action === 'expcsvm';
    const list = one ? data.txns.filter((t) => t.date.slice(0, 7) === ui.month) : data.txns;
    const rows = [
      ['Date', 'Category', 'Description', 'Amount', 'Account', 'Notes', 'Source', 'Bank description'],
    ].concat(
      list
        .slice()
        .sort((a, b) => a.date.localeCompare(b.date))
        .map((t) => [t.date, t.cat, t.desc, t.amount, t.account, t.notes, t.source, t.bank]),
    );
    saveFile(
      one ? `budget-transactions-${ui.month}.csv` : `budget-transactions-${data.today}.csv`,
      toCSV(rows),
      'text/csv',
    );
    toast(`Downloaded ${list.length.toLocaleString()} transactions`);
  },
  expcsvm(args) {
    actions.expcsv(args);
  },
  expjson() {
    const all = ctx.exportAll();
    saveFile(
      `budget-backup-${data.today}.json`,
      JSON.stringify({ app: 'budget', version: 1, exported: new Date().toISOString(), records: all }, null, 1),
      'application/json',
    );
    toast('Backup downloaded');
  },
  pmode({ el, action }) {
    const p = Object.assign({}, ctx.prefs(), action === 'pmode' ? { mode: el.dataset.v } : { theme: el.dataset.v });
    data.prefs = ctx.applyPrefs(p);
    enqueue('saveSettings', [{ prefs: data.prefs }]);
    refresh();
  },
  ptheme(args) {
    actions.pmode(args);
  },
  acctdel({ el }) {
    const name = el.dataset.v;
    askConfirm({
      title: `Remove ${name}?`,
      lines: [
        "It won't be offered for new transactions any more. Transactions already in it keep the name, and you can add it back at any time.",
      ],
      button: 'Remove account',
      canUndo: true,
      run() {
        data.accounts = data.accounts.filter((a) => a !== name);
        enqueue('saveSettings', [{ accounts: data.accounts }]);
        refresh();
        toast(`Removed ${name}. Its transactions keep their account name.`);
      },
    });
  },
};

/** What each data-a form does when submitted. */
export const forms = {
  acctadd() {
    const v = $('#acct-new').value.trim();
    if (!v) return;
    if (data.accounts.includes(v)) {
      toast(`${v} is already there`);
      return;
    }
    data.accounts = data.accounts.concat(v);
    enqueue('saveSettings', [{ accounts: data.accounts }]);
    refresh();
    toast(`Added ${v}`);
    focusField('#acct-new');
  },
};

/** What each data-a field, or #id field, does when changed. */
export const changes = {
  pset({ el }) {
    const key = el.dataset.k;
    const value = key === 'lockMin' ? Number(el.value) : el.value;
    data.prefs = ctx.applyPrefs({ ...ctx.prefs(), [key]: value });
    setFormat(data.prefs);
    if (key === 'lockMin') ctx.rearmLock();
    enqueue('saveSettings', [{ prefs: data.prefs }]);
    refresh();
    toast('Saved');
  },
  acctren({ el }) {
    const from = el.dataset.old;
    const to = el.value.trim();
    if (!to || to === from || data.accounts.includes(to)) {
      if (to && to !== from) toast(`${to} is already there`);
      el.value = from;
      return;
    }
    data.accounts = data.accounts.map((a) => (a === from ? to : a));
    enqueue('renameAccount', [from, to], () => scheduleSync(200));
    refresh();
    toast(`Renamed to ${to}`);
  },
  '#set-start'({ el }) {
    if (!/^\d{4}-\d{2}$/.test(el.value)) {
      el.value = data.budgetStart;
      return;
    }
    data.budgetStart = el.value;
    enqueue('saveSettings', [{ budgetStart: el.value }], () => scheduleSync(200));
    toast('Saved');
  },
};
