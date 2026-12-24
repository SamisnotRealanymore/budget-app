// Everything shown before the budget opens: sign in, sign up, unlock, recovery key, password reset.
import { esc } from '../html.js';
import * as passkey from '../passkey.js';
import { changesText } from './accountWindow.js';
import { FACE_SVG, brand, busyBtn, errBox, field, googleBtn, lockNote, okBox, panel } from './parts.js';
import { lastEmail } from './lastEmail.js';

/** One function per screen, by view.name. */
export const authScreens = {
  boot: () => '<div class="boot wrap gut"><div></div><div></div></div>',

  setup: () =>
    panel(
      `${brand}<h1>Almost there</h1><p>This copy of the app isn't connected to a database yet. Add <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> to the site's settings, then redeploy.</p>`,
    ),

  welcome: (view) =>
    panel(`${brand}<h1>Know what's left to spend</h1><p>See where your money goes, plan the month, and watch your savings grow. Take a look first: no account needed.</p>${errBox(view)}
    <button class="btn primary wide" type="button" data-a="try" ${view.busy ? 'disabled' : ''}>Try it with a sample budget</button>
    <button class="btn wide" type="button" data-a="go" data-to="signup">Create an account</button>
    <div class="alt"><button class="link" type="button" data-a="go" data-to="signin">I already have an account</button></div>${lockNote}`),

  signin: (view) =>
    panel(`${brand}<h1>Sign in</h1>${okBox(view)}${errBox(view)}${googleBtn(view)}
    ${field('email', 'Email', 'email', `autocomplete="username" required value="${esc(view.email || lastEmail())}"`)}
    ${field('password', 'Password', 'password', 'autocomplete="current-password" required')}
    ${busyBtn(view, 'Sign in', 'Unlocking…')}
    <div class="alt"><button class="link" type="button" data-a="go" data-to="signup">Create an account</button><button class="link" type="button" data-a="go" data-to="forgot">Forgot password?</button><button class="link" type="button" data-a="try">Try it without an account</button></div>${lockNote}`),

  unlock: (view) =>
    panel(`${brand}<h1>Unlock</h1><p>Signed in as <b>${esc(view.email)}</b>. ${passkey.isOn(view.email) ? 'Unlock with Face ID or your fingerprint, or with your password.' : 'Enter your password to unlock your data on this device.'}</p>${errBox(view)}
    ${passkey.isOn(view.email) ? `<button class="btn primary wide" type="button" data-a="faceid" ${view.busy ? 'disabled' : ''}>${FACE_SVG}Unlock with Face ID or fingerprint</button><div class="or"><span>or use your password</span></div>` : ''}
    <input type="email" name="email" autocomplete="username" value="${esc(view.email)}" hidden>
    ${field('password', 'Password', 'password', `autocomplete="current-password" required ${passkey.isOn(view.email) ? '' : 'autofocus'}`)}
    ${busyBtn(view, 'Unlock', 'Unlocking…')}
    <div class="alt"><button class="link" type="button" data-a="signout">Use another account</button><button class="link" type="button" data-a="go" data-to="reset">Forgot password?</button></div>`),

  setpass: (view) =>
    panel(`${brand}<h1>Choose your unlock password</h1>
    <p>Google signed you in as <b>${esc(view.email)}</b>. Now choose a password that locks your data. It never leaves this device, and Google never sees it, so only you can open your budget.</p>${errBox(view)}
    <input type="email" name="email" autocomplete="username" value="${esc(view.email)}" hidden>
    ${field('password', 'Unlock password', 'password', 'autocomplete="new-password" required minlength="12"', 'At least 12 characters. A short sentence works well.')}
    ${field('password2', 'Unlock password again', 'password', 'autocomplete="new-password" required')}
    ${busyBtn(view, 'Continue', 'Creating your keys…')}
    <div class="alt"><button class="link" type="button" data-a="signout">Use another account</button></div>${lockNote}`),

  signup: (view) =>
    panel(`${brand}<h1>Create your account</h1>${errBox(view)}${googleBtn(view)}<p>Or pick a password you'll remember. It's the key to your data, and it never leaves this device.</p>
    ${field('email', 'Email', 'email', `autocomplete="username" required value="${esc(view.email || '')}"`)}
    ${field('password', 'Password', 'password', 'autocomplete="new-password" required minlength="12"', 'At least 12 characters. A short sentence works well.')}
    ${field('password2', 'Password again', 'password', 'autocomplete="new-password" required')}
    ${busyBtn(view, 'Create account', 'Creating…')}
    <div class="alt"><button class="link" type="button" data-a="go" data-to="signin">I already have an account</button></div>${lockNote}`),

  checkEmail: (view) =>
    panel(`${brand}<h1>Check your email</h1><p>We sent a link to <b>${esc(view.email)}</b>. Open it to confirm your account, then sign in here with your password.</p><p>Can't find it? Check spam. It can take a few minutes.</p>
    <button class="btn wide" type="button" data-a="go" data-to="signin">Go to sign in</button>`),

  recovery: (view) =>
    panel(`${brand}<h1>Save your recovery key</h1>
    <p class="warnbox"><b>Nobody can reset your password for you.</b> This key is shown once. Without it, a forgotten password means your data is gone.</p>
    <p>If you ever forget your password, this key is the only way back in. Save it in a password manager, or print it and keep it somewhere safe.</p>
    <div class="rkey" id="rkey">${esc(view.recoveryKey)}</div>
    <div class="row2"><button class="btn" type="button" data-a="copykey">${view.copied ? 'Copied' : 'Copy'}</button><button class="btn" type="button" data-a="printkey">Print</button><button class="btn" type="button" data-a="savekey">Save as file</button></div>
    ${errBox(view)}
    ${field('last4', 'To confirm, type the last 4 characters of your key', 'text', 'autocomplete="off" autocapitalize="characters" maxlength="4" required')}
    ${busyBtn(view, 'I saved it, continue', 'Opening…')}`),

  signoutWarning: (view) =>
    panel(`${brand}<h1>Not everything is saved yet</h1>
    <p class="warnbox"><b>${changesText(view.unsaved)} would be lost for good.</b> ${view.unsaved === 1 ? 'It is' : 'They are'} only on this device, and signing out clears it.</p><p>To keep ${view.unsaved === 1 ? 'it' : 'them'}, unlock the app while you're online and let it save.</p>
    <button class="btn primary wide" type="button" data-a="go" data-to="unlock">Go back and unlock</button>
    <button class="btn danger wide" type="button" data-a="signoutlose">Sign out and lose ${view.unsaved === 1 ? 'it' : 'them'}</button>`),

  forgot: (view) =>
    panel(`${brand}<h1>Forgot your password?</h1><p>We'll email you a link. After that you'll need your <b>recovery key</b> to unlock your data and choose a new password.</p>${okBox(view)}${errBox(view)}
    ${field('email', 'Email', 'email', `autocomplete="username" required value="${esc(view.email || lastEmail())}"`)}
    ${busyBtn(view, 'Send reset link', 'Sending…')}
    <div class="alt"><button class="link" type="button" data-a="go" data-to="signin">Back to sign in</button></div>`),

  reset: (view) =>
    panel(`${brand}<h1>Choose a new password</h1><p>Enter your recovery key to unlock your data, then pick a new password.</p>${errBox(view)}
    <div class="field"><label for="rk">Recovery key</label><textarea id="rk" name="rk" rows="3" autocomplete="off" autocapitalize="characters" spellcheck="false" required></textarea></div>
    <input type="email" name="email" autocomplete="username" value="${esc(view.email || '')}" hidden>
    ${field('password', 'New password', 'password', 'autocomplete="new-password" required minlength="12"', 'At least 12 characters.')}
    ${field('password2', 'New password again', 'password', 'autocomplete="new-password" required')}
    ${busyBtn(view, 'Unlock and save new password', 'Saving…')}
    <p>Lost your recovery key too? Then the data can't be opened by anyone. You can sign out and start a fresh account.</p>`),
};
