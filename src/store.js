// Encrypted sync. Every item is one encrypted record on the server. This device
// keeps an encrypted copy (IndexedDB) so the app opens fast and works offline;
// readable values exist only in memory while unlocked.
import * as C from './crypto.js';
import { supabase } from './supa.js';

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
  }).catch((e) => { console.warn('Offline cache unavailable', e); return null; });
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
    r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error);
  });
}

export function newId() {
  const b = new Uint8Array(16); crypto.getRandomValues(b);
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export class Store {
  constructor(userId, dataKey) {
    this.userId = userId; this.dataKey = dataKey;
    this.items = new Map();   // id -> decrypted value
    this.lastRev = 0;
    this.outbox = new Map();  // id -> { id, data, deleted }
    this.listeners = new Set();
    this.status = 'idle';     // idle | syncing | offline | error
    this.flushing = null;
  }
  onChange(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  emit() { this.listeners.forEach((fn) => { try { fn(this); } catch (e) { console.error(e); } }); }
  setStatus(s) { if (s !== this.status) { this.status = s; this.emit(); } }

  decryptInto(row) {
    if (row.deleted) { this.items.delete(row.id); return; }
    try { this.items.set(row.id, C.decryptRecord(this.dataKey, this.userId, row.id, row.data)); }
    catch (e) { console.warn('Skipped a record that could not be unlocked', row.id); }
  }

  async load() {
    const db = await openIdb();
    if (db) {
      const [rows, pending, meta] = await tx(db, ['rows', 'outbox', 'meta'], 'readonly', (t) =>
        Promise.all([getAll(t.objectStore('rows'), this.userId), getAll(t.objectStore('outbox'), this.userId),
          new Promise((r) => { const q = t.objectStore('meta').get(this.userId); q.onsuccess = () => r(q.result); q.onerror = () => r(null); })]));
      rows.forEach((r) => this.decryptInto(r));
      pending.forEach((p) => { this.outbox.set(p.id, p); this.decryptInto(p); });
      this.lastRev = meta?.lastRev || 0;
    }
    this.emit();
    await this.sync();
  }

  sync() {
    // one sync at a time; a request made during a sync runs once more afterwards
    if (this.running) { this.again = true; return this.running; }
    this.running = (async () => {
      do { this.again = false; await this.syncOnce(); } while (this.again && this.dataKey);
    })().finally(() => { this.running = null; });
    return this.running;
  }

  async syncOnce() {
    if (!navigator.onLine) { this.setStatus('offline'); return; }
    this.setStatus('syncing');
    try {
      await this.flush();
      await this.pull();
      this.setStatus(this.outbox.size ? 'offline' : 'idle');
    } catch (e) {
      console.warn('Sync failed', e);
      this.setStatus(navigator.onLine ? 'error' : 'offline');
    }
  }

  async pull() {
    const db = await openIdb();
    for (;;) {
      const { data, error } = await supabase.from('records').select('id,data,deleted,rev')
        .gt('rev', this.lastRev).order('rev', { ascending: true }).limit(1000);
      if (error) throw error;
      if (!data.length) break;
      for (const row of data) {
        if (!this.outbox.has(row.id)) this.decryptInto(row);
        this.lastRev = Math.max(this.lastRev, Number(row.rev));
      }
      if (db) await tx(db, ['rows', 'meta'], 'readwrite', (t) => {
        data.forEach((row) => t.objectStore('rows').put({ user_id: this.userId, id: row.id, data: row.data, deleted: row.deleted }));
        t.objectStore('meta').put({ user_id: this.userId, lastRev: this.lastRev });
      });
      this.emit();
      if (data.length < 1000) break;
    }
  }

  async flush() {
    if (this.flushing) return this.flushing;
    this.flushing = (async () => {
      const db = await openIdb();
      while (this.outbox.size) {
        const batch = [...this.outbox.values()].slice(0, 200);
        const { error } = await supabase.from('records')
          .upsert(batch.map((b) => ({ id: b.id, data: b.data, deleted: b.deleted })), { onConflict: 'user_id,id' });
        if (error) throw error;
        batch.forEach((b) => { if (this.outbox.get(b.id) === b) this.outbox.delete(b.id); });
        if (db) await tx(db, ['outbox', 'rows'], 'readwrite', (t) => batch.forEach((b) => {
          t.objectStore('outbox').delete([this.userId, b.id]);
          t.objectStore('rows').put({ user_id: this.userId, id: b.id, data: b.data, deleted: b.deleted });
        }));
      }
    })().finally(() => { this.flushing = null; });
    return this.flushing;
  }

  async queue(entry) {
    this.outbox.set(entry.id, entry);
    const db = await openIdb();
    if (db) await tx(db, ['outbox'], 'readwrite', (t) => t.objectStore('outbox').put({ user_id: this.userId, ...entry }));
    this.emit();
    this.sync();
  }

  /** Save and delete many records at once: [{ id, value }] and [id]. */
  async batch(puts = [], removes = []) {
    if (!puts.length && !removes.length) return;
    const entries = [];
    puts.forEach(({ id, value }) => { this.items.set(id, value); entries.push({ id, data: C.encryptRecord(this.dataKey, this.userId, id, value), deleted: false }); });
    removes.forEach((id) => { this.items.delete(id); entries.push({ id, data: null, deleted: true }); });
    entries.forEach((e) => this.outbox.set(e.id, e));
    const db = await openIdb();
    if (db) await tx(db, ['outbox'], 'readwrite', (t) => entries.forEach((e) => t.objectStore('outbox').put({ user_id: this.userId, ...e })));
    this.emit();
    this.sync();
  }
  get(id) { const v = this.items.get(id); return v ? { id, ...v } : null; }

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
    this.items.forEach((v, id) => { if (!kind || v?.kind === kind) out.push({ id, ...v }); });
    return out;
  }
  close() { this.items.clear(); this.listeners.clear(); this.dataKey = null; }
}

/** Remove this device's encrypted copy (used on sign-out). */
export async function clearDeviceCache(userId) {
  const db = await openIdb();
  if (!db) return;
  await tx(db, ['rows', 'outbox', 'meta'], 'readwrite', (t) => {
    ['rows', 'outbox'].forEach((name) => {
      const idx = t.objectStore(name).index('user');
      idx.openKeyCursor(IDBKeyRange.only(userId)).onsuccess = (e) => {
        const c = e.target.result; if (c) { t.objectStore(name).delete(c.primaryKey); c.continue(); }
      };
    });
    t.objectStore('meta').delete(userId);
  });
}
