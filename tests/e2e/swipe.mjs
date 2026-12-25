// Swiping back from the left edge on a phone: the page follows the finger, the one before it waits
// underneath, and letting go finishes the move or puts everything back.
// Usage: npm run test:e2e -- swipe
import { chromium } from 'playwright';
import assert from 'node:assert/strict';

const APP = process.env.APP_URL || 'http://localhost:4173';
const SHOTS = process.argv[2];
const problems = [];
const browser = await chromium.launch();

async function open({ installed = true, ...options } = {}) {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    ...options,
  });
  if (installed) await ctx.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: true }));
  const page = await ctx.newPage();
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto(APP + '/?try');
  await page.locator('#main .ovhero').waitFor({ timeout: 15000 });
  const cdp = await ctx.newCDPSession(page);
  const touch = (type, x, y) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  const drag = async (to, { from = 5, wait = 16, dy = 0, steps = 10 } = {}) => {
    await touch('touchStart', from, 400);
    for (let i = 1; i <= steps; i++) {
      await touch('touchMove', from + ((to - from) * i) / steps, 400 + (dy * i) / steps);
      await page.waitForTimeout(wait);
    }
  };
  return { page, drag, letGo: () => touch('touchEnd') };
}
const tab = (page) => page.locator('#nav [aria-current=page]').innerText();
const at = (page, selector) => page.locator(selector).evaluate((el) => el.getBoundingClientRect().left);
const atRest = async (page) => {
  await page.waitForFunction(() => !document.querySelector('.behind') && !document.getAnimations().length);
  assert.equal(await at(page, '#shell main'), 0);
  assert.equal(await page.locator('.swiping').count(), 0);
};

const { page, drag, letGo } = await open();

// nowhere to go back to: nothing moves
await drag(200);
assert.equal(await page.locator('.behind').count(), 0);
await letGo();

// somewhere down the Overview, then to Activity
await page.evaluate(() => scrollTo(0, 300));
await page.locator('#nav [data-t=activity]').click();
await atRest(page);

// the page follows the finger, the Overview is underneath, and the header and tabs don't move
await drag(205, { wait: 30 });
const left = await at(page, '#shell main');
assert.ok(left > 150 && left <= 200, 'the page is under the finger: ' + left);
assert.equal(await page.locator('.behind .ovhero').count(), 1);
assert.equal(await at(page, 'header.bar'), 0);
assert.equal(await at(page, 'nav.tabs'), 12);
if (SHOTS) await page.screenshot({ path: `${SHOTS}/screen.png` });

// letting go past the middle goes back, to where they were on it
await letGo();
await atRest(page);
assert.equal(await tab(page), 'Overview');
assert.equal(await page.evaluate(() => scrollY), 300);

// a short slow swipe puts it back, a short quick one doesn't
await page.locator('#nav [data-t=budget]').click();
await atRest(page);
await drag(100, { wait: 30 });
await page.waitForTimeout(150);
await letGo();
await atRest(page);
assert.equal(await tab(page), 'Budget');
await drag(130, { wait: 0, steps: 3 });
await letGo();
await atRest(page);
assert.equal(await tab(page), 'Overview');

// scrolling that starts at the edge is still scrolling
await page.locator('#nav [data-t=goals]').click();
await atRest(page);
await drag(20, { dy: -200 });
assert.equal(await page.locator('.behind').count(), 0);
await letGo();
assert.equal(await tab(page), 'Goals');

// a full-screen page: it moves, and the screen it covers is underneath
await page.locator('#nav [data-t=overview]').click();
await page.locator('#main .cl[data-a=catdetail]').first().click();
await atRest(page);
await drag(230, { wait: 30 });
assert.ok((await at(page, '#ov .ov')) > 180);
if (SHOTS) await page.screenshot({ path: `${SHOTS}/page.png` });
await letGo();
await atRest(page);
assert.equal(await page.locator('#ov .ov').count(), 0);
assert.equal(await tab(page), 'Overview');

// a window over the page closes its own way
await page.locator('#mlabel').click();
await atRest(page);
await drag(230);
assert.equal(await page.locator('.behind').count(), 0);
await letGo();
await page.waitForFunction(() => !document.querySelector('#layer').firstElementChild);

// in a browser tab the browser has its own swipe, and the app must not move the page a second time
const tabbed = await open({ installed: false });
await tabbed.page.locator('#nav [data-t=activity]').click();
await atRest(tabbed.page);
await tabbed.drag(230);
assert.equal(await tabbed.page.locator('.behind').count(), 0);
await tabbed.letGo();
const moving = await tabbed.page.evaluate(async () => {
  const gone = new Promise((done) => addEventListener('popstate', () => setTimeout(done), { once: true }));
  history.back();
  await gone;
  return document.getAnimations().length;
});
assert.equal(moving, 0);
assert.equal(await tab(tabbed.page), 'Overview');

assert.deepEqual(problems, []);
console.log('Swipe E2E OK');
await browser.close();
