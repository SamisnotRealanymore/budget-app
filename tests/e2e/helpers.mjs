// Shared steps for the browser walk-throughs. They run against a local Supabase, never the live one.
const MAIL = process.env.MAILPIT_URL || 'http://127.0.0.1:54324';

/** The link in the newest email to an address (local Supabase catches all mail). */
export async function latestMail(to) {
  for (let i = 0; i < 40; i++) {
    const list = await (await fetch(`${MAIL}/api/v1/search?query=${encodeURIComponent('to:' + to)}`)).json();
    const message = (list.messages || [])[0];
    if (message) {
      const full = await (await fetch(`${MAIL}/api/v1/message/${message.ID}`)).json();
      return (full.HTML || full.Text).match(/href="([^"]+)"/)[1].replace(/&amp;/g, '&');
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error('no email');
}

/** A new account starts with a tour and a set-up; skip both, saying yes to "are you sure". */
export async function skipSetup(page) {
  await page.locator('[data-a=tourskip]').click({ timeout: 20000 });
  await page.locator('[data-a=suskip]').click();
  await page.locator('#ask [data-a=confirm]').click();
}

/** Create an account, confirm the email, save the recovery key and open the empty budget. */
export async function signUp(page, app, email, password) {
  await page.goto(app);
  await page.getByRole('button', { name: 'Create an account' }).click();
  await page.fill('#email', email);
  await page.fill('#password', password);
  await page.fill('#password2', password);
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.getByText('Check your email').waitFor();
  await page.goto(await latestMail(email));
  await page.fill('#password', password);
  await page.getByRole('button', { name: 'Unlock' }).click();
  const key = (await page.locator('#rkey').innerText({ timeout: 15000 })).trim();
  await page.fill('#last4', key.slice(-4));
  await page.getByRole('button', { name: 'I saved it, continue' }).click();
  await skipSetup(page);
  await settled(page);
}

/** Wait until everything has been handed to the store. */
export const settled = (page) =>
  page.waitForFunction(
    () => !/Saving|Updating/.test(document.querySelector('#mlabel small')?.textContent || ''),
    null,
    { timeout: 15000 },
  );
