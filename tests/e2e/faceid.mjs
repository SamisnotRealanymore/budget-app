// Face ID / fingerprint unlock, using Chrome's virtual passkey device (with the
// PRF extension) in place of a real phone. Local Supabase + built app on :4173.
// Usage: node tests/e2e/faceid.mjs [screenshotDir]
import { chromium } from 'playwright';
import assert from 'node:assert/strict';

const APP = process.env.APP_URL || 'http://localhost:4173';
const MAIL = process.env.MAILPIT_URL || 'http://127.0.0.1:54324';
const SHOTS = process.argv[2];
const email = `faceid-${Date.now()}@example.test`;
const PW = 'my budget is private 2026';

const problems = [];
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
const page = await ctx.newPage();
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const cdp = await ctx.newCDPSession(page);
await cdp.send('WebAuthn.enable');
const { authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', {
  options: {
    protocol: 'ctap2',
    transport: 'internal',
    hasResidentKey: true,
    hasUserVerification: true,
    isUserVerified: true,
    hasPrf: true,
    automaticPresenceSimulation: true,
  },
});
let n = 0;
const shot = async (name) => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/f${++n}-${name}.png` });
};

async function latestMail(to) {
  for (let i = 0; i < 40; i++) {
    const list = await (await fetch(`${MAIL}/api/v1/search?query=${encodeURIComponent('to:' + to)}`)).json();
    const m = (list.messages || [])[0];
    if (m) {
      const f = await (await fetch(`${MAIL}/api/v1/message/${m.ID}`)).json();
      return (f.HTML || f.Text).match(/href="([^"]+)"/)[1].replace(/&amp;/g, '&');
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error('no email');
}

// new account; after the first unlock the app offers Face ID
await page.goto(APP);
await page.getByRole('button', { name: 'Create an account' }).click();
await page.fill('#email', email);
await page.fill('#password', PW);
await page.fill('#password2', PW);
await page.getByRole('button', { name: 'Create account' }).click();
await page.getByText('Check your email').waitFor();
await page.goto(await latestMail(email));
await page.fill('#password', PW);
await page.getByRole('button', { name: 'Unlock' }).click();
const rk = (await page.locator('#rkey').innerText({ timeout: 15000 })).trim();
await page.fill('#last4', rk.slice(-4));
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
await page.getByRole('heading', { name: 'Unlock with Face ID next time?' }).waitFor({ timeout: 15000 });
await shot('offer');
await page.getByRole('button', { name: 'Set it up' }).click();
await page.getByText('Face ID unlock is on for this device').waitFor({ timeout: 15000 });
await shot('on');
const saved = await page.evaluate(
  () => Object.entries(localStorage).find(([k]) => k.startsWith('budget.passkey.v1.'))?.[1],
);
assert.ok(saved && !saved.includes(PW), 'only a wrapped key is kept on the device');
await page.getByRole('button', { name: 'Done' }).click();

// add something, lock, and unlock with "Face ID"
await page.getByRole('button', { name: 'Menu', exact: true }).first().click();
await page.locator('#layer [data-a=add]').click();
await page.fill('#e-amt', '7');
await page.fill('#e-desc', 'Bagel');
await page.selectOption('#e-cat', 'Eating out');
await page.locator('[data-a=esave]').click();
await page.getByText('Bagel').first().waitFor();
await page.waitForTimeout(1500);
await page.getByRole('button', { name: 'Menu', exact: true }).first().click();
await page.locator('#layer [data-t=settings]').click();
await page.locator('#main [data-a=acct]').click();
await page.getByRole('button', { name: 'Lock now' }).click();
await page.getByRole('button', { name: 'Unlock with Face ID or fingerprint' }).waitFor({ timeout: 15000 });
await shot('unlock');
await page.getByRole('button', { name: 'Unlock with Face ID or fingerprint' }).click();
await page.getByText('Bagel').first().waitFor({ timeout: 15000 });

// a failed check (wrong face) shows a clear message, and the password still works
await page.reload();
await cdp.send('WebAuthn.setUserVerified', { authenticatorId, isUserVerified: false });
await page.getByRole('button', { name: 'Unlock with Face ID or fingerprint' }).click();
await page.getByRole('alert').waitFor({ timeout: 15000 });
await page.fill('#password', PW);
await page.getByRole('button', { name: 'Unlock', exact: true }).click();
await page.getByText('Bagel').first().waitFor({ timeout: 15000 });

// turn it off
await cdp.send('WebAuthn.setUserVerified', { authenticatorId, isUserVerified: true });
await page.getByRole('button', { name: 'Menu', exact: true }).first().click();
await page.locator('#layer [data-t=settings]').click();
await page.locator('#main [data-a=acct]').click();
await page.getByRole('button', { name: 'Turn off Face ID unlock on this device' }).click();
await page.getByText('Face ID unlock is off').waitFor();
await page.reload();
await page.getByRole('heading', { name: 'Unlock' }).waitFor();
assert.equal(await page.getByRole('button', { name: 'Unlock with Face ID or fingerprint' }).count(), 0);

await browser.close();
if (problems.length) {
  console.error('Problems:\n' + problems.join('\n'));
  process.exit(1);
}
console.log('Face ID E2E OK for', email);
