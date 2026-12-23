// Walks through every budget screen against a LOCAL Supabase and the built app,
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
const email = `screens-${Date.now()}@example.test`;
const PW = 'my budget is private 2026';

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
  if (SHOTS) await page.waitForTimeout(450);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/s${String(++n).padStart(2, '0')}-${name}.png` });
};
const settled = () =>
  page.waitForFunction(
    () => !/Saving|Updating/.test(document.querySelector('#mlabel small')?.textContent || ''),
    null,
    { timeout: 15000 },
  );
const tab = (name) => page.locator('#nav').getByRole('button', { name, exact: true }).click();
const ym = new Date().toLocaleDateString('en-CA').slice(0, 7);
const day = (d) => `${ym}-${String(d).padStart(2, '0')}`;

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
async function addTx(amount, desc, cat, date) {
  await page.getByRole('button', { name: 'Menu', exact: true }).first().click();
  await page.locator('#layer [data-a=add]').click();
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
await page.locator('#nav').waitFor({ timeout: 15000 });
await settled();
await shot('overview-empty');

// 1. add income, spending, and one without a category
await addTx('2000', 'Pay day', 'Paycheque', day(1));
await addTx('52.30', 'Loblaws', 'Groceries', day(1));
await addTx('18', 'Mystery charge', '', day(1));
await settled();
await page.getByText('Loblaws').first().waitFor();
assert.match(await page.locator('#main .ovhero').innerText(), /Spent[\s\S]*\$52/i);
await shot('overview');

// 2. set a budget for this month
await tab('Budget');
await page.locator('[data-a=bedit]').first().click();
await page.fill('[id="b-Groceries"]', '400');
await page.locator('[id="b-Groceries"]').press('Tab');
await page.locator('[data-a=bsave]').click();
await settled();
await shot('budget');

// 3. Activity, Insights, Goals render
await tab('Activity');
await page.getByText('Mystery charge').first().waitFor();
await shot('activity');

// 3b. money in / money out can always be flipped
await page.locator('[data-a=row]', { hasText: 'Loblaws' }).first().click();
await page
  .locator('[data-a=edir][data-v=in]')
  .click({ timeout: 8000 })
  .catch(async (e) => {
    console.log(problems, await page.locator('#layer').innerHTML());
    throw e;
  });
await page.getByText('Money back: takes it off Groceries').waitFor();
await shot('edit-money-in');
await page.locator('[data-a=esave]').click();
await settled();
await page.locator('[data-a=row]', { hasText: 'Loblaws' }).first().getByText('back').waitFor();
await page.locator('[data-a=row]', { hasText: 'Loblaws' }).first().click();
await page.locator('[data-a=edir][data-v=out]').click();
await page.locator('[data-a=esave]').click();
await settled();
assert.match(await page.locator('[data-a=row]', { hasText: 'Loblaws' }).first().innerText(), /−\$52\.30/);
// an uncategorized row can be flipped too
await page.locator('[data-a=row]', { hasText: 'Mystery charge' }).first().click();
await page
  .locator('[data-a=edir][data-v=in]')
  .click({ timeout: 8000 })
  .catch(async (e) => {
    console.log(problems, await page.locator('#layer').innerHTML());
    throw e;
  });
await page.locator('[data-a=esave]').click();
await settled();
assert.match(await page.locator('[data-a=row]', { hasText: 'Mystery charge' }).first().innerText(), /\+\$18/);

// 3c. a category on Overview shows only this month's transactions in it
await tab('Overview');
await page.locator('#main [data-a=catdetail][data-c=Groceries]').first().click();
await page
  .locator('#ov h3', { hasText: new Date().toLocaleDateString('en-CA', { month: 'long', year: 'numeric' }) })
  .waitFor();
assert.equal(await page.locator('#ov [data-a=row]').count(), 1);
await shot('category-month');
await page.locator('#ov [data-a=closeov]').first().click();

// 3d. month arrows and picker
const label = async () => (await page.locator('#mlabel b').innerText()).trim();
const now = await label();
await page.locator('header [data-a=mstep][data-d="-1"]').click();
assert.notEqual(await label(), now);
await page.locator('#mlabel').click();
await page.locator('#layer .mpgrid').waitFor();
await shot('month-picker');
await page.locator(`#layer [data-a=gomonth][data-m="${ym}"]`).first().click();
assert.equal(await label(), now);

// 3e. monthly report and help
await page.getByRole('button', { name: 'Menu', exact: true }).first().click();
await page.locator('#layer [data-a=report]').click();
await page.getByText('Budget vs actual').first().waitFor();
await page.getByRole('button', { name: 'Download report' }).waitFor();
await shot('report');
await page.locator('#ov [data-a=closeov]').first().click();
await page.getByRole('button', { name: 'Menu', exact: true }).first().click();
await page.locator('#layer [data-t=help]').click();
await page.getByRole('heading', { name: 'Help' }).waitFor();
await page.getByText('Your privacy: who can see your budget').click();
await page.getByText('Signing in with Google').first().waitFor();
await shot('help');
await tab('Insights');
await shot('insights');
await tab('Goals');
await shot('goals');

// 4. a new goal
await page.locator('[data-a=newgoal]').first().click();
await page.fill('#g-name', 'Trip to Montreal');
await page.fill('#g-target', '600');
await page.fill('#g-monthly', '50');
await page.locator('#layer form button[type=submit], #layer form .btn.primary').last().click();
await page.getByText('Trip to Montreal').first().waitFor();
await settled();

