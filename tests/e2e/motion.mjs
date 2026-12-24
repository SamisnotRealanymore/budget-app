// Movement: windows open once, stay still when they redraw, leave nothing behind when they close, and
// nothing moves for people who asked their device for less motion.
// Usage: npm run test:e2e -- motion
import { chromium } from 'playwright';
import assert from 'node:assert/strict';

const APP = process.env.APP_URL || 'http://localhost:4173';
const problems = [];
const browser = await chromium.launch();

async function open(options) {
  const page = await (await browser.newContext({ viewport: { width: 390, height: 560 }, ...options })).newPage();
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto(APP + '/?try');
  await page.locator('#main .ovhero').waitFor({ timeout: 15000 });
  await still(page);
  return page;
}
const still = (page) =>
  page.waitForFunction(() => !document.getAnimations().length && !document.querySelector('#ghosts')?.children.length);
/** Press something, and say what moves right after (in the same moment, before anything can finish). */
const press = (page, selector) =>
  page.evaluate(async (s) => {
    /** @type {HTMLElement} */ (document.querySelector(s)).click();
    await new Promise((done) => requestAnimationFrame(done));
    return {
      moving: document.getAnimations().map((a) => {
        const { target, pseudoElement } = /** @type {KeyframeEffect} */ (a.effect);
        return (target.closest('#ghosts, #layer, #ov, #main, #nav, header')?.id || 'header') + (pseudoElement || '');
      }),
      ghosts: document.querySelector('#ghosts')?.children.length || 0,
    };
  }, selector);

const page = await open({});

// another tab arrives, and its bars fill up
let now = await press(page, '#nav [data-t=activity]');
assert.ok(now.moving.includes('main'));
await still(page);

// a window opens once; picking a category redraws it without opening it again or losing the place
now = await press(page, '#main .tx');
assert.ok(now.moving.includes('layer'));
await still(page);
const place = await page.locator('#layer .sheet').evaluate(async (el) => {
  el.scrollTop = 60;
  await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  return el.scrollTop;
});
assert.ok(place > 0, 'the window should be long enough to scroll here');
now = await press(page, '#layer [data-a=ecat]:not(.on)');
assert.ok(!now.moving.includes('layer'), 'a redraw must not open the window again');
assert.equal(await page.locator('#layer .sheet').evaluate((el) => el.scrollTop), place);

// choosing between two options slides the highlight
now = await press(page, '#layer [data-a=edir][aria-pressed=false]');
assert.ok(now.moving.includes('layer::before'));
await still(page);

// closing: the window is gone at once, what moves away can't be used, and nothing is left afterwards
now = await press(page, '#layer .x');
assert.equal(await page.locator('#layer > *').count(), 0);
assert.equal(now.ghosts, 1);
assert.equal(await page.locator('#ghosts [data-a], #ghosts [id], #ghosts [role]').count(), 0);
assert.ok(await page.locator('#ghosts').evaluate((el) => /** @type {HTMLElement} */ (el).inert));
await still(page);

// tapping through months quickly ends on the right one, fully visible
const month = () => page.locator('#mlabel b').innerText();
await press(page, '#nav [data-t=overview]');
const first = await month();
for (let i = 0; i < 3; i++) await press(page, '[data-a=mstep][data-d="-1"]');
for (let i = 0; i < 3; i++) await press(page, '[data-a=mstep][data-d="1"]');
assert.equal(await month(), first);
await still(page);
await page.close();

// less motion: the same steps, and nothing moves
const calm = await open({ reducedMotion: 'reduce' });
for (const selector of ['#nav [data-t=activity]', '#main .tx', '#layer .x', '[data-a=mstep][data-d="-1"]'])
  assert.deepEqual(await press(calm, selector), { moving: [], ghosts: 0 }, selector);

assert.deepEqual(problems, []);
console.log('Motion E2E OK');
await browser.close();
