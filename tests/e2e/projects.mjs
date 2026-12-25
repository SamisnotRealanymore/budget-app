// Projects: plan a budget, add receipts that the device reads by itself, and download everything. Then a
// second device sees the same receipts, and the server only ever holds scrambled ones.
// Usage: npm run test:e2e -- projects
import fs from 'node:fs';
import { settled, signUp } from './helpers.mjs';
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { strFromU8, unzipSync } from 'fflate';
import pg from 'pg';

const APP = process.env.APP_URL || 'http://localhost:4173';
const SHOTS = process.argv[2];
const email = `projects${Date.now()}@example.com`;
const password = 'a quiet river runs 42';

const problems = [];
const browser = await chromium.launch();
const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, acceptDownloads: true };
const watch = (page) => {
  page.on('console', (m) => {
    if (m.type() === 'error') problems.push('console: ' + m.text());
  });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
};
const page = await (await browser.newContext(phone)).newPage();
watch(page);
page.setDefaultTimeout(20000);
let n = 0;
const shot = async (name, p = page) => {
  if (!SHOTS) return;
  await p.waitForTimeout(500);
  await p.screenshot({ path: `${SHOTS}/${String(++n).padStart(2, '0')}-${name}.png` });
};

// a crooked photo of a till receipt on a table, and an invoice as a PDF
const maker = await (await browser.newContext({ viewport: { width: 900, height: 1300 } })).newPage();
await maker.setContent(
  `<body style="margin:0;background:#8a7763"><div style="margin:90px auto;width:560px;padding:44px;background:#f4f1ea;transform:rotate(1.2deg);font:26px 'DejaVu Sans Mono',monospace;color:#333;box-shadow:0 10px 40px #0006"><div style="text-align:center;font-weight:bold;font-size:34px">NOODLE HOUSE</div><div style="text-align:center">812 17 Ave SW, Calgary</div><p>2026-12-04 18:42</p>${[
    ['Pho x3', '44.85'],
    ['Spring rolls', '9.50'],
    ['Subtotal', '54.35'],
    ['GST 5%', '2.72'],
    ['TOTAL', '$57.07'],
    ['VISA ****1234', '57.07'],
  ]
    .map(
      ([a, b]) =>
        `<div style="display:flex;justify-content:space-between;margin:14px 0"><span>${a}</span><span>${b}</span></div>`,
    )
    .join('')}</div></body>`,
);
const photo = {
  name: 'IMG_2041.jpg',
  mimeType: 'image/jpeg',
  buffer: await maker.screenshot({ type: 'jpeg', quality: 80 }),
};
await maker.setContent(
  '<h1>Basement Sound</h1><p>Invoice 118</p><p>December 10, 2026</p><table width="100%"><tr><td>Studio, 2 days</td><td align="right">$700.00</td></tr><tr><td>GST</td><td align="right">$35.00</td></tr><tr><td><b>Total due</b></td><td align="right"><b>$735.00</b></td></tr></table>',
);
const invoice = { name: 'invoice-118.pdf', mimeType: 'application/pdf', buffer: await maker.pdf() };

const choose = async (p, button, file) => {
  const [chooser] = await Promise.all([p.waitForEvent('filechooser'), button.click()]);
  await chooser.setFiles(file);
};
const openProjects = async (p) => {
  await p.getByRole('button', { name: 'Menu', exact: true }).first().click();
  await p.locator('#layer [data-t=projects]').click();
};
const ov = page.locator('#ov');
const layer = page.locator('#layer');
const saved = () => layer.locator('.sheet').waitFor({ state: 'detached' });

// 1. a project with a budget
await signUp(page, APP, email, password);
await openProjects(page);
await page.getByText('No projects yet').waitFor();
await page.locator('[data-a=pjnew]').click();
await page.fill('#pj-name', 'Our album');
await page.fill('#pj-total', '5,000');
await page.locator('#layer .icbtn').click();
await page.locator('#layer .icpanel').getByRole('button', { name: 'Music', exact: true }).click();
await shot('new-project');
await page.getByRole('button', { name: 'Create project' }).click();
await page.locator('#main [data-a=pjopen]', { hasText: 'Our album' }).click();
for (const [name, cat, planned] of [
  ['Meals', 'Food', '220'],
  ['Studio rental', 'Space', '700'],
]) {
  await ov.locator('[data-a=pjlinenew]').click();
  await page.fill('#pl-name', name);
  await page.fill('#pl-cat', cat);
  await page.fill('#pl-plan', planned);
  if (name === 'Meals') await shot('new-line');
  await layer.getByRole('button', { name: 'Add line' }).click();
  await ov.locator('.crow', { hasText: name }).waitFor();
}

// 2. a photo fills in the amount, shop and date
await choose(page, ov.locator('[data-a=pjreceipt]'), photo);
await layer.locator('.pjreceipt img').waitFor();
await layer.getByText(/^Filled in the/).waitFor({ timeout: 60000 });
assert.equal(await page.inputValue('#ps-amt'), '57.07');
assert.equal(await page.inputValue('#ps-date'), '2026-12-04');
assert.match(await page.inputValue('#ps-desc'), /noodle house/i);
await page.selectOption('#ps-line', { label: 'Meals ($220 left)' });
await shot('receipt-read');
await layer.getByRole('button', { name: 'Add', exact: true }).click();
await saved();

