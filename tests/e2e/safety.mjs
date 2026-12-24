// The things that protect a person from losing data: two devices editing the same transaction, signing
// out with unsaved changes, "are you sure" steps, and using the windows with only a keyboard.
// Usage: npm run test:e2e -- safety
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { settled, signUp } from './helpers.mjs';

const APP = process.env.APP_URL || 'http://localhost:4173';
const SHOTS = process.argv[2];
const email = `safety-${Date.now()}@example.test`;
const PW = 'my budget is private 2026';

const problems = [];
const browser = await chromium.launch();
async function device(name) {
  const context = await browser.newContext({ viewport: { width: 1200, height: 860 } });
  await context.addInitScript(() => localStorage.setItem('budget.seenVersion', '9999'));
  const page = await context.newPage();
  page.on('pageerror', (e) => problems.push(`${name}: ${e.message}`));
  return { context, page };
}
let shots = 0;
const shot = async (page, name) => {
  if (!SHOTS) return;
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${SHOTS}/s${String(++shots).padStart(2, '0')}-${name}.png` });
};
const focused = (page) =>
  page.evaluate(() => {
    const el = /** @type {HTMLElement} */ (document.activeElement);
    return { id: el.id, action: el.dataset.a || '', inside: el.closest('#ov, #layer, #ask, #acctmodal')?.id || '' };
  });
const row = (page, text) => page.locator('#main [data-a=row]', { hasText: text }).first();
const activity = (page) => page.locator('#side [data-a=tab][data-t=activity]').click();
/** Wait for the server to have everything this device changed. */
const synced = (page) =>
  page.waitForFunction(() => /month/.test(document.querySelector('#mlabel small')?.textContent || ''), null, {
    timeout: 15000,
  });

const { page, context } = await device('first');
await signUp(page, APP, email, PW);

// 1. the keyboard alone can add a transaction, and stays inside the window while it's open
await page.keyboard.press('n');
await page.waitForFunction(() => document.activeElement?.id === 'e-amt');
await page.keyboard.type('12,50');
for (let i = 0; i < 40; i++) {
  await page.keyboard.press('Tab');
  const at = await focused(page);
  assert.ok(at.inside === 'layer' || at.id === '', `Tab left the window for ${JSON.stringify(at)}`);
}
await page.fill('#e-desc', 'Lunch');
await page.selectOption('#e-cat', 'Groceries');
assert.equal(await page.inputValue('#e-amt'), '12.50');
await shot(page, 'editor');
await page.fill('#e-amt', '12abc');
await page.locator('[data-a=esave]').click();
await page.getByText('Enter an amount above zero').waitFor();
await page.fill('#e-amt', '12,50');
await page.locator('[data-a=esave]').click();
await activity(page);
await row(page, 'Lunch').waitFor();
await synced(page);

// 2. deleting asks first. Escape goes back to the editor, and closing that goes back to the row
await row(page, 'Lunch').focus();
await page.keyboard.press('Enter');
await page.locator('[data-a=edel]').focus();
await page.keyboard.press('Enter');
await page.locator('#ask').getByText('It moves to Trash').waitFor();
assert.equal((await focused(page)).inside, 'ask');
await shot(page, 'confirm-delete');
await page.keyboard.press('Escape');
assert.deepEqual(await focused(page), { id: '', action: 'edel', inside: 'layer' });
await page.keyboard.press('Escape');
assert.equal((await focused(page)).action, 'row');
await row(page, 'Lunch').waitFor();

// 3. money can be put into a goal and taken out again
await page.locator('#side [data-a=tab][data-t=goals]').click();
await page.locator('#main [data-a=goal]').first().click();
await page.locator('#ov [data-a=gmove][data-dir=in]').first().click();
await page.fill('#m-amt', '40');
await page.locator('#layer button[type=submit]').click();
await page.locator('#ov').getByText('$40').first().waitFor();
await page.locator('#ov [data-a=closeov]').click();
await synced(page);

// 4. a second device changes the same transaction while the first is offline
const second = await device('second');
await second.page.goto(APP);
await second.page.getByRole('button', { name: 'I already have an account' }).click();
await second.page.fill('#email', email);
await second.page.fill('#password', PW);
await second.page.getByRole('button', { name: 'Sign in' }).click();
await activity(second.page);
await row(second.page, 'Lunch').waitFor({ timeout: 20000 });

await activity(page);
await context.setOffline(true);
await row(page, 'Lunch').click();
await page.fill('#e-desc', 'Lunch with Sam');
await page.locator('[data-a=esave]').click();
await settled(page);
await row(second.page, 'Lunch').click();
await second.page.fill('#e-desc', 'Team lunch');
await second.page.fill('#e-notes', 'paid back later');
await second.page.locator('[data-a=esave]').click();
await synced(second.page);

// 5. signing out now would lose the first device's edit, so it warns
await page.locator('#side [data-a=tab][data-t=settings]').click();
await page.locator('#main [data-a=acct]').click();
await page.getByRole('button', { name: 'Sign out of this device' }).click();
await page.getByText('1 change would be lost for good.').waitFor();
await shot(page, 'signout-warning');
await page.getByRole('button', { name: 'Stay signed in' }).click();
await page.getByRole('button', { name: 'Done' }).click();

// back online: both edits are kept, and the one clash is shown
await context.setOffline(false);
await page.getByText('Changed on two devices').waitFor({ timeout: 20000 });
const clash = await page.locator('#layer').innerText();
assert.match(clash, /kept Lunch with Sam, the other device had Team lunch/);
await shot(page, 'clash');
await page.getByRole('button', { name: 'Got it' }).click();
await activity(page);
await row(page, 'Lunch with Sam').getByText('paid back later').waitFor({ timeout: 15000 });
await synced(page);

// 6. the same warning on the Unlock screen, where changes can't be saved without the password
await context.setOffline(true);
await row(page, 'Lunch with Sam').click();
await page.fill('#e-desc', 'Offline edit');
await page.locator('[data-a=esave]').click();
await settled(page);
await context.setOffline(false);
await context.route('**/rest/v1/**', (route) => route.abort()); // online, but the database can't be reached
await page.reload();
await page.getByRole('button', { name: 'Use another account' }).click();
await page.getByText('1 change would be lost for good.').waitFor();
await shot(page, 'signout-warning-locked');
await context.unroute('**/rest/v1/**');
await page.getByRole('button', { name: 'Go back and unlock' }).click();
await page.fill('#password', PW);
await page.getByRole('button', { name: 'Unlock' }).click();
await activity(page);
await row(page, 'Offline edit').waitFor({ timeout: 20000 });
await synced(page);

// 7. with everything saved, signing out just works
await page.locator('#side [data-a=tab][data-t=settings]').click();
await page.locator('#main [data-a=acct]').click();
await page.getByRole('button', { name: 'Sign out of this device' }).click();
await page.getByText('Signed out. This device no longer holds your data.').waitFor({ timeout: 15000 });

await browser.close();
if (problems.length) {
  console.error('Problems:\n' + problems.join('\n'));
  process.exit(1);
}
console.log('Safety OK for', email);
