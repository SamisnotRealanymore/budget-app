// End-to-end security tests through the real Supabase API (the same path the
// browser uses). Run against a local Supabase (`npx supabase start`) with:
//   SUPABASE_TEST_URL, SUPABASE_TEST_ANON_KEY, SUPABASE_TEST_SERVICE_KEY
// Never point this at the live project.
import { describe, it, expect, beforeAll } from 'vitest';
import { createClient } from '@supabase/supabase-js';
import crypto from 'node:crypto';
import * as C from '../../src/crypto.js';

const URL_ = process.env.SUPABASE_TEST_URL, ANON = process.env.SUPABASE_TEST_ANON_KEY, SERVICE = process.env.SUPABASE_TEST_SERVICE_KEY;
const run = URL_ && ANON && SERVICE ? describe : describe.skip;
const client = () => createClient(URL_, ANON, { auth: { persistSession: false, autoRefreshToken: false } });
const rid = () => crypto.randomBytes(16).toString('base64url');

async function makeUser() {
  const email = `t-${crypto.randomUUID()}@example.test`, password = 'a long test password here';
  const { loginToken } = C.deriveFromPassword(email, password);
  const admin = createClient(URL_, SERVICE, { auth: { persistSession: false } });
  const { data, error } = await admin.auth.admin.createUser({ email, password: loginToken, email_confirm: true });
  if (error) throw error;
  const c = client();
  const { error: e2 } = await c.auth.signInWithPassword({ email, password: loginToken });
  if (e2) throw e2;
  const k = C.createKeyring(email, password);
  const { error: e3 } = await c.from('keyrings').insert(k.stored);
  if (e3) throw e3;
  return { id: data.user.id, email, password, c, k };
}

run('API security (real Supabase)', () => {
  let A, B;
  const recA = rid(), recB = rid();
  beforeAll(async () => {
    await C.ready();
    [A, B] = await Promise.all([makeUser(), makeUser()]);
    const r1 = await A.c.from('records').insert({ id: recA, data: C.encryptRecord(A.k.dataKey, A.id, recA, { kind: 'tx', desc: 'A secret' }) });
    const r2 = await B.c.from('records').insert({ id: recB, data: C.encryptRecord(B.k.dataKey, B.id, recB, { kind: 'tx', desc: 'B secret' }) });
    expect(r1.error).toBeNull(); expect(r2.error).toBeNull();
  });

  it('logged-out requests get nothing', async () => {
    const anon = client();
    const r = await anon.from('records').select('*');
    const k = await anon.from('keyrings').select('*');
    expect(r.data ?? []).toEqual([]); expect(k.data ?? []).toEqual([]);
  });

  it("each user sees only their own records and keyring", async () => {
    const r = await A.c.from('records').select('id');
    expect(r.data.map((x) => x.id)).toEqual([recA]);
    const k = await A.c.from('keyrings').select('user_id');
    expect(k.data.map((x) => x.user_id)).toEqual([A.id]);
  });

  it("can't overwrite another user's record, even with upsert", async () => {
    await B.c.from('records').upsert({ id: recA, data: 'x'.repeat(50) }, { onConflict: 'user_id,id' });
    await B.c.from('records').update({ data: 'x'.repeat(50) }).eq('id', recA);
    await B.c.from('records').delete().eq('id', recA);
    const r = await A.c.from('records').select('data').eq('id', recA).single();
    expect(C.decryptRecord(A.k.dataKey, A.id, recA, r.data.data)).toEqual({ kind: 'tx', desc: 'A secret' });
  });

  it("can't insert into another user's account", async () => {
    const r = await B.c.from('records').insert({ user_id: A.id, id: rid(), data: 'x'.repeat(50) });
    expect(r.error).not.toBeNull();
  });

  it('the server never receives the password or anything readable', async () => {
    const admin = createClient(URL_, SERVICE, { auth: { persistSession: false } });
    const { data } = await admin.from('records').select('*').eq('user_id', A.id);
    const { data: kr } = await admin.from('keyrings').select('*').eq('user_id', A.id);
    const dump = JSON.stringify([data, kr]);
    expect(dump).not.toContain('A secret');
    expect(dump).not.toContain(A.password);
    expect(dump).not.toContain(C.toB64(A.k.dataKey));
  });

  it('a raw (non-derived) short password is refused by the server', async () => {
    const r = await client().auth.signUp({ email: `raw-${crypto.randomUUID()}@example.test`, password: 'password123' });
    expect(r.error).not.toBeNull();
  });
});
