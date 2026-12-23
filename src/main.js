import '@fontsource-variable/plus-jakarta-sans';
import './styles/app.css';
import './styles/auth.css';
import './styles/stone.css';
import './styles/themes.css';
import * as T from './theme.js';
import { stopZoom } from './nozoom.js';

T.apply(T.load());
import * as C from './crypto.js';
import { supabase, configured } from './supa.js';
import * as S from './session.js';
import { Store, clearDeviceCache } from './store.js';
import { Backend } from './budget/backend.js';
import * as P from './passkey.js';
import { mountBudget } from './budget/screens/index.js';
import * as A from './alerts/inbox.js';
import { publicConfig } from './supa.js';

stopZoom();

const SHELL = `<div id="shell">
<header class="bar gut"><div class="wrap">
  <div class="hleft"><button class="iconbtn menubtn" data-a="drawer" aria-label="Menu"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h16"/></svg></button><button class="navbtn" data-a="back" id="hback" aria-label="Back" title="Back (Ctrl+[)" disabled><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg></button><button class="navbtn" data-a="fwd" id="hfwd" aria-label="Forward" title="Forward (Ctrl+])" disabled><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg></button></div>
  <div class="mpicker"><button class="mstep" data-a="mstep" data-d="-1" aria-label="Previous month"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 6l-6 6 6 6"/></svg></button><button class="mlabel" data-a="mpick" id="mlabel" aria-label="Choose a month"><b>Budget</b><small>Loading…</small></button><button class="mstep" data-a="mstep" data-d="1" aria-label="Next month"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg></button></div>
  <div class="hright"><button class="todaybtn" id="todaybtn" data-a="gomonth" data-m="" hidden>Today</button><button class="iconbtn" data-a="find" aria-label="Search (Ctrl+K)" title="Search (Ctrl+K)"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4-4"/></svg></button></div>
</div></header>
<main class="gut"><div class="wrap" id="main"><div class="boot" aria-label="Loading"><div></div><div></div><div></div></div></div></main>
<nav class="tabs gut" aria-label="Sections"><div class="wrap" id="nav"></div></nav>
</div>
<div class="sidehot" aria-hidden="true"></div>
<aside class="side" id="side" aria-label="Menu"></aside>
<div class="sidescrim" data-a="sideclose"></div>
<div id="ov"></div>
<div id="layer"></div>`;

