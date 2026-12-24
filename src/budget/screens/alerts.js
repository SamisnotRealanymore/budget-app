// Bank alerts from Gmail: setup, status, and emails that couldn't be read.
import { askConfirm } from './confirm.js';
import { saveFile } from '../../device.js';
import { $, copyText, esc, toast, toastError } from './dom.js';
import { drawEdit, openEdit } from './editor.js';
import { dName, localDayOf, locale } from './format.js';
import { CLOSE } from './icons.js';
import { closeOv, drawOv, openOv } from './overlays.js';
import { closeSideOverlay, refresh } from './shell.js';
import { ctx, needsAccount, ui } from './state.js';

export const alerts = { connected: null, last: '', keys: new Set(), made: null };
export function loadUnread() {
  return ctx.backend
    .call('unreadAlerts')
    .then((l) => {
      ui.unread = l || [];
      if (ui.tab === 'settings' || ui.ov?.type === 'unread') refresh();
    })
    .catch(() => {});
}

export function unreadHTML() {
  if (!ui.unread.length) return `<div class="empty">Nothing here. Every bank email has been read.</div>`;
  return `<p class="sub">These emails from your bank had an amount in them, but the app couldn't tell what they were. Add them yourself, or send one to the person who runs the app so the reader can learn it. They stay encrypted like the rest of your budget.</p><div class="unreadl">${ui.unread.map((m) => `<div class="card unread"><div class="ur-h"><b>${esc(m.subject || '(no subject)')}</b><span class="sub">${esc(dName(localDayOf(m.at)))} · ${esc(String(m.from).replace(/<.*>/, '').trim() || m.from)}</span></div><p class="ur-b">${esc(String(m.body).slice(0, 320))}${String(m.body).length > 320 ? '…' : ''}</p><div class="ur-a"><button class="btn sm primary" data-a="unreadadd" data-id="${esc(m.id)}">Add as transaction</button><button class="btn sm" data-a="unreadcopy" data-id="${esc(m.id)}">Copy to report it</button><button class="btn sm" data-a="unreaddel" data-id="${esc(m.id)}">Dismiss</button></div></div>`).join('')}</div>`;
}

export function alertStatus() {
  ctx.alerts
    ?.status()
    .then((st) => {
      alerts.connected = st.connected;
      alerts.off = false;
      alerts.st = st;
      if (ui.tab === 'settings') refresh();
    })
    .catch(() => {
      alerts.connected = false;
      alerts.off = true;
      if (ui.tab === 'settings') refresh();
    });
}

export function pullAlerts(manual) {
  if (!ctx.alerts) return;
  ctx.alerts
    .pull()
    .then((r) => {
      if (!r) {
        if (manual) toast('No new alerts');
        return;
      }
      const n = r.added + r.known + r.matched + r.skipped + (r.ignored || 0) + (r.unreadable || 0);
      alerts.last =
        new Date().toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' }) +
        ` (${n} email${n === 1 ? '' : 's'}: ${[r.added && r.added + ' added', r.matched && r.matched + ' already in', r.skipped && r.skipped + ' not read', r.ignored && r.ignored + ' not a purchase', r.unreadable && r.unreadable + " couldn't be opened"].filter(Boolean).join(', ') || 'nothing new'})`;
      if (ui.tab === 'settings') refresh();
      if (r.skipped) loadUnread();
      if (r.added)
        toast(
          `Added ${r.added} transaction${r.added === 1 ? '' : 's'} from bank alerts` +
            (r.skipped ? ` · ${r.skipped} email${r.skipped === 1 ? '' : 's'} not read (see Settings)` : ''),
        );
      else if (manual)
        toast(r.matched ? 'Those alerts were already in your budget' : 'No new transactions in those emails');
    })
    .catch((e) => {
      if (manual) toast("Couldn't check alerts: " + (e.message || e));
    });
}

