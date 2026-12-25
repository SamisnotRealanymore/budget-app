// Encrypted sync. Every item is one encrypted record on the server. This device
// keeps an encrypted copy (IndexedDB) so the app opens fast and works offline;
// readable values exist only in memory while unlocked.
import * as C from './crypto.js';
import { mergeRecord, same } from './merge.js';
import { Files, clearFiles, countWaitingFiles } from './receipts/files.js';
import { supabase } from './supa.js';

const BATCH = 200; // records per save
const MAX_ROUNDS = 50; // a save that keeps meeting newer versions gives up and retries later
const DB_NAME = 'budget-cache-v1';
let idb = null;

function openIdb() {
  if (idb) return idb;
  idb = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      db.createObjectStore('rows', { keyPath: ['user_id', 'id'] }).createIndex('user', 'user_id');
      db.createObjectStore('outbox', { keyPath: ['user_id', 'id'] }).createIndex('user', 'user_id');
      db.createObjectStore('meta', { keyPath: 'user_id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }).catch((e) => {
    console.warn('Offline cache unavailable', e);
    return null;
  });
  return idb;
}
function tx(db, stores, mode, fn) {
  return new Promise((resolve, reject) => {
    const t = db.transaction(stores, mode);
    const out = fn(t);
    t.oncomplete = () => resolve(out);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  });
}
function getAll(store, userId) {
  return new Promise((resolve, reject) => {
    const r = store.index('user').getAll(userId);
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

export function newId() {
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);
  return btoa(String.fromCharCode(...b))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

export class Store {
  /** @param {string|null} proof see keyProof in crypto.js; null on a database without save_records */
  constructor(userId, dataKey, proof = null) {
    this.userId = userId;
    this.dataKey = dataKey;
    this.proof = proof;
    this.items = new Map(); // id -> decrypted value
    this.synced = new Map(); // id -> { data, deleted, rev }: the server's version this device last saw
    this.lastRev = 0;
    this.outbox = new Map(); // id -> { id, data, deleted }
    this.listeners = new Set();
    this.clashes = []; // edits another device made to the same field, for the app to show
    this.status = 'idle'; // idle | syncing | offline | error
    this.flushing = null;
    this.files = new Files(userId, dataKey, proof);
    this.files.changed = () => this.emit();
  }
  /** Changes on this device that the server doesn't have yet. */
  get unsaved() {
    return this.outbox.size + this.files.unsaved;
  }
  reportClash(value, clashes) {
    this.clashes.push({ value, clashes });
  }
  /** Clashes since the last call: [{ value, clashes: [{ field, kept, other }] }]. */
  takeClashes() {
    return this.clashes.splice(0);
  }
  onChange(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  emit() {
    this.listeners.forEach((fn) => {
      try {
        fn(this);
      } catch (e) {
        console.error(e);
      }
    });
  }
  setStatus(s) {
    if (s !== this.status) {
      this.status = s;
      this.emit();
    }
  }

  decryptInto(row) {
    if (row.deleted) {
      this.items.delete(row.id);
      return;
    }
    try {
      this.items.set(row.id, C.decryptRecord(this.dataKey, this.userId, row.id, row.data));
    } catch {
      console.warn('Skipped a record that could not be unlocked', row.id);
    }
  }

  async load() {
    const db = await openIdb();
    if (db) {
      const [rows, pending, meta] = await tx(db, ['rows', 'outbox', 'meta'], 'readonly', (t) =>
        Promise.all([
          getAll(t.objectStore('rows'), this.userId),
          getAll(t.objectStore('outbox'), this.userId),
          new Promise((r) => {
            const q = t.objectStore('meta').get(this.userId);
            q.onsuccess = () => r(q.result);
            q.onerror = () => r(null);
          }),
        ]),
      );
      rows.forEach((r) => {
        this.synced.set(r.id, { data: r.data, deleted: r.deleted, rev: r.rev });
        this.decryptInto(r);
      });
      pending.forEach((p) => {
        this.outbox.set(p.id, p);
        this.decryptInto(p);
      });
      this.lastRev = meta?.lastRev || 0;
    }
    await this.files.load();
    this.emit();
    await this.sync();
  }

  sync() {
    // one sync at a time; a request made during a sync runs once more afterwards
    if (this.running) {
      this.again = true;
      return this.running;
    }
    this.running = (async () => {
      do {
        this.again = false;
        await this.syncOnce();
      } while (this.again && this.dataKey);
    })().finally(() => {
      this.running = null;
    });
    return this.running;
  }

  async syncOnce() {
    if (!navigator.onLine) {
      this.setStatus('offline');
      return;
    }
    this.setStatus('syncing');
    try {
      await this.pull(); // first, so edits from other devices are combined with ours before saving
      await this.flush();
      this.setStatus(this.outbox.size ? 'offline' : 'idle');
      if (this.files.waiting.size) this.files.flush(); // big and slow, so nothing waits for it
    } catch (e) {
      console.warn('Sync failed', e);
      this.setStatus(navigator.onLine ? 'error' : 'offline');
    }
  }

  async pull() {
    for (;;) {
      const { data, error } = await supabase
        .from('records')
        .select('id,data,deleted,rev')
        .gt('rev', this.lastRev)
        .order('rev', { ascending: true })
        .limit(1000);
      if (error) throw error;
      if (!data.length) break;
      data.forEach((row) => this.receive(row));
      this.lastRev = Math.max(this.lastRev, ...data.map((row) => Number(row.rev)));
      await this.remember(
        data.map((row) => row.id),
        { lastRev: true },
      );
      this.emit();
      if (data.length < 1000) break;
    }
  }

  /** Take in the server's version of a record, combining it with an unsaved edit if there is one. */
  receive(row) {
    const before = this.synced.get(row.id);
    const mine = this.outbox.get(row.id);
    const now = { data: row.data, deleted: row.deleted, rev: Number(row.rev) };
    const matches = (v) => v && v.deleted === now.deleted && (now.deleted || v.data === now.data);
    this.synced.set(row.id, now);
    if (!mine) {
      this.decryptInto(row);
      return;
    }
    if (matches(mine)) {
      this.outbox.delete(row.id);
      return;
    } // it's our own save coming back
    if (matches(before)) return; // nobody else changed it
    this.combine(row.id, before, mine, now);
  }

  /** The same record was changed here and on another device. An edit always beats a delete. */
  combine(id, before, mine, theirs) {
    if (theirs.deleted) return; // ours is an edit: it stays queued and brings the record back
    const read = (v) => (v && !v.deleted ? C.decryptRecord(this.dataKey, this.userId, id, v.data) : null);
    let theirValue;
    try {
      theirValue = read(theirs);
    } catch {
      console.warn('Skipped a record that could not be unlocked', id);
      return;
    }
    if (mine.deleted) {
      this.outbox.delete(id);
      this.items.set(id, theirValue);
      return;
    }
    const { value, clashes } = mergeRecord(read(before), read(mine), theirValue);
    this.items.set(id, value);
    if (same(value, theirValue)) this.outbox.delete(id);
    else this.outbox.set(id, { id, data: C.encryptRecord(this.dataKey, this.userId, id, value), deleted: false });
    if (clashes.length) this.reportClash(value, clashes);
  }

  /** Write the current server versions and unsaved edits of these records to the device's cache. */
  async remember(ids, { lastRev = false } = {}) {
    const db = await openIdb();
    if (!db) return;
    await tx(db, ['rows', 'outbox', 'meta'], 'readwrite', (t) => {
      ids.forEach((id) => {
        const row = this.synced.get(id),
          waiting = this.outbox.get(id);
        if (row) t.objectStore('rows').put({ user_id: this.userId, id, ...row });
        if (waiting) t.objectStore('outbox').put({ user_id: this.userId, ...waiting });
        else t.objectStore('outbox').delete([this.userId, id]);
      });
      if (lastRev) t.objectStore('meta').put({ user_id: this.userId, lastRev: this.lastRev });
    });
  }

  async flush() {
    if (this.flushing) return this.flushing;
    this.flushing = (async () => {
      for (let round = 0; this.outbox.size; round++) {
        if (round >= MAX_ROUNDS + this.outbox.size / BATCH) throw new Error('Records keep changing on another device');
        const batch = [...this.outbox.values()].slice(0, BATCH);
        if (this.proof) await this.save(batch);
        else await this.saveUnchecked(batch);
        await this.remember(batch.map((b) => b.id));
      }
    })().finally(() => {
      this.flushing = null;
    });
    return this.flushing;
  }

  /** Save a batch. The server refuses any record that has a newer version and sends that back. */
  async save(batch) {
    const items = batch.map((b) => ({
      id: b.id,
      data: b.data,
      deleted: b.deleted,
      base: this.synced.get(b.id)?.rev ?? null,
    }));
    const { data, error } = await supabase.rpc('save_records', { proof: this.proof, items });
    if (error) throw error;
    const sent = new Map(batch.map((b) => [b.id, b]));
    data.forEach((row) => {
      if (!row.saved) {
        this.receive(row);
        return;
      }
      const b = sent.get(row.id);
      this.synced.set(b.id, { data: b.data, deleted: b.deleted, rev: Number(row.rev) });
      if (this.outbox.get(b.id) === b) this.outbox.delete(b.id); // unless it was edited again meanwhile
    });
    this.emit();
  }

  /** For a database without save_records: last save wins. Goes away once every database has it. */
  async saveUnchecked(batch) {
    const { error } = await supabase.from('records').upsert(
      batch.map((b) => ({ id: b.id, data: b.data, deleted: b.deleted })),
      { onConflict: 'user_id,id' },
    );
    if (error) throw error;
    batch.forEach((b) => {
      this.synced.set(b.id, { data: b.data, deleted: b.deleted, rev: this.synced.get(b.id)?.rev });
      if (this.outbox.get(b.id) === b) this.outbox.delete(b.id);
    });
  }

  async queue(entry) {
    this.outbox.set(entry.id, entry);
    const db = await openIdb();
    if (db)
      await tx(db, ['outbox'], 'readwrite', (t) => t.objectStore('outbox').put({ user_id: this.userId, ...entry }));
    this.emit();
    this.sync();
  }

  /** Save and delete many records at once: [{ id, value }] and [id]. */
  async batch(puts = [], removes = []) {
    if (!puts.length && !removes.length) return;
    const entries = [];
    puts.forEach(({ id, value }) => {
      this.items.set(id, value);
      entries.push({ id, data: C.encryptRecord(this.dataKey, this.userId, id, value), deleted: false });
    });
    removes.forEach((id) => {
      this.items.delete(id);
      entries.push({ id, data: null, deleted: true });
    });
    entries.forEach((e) => this.outbox.set(e.id, e));
    const db = await openIdb();
    if (db)
      await tx(db, ['outbox'], 'readwrite', (t) =>
        entries.forEach((e) => t.objectStore('outbox').put({ user_id: this.userId, ...e })),
      );
    this.emit();
    this.sync();
  }
  get(id) {
    const v = this.items.get(id);
    return v ? { id, ...v } : null;
  }

  /** Save any JSON value. Returns its id. */
  async put(value, id = newId()) {
    this.items.set(id, value);
    await this.queue({ id, data: C.encryptRecord(this.dataKey, this.userId, id, value), deleted: false });
    return id;
  }
  async remove(id) {
    this.items.delete(id);
    await this.queue({ id, data: null, deleted: true });
  }
  all(kind) {
    const out = [];
    this.items.forEach((v, id) => {
      if (!kind || v?.kind === kind) out.push({ id, ...v });
    });
    return out;
  }
  close() {
    this.items.clear();
    this.synced.clear();
    this.listeners.clear();
    this.files.close();
    this.dataKey = null;
    this.proof = null;
  }
}

/** How many changes this device still has to save, for an account that isn't unlocked. */
export async function countUnsaved(userId) {
  const files = await countWaitingFiles(userId);
  const db = await openIdb();
  if (!db) return files;
  return files + (await tx(db, ['outbox'], 'readonly', (t) => getAll(t.objectStore('outbox'), userId))).length;
}

/** Remove this device's encrypted copy (used on sign-out). */
export async function clearDeviceCache(userId) {
  await clearFiles(userId);
  const db = await openIdb();
  if (!db) return;
  await tx(db, ['rows', 'outbox', 'meta'], 'readwrite', (t) => {
    ['rows', 'outbox'].forEach((name) => {
      const idx = t.objectStore(name).index('user');
      idx.openKeyCursor(IDBKeyRange.only(userId)).onsuccess = (e) => {
        const c = e.target.result;
        if (c) {
          t.objectStore(name).delete(c.primaryKey);
          c.continue();
        }
      };
    });
    t.objectStore('meta').delete(userId);
  });
}
