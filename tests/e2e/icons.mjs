// Icons: every category has one, and a person can find and pick another.
// Uses the sample budget, so it needs no account.
// Usage: npm run test:e2e -- icons
import { settled } from './helpers.mjs';
import { chromium } from 'playwright';
import assert from 'node:assert/strict';

const APP = process.env.APP_URL || 'http://localhost:4173';
const SHOTS = process.argv[2];

const problems = [];
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true });
const page = await ctx.newPage();
page.on('console', (m) => {
  if (m.type() === 'error') problems.push('console: ' + m.text());
});
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
let n = 0;
const shot = async (name) => {
  if (!SHOTS) return;
  await page.waitForTimeout(450);
  await page.screenshot({ path: `${SHOTS}/${String(++n).padStart(2, '0')}-${name}.png` });
};
const drawing = (locator) => locator.locator('svg.ico').first().innerHTML();
const sheet = page.locator('#layer .sheet');

await page.goto(APP + '/?try');
await page.locator('#main').getByText('Left to spend').first().waitFor({ timeout: 15000 });
await settled(page);
await page.waitForTimeout(1500);
await page.locator('#main .tile').first().scrollIntoViewIfNeeded();
await shot('overview');
assert.equal(await page.locator('#main .tile:not(:has(svg))').count(), 0, 'every tile has an icon');

// 1. change a category's icon from the category list
await page.locator('#nav [data-t=budget]').click();
await page.locator('[data-a=bview][data-v=cats]').click();
await shot('categories');
const coffee = page.locator('#main [data-a=caticon][data-c="Coffee"]');
const before = await drawing(coffee);
await coffee.click();
await sheet.waitFor();
await shot('library');
await sheet.locator('.icq').fill('choc');
await shot('search');
await sheet.getByRole('button', { name: 'Snacks', exact: true }).click();
await sheet.waitFor({ state: 'detached' });
await settled(page);
const after = await drawing(coffee);
assert.notEqual(after, before);

// it shows on its transactions too, and "match the name" brings the first one back
await page.locator('#nav [data-t=activity]').click();
const row = page.locator('#main .tx', { hasText: 'Corner Cafe' }).first();
assert.equal(await drawing(row), after);
await page.locator('#nav [data-t=budget]').click();
await page.locator('[data-a=bview][data-v=cats]').click();
await coffee.click();
await sheet.getByRole('button', { name: 'Match the name instead' }).click();
await sheet.waitFor({ state: 'detached' });
await settled(page);
assert.equal(await drawing(coffee), before);

// 2. a new category follows its name, until an icon is picked
await page.locator('#main [data-a=newcatin]').first().click();
const button = sheet.locator('.icbtn');
await page.fill('#nc-name', 'Guitar');
const auto = await drawing(button);
await page.fill('#nc-name', 'Guitar strings');
assert.equal(await drawing(button), auto);
await button.click();
await shot('new-category');
await sheet.locator('.icq').fill('trophy');
await sheet.locator('.icq').press('Enter'); // takes the first result and doesn't send the form
assert.ok(await sheet.isVisible());
const picked = await drawing(button);
assert.notEqual(picked, auto);
await page.fill('#nc-name', 'Car');
assert.equal(await drawing(button), picked);
await shot('new-category-picked');
await sheet.getByRole('button', { name: 'Add category' }).click();
await settled(page);
assert.equal(await drawing(page.locator('#main [data-a=caticon][data-c="Car"]')), picked);

// 3. goals and projects
await page.locator('#nav [data-t=goals]').click();
await shot('goals');
await page.locator('#main [data-a=goal]').first().click();
await page.locator('#ov [data-a=caticon]').click();
await sheet
  .getByRole('button', { name: 'Shield' })
  .or(sheet.getByRole('button', { name: 'Insurance' }))
  .first()
  .click();
await settled(page);
await shot('goal');
await page.locator('#ov [data-a=closeov]').click();
await page.getByRole('button', { name: 'Menu', exact: true }).first().click();
await page.locator('#layer [data-t=projects]').click();
await page.locator('#main [data-a=pjnew]').click();
await page.fill('#pj-name', 'Japan trip');
await sheet.locator('.icbtn').click();
await sheet.getByRole('button', { name: 'World', exact: true }).click();
await page.fill('#pj-total', '3000');
await shot('project');
await sheet.getByRole('button', { name: 'Create project' }).click();
await settled(page);
assert.ok(await page.locator('#main .pjcard', { hasText: 'Japan trip' }).locator('svg.ico').count());

assert.deepEqual(
  problems.filter((p) => !/font-src/.test(p)),
  [],
);
console.log('Icons E2E OK');
await browser.close();
