// The windows over the budget for the account itself: password, Face ID, recovery key, sign out.
import { esc } from '../html.js';
import { FACE_SVG, busyBtn, errBox, field, okBox } from './parts.js';

const windowHTML = (title, body, tag = 'div', attrs = '') =>
  `<div class="modal"><${tag} class="panel" role="dialog" aria-modal="true" aria-labelledby="mh" ${attrs}><h3 class="mh" id="mh">${title}</h3>${body}</${tag}></div>`;

export const changesText = (n) => `${n} change${n === 1 ? '' : 's'}`;

/**
 * One function per window, by view.modal.
 * `account` is { email, passkeyAvailable, passkeyOn, unsaved }.
 */
const windows = {
  join: (view) =>
    windowHTML(
      'Start your own budget',
      `<p>${view.reason ? esc(view.reason) + ' ' : ''}An account is free. Your budget is encrypted, so only you can read it.</p>
    ${view.changed ? '<p class="warnbox"><b>Your own budget starts empty.</b> What you changed in the sample is not kept.</p>' : '<p>Your own budget starts empty, without the sample.</p>'}
    <button class="btn primary wide" data-a="joinsignup">Create an account</button>
    <button class="btn wide" data-a="joinsignin">I already have an account</button>
    <button class="btn wide" data-a="closemodal">Keep looking around</button>`,
    ),

  pkoffer: (view) =>
    windowHTML(
      'Unlock with Face ID next time?',
      `<p>Skip typing your password on this device: unlock with Face ID or your fingerprint instead. Your password and recovery key keep working as backups.</p>${errBox(view)}
    <div class="row2"><button class="btn" data-a="pklater">Not now</button><button class="btn primary" data-a="pkon">${FACE_SVG}Set it up</button></div>`,
    ),

  acct: (view, account) => {
    const passkey = account.passkeyOn
      ? '<button class="btn wide" data-a="pkoff">Turn off Face ID unlock on this device</button>'
      : `<button class="btn wide" data-a="pkon">${FACE_SVG}Set up Face ID or fingerprint unlock</button>`;
    return windowHTML(
      'Account &amp; security',
      `<p>Signed in as <b>${esc(account.email)}</b>. Your data is encrypted on this device; nobody else can read it.</p>${errBox(view)}${okBox(view)}
    <div class="acctlist">${account.passkeyAvailable ? passkey : ''}<button class="btn wide" data-a="lock">Lock now</button><button class="btn wide" data-a="chpw">Change password</button><button class="btn wide" data-a="newkey">New recovery key</button><button class="btn wide" data-a="signout">Sign out of this device</button></div>
    <div class="row2"><button class="btn primary" data-a="closemodal">Done</button></div>`,
    );
  },

  chpw: (view, account) =>
    windowHTML(
      'Change password',
      `${errBox(view)}${okBox(view)}
    <input type="email" name="email" autocomplete="username" value="${esc(account.email)}" hidden>
    ${field('cur', 'Current password', 'password', 'autocomplete="current-password" required')}
    ${field('password', 'New password', 'password', 'autocomplete="new-password" required', 'At least 12 characters.')}
    ${field('password2', 'New password again', 'password', 'autocomplete="new-password" required')}
    <div class="row2"><button class="btn" type="button" data-a="closemodal">Cancel</button>${busyBtn(view, 'Change password', 'Saving…').replace('wide', '')}</div>`,
      'form',
      'id="chpwf" novalidate',
    ),

  newkey: (view) =>
    view.recoveryKey
      ? windowHTML(
          'Save your new recovery key',
          `<p class="warnbox"><b>Your old key no longer works.</b> This is the only time the new one is shown. Save it before you close this.</p><div class="rkey">${esc(view.recoveryKey)}</div>${errBox(view)}<div class="row2"><button class="btn" data-a="copykey">${view.copied ? 'Copied' : 'Copy'}</button><button class="btn" data-a="savekey">Save as file</button><button class="btn primary" data-a="closemodal">I saved it</button></div>`,
        )
      : windowHTML(
          'Make a new recovery key?',
          `<p class="warnbox"><b>This can't be undone.</b> The recovery key you have now stops working right away.</p><p>Do this if you lost your key, or think someone else saw it.</p>${errBox(view)}<div class="row2"><button class="btn" data-a="closemodal">Keep my key</button><button class="btn primary" data-a="makekey">Make a new key</button></div>`,
        ),

  unsaved: (view, account) =>
    windowHTML(
      'Not everything is saved yet',
      `<p class="warnbox"><b>${changesText(account.unsaved)} would be lost for good.</b> ${account.unsaved === 1 ? 'It is' : 'They are'} only on this device, and signing out clears it.</p><p>Check your connection and try again to save everything first.</p>${errBox(view)}
    <div class="row2"><button class="btn danger" data-a="signoutlose">Sign out and lose ${account.unsaved === 1 ? 'it' : 'them'}</button><button class="btn" data-a="closemodal">Stay signed in</button><button class="btn primary" data-a="signout">Try again</button></div>`,
    ),
};

export const accountWindow = (view, account) => windows[view.modal]?.(view, account) || '';