const root = document.getElementById('root');
const esc = (v) =>
  String(v ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const LAST_EMAIL = 'budget.lastEmail';
const remembered = () => {
  try {
    return localStorage.getItem(LAST_EMAIL) || '';
  } catch {
    return '';
  }
};
const remember = (e) => {
  try {
    localStorage.setItem(LAST_EMAIL, C.normalizeEmail(e));
  } catch {}
};

const LOCK_SVG =
  '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>';
const FACE_SVG =
  '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2"/><path d="M9 10v1M15 10v1M12 10v3h-1M9.5 15.5a3.5 3.5 0 0 0 5 0"/></svg>';
const lockNote = `<div class="lock-note">${LOCK_SVG}<span>Encrypted on your device. Only you can read it. <a href="/privacy.html">Privacy</a></span></div>`;

let store = null;
let view = { name: 'boot' };

function show(name, extra = {}) {
  view = { name, ...extra };
  document.body.classList.toggle('authmode', name !== 'app');
  render();
}

function panel(inner) {
  return `<div class="auth"><form class="panel" novalidate>${inner}</form></div>`;
}
const brand =
  '<div class="brand"><i aria-hidden="true"><svg viewBox="0 0 64 64" width="18" height="18"><path d="M32 12A20 20 0 1 0 52 32" fill="none" stroke="currentColor" stroke-width="7" stroke-linecap="round"/><circle cx="32" cy="32" r="4" fill="currentColor"/></svg></i>Budget</div>';
const G_LOGO =
  '<svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.6 13.2l7.9 6.2C12.4 13.6 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 7l7.4 5.7c4.3-4 6.9-9.9 6.9-17.2z"/><path fill="#FBBC05" d="M10.5 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.2C.9 16.6 0 20.2 0 24s.9 7.4 2.6 10.8l7.9-6.2z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.4-5.7c-2.1 1.4-4.8 2.3-8.5 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.9 6.2C6.6 42.6 14.6 48 24 48z"/></svg>';
const googleBtn = () =>
  `<button class="btn wide gbtn" type="button" data-a="google" ${view.busy ? 'disabled' : ''}>${G_LOGO}Continue with Google</button><div class="or"><span>or use email</span></div>`;
const errBox = () => (view.error ? `<div class="err" role="alert">${esc(view.error)}</div>` : '');
const okBox = () => (view.ok ? `<div class="ok" role="status">${esc(view.ok)}</div>` : '');
const busyBtn = (label, busyLabel) =>
  `<button class="btn primary wide" type="submit" ${view.busy ? 'disabled' : ''}>${view.busy ? `<span class="spin"></span>${busyLabel}` : label}</button>`;
const field = (id, label, type, attrs = '', hint = '') =>
  `<div class="field"><label for="${id}">${label}</label><input id="${id}" name="${id}" type="${type}" ${attrs}>${hint ? `<span class="hint">${hint}</span>` : ''}</div>`;

const screens = {
  boot: () => '<div class="boot wrap gut"><div></div><div></div></div>',

  setup: () =>
    panel(
      `${brand}<h1>Almost there</h1><p>This copy of the app isn't connected to a database yet. Add <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> to the site's settings, then redeploy.</p>`,
    ),

  signin: () =>
    panel(`${brand}<h1>Sign in</h1>${okBox()}${errBox()}${googleBtn()}
    ${field('email', 'Email', 'email', `autocomplete="username" required value="${esc(view.email || remembered())}"`)}
    ${field('password', 'Password', 'password', 'autocomplete="current-password" required')}
    ${busyBtn('Sign in', 'Unlocking…')}
    <div class="alt"><button class="link" type="button" data-a="go" data-to="signup">Create an account</button><button class="link" type="button" data-a="go" data-to="forgot">Forgot password?</button></div>${lockNote}`),

  unlock: () =>
    panel(`${brand}<h1>Unlock</h1><p>Signed in as <b>${esc(view.email)}</b>. ${P.isOn(view.email) ? 'Unlock with Face ID or your fingerprint, or with your password.' : 'Enter your password to unlock your data on this device.'}</p>${errBox()}
    ${P.isOn(view.email) ? `<button class="btn primary wide" type="button" data-a="faceid" ${view.busy ? 'disabled' : ''}>${FACE_SVG}Unlock with Face ID or fingerprint</button><div class="or"><span>or use your password</span></div>` : ''}
    <input type="email" name="email" autocomplete="username" value="${esc(view.email)}" hidden>
    ${field('password', 'Password', 'password', `autocomplete="current-password" required ${P.isOn(view.email) ? '' : 'autofocus'}`)}
    ${busyBtn('Unlock', 'Unlocking…')}
    <div class="alt"><button class="link" type="button" data-a="signout">Use another account</button><button class="link" type="button" data-a="go" data-to="reset">Forgot password?</button></div>`),

  setpass: () =>
    panel(`${brand}<h1>Choose your unlock password</h1>
    <p>Google signed you in as <b>${esc(view.email)}</b>. Now choose a password that locks your data. It never leaves this device, and Google never sees it, so only you can open your budget.</p>${errBox()}
    <input type="email" name="email" autocomplete="username" value="${esc(view.email)}" hidden>
    ${field('password', 'Unlock password', 'password', 'autocomplete="new-password" required minlength="12"', 'At least 12 characters. A short sentence works well.')}
    ${field('password2', 'Unlock password again', 'password', 'autocomplete="new-password" required')}
    ${busyBtn('Continue', 'Creating your keys…')}
    <div class="alt"><button class="link" type="button" data-a="signout">Use another account</button></div>${lockNote}`),

  signup: () =>
    panel(`${brand}<h1>Create your account</h1>${errBox()}${googleBtn()}<p>Or pick a password you'll remember. It's the key to your data, and it never leaves this device.</p>
    ${field('email', 'Email', 'email', `autocomplete="username" required value="${esc(view.email || '')}"`)}
    ${field('password', 'Password', 'password', 'autocomplete="new-password" required minlength="12"', 'At least 12 characters. A short sentence works well.')}
    ${field('password2', 'Password again', 'password', 'autocomplete="new-password" required')}
    ${busyBtn('Create account', 'Creating…')}
    <div class="alt"><button class="link" type="button" data-a="go" data-to="signin">I already have an account</button></div>${lockNote}`),

  checkEmail: () =>
    panel(`${brand}<h1>Check your email</h1><p>We sent a link to <b>${esc(view.email)}</b>. Open it to confirm your account, then sign in here with your password.</p><p>Can't find it? Check spam. It can take a few minutes.</p>
    <button class="btn wide" type="button" data-a="go" data-to="signin">Go to sign in</button>`),

  recovery: () =>
    panel(`${brand}<h1>Save your recovery key</h1>
    <p>If you ever forget your password, this key is the <b>only</b> way back into your data. Nobody can reset it for you. Save it in a password manager, or print it and keep it somewhere safe.</p>
    <div class="rkey" id="rkey">${esc(view.recoveryKey)}</div>
    <div class="row2"><button class="btn" type="button" data-a="copykey">${view.copied ? 'Copied' : 'Copy'}</button><button class="btn" type="button" data-a="printkey">Print</button><button class="btn" type="button" data-a="savekey">Save as file</button></div>
    ${errBox()}
    ${field('last4', 'To confirm, type the last 4 characters of your key', 'text', 'autocomplete="off" autocapitalize="characters" maxlength="4" required')}
    ${busyBtn('I saved it, continue', 'Opening…')}`),

  forgot: () =>
    panel(`${brand}<h1>Forgot your password?</h1><p>We'll email you a link. After that you'll need your <b>recovery key</b> to unlock your data and choose a new password.</p>${okBox()}${errBox()}
    ${field('email', 'Email', 'email', `autocomplete="username" required value="${esc(view.email || remembered())}"`)}
    ${busyBtn('Send reset link', 'Sending…')}
    <div class="alt"><button class="link" type="button" data-a="go" data-to="signin">Back to sign in</button></div>`),

  reset: () =>
    panel(`${brand}<h1>Choose a new password</h1><p>Enter your recovery key to unlock your data, then pick a new password.</p>${errBox()}
    <div class="field"><label for="rk">Recovery key</label><textarea id="rk" name="rk" rows="3" autocomplete="off" autocapitalize="characters" spellcheck="false" required></textarea></div>
    <input type="email" name="email" autocomplete="username" value="${esc(view.email || '')}" hidden>
    ${field('password', 'New password', 'password', 'autocomplete="new-password" required minlength="12"', 'At least 12 characters.')}
    ${field('password2', 'New password again', 'password', 'autocomplete="new-password" required')}
    ${busyBtn('Unlock and save new password', 'Saving…')}
    <p>Lost your recovery key too? Then the data can't be opened by anyone. You can sign out and start a fresh account.</p>`),

  app: () => SHELL + '<div id="acctmodal"></div>',
};

function modal() {
  if (view.modal === 'pkoffer')
    return `<div class="modal"><div class="panel"><h3 class="mh">Unlock with Face ID next time?</h3>
    <p>Skip typing your password on this device: unlock with Face ID or your fingerprint instead. Your password and recovery key keep working as backups.</p>${errBox()}
    <div class="row2"><button class="btn" data-a="pklater">Not now</button><button class="btn primary" data-a="pkon">${FACE_SVG}Set it up</button></div></div></div>`;
  if (view.modal === 'acct')
    return `<div class="modal"><div class="panel"><h3 class="mh">Account &amp; security</h3>
    <p>Signed in as <b>${esc(S.current()?.email)}</b>. Your data is encrypted on this device; nobody else can read it.</p>${errBox()}${okBox()}
    <div class="acctlist">${pkAvail ? (P.isOn(S.current()?.email) ? '<button class="btn wide" data-a="pkoff">Turn off Face ID unlock on this device</button>' : `<button class="btn wide" data-a="pkon">${FACE_SVG}Set up Face ID or fingerprint unlock</button>`) : ''}<button class="btn wide" data-a="lock">Lock now</button><button class="btn wide" data-a="chpw">Change password</button><button class="btn wide" data-a="newkey">New recovery key</button><button class="btn wide" data-a="signout">Sign out of this device</button></div>
    <div class="row2"><button class="btn primary" data-a="closemodal">Done</button></div></div></div>`;
  if (view.modal === 'chpw')
    return `<div class="modal"><form class="panel" id="chpwf" novalidate><h3 class="mh">Change password</h3>${errBox()}${okBox()}
    <input type="email" name="email" autocomplete="username" value="${esc(S.current()?.email)}" hidden>
    ${field('cur', 'Current password', 'password', 'autocomplete="current-password" required')}
    ${field('password', 'New password', 'password', 'autocomplete="new-password" required', 'At least 12 characters.')}
    ${field('password2', 'New password again', 'password', 'autocomplete="new-password" required')}
    <div class="row2"><button class="btn" type="button" data-a="closemodal">Cancel</button>${busyBtn('Change password', 'Saving…').replace('wide', '')}</div></form></div>`;
  if (view.modal === 'newkey')
    return `<div class="modal"><div class="panel"><h3 class="mh">New recovery key</h3>
    ${
      view.recoveryKey
        ? `<p>Your old key no longer works. Save this one:</p><div class="rkey">${esc(view.recoveryKey)}</div><div class="row2"><button class="btn" data-a="copykey">${view.copied ? 'Copied' : 'Copy'}</button><button class="btn" data-a="savekey">Save as file</button><button class="btn primary" data-a="closemodal">Done</button></div>`
        : `<p>This makes a new recovery key and stops the old one from working. Use it if you think your old key was seen by someone.</p>${errBox()}<div class="row2"><button class="btn" data-a="closemodal">Cancel</button><button class="btn primary" data-a="makekey">Make a new key</button></div>`
    }</div></div>`;
  return '';
}

let renderedName = '';
function render() {
  const focus = document.activeElement?.id;
  // keep what the person typed when the same screen re-draws (e.g. to show an error)
  const kept = {};
  if (renderedName === view.name + (view.modal || ''))
    root.querySelectorAll('input[id]:not([type=hidden]),textarea[id]').forEach((el) => {
      kept[el.id] = el.value;
    });
  if (view.name === 'app' && budgetUI) {
    // the budget screens draw themselves; only the account window lives here
    const m = document.getElementById('acctmodal');
    if (m) m.innerHTML = view.modal ? modal() : '';
    m?.querySelector('input')?.focus();
    return;
  }
  root.innerHTML = (screens[view.name] || screens.boot)();
  renderedName = view.name + (view.modal || '');
  Object.entries(kept).forEach(([id, v]) => {
    const el = document.getElementById(id);
    if (el && el.type !== 'hidden') el.value = v;
  });
  const el =
    (focus && document.getElementById(focus)) ||
    root.querySelector('input:not([hidden]):not([value]), input[autofocus], textarea');
  // with Face ID on, don't pop up the keyboard on a phone
  if (el && view.name !== 'app' && !(view.name === 'unlock' && P.isOn(view.email))) el.focus();
}

// ---------------------------------------------------------------------------
// actions
const formVals = (form) => Object.fromEntries(new FormData(form).entries());
async function run(fn) {
  view.busy = true;
  view.error = '';
  render();
  try {
    await fn();
  } catch (e) {
    view.error = e.message || String(e);
    console.warn(e);
  }
  view.busy = false;
  if (view.name !== 'app' || view.modal) render();
}

let budgetUI = null,
  pkAvail = false;
const askedKey = (email) => 'budget.passkey.asked.' + C.normalizeEmail(email);
async function openApp() {
  const u = S.current();
  remember(u.email);
  store = new Store(u.userId, u.dataKey, u.proof);
  show('app');
  await store.load();
  const backend = new Backend(store);
  // only set up a brand-new account once we know the server has nothing for it
  if (store.status === 'idle') await backend.ensureSetup();
  budgetUI = mountBudget({
    backend,
    syncState: () => store?.status || 'idle',
    onStoreChange: (fn) => store.onChange(fn),
    prefs: () => T.load(),
    applyPrefs: (p) => T.apply(p),
    THEMES: T.THEMES,
    CURRENCIES: T.CURRENCIES,
    LOCALES: T.LOCALES,
    LOCK_TIMES: T.LOCK_TIMES,
    version: __APP_VERSION__,
    rearmLock: () => armAutoLock(),
    exportAll: () => store.all(),
    email: () => S.current()?.email || '',
    MODES: T.MODES,
    openAccount: () => {
      view.modal = 'acct';
      view.error = '';
      view.ok = '';
      render();
    },
    alerts: {
      status: () => A.status(),
      newToken: () => A.getToken(backend),
      disconnect: () => A.disconnect(backend),
      pull: () => A.pull(backend),
      script: () => import('./alerts/script.js'),
      config: publicConfig,
      timeZone: () => Intl.DateTimeFormat().resolvedOptions().timeZone,
    },
  });
  armAutoLock();
  pkAvail = await P.available();
  let asked = true;
  try {
    asked = !!localStorage.getItem(askedKey(u.email));
  } catch {}
  if (pkAvail && !P.isOn(u.email) && !asked && !view.modal) {
    view.modal = 'pkoffer';
    view.error = '';
    render();
  }
}

const submit = {
  async signin(v) {
    await run(async () => {
      const { recoveryKey } = await S.signInAndUnlock(v.email, v.password);
      if (recoveryKey) show('recovery', { recoveryKey });
      else await openApp();
    });
  },
  async setpass(v) {
    await run(async () => {
      if (v.password !== v.password2) throw new Error("The two passwords don't match.");
      const { recoveryKey } = await S.createUnlockPassword(v.password);
      show('recovery', { recoveryKey });
    });
  },
  async unlock(v) {
    await run(async () => {
      const { recoveryKey } = await S.signInAndUnlock(view.email, v.password);
      if (recoveryKey) show('recovery', { recoveryKey });
      else await openApp();
    });
  },
  async signup(v) {
    await run(async () => {
      if (!v.email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v.email)) throw new Error('Enter a valid email.');
      if (v.password !== v.password2) throw new Error("The two passwords don't match.");
      const { needsConfirm } = await S.signUp(v.email, v.password);
      remember(v.email);
      if (needsConfirm) show('checkEmail', { email: C.normalizeEmail(v.email) });
      else {
        const r = await S.signInAndUnlock(v.email, v.password);
        if (r.recoveryKey) show('recovery', { recoveryKey: r.recoveryKey });
        else await openApp();
      }
    });
  },
  async recovery(v) {
    const want = C.cleanRecoveryKey(view.recoveryKey).slice(-4);
    if (C.cleanRecoveryKey(v.last4) !== want) {
      view.error = "That doesn't match the end of your key. Look again, then type its last 4 characters.";
      render();
      return;
    }
    view.recoveryKey = null;
    await openApp();
  },
  async forgot(v) {
    await run(async () => {
      await S.requestPasswordReset(v.email);
      view.ok = 'If that email has an account, a reset link is on its way. Open it on this device.';
    });
  },
  async reset(v) {
    await run(async () => {
      if (v.password !== v.password2) throw new Error("The two passwords don't match.");
      await S.resetWithRecoveryKey(v.rk, v.password);
      history.replaceState(null, '', '/');
      await openApp();
    });
  },
};