function ago(ts) {
  const m = Math.round((Date.now() - new Date(ts).getTime()) / 6e4);
  return m < 1
    ? 'just now'
    : m < 60
      ? m + ' min ago'
      : m < 1440
        ? Math.round(m / 60) + ' h ago'
        : Math.round(m / 1440) + ' days ago';
}

export function alertHealth(st) {
  if (!st.lastSeen)
    return `<p class="hint alerthealth warn">Your Gmail script hasn't checked in yet. In script.google.com, open your project, pick <b>setup</b> and press Run. Make sure Code.gs says “script version 3” at the top.</p>`;
  const late = Date.now() - new Date(st.lastSeen).getTime() > 30 * 6e4;
  if (st.lastError)
    return `<p class="hint alerthealth warn">Your Gmail script ran ${esc(ago(st.lastSeen))} but hit an error: <code>${esc(st.lastError)}</code>. See Help → Bank alerts: when something's off.</p>`;
  if (late)
    return `<p class="hint alerthealth warn">Your Gmail script last checked Gmail ${esc(ago(st.lastSeen))}. It should run every 5 minutes. In script.google.com open your project → Triggers (clock icon): if there's no checkAlerts trigger, pick <b>setup</b> and press Run.</p>`;
  return `<p class="hint alerthealth ok">Your Gmail script checked Gmail ${esc(ago(st.lastSeen))}.</p>`;
}

let bankList = null;
export async function openAlertSetup() {
  if (needsAccount('Bank alerts add your purchases for you, so they need an account to go to.')) return;
  ui.draft = null;
  const mod = await ctx.alerts.script();
  bankList = mod;
  alerts.made = null;
  drawAlertSetup();
}

function drawAlertSetup(err) {
  const mod = bankList;
  if (!mod) return;
  const made = alerts.made;
  $('#layer').innerHTML =
    `<div class="scrim" data-a="close"></div><div class="sheetwrap"><div class="sheet alertsheet" role="dialog" aria-modal="true" aria-label="Set up bank alerts">
   <div class="sheethead"><h2>Bank alerts from Gmail</h2><button class="x" data-a="close" aria-label="Close">${CLOSE}</button></div>
   ${
     made
       ? `<ol class="steps">
     <li>On a computer, open <a href="https://script.google.com/home/projects/create" target="_blank" rel="noopener noreferrer">script.google.com</a> while signed in to the Gmail your bank emails. A new project opens.</li>
     <li>Click the gear (Project Settings) on the left and tick <b>Show "appsscript.json" manifest file in editor</b>.</li>
     <li>Back in the editor (the <b>&lt;&gt;</b> icon), open <b>appsscript.json</b>, select everything in it, and replace it with this:<button class="btn wide" data-a="copyman">Copy settings file</button></li>
     <li>Open <b>Code.gs</b>, select everything, and replace it with your script:<button class="btn wide primary" data-a="copyscript">Copy my script</button></li>
     <li>Press Save (the disk icon). In the menu next to Run pick <b>setup</b>, then press <b>Run</b>.</li>
     <li>Google asks for permission. Because this is your own script, it says Google hasn't checked it: choose <b>Advanced</b>, then <b>Go to … (unsafe)</b>, then <b>Allow</b>. It can only <b>read</b> your email and only looks at your bank's emails.</li>
     <li>That's it. New alerts show up here within about 5 minutes. (If Google ever says “Gmail is not defined”, click <b>+</b> next to <b>Services</b> on the left, pick <b>Gmail API</b>, press Add, and run setup again.)</li></ol>
     <p class="sub">Your script has a private drop-off key in it. It can only add locked alerts to your budget, nothing else. Don't share it. Making the script again gives the same key, so a script you already pasted keeps working.</p>
     <button class="btn wide" data-a="close">Done</button>`
       : `<p class="sub">Which banks or cards email you about purchases? The script will only look at emails from these.</p>
     <div class="bankpick">${mod.BANKS.map(([k, n]) => `<button type="button" class="qchip ${alerts.keys.has(k) ? 'on' : ''}" data-a="bankpick" data-k="${k}" aria-pressed="${alerts.keys.has(k)}">${esc(n)}</button>`).join('')}</div>
     <div class="field"><label for="bankother">Bank not listed? Type the email address its alerts come from</label><input class="in" id="bankother" placeholder="e.g. alerts@mybank.ca" value="${esc(alerts.other || '')}" autocomplete="off"></div>
     <p class="hint">Turn on purchase alerts in your bank's app first (for example "every purchase over $0"), sent by email.</p>
     ${err ? `<p class="over">${esc(err)}</p>` : ''}
     <button class="btn wide primary" data-a="alertmake">Make my script</button>`
   }
  </div></div>`;
}

