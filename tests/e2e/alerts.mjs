// Bank alerts end to end: set up in Settings, run the real Gmail script (with a stand-in Gmail), drop off to the local server, and see the transaction in the app.
// doing the main things a person does. Fails on any page error.
// Usage: node tests/e2e/screens.mjs [screenshotDir]
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const APP = process.env.APP_URL || 'http://localhost:4173';
const MAIL = process.env.MAILPIT_URL || 'http://127.0.0.1:54324';
const SHOTS = process.argv[2];
const email = `alerts-${Date.now()}@example.test`;
const PW = 'my budget is private 2026';

const problems = [];
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
await ctx.addInitScript(() => { window.__copied = {}; Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t) => { window.__copied[t.startsWith('{') ? 'manifest' : 'script'] = t; } } }); });
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
let n = 0;
const shot = async (name) => { if (SHOTS) await page.waitForTimeout(450); if (SHOTS) await page.screenshot({ path: `${SHOTS}/s${String(++n).padStart(2, '0')}-${name}.png` }); };
const settled = () => page.waitForFunction(() => !/Saving|Updating/.test(document.querySelector('#mlabel small')?.textContent || ''), null, { timeout: 15000 });
const tab = (name) => page.locator('#nav').getByRole('button', { name, exact: true }).click();
const ym = new Date().toLocaleDateString('en-CA').slice(0, 7);
const day = (d) => `${ym}-${String(d).padStart(2, '0')}`;

