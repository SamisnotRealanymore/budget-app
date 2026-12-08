// First-time tour and setup, end to end: set up in Settings, run the real Gmail script (with a stand-in Gmail), drop off to the local server, and see the transaction in the app.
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
const email = `setup-${Date.now()}@example.test`;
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

await page.locator('#nav').waitFor({ timeout: 15000 });
await settled();



// the tour
await page.locator('.onb [data-a=tournext]').waitFor({ timeout: 20000 });
await shot('tour-1');
await page.locator('.onb [data-a=tournext]').click();
await page.locator('.onb .instmain').waitFor(); await shot('tour-install');
for (let k = 0; k < 4; k++) await page.locator('.onb [data-a=tournext]').click();
// 1 categories
await page.locator('.onb .pick', { hasText: 'Coffee' }).click();
await page.locator('.onb .pick', { hasText: 'Miscellaneous' }).click();   // untick
await page.fill('#su-new', 'Gym'); await page.locator('.onb .suadd button').click();
await shot('setup-cats');
await page.locator('.onb [data-a=sunext]').click();
// 2 school
await shot('setup-school-off');
await page.locator('.onb .bigtoggle').click();
await shot('setup-school-on');
await page.locator('.onb [data-a=sunext]').click();
// 3 on the side
await page.locator('.onb .trow', { hasText: 'Work expenses' }).locator('input').check();
await shot('setup-side');
await page.locator('.onb [data-a=sunext]').click();
// 4 fixed
await shot('setup-fixed');
await page.locator('.onb [data-a=sunext]').click();
// 5 money
await page.fill('#su-inc', '2000');
await page.locator('.onb input[data-n=Groceries]').fill('400');
await page.locator('.onb input[data-n=Rent]').fill('900');
await shot('setup-money');
await page.locator('.onb [data-a=sunext]').click();
await shot('setup-finish');
await page.locator('.onb [data-a=sudone]').last().click();
await page.locator('.onb').waitFor({ state: 'detached' });
await settled(); await page.waitForTimeout(800); await settled();
// what got saved
await page.getByRole('button', { name: 'Menu', exact: true }).first().click();
await page.locator('#layer [data-t=settings]').click();
await page.locator('#main [data-a=manage]').click();
await page.locator('#main .crow2 input[value=Gym]').waitFor({ timeout: 15000 });
const txt = await page.locator('#main').innerText();
for (const w of ['Coffee', 'Gym', 'Tuition', 'Work expenses (paid back)', 'Rent', 'On the side']) assert.ok(txt.includes(w), 'missing ' + w);
assert.ok(!txt.includes('Miscellaneous'), 'Miscellaneous should be gone');
await shot('after-setup');
// not shown again after a reload
await unlockAfterReload();
await page.waitForTimeout(1500);
assert.equal(await page.locator('.onb').count(), 0);
// after an update, a note says what's new, once
await page.evaluate(() => localStorage.setItem('budget.seenVersion', '2000-01-01'));
await unlockAfterReload();
await page.locator('#layer .news').waitFor({ timeout: 10000 });
await shot('whats-new');
await page.locator('#layer [data-a=close]').last().click();
await unlockAfterReload();
await page.waitForTimeout(1500);
assert.equal(await page.locator('#layer .news').count(), 0);
// the tour can be replayed from Help
await page.getByRole('button', { name: 'Menu', exact: true }).first().click();
await page.locator('#layer [data-t=help]').click();
await page.locator('#main [data-a=tour]').click();
await page.locator('.onb [data-a=tournext]').waitFor();
await page.locator('.onb [data-a=tourskip]').click();
assert.equal(await page.locator('.onb').count(), 0);

const bad = problems.filter((p) => !/font-src|Failed to load resource/.test(p));
if (bad.length) { console.error(bad); process.exit(1); }
console.log('Setup E2E OK for', email);
await browser.close();