/** What each data-a button does. */
export const actions = {
  alertsetup() {
    closeSideOverlay();
    openAlertSetup();
  },
  bankpick({ el }) {
    alerts.other = $('#bankother')?.value || alerts.other || '';
    const k = el.dataset.k;
    alerts.keys.has(k) ? alerts.keys.delete(k) : alerts.keys.add(k);
    drawAlertSetup();
  },
  alertmake({ el }) {
    alerts.other = $('#bankother')?.value || '';
    const extra = bankList.cleanDomains(alerts.other);
    if (!alerts.keys.size && !extra.length) {
      drawAlertSetup("Pick at least one bank, or type the email address your bank's alerts come from.");
      return;
    }
    el.disabled = true;
    ctx.alerts
      .newToken()
      .then(({ token, publicKey }) => {
        const mod = bankList;
        alerts.made = {
          script: mod.buildScript({
            ...ctx.alerts.config,
            token,
            publicKey,
            search: mod.searchFor([...alerts.keys], extra),
          }),
          manifest: mod.buildManifest(ctx.alerts.timeZone()),
        };
        alerts.connected = true;
        drawAlertSetup();
      })
      .catch((e) => drawAlertSetup(e.message || String(e)));
  },
  copyscript() {
    if (alerts.made) copyText(alerts.made.script, 'Script');
  },
  copyman() {
    if (alerts.made) copyText(alerts.made.manifest, 'Settings file');
  },
  alertpull() {
    pullAlerts(true);
    alertStatus();
  },
  unreadlist() {
    openOv('unread');
  },
  unreaddel({ el }) {
    const id = el.dataset.id;
    ui.unread = ui.unread.filter((m) => m.id !== id);
    ctx.backend.call('dismissUnread', [[id]]);
    drawOv();
  },
  unreadcopy({ el }) {
    const m = ui.unread.find((x) => x.id === el.dataset.id);
    if (!m) return;
    const t = `Bank alert the budget app couldn't read\nFrom: ${m.from}\nSubject: ${m.subject}\n\n${m.body}`;
    navigator.clipboard
      .writeText(t)
      .then(() => toast('Copied. Remove anything private, like card or account numbers, before sending it.'))
      .catch(() => {
        saveFile('unread-alert.txt', t, 'text/plain');
        toast('Saved as a file. Remove anything private before sending it.');
      });
  },
  unreadadd({ el }) {
    const m = ui.unread.find((x) => x.id === el.dataset.id);
    if (!m) return;
    const am = /\$\s?([\d,]+\.\d{2})/.exec(m.subject + ' ' + m.body);
    closeOv();
    openEdit(null);
    ui.draft.date = localDayOf(m.at);
    ui.draft.abs = am ? am[1].replace(/,/g, '') : '';
    ui.draft.notes = '';
    ui.draft._unread = m.id;
    drawEdit();
  },
  alertoff() {
    askConfirm({
      title: 'Turn off bank alerts?',
      lines: [
        'Your Gmail script stops working right away, and its key is deleted. Setting up again later means pasting a new script into Google.',
      ],
      button: 'Turn off',
      run() {
        ctx.alerts
          .disconnect()
          .then(() => {
            alerts.connected = false;
            toast('Bank alerts turned off. You can delete the script in Google too.');
            refresh();
          })
          .catch((e) => toastError(e.message || String(e)));
      },
    });
  },
};