async function latestMail(to) {
  for (let i = 0; i < 40; i++) {
    const list = await (await fetch(`${MAIL}/api/v1/search?query=${encodeURIComponent('to:' + to)}`)).json();
    const m = (list.messages || [])[0];
    if (m) { const f = await (await fetch(`${MAIL}/api/v1/message/${m.ID}`)).json(); return (f.HTML || f.Text).match(/href="([^"]+)"/)[1].replace(/&amp;/g, '&'); }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error('no email');
}
async function addTx(amount, desc, cat, date) {
  await page.getByRole('button', { name: 'Menu', exact: true }).first().click(); await page.locator('#layer [data-a=add]').click();
  await page.fill('#e-amt', amount);
  await page.fill('#e-desc', desc);
  if (cat) await page.selectOption('#e-cat', cat);
  if (date) await page.fill('#e-date', date);
  await page.locator('[data-a=esave]').click();
  await page.locator('#layer .sheet').waitFor({ state: 'detached' });
}
async function unlockAfterReload() {
  await page.reload();
  await page.fill('#password', PW);
  await page.getByRole('button', { name: 'Unlock' }).click();
  await page.locator('#nav').waitFor({ timeout: 15000 });
  await settled();
}

// sign up and open the app
await page.goto(APP);
await page.getByRole('button', { name: 'Create an account' }).click();
await page.fill('#email', email); await page.fill('#password', PW); await page.fill('#password2', PW);
await page.getByRole('button', { name: 'Create account' }).click();
await page.getByText('Check your email').waitFor();
await page.goto(await latestMail(email));
await page.fill('#password', PW);
await page.getByRole('button', { name: 'Unlock' }).click();
const rk = (await page.locator('#rkey').innerText({ timeout: 15000 })).trim();
await page.fill('#last4', rk.slice(-4));
await page.getByRole('button', { name: 'I saved it, continue' }).click();
await page.locator('[data-a=tourskip]').click({ timeout: 20000 }).catch(() => {}); for (let k = 0; k < 2; k++) await page.locator('[data-a=suskip]').click({ timeout: 3000 }).catch(() => {});   // skip the first-time setup
await page.locator('#nav').waitFor({ timeout: 15000 });
await settled();

const { fakeGoogle, runScript } = await import('../fake-google.js');
const SERVER = process.env.SUPABASE_TEST_URL || 'http://127.0.0.1:54321';

// set up bank alerts in Settings
await page.getByRole('button', { name: 'Menu', exact: true }).first().click();
await page.locator('#layer [data-t=settings]').click();
await page.locator('#main [data-a=alertsetup]').click();
await page.locator('[data-a=bankpick][data-k=scotiabank]').click();
await shot('alerts-pick');
await page.locator('[data-a=alertmake]').click();
await page.locator('[data-a=copyscript]').click();
await page.locator('[data-a=copyman]').click();
await shot('alerts-steps');
const copied = await page.evaluate(() => window.__copied);
assert.match(copied.script, /function setup\(\)/);
assert.match(copied.manifest, /gmail\.readonly/);
assert.doesNotMatch(copied.script, /service_role/);

// run the user's script against a stand-in Gmail, then deliver its drops to the real (local) server
const g = fakeGoogle([{ id: 'gm-1', at: Date.now(), from: 'Scotiabank <alerts@scotiabank.com>', subject: 'Purchase alert', body: 'A purchase of $12.34 was made at TIM HORTONS #123 on your card.' },
  { id: 'gm-2', at: Date.now(), from: 'Scotiabank <alerts@scotiabank.com>', subject: 'Your eStatement is ready', body: 'Log in to see it.' },
  { id: 'gm-3', at: Date.now(), from: 'Scotiabank <alerts@scotiabank.com>', subject: 'Account activity', body: 'Activity of $45.00 on your account ending 1234.' }]);
runScript(copied.script, g, 'setup');
assert.equal(g.drops.length, 3);
for (const d of g.drops) {
  const url = d.url.replace(/^https?:\/\/[^/]+/, SERVER);
  const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', apikey: d.opts.headers.apikey, authorization: d.opts.headers.Authorization }, body: d.opts.payload });
  assert.ok(r.ok, 'drop refused: ' + r.status + ' ' + await r.text());
}
await page.locator('.alertsheet .x[data-a=close]').click();

// the app picks it up
await page.locator('#main [data-a=alertpull]').click();
await page.getByText(/Added 1 transaction from bank alerts · 1 email not read/).waitFor({ timeout: 15000 });
// the unreadable one with an amount is kept, so it can be added by hand
await page.locator('#main [data-a=unreadlist]').click();
await page.getByText('Account activity').waitFor();
await shot('alerts-unread');
await page.locator('[data-a=unreadadd]').click();
assert.equal(await page.inputValue('#e-amt'), '45.00');
await page.fill('#e-desc', 'Mystery fee');
await page.locator('[data-a=esave]').click();
await settled();
await settled();
await tab('Activity');
await page.locator('[data-a=row]', { hasText: 'TIM HORTONS' }).first().waitFor();
await shot('alerts-activity');

// making the script again keeps the same key, so the pasted script keeps working
await page.getByRole('button', { name: 'Menu', exact: true }).first().click();
await page.locator('#layer [data-t=settings]').click();
await page.locator('#main [data-a=alertsetup]').click();
await page.locator('[data-a=bankpick][data-k=amex]').click();
await page.locator('[data-a=alertmake]').click();
await page.locator('[data-a=copyscript]').waitFor();
const d0 = g.drops[0];
const post = (fn, body) => fetch(d0.url.replace(/^https?:\/\/[^/]+/, SERVER).replace('drop_alert', fn), { method: 'POST', headers: { 'content-type': 'application/json', apikey: d0.opts.headers.apikey, authorization: d0.opts.headers.Authorization }, body });
const r1 = await post('drop_alert', d0.opts.payload);
assert.equal(r1.ok, true, await r1.text());
// the script checks in; Settings shows it
assert.equal((await post('alert_checkin', JSON.stringify({ token: d0.body.token, error: 'Gmail said 500' }))).ok, true);
await page.keyboard.press('Escape');
await page.getByRole('button', { name: 'Menu', exact: true }).first().click();
await page.locator('#layer [data-t=settings]').click();
await page.locator('#main .alerthealth', { hasText: 'Gmail said 500' }).waitFor();
await shot('alerts-health');
// turning it off makes the old script's key useless
await page.locator('#main [data-a=alertoff]').click();
await page.locator('#layer [data-a=gonego]').click();   // confirm in the warning
await page.locator('#main [data-a=alertsetup]').waitFor();
const r2 = await post('drop_alert', d0.opts.payload);
assert.equal(r2.ok, false);
assert.match(await r2.text(), /unknown token/);

const bad = problems.filter((p) => !/font-src|Failed to load resource/.test(p));
if (bad.length) { console.error(bad); process.exit(1); }
console.log('Alerts E2E OK for', email);
await browser.close();
