// End-to-end security tests through the real Supabase API (the same path the
// browser uses). Run against a local Supabase (`npx supabase start`) with:
//   SUPABASE_TEST_URL, SUPABASE_TEST_ANON_KEY, SUPABASE_TEST_SERVICE_KEY
// Never point this at the live project.
import { describe, it, expect, beforeAll } from 'vitest';
import { createClient } from '@supabase/supabase-js';
import crypto from 'node:crypto';
import * as C from '../../src/crypto.js';

const URL_ = process.env.SUPABASE_TEST_URL,
  ANON = process.env.SUPABASE_TEST_ANON_KEY,
  SERVICE = process.env.SUPABASE_TEST_SERVICE_KEY;
// skipped without a server, except in CI, where skipping security tests must not look like passing
if (process.env.REQUIRE_SERVERS && !(URL_ && ANON && SERVICE))
  throw new Error('Set SUPABASE_TEST_URL, SUPABASE_TEST_ANON_KEY and SUPABASE_TEST_SERVICE_KEY');
const run = URL_ && ANON && SERVICE ? describe : describe.skip;
const client = () => createClient(URL_, ANON, { auth: { persistSession: false, autoRefreshToken: false } });
const rid = () => crypto.randomBytes(16).toString('base64url');

async function makeUser() {
  const email = `t-${crypto.randomUUID()}@example.test`,
    password = 'a long test password here';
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
  const proof = C.keyProof(k.dataKey);
  const { error: e4 } = await c.rpc('enroll_key_proof', { proof_hash: C.keyProofHash(proof) });
  if (e4) throw e4;
  return { id: data.user.id, email, password, c, k, proof };
}

run('API security (real Supabase)', () => {
  let A, B;
  const recA = rid(),
    recB = rid();
  beforeAll(async () => {
    await C.ready();
    [A, B] = await Promise.all([makeUser(), makeUser()]);
    const save = (u, id, value) =>
      u.c.rpc('save_records', {
        proof: u.proof,
        items: [{ id, data: C.encryptRecord(u.k.dataKey, u.id, id, value), deleted: false, base: null }],
      });
    const r1 = await save(A, recA, { kind: 'tx', desc: 'A secret' });
    const r2 = await save(B, recB, { kind: 'tx', desc: 'B secret' });
    expect(r1.error).toBeNull();
    expect(r2.error).toBeNull();
  });

  it('logged-out requests get nothing', async () => {
    const anon = client();
    const r = await anon.from('records').select('*');
    const k = await anon.from('keyrings').select('*');
    expect(r.data ?? []).toEqual([]);
    expect(k.data ?? []).toEqual([]);
  });

  it('each user sees only their own records and keyring', async () => {
    const r = await A.c.from('records').select('id');
    expect(r.data.map((x) => x.id)).toEqual([recA]);
    const k = await A.c.from('keyrings').select('user_id');
    expect(k.data.map((x) => x.user_id)).toEqual([A.id]);
  });

  it("can't overwrite another user's record, even with upsert", async () => {
    await B.c.from('records').upsert({ id: recA, data: 'x'.repeat(50) }, { onConflict: 'user_id,id' });
    await B.c
      .from('records')
      .update({ data: 'x'.repeat(50) })
      .eq('id', recA);
    await B.c.from('records').delete().eq('id', recA);
    const r = await A.c.from('records').select('data').eq('id', recA).single();
    expect(C.decryptRecord(A.k.dataKey, A.id, recA, r.data.data)).toEqual({ kind: 'tx', desc: 'A secret' });
  });

  it("can't insert into another user's account", async () => {
    const r = await B.c.from('records').insert({ user_id: A.id, id: rid(), data: 'x'.repeat(50) });
    expect(r.error).not.toBeNull();
  });

  it('a stolen login without the data key changes nothing', async () => {
    const stolen = A.c; // a valid session, but no proof of the key
    const garbage = 'x'.repeat(50);
    await stolen
      .from('keyrings')
      .update({ wrapped_key_pw: garbage, wrapped_key_recovery: garbage })
      .eq('user_id', A.id);
    await stolen.from('records').update({ data: garbage }).eq('id', recA);
    await stolen.from('records').delete().eq('id', recA);
    expect((await stolen.rpc('update_keyring', { proof: B.proof, new_wrapped_key_pw: garbage })).error).not.toBeNull();
    expect(
      (await stolen.rpc('save_records', { proof: 'guess', items: [{ id: recA, deleted: true }] })).error,
    ).not.toBeNull();
    const { data: keyring } = await stolen.from('keyrings').select('*').single();
    expect(C.unlockWithPassword(keyring, A.email, A.password)).toEqual(A.k.dataKey);
    expect(C.unlockWithRecovery(keyring, A.k.recoveryKey)).toEqual(A.k.dataKey);
    const { data: row } = await stolen.from('records').select('data').eq('id', recA).single();
    expect(C.decryptRecord(A.k.dataKey, A.id, recA, row.data).desc).toBe('A secret');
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
