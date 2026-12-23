// Two devices syncing one account. The server is a stand-in with the same rules
// as save_records in supabase/migrations (which tests/db checks on a real Postgres).
import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest';
import * as C from '../src/crypto.js';

const server = { rows: new Map(), rev: 0, online: true, loseNextAnswer: false };
const offline = { data: null, error: new Error('Failed to fetch') };
function saveRecords(items) {
  return items.map((item) => {
    const cur = server.rows.get(item.id);
    if (cur && cur.rev !== item.base) {
      const already = cur.deleted === item.deleted && cur.data === item.data;
      return { id: item.id, saved: already, rev: cur.rev, deleted: cur.deleted, data: already ? null : cur.data };
    }
    const row = { id: item.id, data: item.data, deleted: item.deleted, rev: ++server.rev };
    server.rows.set(item.id, row);
    return { ...row, saved: true, data: null };
  });
}
vi.mock('../src/supa.js', () => ({
  supabase: {
    rpc: async (name, { items }) => {
      if (!server.online || name !== 'save_records') return offline;
      const data = saveRecords(items);
      if (server.loseNextAnswer) {
        server.loseNextAnswer = false;
        return offline;
      }
      return { data, error: null };
    },
    from: () => ({
      select: () => ({
        gt: (_, rev) => ({
          order: () => ({
            limit: async (n) =>
              server.online
                ? {
                    data: [...server.rows.values()]
                      .filter((r) => r.rev > rev)
                      .sort((a, b) => a.rev - b.rev)
                      .slice(0, n),
                    error: null,
                  }
                : offline,
          }),
        }),
      }),
    }),
  },
}));
const { Store } = await import('../src/store.js');

const key = new Uint8Array(32).fill(5);
const device = () => new Store('user-1', key, 'proof');
beforeAll(() => C.ready());
beforeEach(() => {
  server.rows.clear();
  server.rev = 0;
  server.online = true;
  server.loseNextAnswer = false;
  vi.stubGlobal('navigator', { onLine: true });
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
/** Two devices that both have the same transaction. */
async function pair() {
  const a = device(),
    b = device();
  const id = await a.put({ kind: 'tx', desc: 'Coffee', amount: 5, cat: 'Food', date: '2026-12-01' });
  await a.sync();
  await b.sync();
  return { a, b, id };
}
const offlineEdit = async (store, id, change) => {
  server.online = false;
  await store.put({ ...store.items.get(id), ...change }, id);
  await store.sync();
  server.online = true;
};

describe('syncing two devices', () => {
  it('combines edits to different fields and both devices end up the same', async () => {
    const { a, b, id } = await pair();
    await offlineEdit(b, id, { desc: 'Coffee with Sam' });
    await a.put({ ...a.items.get(id), amount: 6 }, id);
    await a.sync();
    await b.sync();
    await a.sync();
    expect(b.items.get(id)).toMatchObject({ desc: 'Coffee with Sam', amount: 6 });
    expect(a.items.get(id)).toEqual(b.items.get(id));
    expect(b.takeClashes()).toEqual([]);
  });
  it('reports a clash instead of hiding it', async () => {
    const { a, b, id } = await pair();
    await offlineEdit(b, id, { amount: 7 });
    await a.put({ ...a.items.get(id), amount: 6 }, id);
    await a.sync();
    await b.sync();
    await a.sync();
    expect(a.items.get(id).amount).toBe(7);
    expect(b.takeClashes()).toMatchObject([{ clashes: [{ field: 'amount', kept: 7, other: 6 }] }]);
    expect(b.takeClashes()).toEqual([]);
  });
  it('catches a change that lands between reading and saving', async () => {
    const { a, b, id } = await pair();
    await offlineEdit(b, id, { desc: 'From B' });
    await a.put({ ...a.items.get(id), date: '2026-12-05' }, id);
    await a.sync();
    await b.flush(); // saves without reading first, as if A's change had just landed
    expect(b.items.get(id)).toMatchObject({ desc: 'From B', date: '2026-12-05' });
    expect(b.unsaved).toBe(0);
  });
  it('an edit beats a delete, whichever came first', async () => {
    const one = await pair();
    await offlineEdit(one.b, one.id, { amount: 9 });
    await one.a.remove(one.id);
    await one.a.sync();
    await one.b.sync();
    await one.a.sync();
    expect(one.a.items.get(one.id).amount).toBe(9);
    const two = await pair();
    server.online = false;
    await two.b.remove(two.id);
    await two.b.sync();
    server.online = true;
    await two.a.put({ ...two.a.items.get(two.id), amount: 8 }, two.id);
    await two.a.sync();
    await two.b.sync();
    expect(two.b.items.get(two.id).amount).toBe(8);
  });
  it('a save whose answer got lost is not mistaken for another device', async () => {
    const { b, id } = await pair();
    server.loseNextAnswer = true;
    await b.put({ ...b.items.get(id), amount: 11 }, id);
    await b.sync();
    await b.sync();
    expect(b.unsaved).toBe(0);
    expect(b.takeClashes()).toEqual([]);
  });
  it('works with a cache from before versions were kept', async () => {
    const { b, id } = await pair();
    delete b.synced.get(id).rev;
    await b.put({ ...b.items.get(id), amount: 12 }, id);
    await b.sync();
    expect(b.takeClashes()).toEqual([]);
    expect(C.decryptRecord(key, 'user-1', id, server.rows.get(id).data).amount).toBe(12);
  });
  it('keeps unsaved changes and says so while offline', async () => {
    const { b, id } = await pair();
    await offlineEdit(b, id, { amount: 3 });
    expect(b.unsaved).toBe(1);
    expect(b.status).toBe('error');
  });
});