// 5. delete a transaction, find it in Trash, restore it
await tab('Activity');
await page.locator('[data-a=row]', { hasText: 'Mystery charge' }).first().click();
await page.locator('[data-a=edel]').click();
await page.locator('[data-a=edel]').click(); // tap again to confirm
await settled();
assert.equal(await page.locator('#main').getByText('Mystery charge').count(), 0);
await page.getByRole('button', { name: 'Menu', exact: true }).first().click();
await page.locator('#layer [data-a=tab][data-t=trash]').click();
await page.getByText('Mystery charge').first().waitFor();
await shot('trash');
await page.locator('[data-a=restore]').first().click();
await settled();

// 6. import a statement (CSV), skipping what's already logged
const dir = mkdtempSync(join(tmpdir(), 'stmt-'));
const csv = join(dir, 'statement.csv');
writeFileSync(
  csv,
  `Date,Description,Amount\n${day(2)},LOBLAWS #1234,-52.30\n${day(3)},NETFLIX.COM,-16.99\n${day(4)},PAYMENT - THANK YOU,300.00\n`,
);
await page.getByRole('button', { name: 'Menu', exact: true }).first().click();
await page.locator('#layer [data-t=settings]').click();
await page.locator('#main [data-a=import]').click();
await page.selectOption('#iacct', 'Chequing');
await page.setInputFiles('#ifile', csv);
await page.getByText('NETFLIX.COM').first().waitFor();
await shot('import-preview');
await page.locator('[data-a=doimport]').click();
await page.getByText(/Added 2, skipped 1/).waitFor({ timeout: 15000 });
await settled();

// 7. everything is still there after locking and unlocking (it came back from the encrypted copy)
await unlockAfterReload();
await tab('Activity');
for (const t of ['Pay day', 'Loblaws', 'Mystery charge', 'Netflix.com'])
  await page.getByText(t, { exact: false }).first().waitFor();
await tab('Budget');
assert.match(await page.locator('#main').innerText(), /400/);
await tab('Goals');
await page.getByText('Trip to Montreal').first().waitFor();

// 8. Settings: theme, dark mode, accounts
await page.getByRole('button', { name: 'Menu', exact: true }).first().click();
await page.locator('#layer [data-t=settings]').click();
await page.getByRole('heading', { name: 'Settings' }).waitFor();
await page.locator('[data-a=ptheme][data-v=forest]').click();
await page.locator('[data-a=pmode][data-v=dark]').click();
assert.equal(
  await page.evaluate(() => document.documentElement.dataset.palette + '/' + document.documentElement.dataset.theme),
  'forest/dark',
);
await shot('settings-forest-dark');
await page.fill('#acct-new', 'Visa');
await page.locator('form[data-a=acctadd] button').click();
await page.locator('#acct-3').waitFor();
await page.fill('#acct-0', 'Main chequing');
await page.locator('#acct-0').press('Tab');
await settled();
await page.waitForTimeout(800);
await tab('Activity');
await page.getByText('Main chequing').first().waitFor();
await page.getByRole('button', { name: 'Menu', exact: true }).first().click();
await page.locator('#layer [data-t=settings]').click();
await page.locator('[data-a=pmode][data-v=light]').click();
await tab('Overview');
await shot('overview-forest-light');

// 9. a second device sees the same budget, and the same theme
const ctx2 = await browser.newContext({ viewport: { width: 1280, height: 860 } });
const p2 = await ctx2.newPage();
p2.on('pageerror', (e) => problems.push('p2 pageerror: ' + e.message));
await p2.goto(APP);
await p2.fill('#email', email);
await p2.fill('#password', PW);
await p2.getByRole('button', { name: 'Sign in' }).click();
await p2.locator('#main').getByText('Netflix.com').first().waitFor({ timeout: 20000 });
await p2.waitForFunction(() => document.documentElement.dataset.palette === 'forest', null, { timeout: 10000 });
if (SHOTS) await p2.screenshot({ path: `${SHOTS}/s${String(++n).padStart(2, '0')}-desktop.png` });

// 10. bring over a Google Sheet (.xlsx), replacing the test data
await page.getByRole('button', { name: 'Menu', exact: true }).first().click();
await page.locator('#layer [data-t=settings]').click();
await page.locator('[data-a=sheetimp]').click();
await page.setInputFiles('#sheetfile', new URL('../fixtures/budget-sheet.xlsx', import.meta.url).pathname);
await page.getByText('Found in your sheet').waitFor();
assert.match(await page.locator('#layer').innerText(), /6 transactions \(2025-12-03 to 2026-01-07\)/);
await shot('sheet-preview');
await page.locator('[data-a=sheetgo]').click();
// a warning, and the button only works once you tick that you understand
assert.equal(await page.locator('#layer [data-a=gonego]').isDisabled(), true);
await shot('replace-warning');
await page.locator('#gone-sure').check();
await page.locator('#layer [data-a=gonego]').click();
await page.getByText('Your sheet is in').waitFor({ timeout: 20000 });
await settled();
await page.locator('#mlabel').click();
await page.locator('#layer [data-a=gomonth][data-m="2026-01"]').click();
await tab('Activity');
await page.getByText('Pay <day> & "bonus"').first().waitFor();
assert.equal(await page.getByText('Netflix.com').count(), 0);
await unlockAfterReload();
await page.locator('#mlabel').click();
await page.locator('#layer [data-a=gomonth][data-m="2026-01"]').click();
await tab('Goals');
await page.getByText('Trip & fun').first().waitFor();

await browser.close();
if (problems.length) {
  console.error('Problems:\n' + problems.join('\n'));
  process.exit(1);
}
console.log('Screens OK for', email);
