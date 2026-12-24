// Looking around without an account: the sample budget works, nothing leaves the page, and signing up is
// one tap away.
// Usage: npm run test:e2e -- trial
import { settled } from './helpers.mjs';
import { chromium } from 'playwright';
import assert from 'node:assert/strict';

const APP = process.env.APP_URL || 'http://localhost:4173';
const SHOTS = process.argv[2];

const problems = [];
const sent = [];
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
const page = await ctx.newPage();
page.on('console', (m) => {
  if (m.type() === 'error') problems.push('console: ' + m.text());
});
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
page.on('request', (r) => {
  if (!/^(data|blob):/.test(r.url()) && new URL(r.url()).origin !== new URL(APP).origin) sent.push(r.url());
});
let n = 0;
const shot = async (name, p = page) => {
  if (!SHOTS) return;
  await p.waitForTimeout(450);
  await p.screenshot({ path: `${SHOTS}/${String(++n).padStart(2, '0')}-${name}.png` });
};
const menu = async (tab) => {
  await page.getByRole('button', { name: 'Menu', exact: true }).first().click();
  await page.locator(`#layer [data-t=${tab}]`).click();
};
const join = page.locator('#acctmodal').getByRole('heading', { name: 'Start your own budget' });
const keepLooking = () => page.getByRole('button', { name: 'Keep looking around' }).click();

// 1. a new visitor sees what the app is, not a sign-in form
await page.goto(APP);
await page.getByRole('button', { name: 'Try it with a sample budget' }).waitFor();
assert.equal(await page.locator('input').count(), 0);
await shot('welcome');

// 2. one tap opens the budget, with no tour or update note in the way
await page.getByRole('button', { name: 'Try it with a sample budget' }).click();
await page.locator('#main').getByText('Left to spend').first().waitFor({ timeout: 15000 });
await page.getByText('Nothing here is saved.').waitFor();
await settled(page);
await page.waitForTimeout(2000); // the update note would have opened by now
assert.equal((await page.locator('#layer').innerHTML()).trim(), '');
await shot('overview');

// 3. every screen draws
for (const tab of ['activity', 'budget', 'insights', 'goals']) {
  await page.locator(`#nav [data-t=${tab}]`).click();
  await shot(tab);
}
for (const tab of ['debt', 'trash', 'help', 'settings']) await menu(tab);
assert.equal(await page.locator('#main [data-a=acct]').count(), 0, 'no account settings without an account');
await shot('settings');

// 4. what needs an account says so, and lets them carry on
for (const action of ['alertsetup', 'import', 'sheetimp']) {
  await page.locator(`#main [data-a=${action}]`).click();
  await join.waitFor();
  if (action === 'alertsetup') await shot('needs-account');
  await keepLooking();
  await join.waitFor({ state: 'detached' });
}

// 5. filing a purchase works like the real thing
await page.locator('#nav [data-t=activity]').click();
await page.locator('#main .tx').getByText('LUNA BOOKS').click();
await page.locator('#layer [data-a=ecat]', { hasText: 'Eating out' }).click();
await page.locator('#layer [data-a=esave]').click();
await settled(page);
await page.locator('#main .tx', { hasText: 'LUNA BOOKS' }).getByText('Eating out').waitFor();

// 6. signing up warns that the changes stay behind
await page.locator('#trialbar').getByRole('button', { name: 'Sign up' }).click();
await page.getByText('What you changed in the sample is not kept.').waitFor();
await shot('sign-up');

// nothing was sent anywhere, and no budget is on the device
assert.deepEqual(sent, []);
const kept = await page.evaluate(async () => ({
  local: Object.keys(localStorage),
  databases: (await indexedDB.databases()).map((d) => d.name),
}));
assert.ok(
  kept.local.every((key) => ['budget.prefs', 'budget-side'].includes(key)),
  'left on the device: ' + kept.local,
);
assert.deepEqual(kept.databases, []);

await page.locator('#acctmodal').getByRole('button', { name: 'Create an account' }).click();
await page.getByRole('heading', { name: 'Create your account' }).waitFor();
assert.equal(new URL(page.url()).search, '');

// 7. the direct link opens the sample, a reload starts it fresh, and signing in is offered too
await page.goto(APP + '/?try');
await page.locator('#main').getByText('Left to spend').first().waitFor({ timeout: 15000 });
await page.reload();
await page.locator('#nav [data-t=activity]').click();
await page.locator('#main .tx', { hasText: 'LUNA BOOKS' }).waitFor({ timeout: 15000 });
await page.locator('#trialbar [data-a=join]').click();
await page.getByRole('button', { name: 'I already have an account' }).click();
await page.getByRole('heading', { name: 'Sign in' }).waitFor();

// 8. on a computer
const wide = await (
  await browser.newContext({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: 2 })
).newPage();
wide.on('pageerror', (e) => problems.push('wide pageerror: ' + e.message));
await wide.goto(APP + '/?try');
await wide.locator('#main').getByText('Left to spend').first().waitFor({ timeout: 15000 });
await shot('desktop', wide);

const bad = problems.filter((p) => !/font-src/.test(p));
if (bad.length) {
  console.error(bad);
  process.exit(1);
}
console.log('Trial E2E OK');
await browser.close();