root.addEventListener('submit', async (e) => {
  if (view.name === 'app' && !e.target.closest('#acctmodal')) return;
  e.preventDefault();
  const form = e.target;
  if (view.busy) return;
  if (form.id === 'chpwf') {
    const v = formVals(form);
    await run(async () => {
      if (v.password !== v.password2) throw new Error("The two new passwords don't match.");
      try {
        await S.changePassword(v.cur, v.password);
      } catch (err) {
        if (/Could not unlock/.test(err.message)) throw new Error("Your current password isn't right.");
        throw err;
      }
      view.modal = null;
      view.ok = '';
    });
    render();
    return;
  }
  const handler = submit[view.name];
  if (handler) await handler(formVals(form));
});

function download(name, text) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
const keyFile = (k) =>
  `Budget app recovery key\nAccount: ${S.current()?.email || ''}\nCreated: ${new Date().toISOString().slice(0, 10)}\n\n${k}\n\nKeep this private. Anyone with this key and access to your email could open your budget data.\n`;

root.addEventListener('click', async (e) => {
  if (view.name === 'app' && !e.target.closest('#acctmodal')) return;
  const b = e.target.closest('[data-a]');
  if (!b) {
    if (view.menu && !e.target.closest('.menu')) {
      view.menu = false;
      render();
    }
    return;
  }
  const a = b.dataset.a;
  if (a === 'go') {
    show(b.dataset.to, { email: root.querySelector('#email')?.value || view.email });
  } else if (a === 'google') {
    await run(() => S.signInWithGoogle());
  } else if (a === 'copykey') {
    try {
      await navigator.clipboard.writeText(view.recoveryKey);
      view.copied = true;
      render();
    } catch {
      view.error = "Copy didn't work here. Select the key and copy it by hand.";
      render();
    }
  } else if (a === 'savekey') download('budget-recovery-key.txt', keyFile(view.recoveryKey));
  else if (a === 'printkey') window.print();
  else if (a === 'menu') {
    view.menu = !view.menu;
    render();
  } else if (a === 'lock') lockNow();
  else if (a === 'faceid') {
    await run(async () => {
      const key = await P.unlock(view.email);
      await S.unlockWithDataKey(key);
      await openApp();
    });
  } else if (a === 'pkon') {
    const u = S.current();
    if (!u) return;
    try {
      localStorage.setItem(askedKey(u.email), '1');
    } catch {}
    view.error = '';
    view.ok = '';
    try {
      await P.setUp(u.email, u.dataKey);
      view.modal = 'acct';
      view.ok = 'Face ID unlock is on for this device. Next time, tap "Unlock with Face ID".';
    } catch (err) {
      view.error = err.message;
    }
    render();
  } else if (a === 'pkoff') {
    P.forget(S.current()?.email);
    view.error = '';
    view.ok = 'Face ID unlock is off on this device. Use your password to unlock.';
    render();
  } else if (a === 'pklater') {
    try {
      localStorage.setItem(askedKey(S.current()?.email), '1');
    } catch {}
    view.modal = null;
    view.error = '';
    render();
  } else if (a === 'signout') {
    const u = S.current() || (await S.getUser());
    if (store) {
      try {
        await store.flush();
      } catch {}
      store.close();
    }
    store = null;
    await S.signOut();
    if (u) await clearDeviceCache(u.userId || u.id);
    if (u?.email) P.forget(u.email);
    // a fresh page load wipes everything that was unlocked from memory
    if (budgetUI) {
      location.replace('/?signedout=1');
      return;
    }
    show('signin', { ok: 'Signed out. This device no longer holds your data.' });
  } else if (a === 'chpw') {
    view.menu = false;
    view.modal = 'chpw';
    view.error = '';
    render();
  } else if (a === 'newkey') {
    view.menu = false;
    view.modal = 'newkey';
    view.recoveryKey = null;
    view.copied = false;
    view.error = '';
    render();
  } else if (a === 'makekey') {
    try {
      view.recoveryKey = await S.newRecoveryKey();
    } catch (err) {
      view.error = err.message;
    }
    render();
  } else if (a === 'closemodal') {
    if (view.modal === 'chpw' || view.modal === 'newkey') {
      if (budgetUI) {
        view.modal = 'acct';
        view.recoveryKey = null;
        view.error = '';
        render();
        return;
      }
    }
    view.modal = null;
    view.recoveryKey = null;
    view.error = '';
    render();
  }
});

