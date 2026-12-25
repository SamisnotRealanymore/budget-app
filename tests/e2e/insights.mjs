// Insights on a phone: everything fits, charts follow a finger, and the new cards lead somewhere.
// Uses the sample budget, so nothing is signed up or saved.
// Usage: npm run test:e2e -- insights
import { chromium } from 'playwright';
import assert from 'node:assert/strict';

const APP = process.env.APP_URL || 'http://localhost:4173';
const SHOTS = process.argv[2];
const VIEWS = ['month', 'trends', 'save', 'compare', 'patterns'];

const problems = [];
const browser = await chromium.launch();

async function open(width, height, today) {
  const ctx = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: 2,
    hasTouch: width < 700,
    isMobile: width < 700,
    reducedMotion: 'reduce',
  });
  const page = await ctx.newPage();
  page.on('console', (m) => m.type() === 'error' && problems.push('console: ' + m.text()));
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.clock.setFixedTime(new Date(`${today}T12:00:00`));
  await page.goto(APP + '/?try');
  await page.locator('#main').getByText('Left to spend').first().waitFor({ timeout: 15000 });
  await page.locator('[data-a=tab][data-t=insights]:visible').click();
  await page.locator('.inseg').waitFor();
  return page;
}
const view = (page, name) => page.locator(`.inseg [data-v=${name}]`).click();
const shot = async (page, name) => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
};

// 1. every page fits small and normal phones, and every button is big enough for a thumb
for (const width of [320, 390]) {
  const page = await open(width, 844, '2026-12-16');
  for (const name of VIEWS) {
    await view(page, name);
    const found = await page.evaluate(() => {
      const wide = document.documentElement.scrollWidth > innerWidth;
      const tabs = document.querySelector('.inseg');
      const small = [...document.querySelectorAll('#main button, #main select')]
        .filter((el) => !el.matches('.cday') && el.getBoundingClientRect().height < 40)
        .map((el) => el.textContent.trim());
      return { wide, tabsCut: tabs.scrollWidth > tabs.clientWidth + 1, small };
    });
    assert.deepEqual(found, { wide: false, tabsCut: false, small: [] }, `${name} at ${width}px`);
    await shot(page, `${width}-${name}`);
  }
  await page.context().close();
}

// 2. the month page: what is safe to spend, the bills to come, and a day that opens
const page = await open(390, 844, '2026-12-16');
await page.getByText('Safe to spend until Sunday').waitFor();
await page.locator('.ilist').first().getByText('CloudBox storage').waitFor();
await page.locator('.cday[data-d="2026-12-10"]').click();
await page.locator('#ov').getByText('Maple Outfitters').first().waitFor();
await page.locator('#ov [data-a=closeov]').click();

// 3. a finger sliding along a chart changes the numbers under it; scrolling the page over it doesn't
await view(page, 'trends');
const chart = page.locator('.chbody[data-ch=cashflow]');
const month = chart.locator('.read-h b');
assert.equal(await month.innerText(), 'December 2026');
const box = await chart.locator('.ichart').boundingBox();
const cdp = await page.context().newCDPSession(page);
const drag = async (from, to) => {
  const point = ([x, y]) => [{ x: box.x + box.width * x, y: box.y + box.height * y }];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: point(from) });
  for (let i = 1; i <= 8; i++)
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: point(from.map((v, k) => v + ((to[k] - v) * i) / 8)),
    });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
};
await drag([0.3, 0.7], [0.32, 0.1]);
assert.equal(await month.innerText(), 'December 2026', 'scrolling over a chart leaves it alone');
await page.evaluate(() => scrollTo(0, 0));
await drag([0.95, 0.5], [0.2, 0.5]);
assert.equal(await month.innerText(), 'July 2026');
await chart.getByRole('button', { name: 'Transactions' }).click();
await page.locator('#ov h2').getByText('July 2026').waitFor();
await page.locator('#ov [data-a=closeov]').click();

// 4. one category at a time
await page.locator('.chbody[data-ch=cattrend] .lg.one').getByRole('button', { name: 'Shopping' }).click();
await page.locator('.chbody[data-ch=cattrend] .read').getByText('Shopping').waitFor();

// 5. trying a cut updates while sliding
await view(page, 'save');
const before = await page.locator('.cutnum b').innerText();
await page.locator('.cutslide input').fill('60');
assert.equal(await page.locator('#cutpct').innerText(), '60%');
assert.notEqual(await page.locator('.cutnum b').innerText(), before);

// 6. a longer list opens in place
await view(page, 'patterns');
const rows = page.locator('.ilist').first().locator('.irow');
const short = await rows.count();
await page.locator('.imore').first().click();
assert.ok((await rows.count()) > short);

// 7. a past month has no bills to come, and a computer keeps its floating chart box
await page.locator('header.bar [data-a=mstep][data-d="-1"]').click();
await view(page, 'month');
assert.equal(await page.getByText('Coming up').count(), 0);
await page.getByText('Against a usual month').waitFor();

const desk = await open(1280, 900, '2026-12-16');
for (const name of VIEWS) {
  await view(desk, name);
  await shot(desk, `desktop-${name}`);
}
await view(desk, 'trends');
assert.equal(await desk.locator('.read').count(), 0);
await desk.locator('.chbody[data-ch=cashflow] .ichart').hover();
await desk.locator('.chbody[data-ch=cashflow] .tip').getByText('Savings rate').waitFor();

assert.deepEqual(problems, []);
await browser.close();
console.log('Insights works on phones and computers');
