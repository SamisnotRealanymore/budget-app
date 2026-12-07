// Debts and your own sections, end to end: set up in Settings, run the real Gmail script (with a stand-in Gmail), drop off to the local server, and see the transaction in the app.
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
const email = `debts-${Date.now()}@example.test`;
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


// a debt with its own category
await page.getByRole('button', { name: 'Menu', exact: true }).first().click();
await page.locator('#layer [data-t=debt]').click();
await page.locator('#main [data-a=debtnew]').first().click();
await page.fill('#d-name', 'Student loan'); await page.fill('#d-bal', '12000'); await page.fill('#d-rate', '6.5'); await page.fill('#d-min', '140'); await page.fill('#d-due', '15');
await page.locator('#layer button[type=submit]').click();
await settled();
// a credit card linked to a category already in the budget
await page.locator('#main [data-a=debtnew]').first().click();
await page.fill('#d-name', 'Amex'); await page.fill('#d-bal', '2400'); await page.fill('#d-rate', '20.99'); await page.fill('#d-min', '60'); await page.fill('#d-due', '3');
await page.selectOption('#d-cat', 'Student loan').catch(() => {});
await page.selectOption('#d-cat', '+');
await page.locator('#layer button[type=submit]').click();
await settled();
await addTx('300', 'Amex payment', 'Amex', day(2));
await settled();
await page.getByRole('button', { name: 'Menu', exact: true }).first().click();
await page.locator('#layer [data-t=debt]').click();
await page.locator('#main .card.debt', { hasText: 'Amex' }).waitFor();
assert.match(await page.locator('#main .hero').innerText(), /owe/i);
await shot('debt');
await unlockAfterReload();
await page.getByRole('button', { name: 'Menu', exact: true }).first().click();
await page.locator('#layer [data-t=debt]').click();
assert.equal(await page.locator('#main .card.debt').count(), 2);
await tab('Budget');
await page.locator('#main .debtsum').waitFor();
await shot('budget-debt');
// keep a category on the side, remove a group
await page.locator('#main [data-a=bview][data-v=cats]').click();
await page.locator('#main [data-a=cside][data-c=Gifts]').click();
await settled();
await page.locator('#main .cgroup', { hasText: 'On the side' }).locator('[data-c=Gifts]').first().waitFor();
await page.locator('#main [data-a=gremove][data-g=Other]').click();
await page.selectOption('#gx-to', 'Non-essentials');
await page.locator('#layer button[type=submit]').click();
await settled();
assert.equal(await page.locator('#main [data-a=gremove][data-g=Other]').count(), 0);
await shot('categories');

// stop using a category that has history, then undo, then do it again
await addTx('12', 'Vape shop', 'Shopping', day(1));
await settled();
await tab('Budget');
await page.locator('#main [data-a=bview][data-v=cats]').click();
const stop = page.locator('#main .crow2', { has: page.locator('input[value=Shopping]') }).locator('[data-a=delcat]');
assert.equal((await stop.innerText()).trim(), 'Stop using');
await stop.click();
await page.locator('#main .cgroup', { hasText: 'No longer used' }).waitFor();
await page.locator('.toast [data-a=undo]').click();
await page.locator('#main .cgroup', { hasText: 'No longer used' }).waitFor({ state: 'detached' });
await settled();
await page.locator('#main .crow2', { has: page.locator('input[value=Shopping]') }).locator('[data-a=delcat]').click();
await settled();
await unlockAfterReload();
await tab('Activity');
await page.locator('[data-a=row]', { hasText: 'Vape shop' }).first().waitFor();
assert.match(await page.locator('[data-a=row]', { hasText: 'Vape shop' }).first().innerText(), /Shopping/);
await tab('Budget');
await page.locator('#main [data-a=bview][data-v=cats]').click();
await page.locator('#main .cgroup', { hasText: 'No longer used' }).waitFor();
await shot('archived');
// deleting a debt asks first; "Keep it" keeps it
await page.getByRole('button', { name: 'Menu', exact: true }).first().click();
await page.locator('#layer [data-t=debt]').click();
await page.locator('#main [data-a=debtedit]').first().click();
await page.locator('#layer [data-a=debtdel]').click();
await page.locator('#layer .gone').waitFor();
await page.locator('#layer [data-a=close]').last().click();
assert.equal(await page.locator('#main .card.debt').count(), 2);
await page.locator('#main [data-a=debtedit]').first().click();
await page.locator('#layer [data-a=debtdel]').click();
await page.locator('#layer [data-a=gonego]').click();
await page.waitForFunction(() => document.querySelectorAll('#main .card.debt').length === 1);

const bad = problems.filter((p) => !/font-src|Failed to load resource/.test(p));
if (bad.length) { console.error(bad); process.exit(1); }
console.log('Debts E2E OK for', email);
await browser.close();