// ---------------------------------------------------------------------------
// auto-lock: after 15 minutes without use, or 5 minutes in the background
// how long before it locks itself: chosen in Settings (15 minutes unless changed)
const IDLE_MS = () => T.load().lockMin * 60 * 1000,
  HIDDEN_MS = () => Math.min(5, T.load().lockMin) * 60 * 1000;
let idleTimer = null,
  hiddenAt = 0;
function armAutoLock() {
  clearTimeout(idleTimer);
  if (S.current()) idleTimer = setTimeout(lockNow, IDLE_MS());
}
['pointerdown', 'keydown', 'scroll', 'touchstart'].forEach((ev) =>
  addEventListener(
    ev,
    () => {
      if (S.current()) armAutoLock();
    },
    { passive: true },
  ),
);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) hiddenAt = Date.now();
  else if (S.current()) {
    if (hiddenAt && Date.now() - hiddenAt > HIDDEN_MS()) lockNow();
    else store?.sync();
  }
});
addEventListener('online', () => store?.sync());
setInterval(() => {
  if (!document.hidden) store?.sync();
}, 60 * 1000);

function lockNow() {
  const email = S.current()?.email;
  if (store) store.close();
  store = null;
  S.lock();
  clearTimeout(idleTimer);
  // reload so nothing that was unlocked stays in memory; it opens on the Unlock screen
  if (budgetUI) {
    location.reload();
    return;
  }
  if (email) show('unlock', { email });
}

