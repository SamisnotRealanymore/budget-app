// Starts the app: signing in, unlocking, and the account window. Once unlocked it hands the page to the
// budget screens (src/budget/screens/).
import '@fontsource-variable/plus-jakarta-sans';
import './styles/app.css';
import './styles/auth.css';
import './styles/stone.css';
import './styles/projects.css';
import './styles/themes.css';
import './styles/insights.css';
import './styles/motion.css';
import * as inbox from './alerts/inbox.js';
import { accountWindow } from './app/accountWindow.js';
import { authScreens } from './app/authScreens.js';
import { startAutoLock } from './app/autoLock.js';
import { lastEmail, rememberEmail } from './app/lastEmail.js';
import { SHELL } from './app/shell.js';
import { Backend } from './budget/backend.js';
import { mountBudget } from './budget/screens/index.js';
import * as crypto from './crypto.js';
import { readSetting, saveFile, writeSetting } from './device.js';
import { manageFocus } from './focus.js';
import { stopZoom } from './nozoom.js';
import * as passkey from './passkey.js';
import * as session from './session.js';
import { Store, clearDeviceCache, countUnsaved } from './store.js';
import { configured, publicConfig, supabase } from './supa.js';
import * as theme from './theme.js';

theme.apply(theme.load());
stopZoom();

const root = document.getElementById('root');
let store = null;
let budgetUI = null;
let passkeyAvailable = false;
/** What's on screen before the budget opens, and the account window after. */
let view = { name: 'boot' };

// ---------------------------------------------------------------------------
// drawing

function show(name, extra = {}) {
  view = { name, ...extra };
  document.body.classList.toggle('authmode', name !== 'app');
  render();
}

function openWindow(modal, extra = {}) {
  Object.assign(view, { modal, error: '', ok: '', recoveryKey: null, copied: false }, extra);
  render();
}

let drawnScreen = '';
function render() {
  if (view.name === 'app' && budgetUI) {
    renderWindow();
    return;
  }
  if (view.name === 'app') {
    root.innerHTML = SHELL;
    drawnScreen = 'app';
    return;
  }
  const focusedId = document.activeElement?.id;
  // keep what the person typed when the same screen redraws (e.g. to show an error)
  const typed = {};
  if (drawnScreen === view.name)
    /** @type {NodeListOf<HTMLInputElement>} */ (
      root.querySelectorAll('input[id]:not([type=hidden]), textarea[id]')
    ).forEach((el) => (typed[el.id] = el.value));
  root.toggleAttribute('data-arrive', drawnScreen !== view.name);
  root.innerHTML = (authScreens[view.name] || authScreens.boot)(view);
  drawnScreen = view.name;
  for (const [id, value] of Object.entries(typed)) {
    const el = /** @type {HTMLInputElement | null} */ (document.getElementById(id));
    if (el) el.value = value;
  }
  // with Face ID on, don't pop up the keyboard on a phone
  if (view.name === 'unlock' && passkey.isOn(view.email)) return;
  const el =
    (focusedId && document.getElementById(focusedId)) ||
    /** @type {HTMLInputElement | null} */ (
      root.querySelector('input:not([hidden]):not([value]), input[autofocus], textarea')
    );
  el?.focus();
}

/** The budget screens draw themselves; only the account window over them is drawn here. */
function renderWindow() {
  const email = session.current()?.email;
  const box = document.getElementById('acctmodal');
  box.innerHTML = accountWindow(view, {
    email,
    passkeyAvailable,
    passkeyOn: passkey.isOn(email),
    unsaved: store?.unsaved || 0,
  });
  /** @type {HTMLInputElement | null} */ (box.querySelector('input:not([hidden])'))?.focus();
}

/** Run something slow: the button shows it's busy, and a problem is shown on the screen. */
async function run(work) {
  view.busy = true;
  view.error = '';
  render();
  try {
    await work();
  } catch (e) {
    console.warn(e);
    view.error = e.message || String(e);
  }
  view.busy = false;
  if (view.name !== 'app' || view.modal) render();
}

