// Full browser walk-through against a LOCAL Supabase (`npx supabase start`)
// and the built app (`npm run build && npx vite preview --port 4173`).
// Usage: node tests/e2e/flow.mjs [screenshotDir]
import { chromium } from 'playwright';
import assert from 'node:assert/strict';

const APP = process.env.APP_URL || 'http://localhost:4173';
const MAIL = process.env.MAILPIT_URL || 'http://127.0.0.1:54324';
const SHOTS = process.argv[2];
const email = `saman-${Date.now()}@example.test`;
const PW = 'my budget is private 2026';
const PW2 = 'a different long password';

const problems = [];
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
const page = await ctx.newPage();
page.on('console', (m) => {
  if (m.type() === 'error') problems.push('console: ' + m.text());
});
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
let n = 0;
const shot = async (name) => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${String(++n).padStart(2, '0')}-${name}.png` });
};

// The Account & security window, from Settings (the sidebar on a wide screen, the menu on a phone).
async function account(p) {
  const direct = p.locator('#side [data-t=settings]');
  if (await direct.isVisible()) await direct.click();
  else {
    await p.getByRole('button', { name: 'Menu', exact: true }).first().click();
    await p.locator('#layer [data-t=settings]').click();
  }
  await p.locator('#main [data-a=acct]').click();
  await p.locator('#acctmodal').getByRole('heading', { name: 'Account & security' }).waitFor();
}

async function latestMail(to, subjectRe) {
  for (let i = 0; i < 40; i++) {
    const list = await (await fetch(`${MAIL}/api/v1/search?query=${encodeURIComponent('to:' + to)}`)).json();
    const m = (list.messages || []).find((x) => subjectRe.test(x.Subject));
    if (m) {
      const full = await (await fetch(`${MAIL}/api/v1/message/${m.ID}`)).json();
      const link = (full.HTML || full.Text).match(/href="([^"]+)"/)?.[1] || full.Text.match(/https?:\/\/\S+/)[0];
      return link.replace(/&amp;/g, '&');
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error('no email for ' + to);
}

// 1. create account
await page.goto(APP);
await page.getByRole('button', { name: 'Create an account' }).click();
await shot('signup');
await page.fill('#email', email);
await page.fill('#password', 'short');
await page.fill('#password2', 'short');
await page.getByRole('button', { name: 'Create account' }).click();
await page.getByRole('alert').waitFor();
assert.match(await page.getByRole('alert').innerText(), /12 characters/);
await page.fill('#password', PW);
await page.fill('#password2', PW);
await page.getByRole('button', { name: 'Create account' }).click();
await page.getByText('Check your email').waitFor();
await shot('check-email');

// 2. confirm by email, then unlock -> recovery key
const confirm = await latestMail(email, /confirm/i);
await page.goto(confirm);
await page.getByRole('heading', { name: 'Unlock' }).waitFor({ timeout: 15000 });
await page.fill('#password', PW);
await page.getByRole('button', { name: 'Unlock' }).click();
await page.getByText('Save your recovery key').waitFor({ timeout: 15000 });
const recoveryKey = (await page.locator('#rkey').innerText()).trim();
assert.match(recoveryKey, /^([A-Z0-9]{4}-){12}[A-Z0-9]{4}$/);
await shot('recovery-key');
await page.fill('#last4', 'ZZZZ');
await page.getByRole('button', { name: 'I saved it, continue' }).click();
await page
  .locator('[data-a=tourskip]')
  .click({ timeout: 20000 })
  .catch(() => {});
for (let k = 0; k < 2; k++)
  await page
    .locator('[data-a=suskip]')
    .click({ timeout: 3000 })
    .catch(() => {}); // skip the first-time setup
await page.getByRole('alert').waitFor();
await page.fill('#last4', recoveryKey.slice(-4).toLowerCase());
await page.getByRole('button', { name: 'I saved it, continue' }).click();
await page
  .locator('[data-a=tourskip]')
  .click({ timeout: 20000 })
  .catch(() => {});
for (let k = 0; k < 2; k++)
  await page
    .locator('[data-a=suskip]')
    .click({ timeout: 3000 })
    .catch(() => {}); // skip the first-time setup
await page.getByRole('button', { name: 'Overview' }).waitFor({ timeout: 15000 });

// 3. add a transaction with the real Add screen; it syncs encrypted
await page.getByRole('button', { name: 'Menu', exact: true }).first().click();
await page.locator('#layer [data-a=add]').click();
await page.fill('#e-amt', '4.25');
await page.fill('#e-desc', 'Coffee at Tims');
await page.selectOption('#e-cat', 'Eating out');
await page.locator('[data-a=esave]').click();
await page.getByText('Coffee at Tims').first().waitFor();
await page.waitForFunction(
  () => !/Saving|Updating/.test(document.querySelector('#mlabel small')?.textContent || ''),
  null,
  { timeout: 15000 },
);
await shot('app');

// 4. a second device: fresh browser, sign in, sees the same data
const ctx2 = await browser.newContext({ viewport: { width: 1200, height: 800 } });
const p2 = await ctx2.newPage();
await ctx2.addInitScript(() => {
  try {
    localStorage.setItem('budget.seenVersion', '9999');
  } catch {
    /* storage refused */
  }
}); // a second device: skip the update note
p2.on('pageerror', (e) => problems.push('p2 pageerror: ' + e.message));
await p2.goto(APP);
await p2.fill('#email', email);
await p2.fill('#password', 'wrong password entirely');
await p2.getByRole('button', { name: 'Sign in' }).click();
await p2.getByRole('alert').waitFor({ timeout: 15000 });
await p2.fill('#password', PW);
await p2.getByRole('button', { name: 'Sign in' }).click();
await p2.getByText('Coffee at Tims').first().waitFor({ timeout: 15000 });

// 5. lock, then unlock on device 1 after reload
await page.reload();
await page.getByRole('heading', { name: 'Unlock' }).waitFor();
await page.fill('#password', PW);
await page.getByRole('button', { name: 'Unlock' }).click();
await page.getByText('Coffee at Tims').first().waitFor({ timeout: 15000 });
await account(page);
await page.getByRole('button', { name: 'Lock now' }).click();
await page.getByRole('heading', { name: 'Unlock' }).waitFor();
assert.equal(await page.getByText('Coffee at Tims').count(), 0);

// 6. forgot password (signed out) -> reset link -> recovery key -> new password
await page.getByRole('button', { name: 'Use another account' }).click();
await page.getByRole('heading', { name: 'Sign in' }).waitFor();
await page.getByRole('button', { name: 'Forgot password?' }).click();
await page.getByRole('button', { name: 'Send reset link' }).click();
await page.getByRole('status').waitFor();
const resetLink = await latestMail(email, /reset/i);
await page.goto(resetLink);
await page.getByText('Choose a new password').waitFor({ timeout: 15000 });
await shot('reset');
await page.fill('#rk', 'AAAA-BBBB');
await page.fill('#password', PW2);
await page.fill('#password2', PW2);
await page.getByRole('button', { name: 'Unlock and save new password' }).click();
await page.getByRole('alert').waitFor();
await page.fill('#rk', recoveryKey);
await page.getByRole('button', { name: 'Unlock and save new password' }).click();
await page.getByText('Coffee at Tims').first().waitFor({ timeout: 15000 });

// 7. old password no longer works anywhere; new one does
await account(p2);
await p2.getByRole('button', { name: 'Sign out of this device' }).click();
await p2.getByRole('heading', { name: 'Sign in' }).waitFor();
await p2.fill('#email', email);
await p2.fill('#password', PW);
await p2.getByRole('button', { name: 'Sign in' }).click();
await p2.getByRole('alert').waitFor({ timeout: 15000 });
await p2.fill('#password', PW2);
await p2.getByRole('button', { name: 'Sign in' }).click();
await p2.getByText('Coffee at Tims').first().waitFor({ timeout: 15000 });

// 8. change password from the menu
await account(p2);
await p2.getByRole('button', { name: 'Change password' }).click();
await p2.fill('#cur', PW2);
await p2.fill('#password', PW);
await p2.fill('#password2', PW);
await p2.getByRole('button', { name: 'Change password' }).last().click();
await p2.locator('.modal').waitFor({ state: 'detached', timeout: 15000 });
await p2.reload();
await p2.fill('#password', PW);
await p2.getByRole('button', { name: 'Unlock' }).click();
await p2.getByText('Coffee at Tims').first().waitFor({ timeout: 15000 });

const bad = problems.filter((p) => !/Failed to load resource: the server responded with a status of 400/.test(p));
await browser.close();
if (bad.length) {
  console.error('Problems:\n' + bad.join('\n'));
  process.exit(1);
}
console.log('E2E OK for', email);