// ---------------------------------------------------------------------------
async function start() {
  if (!configured) return show('setup');
  await C.ready();
  supabase.auth.onAuthStateChange((event, session) => {
    if (event === 'PASSWORD_RECOVERY') show('reset', { email: session?.user?.email });
  });
  if (location.hash.startsWith('#reset')) {
    // the reset link opens the app with a one-time session; PASSWORD_RECOVERY fires above
    const u = await S.getUser();
    return show(u ? 'reset' : 'forgot', {
      email: u?.email,
      error: u ? '' : 'That reset link has expired. Ask for a new one.',
    });
  }
  const params = new URLSearchParams(location.search + '&' + location.hash.slice(1));
  const oauthError = params.get('error_description');
  if (oauthError) history.replaceState(null, '', '/');
  const user = await S.getUser();
  if (user) show(await S.lockState(user), { email: user.email });
  else {
    const signedOut = params.get('signedout');
    if (signedOut) history.replaceState(null, '', '/');
    show('signin', {
      error: oauthError ? "Google sign-in didn't finish: " + oauthError : '',
      ok: signedOut ? 'Signed out. This device no longer holds your data.' : '',
    });
  }
}
start().catch((e) => {
  console.error(e);
  show('signin', { error: 'Something went wrong while starting. Reload the page.' });
});