// ---------------------------------------------------------------------------
// opening, locking and signing out

const askedKey = (email) => 'budget.passkey.asked.' + crypto.normalizeEmail(email);

async function openApp() {
  const account = session.current();
  rememberEmail(account.email);
  store = new Store(account.userId, account.dataKey, account.proof);
  show('app');
  await store.load();
  const backend = new Backend(store);
  // only set up a brand-new account once we know the server has nothing for it
  if (store.status === 'idle') await backend.ensureSetup();
  budgetUI = mountBudget(screensContext(backend));
  manageFocus();
  restartAutoLock();
  passkeyAvailable = await passkey.available();
  const offer = passkeyAvailable && !passkey.isOn(account.email) && !readSetting(askedKey(account.email));
  if (offer) budgetUI.whenClear(() => view.modal || openWindow('pkoffer'));
}

/** Look around without an account: the same screens on a made-up budget that lives in memory only. */
async function openTrial() {
  const { openSample, noAlerts } = await import('./trial/index.js');
  const sample = await openSample();
  store = sample.store;
  show('app');
  document.getElementById('trialbar').hidden = false;
  history.replaceState(null, '', '/?try'); // a reload stays in the sample
  budgetUI = mountBudget({
    ...screensContext(sample.backend),
    alerts: noAlerts,
    trial: { signUp: (reason = '') => openWindow('join', { reason, changed: sample.changed() }) },
  });
  manageFocus();
}

/** Everything the budget screens may use from the rest of the app. */
function screensContext(backend) {
  return {
    backend,
    syncState: () => store?.status || 'idle',
    onStoreChange: (fn) => store.onChange(fn),
    takeClashes: () => store?.takeClashes() || [],
    prefs: () => theme.load(),
    applyPrefs: (p) => theme.apply(p),
    THEMES: theme.THEMES,
    MODES: theme.MODES,
    CURRENCIES: theme.CURRENCIES,
    LOCALES: theme.LOCALES,
    LOCK_TIMES: theme.LOCK_TIMES,
    version: __APP_VERSION__,
    rearmLock: () => restartAutoLock(),
    exportAll: () => store.all(),
    email: () => session.current()?.email || '',
    openAccount: () => openWindow('acct'),
    trial: null,
    alerts: {
      status: () => inbox.status(),
      newToken: () => inbox.getToken(backend),
      disconnect: () => inbox.disconnect(backend),
      pull: () => inbox.pull(backend),
      script: () => import('./alerts/script.js'),
      config: publicConfig,
      timeZone: () => Intl.DateTimeFormat().resolvedOptions().timeZone,
    },
  };
}

function lockNow() {
  const email = session.current()?.email;
  store?.close();
  store = null;
  session.lock();
  // reload so nothing that was unlocked stays in memory; it opens on the Unlock screen
  if (budgetUI) location.reload();
  else if (email) show('unlock', { email });
}

/** How many changes signing out now would lose. Tries to save them first. */
async function unsavedChanges(account) {
  if (!store) return account ? countUnsaved(account.userId || account.id) : 0;
  try {
    await store.sync();
    await store.files.flush();
  } catch (e) {
    console.warn('Saving before sign-out failed', e);
  }
  return store.unsaved;
}

/** Signing out clears this device's copy, so anything not saved yet needs a clear yes first. */
async function signOut({ loseChanges = false } = {}) {
  const account = session.current() || (await session.getUser());
  if (!loseChanges) {
    const unsaved = await unsavedChanges(account);
    if (unsaved && budgetUI) return openWindow('unsaved');
    if (unsaved) return show('signoutWarning', { email: account.email, unsaved });
  }
  store?.close();
  store = null;
  await session.signOut();
  if (account) {
    await clearDeviceCache(account.userId || account.id);
    passkey.forget(account.email);
  }
  // a fresh page load wipes everything that was unlocked from memory
  if (budgetUI) location.replace('/?signedout=1');
  else show('signin', { ok: SIGNED_OUT });
}
const SIGNED_OUT = 'Signed out. This device no longer holds your data.';