// 3. so does a PDF, from inside a budget line; going over the plan shows
await ov.locator('.crow', { hasText: 'Studio rental' }).click();
await choose(page, ov.locator('[data-a=pjreceipt]'), invoice);
await layer.getByText(/^Filled in the/).waitFor({ timeout: 30000 });
assert.equal(await page.inputValue('#ps-amt'), '735.00');
assert.equal(await page.inputValue('#ps-date'), '2026-12-10');
await layer.getByRole('button', { name: 'Add', exact: true }).click();
await saved();
await ov.getByText('Over plan').waitFor();
await shot('line-over');
await ov.locator('[data-a=closeov]').click();
await shot('project');

// 4. without a receipt, it says one is missing
await ov.locator('[data-a=pjspend]').click();
await page.fill('#ps-amt', '12.5');
await page.fill('#ps-desc', 'Parking');
await layer.getByRole('button', { name: 'Add', exact: true }).click();
await saved();
await ov.locator('[data-a=pjview][data-v=spending]').click();
await ov.locator('.tx', { hasText: 'Parking' }).getByText('No receipt').waitFor();
await shot('spending');

// 5. deleting can be undone, and removing a receipt asks first
await ov.locator('.tx', { hasText: 'Parking' }).click();
await layer.locator('[data-a=pjspenddel]').click();
await page.locator('#ask [data-a=confirm]').click();
await ov.getByText('Deleted (1)').waitFor();
await page.locator('.toast [data-a=undo]').click();
await ov.locator('.tx', { hasText: 'Parking' }).waitFor();
await ov.locator('.tx', { hasText: /noodle/i }).click();
await layer.locator('.pjreceipt img').waitFor();
await layer.locator('[data-a=pjrdel]').click();
await layer.getByRole('button', { name: 'Save' }).click();
await page.locator('#ask').getByText('Remove this receipt?').waitFor();
await page.locator('#ask [data-a=keep]').first().click();
await layer.locator('button.x').click();
await ov.locator('[data-a=pjview][data-v=changes]').click();
await ov.getByText('Restored').waitFor();
await shot('changes');

// 6. everything in one file
const download = async (p) => {
  await p.locator('#ov [data-a=pjexport]').click();
  const button = p.locator('#layer [data-a=pjsavezip]');
  await button.waitFor();
  if (p === page) await shot('download');
  const [file] = await Promise.all([p.waitForEvent('download'), button.click()]);
  assert.equal(file.suggestedFilename(), 'Our album.zip');
  return unzipSync(fs.readFileSync(await file.path()));
};
const zip = await download(page);
const pdfPath = 'Receipts/Space/Studio rental/2026-12-10 Basement Sound 735.00.pdf';
assert.deepEqual(Buffer.from(zip[pdfPath]), invoice.buffer);
assert.equal(Object.keys(zip).filter((f) => f.startsWith('Receipts/')).length, 2);
assert.match(strFromU8(zip['Budget.csv']), /Space,Studio rental,,700,735,-35/);

// 7. the server has both receipts, and can't read them
await settled(page);
const db = new pg.Client(process.env.SUPABASE_TEST_DB_URL);
await db.connect();
const stored = async () =>
  (
    await db.query('select data from public.receipts r join auth.users u on u.id = r.user_id where u.email = $1', [
      email,
    ])
  ).rows.map((r) => r.data);
for (let i = 0; i < 40 && (await stored()).length < 2; i++) await page.waitForTimeout(250);
const rows = await stored();
assert.equal(rows.length, 2);
assert.ok(rows.every((data) => !data.includes('%PDF') && !data.includes('JFIF')));

// 8. another device, on a computer screen, downloads them
const wide = await (
  await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2, acceptDownloads: true })
).newPage();
watch(wide);
await wide.goto(APP + '/?signin');
await wide.fill('#email', email);
await wide.fill('#password', password);
await wide.getByRole('button', { name: 'Sign in', exact: true }).click();
await wide.locator('#side [data-t=projects]').waitFor({ timeout: 20000 });
await wide.waitForTimeout(1500);
if (await wide.locator('#layer .sheet').count()) await wide.locator('#layer button.x').click();
if (await wide.locator('#acctmodal [data-a=pklater]').count())
  await wide.locator('#acctmodal [data-a=pklater]').click();
await wide.locator('#side [data-t=projects]').click();
await shot('desktop-list', wide);
await wide.locator('#main [data-a=pjopen]').click();
await shot('desktop-project', wide);
assert.deepEqual(Buffer.from((await download(wide))[pdfPath]), invoice.buffer);

// 9. offline, a receipt waits on the device and is sent later
await page.context().setOffline(true);
await choose(page, ov.locator('[data-a=pjreceipt]'), photo);
await layer.locator('.pjreceipt img').waitFor();
await page.fill('#ps-amt', '20');
await layer.getByRole('button', { name: 'Add', exact: true }).click();
await saved();
await ov.getByText('1 receipt only on this device so far.').waitFor();
await page.context().setOffline(false);
await ov.getByText('only on this device so far').waitFor({ state: 'detached', timeout: 20000 });
assert.equal((await stored()).length, 3);

// 10. deleting the project needs a tick, and clears its receipts from the server
await ov.locator('[data-a=pjedit]').click();
await layer.locator('[data-a=pjdelete]').click();
assert.ok(await page.locator('#ask [data-a=confirm]').isDisabled());
await shot('delete');
await page.locator('#gone-sure').check();
await page.locator('#ask [data-a=confirm]').click();
await page.getByText('No projects yet').waitFor();
for (let i = 0; i < 40 && (await stored()).length; i++) await page.waitForTimeout(250);
assert.equal((await stored()).length, 0);
await db.end();

const bad = problems.filter((p) => !/font-src|ERR_INTERNET_DISCONNECTED|Failed to fetch/.test(p));
if (bad.length) {
  console.error(bad);
  process.exit(1);
}
console.log('Projects E2E OK');
await browser.close();
