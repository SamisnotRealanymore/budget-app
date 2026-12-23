// Browser walk-through for an account that signs in with Google (no password
// login). Google itself can't run locally, so this makes such an account with
// the admin API and signs it in with a one-time link, which leaves the app in
// the same state as returning from Google.
// Needs: local Supabase running, built app on :4173, and env
// SUPABASE_TEST_URL / SUPABASE_TEST_ANON_KEY / SUPABASE_TEST_SERVICE_KEY. Usage: node tests/e2e/google-like.mjs
import { chromium } from 'playwright';
import { createClient } from '@supabase/supabase-js';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import pg from 'pg';

const APP = process.env.APP_URL || 'http://localhost:4173';
const admin = createClient(process.env.SUPABASE_TEST_URL, process.env.SUPABASE_TEST_SERVICE_KEY, {
  auth: { persistSession: false },
});
const email = `google-${Date.now()}@example.test`;
const UNLOCK = 'my unlock sentence 2026';

// A Google-only account: the user row plus a Google identity, exactly what
// Supabase stores after a real Google sign-in (no email/password identity).
const db = new pg.Client(process.env.SUPABASE_TEST_DB_URL || 'postgresql://postgres:postgres@127.0.0.1:54322/postgres');
await db.connect();
const created = { user: { id: crypto.randomUUID() } };
await db.query(
  `insert into auth.users (instance_id, id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
    created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
  values ('00000000-0000-0000-0000-000000000000', $1, 'authenticated', 'authenticated', $2, now(),
    '{"provider":"google","providers":["google"]}', '{}', now(), now(), '', '', '', '')`,
  [created.user.id, email],
);
await db.query(
  `insert into auth.identities (id, user_id, provider_id, provider, identity_data, created_at, updated_at, last_sign_in_at)
  values (gen_random_uuid(), $1, $2, 'google', $3, now(), now(), now())`,
  [
    created.user.id,
    'google-' + created.user.id,
    JSON.stringify({ sub: 'google-' + created.user.id, email, email_verified: true }),
  ],
);
await db.end();
// Signs the browser in the way the app is after Google redirects back: a
// Supabase session saved in the page, with no password involved.
async function oneTimeLogin(page) {
  const { data, error: e } = await admin.auth.admin.generateLink({ type: 'magiclink', email });
  if (e) throw e;
  const anon = createClient(process.env.SUPABASE_TEST_URL, process.env.SUPABASE_TEST_ANON_KEY, {
    auth: { persistSession: false },
  });
  const { data: v, error: e2 } = await anon.auth.verifyOtp({
    type: 'magiclink',
    token_hash: data.properties.hashed_token,
  });
  if (e2) throw e2;
  const storageKey = `sb-${new URL(process.env.SUPABASE_TEST_URL).hostname.split('.')[0]}-auth-token`;
  await page.goto(APP);
  await page.evaluate(([k, sess]) => localStorage.setItem(k, sess), [storageKey, JSON.stringify(v.session)]);
  await page.goto(APP);
}

const problems = [];
const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
page.on('pageerror', (e) => problems.push(e.message));

// first visit: the Google button is there
await page.goto(APP);
await page.getByRole('button', { name: 'Continue with Google' }).waitFor();

// back from "Google": asked to choose an unlock password, then gets a recovery key
await oneTimeLogin(page);
await page.getByRole('heading', { name: 'Choose your unlock password' }).waitFor({ timeout: 15000 });
const { data: u } = await admin.auth.admin.getUserById(created.user.id);
assert.deepEqual(u.user.app_metadata.providers, ['google'], 'test account should look Google-only');
await page.fill('#password', UNLOCK);
await page.fill('#password2', UNLOCK);
await page.getByRole('button', { name: 'Continue' }).click();
await page.getByText('Save your recovery key').waitFor({ timeout: 15000 });
const recoveryKey = (await page.locator('#rkey').innerText()).trim();
await page.fill('#last4', recoveryKey.slice(-4));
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
await page.getByRole('button', { name: 'Menu', exact: true }).first().click({ timeout: 15000 });
await page.locator('#layer [data-a=add]').click();
await page.fill('#e-amt', '12.5');
await page.fill('#e-desc', 'Groceries test');
await page.selectOption('#e-cat', 'Groceries');
await page.locator('[data-a=esave]').click();
await page.getByText('Groceries test').first().waitFor();
await page.waitForFunction(
  () => !/Saving|Updating/.test(document.querySelector('#mlabel small')?.textContent || ''),
  null,
  { timeout: 15000 },
);
await page.waitForTimeout(1500);

// reload: unlock with the unlock password (Google session kept)
await page.reload();
await page.getByRole('heading', { name: 'Unlock' }).waitFor();
await page.fill('#password', 'not the right one at all');
await page.getByRole('button', { name: 'Unlock' }).click();
await page.getByRole('alert').waitFor({ timeout: 15000 });
await page.fill('#password', UNLOCK);
await page.getByRole('button', { name: 'Unlock' }).click();
await page.getByText('Groceries test').first().waitFor({ timeout: 15000 });

// forgot the unlock password: recovery key sets a new one, no email needed
await page.getByRole('button', { name: 'Menu', exact: true }).first().click();
await page.locator('#layer [data-t=settings]').click();
await page.locator('#main [data-a=acct]').click();
await page.getByRole('button', { name: 'Lock now' }).click();
await page.getByRole('heading', { name: 'Unlock' }).waitFor();
await page.getByRole('button', { name: 'Forgot password?' }).click();
await page.fill('#rk', recoveryKey);
await page.fill('#password', 'a brand new unlock sentence');
await page.fill('#password2', 'a brand new unlock sentence');
await page.getByRole('button', { name: 'Unlock and save new password' }).click();
await page.getByText('Groceries test').first().waitFor({ timeout: 15000 });

// a second device signing in with "Google" again goes to Unlock, not set-up
const p2 = await (await browser.newContext()).newPage();
await oneTimeLogin(p2);
await p2.getByRole('heading', { name: 'Unlock' }).waitFor({ timeout: 15000 });
await p2.fill('#password', 'a brand new unlock sentence');
await p2.getByRole('button', { name: 'Unlock' }).click();
await p2.getByText('Groceries test').first().waitFor({ timeout: 15000 });

// still Google-only: no password login was added along the way
const { data: after } = await admin.auth.admin.getUserById(created.user.id);
assert.deepEqual(after.user.app_metadata.providers, ['google']);

await browser.close();
if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log('Google-style E2E OK for', email);