const restartAutoLock = startAutoLock({
  isOpen: () => !!session.current(),
  minutes: () => theme.load().lockMin,
  lock: lockNow,
  resume: () => store?.sync(),
});
addEventListener('online', () => store?.sync());
setInterval(() => {
  if (!document.hidden) store?.sync();
}, 60 * 1000);
// the recovery key is shown once: don't let a stray reload or back swipe lose it
addEventListener('beforeunload', (e) => {
  if (view.recoveryKey) e.preventDefault();
});

// ---------------------------------------------------------------------------
// forms

function checkRepeated(v) {
  if (v.password !== v.password2) throw new Error("The two passwords don't match.");
}

async function signInAndOpen(email, password) {
  const { recoveryKey } = await session.signInAndUnlock(email, password);
  if (recoveryKey) show('recovery', { recoveryKey });
  else await openApp();
}

/** What each screen's form does, by view.name (or view.modal in the account window). */
const forms = {
  signin: (v) => run(() => signInAndOpen(v.email, v.password)),
  unlock: (v) => run(() => signInAndOpen(view.email, v.password)),
  setpass: (v) =>
    run(async () => {
      checkRepeated(v);
      const { recoveryKey } = await session.createUnlockPassword(v.password);
      show('recovery', { recoveryKey });
    }),
  signup: (v) =>
    run(async () => {
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v.email || '')) throw new Error('Enter a valid email.');
      checkRepeated(v);
      const { needsConfirm } = await session.signUp(v.email, v.password);
      rememberEmail(v.email);
      if (needsConfirm) show('checkEmail', { email: crypto.normalizeEmail(v.email) });
      else await signInAndOpen(v.email, v.password);
    }),
  recovery: (v) =>
    run(async () => {
      const end = crypto.cleanRecoveryKey(view.recoveryKey).slice(-4);
      if (crypto.cleanRecoveryKey(v.last4) !== end)
        throw new Error("That doesn't match the end of your key. Look again, then type its last 4 characters.");
      view.recoveryKey = null;
      await openApp();
    }),
  forgot: (v) =>
    run(async () => {
      await session.requestPasswordReset(v.email);
      view.ok = 'If that email has an account, a reset link is on its way. Open it on this device.';
    }),
  reset: (v) =>
    run(async () => {
      checkRepeated(v);
      await session.resetWithRecoveryKey(v.rk, v.password);
      history.replaceState(null, '', '/');
      await openApp();
    }),
  chpw: (v) =>
    run(async () => {
      checkRepeated(v);
      try {
        await session.changePassword(v.cur, v.password);
      } catch (e) {
        if (/Could not unlock/.test(e.message)) throw new Error("Your current password isn't right.", { cause: e });
        throw e;
      }
      Object.assign(view, { modal: 'acct', ok: 'Password changed.' });
    }),
};

// ---------------------------------------------------------------------------
// buttons

const recoveryFile = (key) =>
  `Budget app recovery key\nAccount: ${session.current()?.email || ''}\nCreated: ${new Date().toISOString().slice(0, 10)}\n\n${key}\n\nKeep this private. Anyone with this key and access to your email could open your budget data.\n`;

const typedEmail = () => /** @type {HTMLInputElement | null} */ (root.querySelector('#email'))?.value;

