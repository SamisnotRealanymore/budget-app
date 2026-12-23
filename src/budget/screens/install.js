// How to put the app on a home screen or desktop, for the device in use.
import { toast } from './dom.js';
import { drawTour, setup } from './setup.js';

/* installing: show the steps for this device (and a one-tap button where the browser offers one) */
let installPrompt = null;
function deviceKind() {
  const ua = navigator.userAgent || '';
  const touchMac = /Macintosh/.test(ua) && navigator.maxTouchPoints > 1;
  if (/iPhone|iPad|iPod/.test(ua) || touchMac) return /CriOS|FxiOS|EdgiOS/.test(ua) ? 'ios-other' : 'ios';
  if (/Android/.test(ua)) return 'android';
  if (/Macintosh/.test(ua) && /Safari/.test(ua) && !/Chrome|Chromium|Edg|Firefox/.test(ua)) return 'mac-safari';
  if (/Firefox/.test(ua)) return 'firefox';
  return 'desktop-chrome';
}

/** Opened from the home screen, with no browser around it. (navigator.standalone is iOS only.) */
const installed = () =>
  matchMedia('(display-mode: standalone)').matches ||
  /** @type {{ standalone?: boolean }} */ (navigator).standalone === true;
export const INSTALL_STEPS = {
  ios: '<b>iPhone or iPad (Safari):</b> tap the Share button <span aria-hidden="true">(the square with an arrow)</span>, scroll down, tap <b>Add to Home Screen</b>, then <b>Add</b>.',
  'ios-other':
    "<b>iPhone or iPad:</b> open this page in <b>Safari</b> first (other browsers on iPhone can't install it), then tap Share → <b>Add to Home Screen</b>.",
  android:
    '<b>Android (Chrome):</b> tap <b>⋮</b> at the top right, then <b>Install app</b> or <b>Add to Home screen</b>.',
  'mac-safari': '<b>Mac (Safari):</b> in the menu bar choose <b>File → Add to Dock</b>.',
  'desktop-chrome':
    '<b>Computer (Chrome or Edge):</b> click the install icon at the right end of the address bar <span aria-hidden="true">(a little screen with an arrow)</span>, or open the ⋮ / … menu and choose <b>Install</b> (Chrome: Cast, save and share → Install page as app).',
  firefox:
    "<b>Firefox:</b> it can't install apps. Open this page in Chrome, Edge or Safari to install it, or just bookmark it.",
};
export function installHTML() {
  if (installed())
    return `<p>You're already using the installed app. 🎉</p><p class="sub">On another device? Open the same address there and Help → Install shows how.</p>`;
  const k = deviceKind();
  const others = Object.keys(INSTALL_STEPS).filter((x) => x !== k && x !== 'ios-other' && x !== 'firefox');
  return `<p>It opens full screen like a normal app, and Face ID unlock works best this way.</p>
   ${installPrompt ? `<button class="btn primary" data-a="installnow">Install now</button>` : ''}
   <p class="instmain">${INSTALL_STEPS[k]}</p>
   <details class="instmore"><summary>On a different device</summary>${others.map((x) => `<p>${INSTALL_STEPS[x]}</p>`).join('')}</details>`;
}

/* going back: the browser's own back (Safari edge swipe, Android back button) and, when the app is
   opened from the home screen (no browser back there), a swipe from the left edge */
export const STANDALONE = installed();

/** What each data-a button does. */
export const actions = {
  installnow() {
    if (installPrompt) {
      const ev = installPrompt;
      installPrompt = null;
      ev.prompt();
      ev.userChoice
        ?.then((r) => {
          if (r.outcome === 'accepted') toast('Installed. Look for it on your home screen or dock.');
          if (setup) drawTour();
        })
        .catch(() => {});
    }
  },
};

export function listen() {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    installPrompt = e;
  });
}
