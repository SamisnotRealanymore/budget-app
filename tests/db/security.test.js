// Database security tests. They run against a real Postgres with our
// migrations applied, and pretend to be different logged-in users.
// Set DATABASE_URL to an admin connection (e.g. postgres://postgres@localhost:5432/postgres).
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import pg from 'pg';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import * as C from '../../src/crypto.js';

await C.ready();

const ADMIN_URL = process.env.DATABASE_URL;
// skipped without a server, except in CI, where skipping security tests must not look like passing
if (process.env.REQUIRE_SERVERS && !ADMIN_URL) throw new Error('Set DATABASE_URL');
const run = ADMIN_URL ? describe : describe.skip;

const A = crypto.randomUUID(),
  B = crypto.randomUUID();
const DB = 'budget_test_' + crypto.randomBytes(4).toString('hex');
let admin, db;

function rid() {
  return crypto.randomBytes(16).toString('base64url');
}

/** Run fn inside a transaction as a logged-in user (or anon when userId is null). */
async function as(userId, fn) {
  const c = await db.connect();
  try {
    await c.query('begin');
    await c.query(`set local role ${userId ? 'authenticated' : 'anon'}`);
    await c.query(`select set_config('request.jwt.claims', $1, true)`, [
      JSON.stringify(userId ? { sub: userId, role: 'authenticated' } : { role: 'anon' }),
    ]);
    const out = await fn(c);
    await c.query('commit');
    return out;
  } catch (e) {
    await c.query('rollback').catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}
const keyringRow = () => {
  const k = C.createKeyring(crypto.randomUUID() + '@x.test', 'a long enough password');
  return k.stored;
};

run('database security', () => {
  beforeAll(async () => {
    admin = new pg.Client({ connectionString: ADMIN_URL });
    await admin.connect();
    await admin.query(`create database ${DB}`);
    const url = new URL(ADMIN_URL);
    url.pathname = '/' + DB;
    db = new pg.Pool({ connectionString: url.toString(), max: 4 });
    const root = path.resolve(__dirname, '../..');
    // On a real Supabase database, auth.uid() already exists; elsewhere use the stand-in.
    const real = (await db.query(`select to_regprocedure('auth.uid()') is not null as ok`)).rows[0].ok;
    if (!real) await db.query(fs.readFileSync(path.join(root, 'tests/db/supabase_shim.sql'), 'utf8'));
    const migDir = path.join(root, 'supabase/migrations');
    for (const f of fs
      .readdirSync(migDir)
      .filter((f) => f.endsWith('.sql'))
      .sort()) {
      await db.query(fs.readFileSync(path.join(migDir, f), 'utf8'));
    }
    await db.query('insert into auth.users (id, email) values ($1, $2), ($3, $4)', [A, 'a@x.test', B, 'b@x.test']);
    // each user gets a keyring and one record
    for (const u of [A, B]) {
      await as(u, (c) => {
        const k = keyringRow();
        return c.query(
          'insert into public.keyrings (kdf_version, wrapped_key_pw, wrapped_key_recovery, alert_public_key, alert_secret_enc) values ($1,$2,$3,$4,$5)',
          [k.kdf_version, k.wrapped_key_pw, k.wrapped_key_recovery, k.alert_public_key, k.alert_secret_enc],
        );
      });
    }
  }, 60000);

  afterAll(async () => {
    // the forced drop below can still reach this connection while it closes; that's expected
    db?.on('error', () => {});
    await db?.end();
    if (admin) {
      await admin.query(`drop database if exists ${DB} with (force)`);
      await admin.end();
    }
  });

  it('every table in public has row level security turned on and forced', async () => {
    const { rows } = await db.query(`select relname, relrowsecurity, relforcerowsecurity from pg_class
      where relnamespace = 'public'::regnamespace and relkind in ('r','p')`);
    expect(rows.length).toBeGreaterThan(0);
    for (const r of rows) {
      expect(r.relrowsecurity, r.relname + ' RLS on').toBe(true);
      expect(r.relforcerowsecurity, r.relname + ' RLS forced').toBe(true);
    }
  });

  it('logged-out visitors (anon) have no access to any table', async () => {
    const { rows } = await db.query(`select table_name, privilege_type from information_schema.role_table_grants
      where table_schema = 'public' and grantee in ('anon','PUBLIC')`);
    expect(rows).toEqual([]);
    await expect(as(null, (c) => c.query('select * from public.records'))).rejects.toThrow(/permission denied/);
    await expect(as(null, (c) => c.query('select * from public.keyrings'))).rejects.toThrow(/permission denied/);
  });

  it('a user sees only their own keyring', async () => {
    const { rows } = await as(A, (c) => c.query('select user_id from public.keyrings'));
    expect(rows.map((r) => r.user_id)).toEqual([A]);
  });

  it("a user can't change another user's keyring", async () => {
    const r = await as(B, (c) => c.query(`update public.keyrings set kdf_version = 2 where user_id = $1`, [A]));
    expect(r.rowCount).toBe(0);
    const { rows } = await db.query('select kdf_version from public.keyrings where user_id = $1', [A]);
    expect(rows[0].kdf_version).toBe(1);
  });

  it("a user can't create a keyring for someone else", async () => {
    const k = keyringRow();
    await expect(
      as(A, (c) =>
        c.query(
          'insert into public.keyrings (user_id, kdf_version, wrapped_key_pw, wrapped_key_recovery, alert_public_key, alert_secret_enc) values ($1,1,$2,$3,$4,$5)',
          [crypto.randomUUID(), k.wrapped_key_pw, k.wrapped_key_recovery, k.alert_public_key, k.alert_secret_enc],
        ),
      ),
    ).rejects.toThrow();
  });

  it("the alert key pair can't be swapped after creation", async () => {
    const other = keyringRow();
    await as(A, (c) =>
      c.query('update public.keyrings set alert_public_key = $1, alert_secret_enc = $2', [
        other.alert_public_key,
        other.alert_secret_enc,
      ]),
    );
    const { rows } = await db.query('select alert_public_key from public.keyrings where user_id = $1', [A]);
    expect(rows[0].alert_public_key).not.toBe(other.alert_public_key);
  });

  it("a user can't delete keyrings at all (only account deletion removes them)", async () => {
    await expect(as(A, (c) => c.query('delete from public.keyrings'))).rejects.toThrow(/permission denied/);
  });

  describe('records', () => {
    const idA = rid(),
      idB = rid();
    beforeAll(async () => {
      await as(A, (c) =>
        c.query('insert into public.records (id, data) values ($1, $2)', [idA, 'ciphertext-of-A-xxxxxxxxxxxxxxxx']),
      );
      await as(B, (c) =>
        c.query('insert into public.records (id, data) values ($1, $2)', [idB, 'ciphertext-of-B-xxxxxxxxxxxxxxxx']),
      );
    });

    it('a user can read only their own records', async () => {
      const { rows } = await as(A, (c) => c.query('select id from public.records'));
      expect(rows.map((r) => r.id)).toEqual([idA]);
      const direct = await as(A, (c) => c.query('select * from public.records where id = $1', [idB]));
      expect(direct.rowCount).toBe(0);
    });

    it("a user can't edit or delete another user's records", async () => {
      const u = await as(A, (c) =>
        c.query(`update public.records set data = 'hacked-xxxxxxxxxxxxxxxxxxxxxxxx' where id = $1`, [idB]),
      );
      expect(u.rowCount).toBe(0);
      await expect(as(A, (c) => c.query('delete from public.records where id = $1', [idB]))).rejects.toThrow(
        /permission denied/,
      );
      const { rows } = await db.query('select data from public.records where id = $1', [idB]);
      expect(rows[0].data).toBe('ciphertext-of-B-xxxxxxxxxxxxxxxx');
    });

    it("a user can't insert a record into another user's account", async () => {
      await expect(
        as(A, (c) =>
          c.query('insert into public.records (user_id, id, data) values ($1, $2, $3)', [B, rid(), 'x'.repeat(40)]),
        ),
      ).rejects.toThrow(/row-level security/);
    });

    it("a user can't move their record into another user's account", async () => {
      await as(A, (c) => c.query('update public.records set user_id = $1 where id = $2', [B, idA]));
      const { rows } = await db.query('select user_id from public.records where id = $1', [idA]);
      expect(rows[0].user_id).toBe(A);
    });

    it('the server assigns rev numbers; clients cannot fake them', async () => {
      const before = (await db.query('select rev from public.records where id = $1', [idA])).rows[0].rev;
      await as(A, (c) =>
        c.query(`update public.records set rev = 1, data = $2 where id = $1`, [
          idA,
          'ciphertext-of-A-v2-xxxxxxxxxxxxx',
        ]),
      );
      const after = (await db.query('select rev from public.records where id = $1', [idA])).rows[0].rev;
      expect(Number(after)).toBeGreaterThan(Number(before));
    });

    it('deleting keeps only a tombstone (no data)', async () => {
      const id = rid();
      await as(A, (c) => c.query('insert into public.records (id, data) values ($1, $2)', [id, 'x'.repeat(40)]));
      await as(A, (c) => c.query('update public.records set deleted = true where id = $1', [id]));
      const { rows } = await db.query('select data, deleted from public.records where id = $1', [id]);
      expect(rows[0]).toEqual({ data: null, deleted: true });
    });

    it('rejects oversized records and bad ids', async () => {
      await expect(
        as(A, (c) => c.query('insert into public.records (id, data) values ($1, $2)', [rid(), 'x'.repeat(70000)])),
      ).rejects.toThrow();
      await expect(
        as(A, (c) =>
          c.query('insert into public.records (id, data) values ($1, $2)', ["bad id'; drop", 'x'.repeat(40)]),
        ),
      ).rejects.toThrow();
    });

    it('what the server stores is unreadable ciphertext', async () => {
      const k = C.createKeyring('a@x.test', 'a long enough password');
      const id = rid();
      const tx = { kind: 'tx', date: '2026-12-01', desc: 'COSTCO WHOLESALE', amount: 182.4, cat: 'Groceries' };
      await as(A, (c) =>
        c.query('insert into public.records (id, data) values ($1, $2)', [id, C.encryptRecord(k.dataKey, A, id, tx)]),
      );
      const { rows } = await db.query('select * from public.records where id = $1', [id]);
      const dump = JSON.stringify(rows[0]);
      for (const word of ['COSTCO', 'Groceries', '182.4', '2026-12-01', '"tx"']) expect(dump).not.toContain(word);
      expect(C.decryptRecord(k.dataKey, A, id, rows[0].data)).toEqual(tx);
    });
  });

  describe('bank alert drop-off', () => {
    const sha = (t) => crypto.createHash('sha256').update(t).digest('hex');
    const TOKEN_A = crypto.randomBytes(32).toString('base64url');
    const sealed = 'S'.repeat(80);
    beforeAll(async () => {
      await as(A, (c) => c.query('insert into public.alert_tokens (token_hash) values ($1)', [sha(TOKEN_A)]));
    });

    it('anyone with the token can drop off a sealed alert, and only for that person', async () => {
      await as(null, (c) => c.query('select public.drop_alert($1, $2)', [TOKEN_A, sealed]));
      const { rows } = await db.query('select user_id from public.alert_inbox');
      expect(rows.map((r) => r.user_id)).toEqual([A]);
    });

    it('a wrong token, or a bad payload, is refused', async () => {
      await expect(
        as(null, (c) =>
          c.query('select public.drop_alert($1, $2)', [crypto.randomBytes(32).toString('base64url'), sealed]),
        ),
      ).rejects.toThrow(/unknown token/);
      await expect(as(null, (c) => c.query('select public.drop_alert($1, $2)', [TOKEN_A, 'tiny']))).rejects.toThrow(
        /bad request/,
      );
    });

    it('the token cannot read anything: anon sees no inbox, no tokens', async () => {
      await expect(as(null, (c) => c.query('select * from public.alert_inbox'))).rejects.toThrow(/permission denied/);
      await expect(as(null, (c) => c.query('select * from public.alert_tokens'))).rejects.toThrow(/permission denied/);
      await expect(
        as(null, (c) => c.query('insert into public.alert_inbox (user_id, sealed) values ($1, $2)', [A, sealed])),
      ).rejects.toThrow(/permission denied/);
    });

    it('only the owner reads and clears their inbox; nobody inserts directly', async () => {
      expect((await as(B, (c) => c.query('select * from public.alert_inbox'))).rows).toHaveLength(0);
      expect((await as(B, (c) => c.query('select * from public.alert_tokens'))).rows).toHaveLength(0);
      await expect(
        as(B, (c) => c.query('insert into public.alert_inbox (user_id, sealed) values ($1, $2)', [B, sealed])),
      ).rejects.toThrow(/permission denied/);
      expect((await as(B, (c) => c.query('delete from public.alert_inbox'))).rowCount).toBe(0);
      expect((await as(A, (c) => c.query('select sealed from public.alert_inbox'))).rows).toEqual([{ sealed }]);
      expect((await as(A, (c) => c.query('delete from public.alert_inbox'))).rowCount).toBe(1);
    });

    it('the script checks in with its token; the owner sees when, but cannot fake it', async () => {
      await as(null, (c) => c.query('select public.alert_checkin($1, $2)', [TOKEN_A, 'Gmail said 500']));
      let { rows } = await as(A, (c) => c.query('select last_seen, last_error from public.alert_tokens'));
      expect(rows[0].last_seen).toBeTruthy();
      expect(rows[0].last_error).toBe('Gmail said 500');
      await as(null, (c) => c.query('select public.alert_checkin($1, $2)', [TOKEN_A, '']));
      ({ rows } = await as(A, (c) => c.query('select last_error from public.alert_tokens')));
      expect(rows[0].last_error).toBeNull();
      await expect(
        as(null, (c) => c.query('select public.alert_checkin($1, $2)', ['nope'.repeat(10), ''])),
      ).rejects.toThrow(/unknown token/);
      await expect(
        as(A, (c) => c.query("update public.alert_tokens set last_seen = now() + interval '1 day'")),
      ).rejects.toThrow(/permission denied/);
      expect((await as(B, (c) => c.query('select * from public.alert_tokens'))).rows).toHaveLength(0);
    });

    it('stores only a hash of the token, and a new token replaces the old one', async () => {
      const { rows } = await db.query('select token_hash from public.alert_tokens where user_id = $1', [A]);
      expect(rows[0].token_hash).toBe(sha(TOKEN_A));
      const T2 = crypto.randomBytes(32).toString('base64url');
      await as(A, (c) =>
        c.query(
          'insert into public.alert_tokens (token_hash) values ($1) on conflict (user_id) do update set token_hash = excluded.token_hash',
          [sha(T2)],
        ),
      );
      await expect(as(null, (c) => c.query('select public.drop_alert($1, $2)', [TOKEN_A, sealed]))).rejects.toThrow(
        /unknown token/,
      );
      await as(null, (c) => c.query('select public.drop_alert($1, $2)', [T2, sealed]));
      await as(A, (c) => c.query('delete from public.alert_inbox'));
    });
  });

  // An account that has put its key proof on file, as the app does on first unlock.
  describe('key proof', () => {
    const E = crypto.randomUUID();
    const k = C.createKeyring('e@x.test', 'a long enough password');
    const other = C.createKeyring('f@x.test', 'a long enough password');
    const proof = C.keyProof(k.dataKey);
    const id = rid();
    const save = (user, p, items) =>
      as(
        user,
        async (c) => (await c.query('select * from public.save_records($1, $2)', [p, JSON.stringify(items)])).rows,
      );
    const stored = async (rec) =>
      (await db.query('select data, deleted, rev from public.records where user_id = $1 and id = $2', [E, rec]))
        .rows[0];
    const text = (label) => label.padEnd(40, 'x');

    beforeAll(async () => {
      await db.query('insert into auth.users (id, email) values ($1, $2)', [E, 'e@x.test']);
      await as(E, (c) =>
        c.query(
          'insert into public.keyrings (kdf_version, wrapped_key_pw, wrapped_key_recovery, alert_public_key, alert_secret_enc) values ($1,$2,$3,$4,$5)',
          [
            k.stored.kdf_version,
            k.stored.wrapped_key_pw,
            k.stored.wrapped_key_recovery,
            k.stored.alert_public_key,
            k.stored.alert_secret_enc,
          ],
        ),
      );
      await as(E, (c) => c.query('select public.enroll_key_proof($1)', [C.keyProofHash(proof)]));
      await save(E, proof, [{ id, data: text('v1'), base: null }]);
    });

    it('is put on file once and can never be replaced', async () => {
      const { rows } = await as(E, (c) => c.query('select public.enroll_key_proof($1) as ok', ['0'.repeat(64)]));
      expect(rows[0].ok).toBe(false);
      await expect(as(E, (c) => c.query(`update public.keyrings set key_proof_hash = null`))).rejects.toThrow(
        /permission denied/,
      );
    });

    it('a stolen login alone cannot overwrite the wrapped keys', async () => {
      const direct = await as(E, (c) =>
        c.query(`update public.keyrings set wrapped_key_pw = $1, wrapped_key_recovery = $1`, [text('garbage')]),
      );
      expect(direct.rowCount).toBe(0);
      for (const bad of [null, '', 'guess', C.keyProof(other.dataKey)]) {
        await expect(
          as(E, (c) => c.query('select public.update_keyring($1, 1::smallint, $2, $2)', [bad, text('garbage')])),
        ).rejects.toThrow(/key proof/);
      }
      const { rows } = await db.query(
        'select wrapped_key_pw, wrapped_key_recovery from public.keyrings where user_id = $1',
        [E],
      );
      expect(rows[0]).toEqual({
        wrapped_key_pw: k.stored.wrapped_key_pw,
        wrapped_key_recovery: k.stored.wrapped_key_recovery,
      });
    });

    it('a stolen login alone cannot change, delete or add records', async () => {
      const u = await as(E, (c) => c.query('update public.records set data = $1', [text('garbage')]));
      expect(u.rowCount).toBe(0);
      await expect(as(E, (c) => c.query('delete from public.records'))).rejects.toThrow(/permission denied/);
      await expect(
        as(E, (c) => c.query('insert into public.records (id, data) values ($1, $2)', [rid(), text('spam')])),
      ).rejects.toThrow(/row-level security/);
      await expect(save(E, 'guess', [{ id, deleted: true, base: null }])).rejects.toThrow(/key proof/);
      expect((await stored(id)).data).toBe(text('v1'));
    });

    it("someone else's proof or login doesn't work", async () => {
      await expect(save(A, proof, [{ id, data: text('from A') }])).rejects.toThrow(/key proof/);
      await expect(save(null, proof, [{ id, data: text('from nobody') }])).rejects.toThrow(/permission denied/);
    });

    it('with the proof, only the keys that were given change', async () => {
      const next = C.rewrapForRecovery(k.dataKey).wrapped_key_recovery;
      const { rows } = await as(E, (c) =>
        c.query('select * from public.update_keyring($1, null, null, $2)', [proof, next]),
      );
      expect(rows[0]).toMatchObject({
        user_id: E,
        wrapped_key_pw: k.stored.wrapped_key_pw,
        wrapped_key_recovery: next,
      });
    });

    it('refuses to overwrite a newer version and hands it back', async () => {
      const first = (await stored(id)).rev;
      const [ok] = await save(E, proof, [{ id, data: text('v2'), base: Number(first) }]);
      expect(ok).toMatchObject({ id, saved: true, data: null });
      const [late] = await save(E, proof, [{ id, data: text('v2 from an older copy'), base: Number(first) }]);
      expect(late).toEqual({ id, saved: false, rev: ok.rev, data: text('v2'), deleted: false });
      expect((await stored(id)).data).toBe(text('v2'));
    });

    it('sending the same save twice is fine', async () => {
      const item = { id: rid(), data: text('once'), base: null };
      const [one] = await save(E, proof, [item]);
      const [two] = await save(E, proof, [item]);
      expect(two).toEqual(one);
    });

    it('two devices saving at the same moment: exactly one wins, the other is told', async () => {
      const base = Number((await stored(id)).rev);
      const answers = await Promise.all(['left', 'right'].map((d) => save(E, proof, [{ id, data: text(d), base }])));
      expect(answers.map(([r]) => r.saved).sort()).toEqual([false, true]);
    });

    it('a deleted record keeps no data', async () => {
      const [r] = await save(E, proof, [{ id, deleted: true, base: Number((await stored(id)).rev) }]);
      expect(r.saved).toBe(true);
      expect(await stored(id)).toMatchObject({ data: null, deleted: true });
    });
  });

  describe('receipts', () => {
    const k = C.createKeyring('receipts@x.test', 'a long enough password');
    const proof = C.keyProof(k.dataKey);
    const F = crypto.randomUUID();
    const sealed = C.encryptFile(k.dataKey, 'file/f/r', new Uint8Array(1000).fill(7));
    const save = (user, p, id, data) =>
      as(user, (c) => c.query('select public.save_receipt($1, $2, $3)', [p, id, data]));
    const get = async (user, id) =>
      (await as(user, (c) => c.query('select public.get_receipt($1) as data', [id]))).rows[0].data;
    const drop = (user, p, ids) => as(user, (c) => c.query('select public.delete_receipts($1, $2)', [p, ids]));
    const id = rid();

    beforeAll(async () => {
      await db.query('insert into auth.users (id) values ($1)', [F]);
      await db.query(
        `insert into public.keyrings (user_id, kdf_version, wrapped_key_pw, wrapped_key_recovery, alert_public_key, alert_secret_enc, key_proof_hash)
         values ($1, 1, $2, $3, $4, $5, $6)`,
        [
          F,
          k.stored.wrapped_key_pw,
          k.stored.wrapped_key_recovery,
          k.stored.alert_public_key,
          k.stored.alert_secret_enc,
          C.keyProofHash(proof),
        ],
      );
      await save(F, proof, id, sealed);
    });

    it('come back exactly as they were saved, whatever their length', async () => {
      for (const size of [1, 2, 3, 100_001]) {
        const data = C.encryptFile(k.dataKey, 'file/f/r', new Uint8Array(size).fill(size));
        const one = rid();
        await save(F, proof, one, data);
        expect(await get(F, one)).toBe(data);
      }
    });
    it('are only for their owner', async () => {
      expect(await get(F, id)).toBe(sealed);
      expect(await get(A, id)).toBeNull();
      expect((await as(A, (c) => c.query('select * from public.receipts'))).rows).toEqual([]);
      await expect(get(null, id)).rejects.toThrow(/permission denied/);
    });
    it("can't be written or deleted with a stolen login", async () => {
      await expect(save(F, 'guess', rid(), sealed)).rejects.toThrow(/key proof/);
      await expect(drop(F, 'guess', [id])).rejects.toThrow(/key proof/);
      await expect(save(A, proof, rid(), sealed)).rejects.toThrow(/key proof/);
      for (const sql of [
        'delete from public.receipts',
        "update public.receipts set data = ''",
        "insert into public.receipts (id, data) values ('aaaaaaaaaaaaaaaaaaaa', 'x')",
      ])
        await expect(as(F, (c) => c.query(sql))).rejects.toThrow(/permission denied/);
      expect(await get(F, id)).toBe(sealed);
    });
    it('never change once saved', async () => {
      await save(F, proof, id, C.encryptFile(k.dataKey, 'file/f/r', new Uint8Array(1000)));
      expect(await get(F, id)).toBe(sealed);
    });
    it('stop at the limit for one account', async () => {
      const big = 'a'.repeat(5_600_000);
      for (let i = 0; i < 24; i++) await save(F, proof, rid(), big);
      await expect(save(F, proof, rid(), big)).rejects.toThrow(/RECEIPTS_FULL/);
      await expect(save(F, proof, rid(), 'a'.repeat(5_700_004))).rejects.toThrow(/bad request/);
    }, 60000);
    it('are deleted for good by their owner', async () => {
      await drop(F, proof, [id]);
      expect(await get(F, id)).toBeNull();
    });
  });

  it('deleting a user removes all their data', async () => {
    const Z = crypto.randomUUID();
    await db.query('insert into auth.users (id) values ($1)', [Z]);
    await as(Z, (c) => c.query('insert into public.records (id, data) values ($1, $2)', [rid(), 'x'.repeat(40)]));
    await db.query('delete from auth.users where id = $1', [Z]);
    const { rows } = await db.query('select count(*)::int n from public.records where user_id = $1', [Z]);
    expect(rows[0].n).toBe(0);
  });
});