/** What each data-a button does on the sign-in screens and in the account window. */
const actions = {
  go: (el) => show(el.dataset.to, { email: typedEmail() || view.email }),
  try: () => run(openTrial),
  // a fresh page load, so nothing of the sample is left in the real account
  joinsignup: () => location.replace('/?signup'),
  joinsignin: () => location.replace('/?signin'),
  google: () => run(() => session.signInWithGoogle()),
  faceid: () =>
    run(async () => {
      await session.unlockWithDataKey(await passkey.unlock(view.email));
      await openApp();
    }),
  lock: lockNow,
  signout: () => signOut(),
  signoutlose: () => signOut({ loseChanges: true }),

  async copykey() {
    try {
      await navigator.clipboard.writeText(view.recoveryKey);
      view.copied = true;
    } catch (e) {
      console.warn('Copying was refused', e);
      view.error = "Copy didn't work here. Select the key and copy it by hand.";
    }
    render();
  },
  savekey: () => saveFile('budget-recovery-key.txt', recoveryFile(view.recoveryKey)),
  printkey: () => window.print(),

  async pkon() {
    const account = session.current();
    if (!account) return;
    writeSetting(askedKey(account.email), '1');
    try {
      await passkey.setUp(account.email, account.dataKey);
      openWindow('acct', {
        ok: 'Face ID unlock is on for this device. Next time, tap "Unlock with Face ID".',
      });
    } catch (e) {
      console.warn('Face ID set-up failed', e);
      openWindow(view.modal, { error: e.message });
    }
  },
  pkoff() {
    passkey.forget(session.current()?.email);
    openWindow('acct', { ok: 'Face ID unlock is off on this device. Use your password to unlock.' });
  },
  pklater() {
    writeSetting(askedKey(session.current()?.email), '1');
    openWindow(null);
  },
  chpw: () => openWindow('chpw'),
  newkey: () => openWindow('newkey'),
  async makekey() {
    try {
      openWindow('newkey', { recoveryKey: await session.newRecoveryKey() });
    } catch (e) {
      console.warn('Making a recovery key failed', e);
      openWindow('newkey', { error: e.message });
    }
  },
  closemodal: () => openWindow(['chpw', 'newkey', 'unsaved'].includes(view.modal) ? 'acct' : null),
};

/** Before the budget opens the whole page is ours; after, only the account window is. */
const isOurs = (el) => view.name !== 'app' || !!el.closest('#acctmodal');

root.addEventListener('submit', (e) => {
  const form = /** @type {HTMLFormElement} */ (e.target);
  if (!isOurs(form)) return;
  e.preventDefault();
  if (view.busy) return;
  forms[view.modal || view.name]?.(Object.fromEntries(new FormData(form).entries()));
});
root.addEventListener('click', (e) => {
  /** @type {HTMLElement | null} */
  const button = /** @type {HTMLElement} */ (e.target).closest('[data-a]');
  if (button && isOurs(button)) actions[button.dataset.a]?.(button);
});
root.addEventListener('keydown', (e) => {
  // not while a one-time key is showing
  if (e.key !== 'Escape' || !view.modal || view.recoveryKey || !isOurs(e.target)) return;
  e.stopPropagation();
  actions.closemodal();
});

// ---------------------------------------------------------------------------
// start

async function start() {
  if (!configured) return show('setup');
  await crypto.ready();
  supabase.auth.onAuthStateChange((event, auth) => {
    if (event === 'PASSWORD_RECOVERY') show('reset', { email: auth?.user?.email });
  });
  const user = await session.getUser();
  if (location.hash.startsWith('#reset')) {
    // the reset link opens the app with a one-time session; PASSWORD_RECOVERY fires above
    if (user) return show('reset', { email: user.email });
    return show('forgot', { error: 'That reset link has expired. Ask for a new one.' });
  }
  const params = new URLSearchParams(location.search + '&' + location.hash.slice(1));
  const googleError = params.get('error_description');
  const signedOut = params.get('signedout');
  if (params.has('try')) return openTrial();
  const wanted = ['signup', 'signin'].find((name) => params.has(name));
  if (googleError || signedOut || wanted) history.replaceState(null, '', '/');
  if (user) return show(await session.lockState(user), { email: user.email });
  if (wanted) return show(wanted);
  // someone new sees what the app is first; anyone who has been here before, or is coming back from an
  // emailed link, goes straight to signing in
  const isNew = !lastEmail() && !googleError && !signedOut && !params.has('code');
  if (isNew) return show('welcome');
  show('signin', {
    error: googleError ? "Google sign-in didn't finish: " + googleError : '',
    ok: signedOut ? SIGNED_OUT : '',
  });
}
start().catch((e) => {
  console.error(e);
  show('signin', { error: 'Something went wrong while starting. Reload the page.' });
});
