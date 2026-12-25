// Receipt photos and PDFs. Each is locked on this device, kept here so it can be added offline, and sent
// to the server when there is a connection. Other devices download one only when it is looked at.
import * as C from '../crypto.js';
import { supabase } from '../supa.js';

const DB_NAME = 'budget-files-v1';
const label = (userId, id) => `file/${userId}/${id}`;
let idb = null;

function openIdb() {
  idb ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () =>
      req.result.createObjectStore('files', { keyPath: ['user_id', 'id'] }).createIndex('user', 'user_id');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }).catch((e) => {
    console.warn('Offline receipts unavailable', e);
    return null;
  });
  return idb;
}

/** Run one request on the device's store. Undefined when the browser has no storage. */
async function local(mode, work) {
  const db = await openIdb();
  if (!db) return undefined;
  return new Promise((resolve, reject) => {
    const t = db.transaction('files', mode);
    const req = work(t.objectStore('files'));
    t.oncomplete = () => resolve(req?.result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  });
}
const waitingFor = async (userId) =>
  ((await local('readonly', (s) => s.index('user').getAll(userId))) || []).filter((f) => f.state !== 'saved');

/** How many receipts are only on this device. */
export const countWaitingFiles = async (userId) => (await waitingFor(userId)).filter((f) => f.state === 'new').length;

/** Remove this device's copies (used on sign-out). */
export async function clearFiles(userId) {
  const keys = (await local('readonly', (s) => s.index('user').getAllKeys(userId))) || [];
  await local('readwrite', (s) => {
    keys.forEach((key) => s.delete(key));
    return null;
  });
}

export class Files {
  constructor(userId, dataKey, proof) {
    this.userId = userId;
    this.dataKey = dataKey;
    this.proof = proof;
    /** What the server doesn't know yet: id -> { state: 'new' | 'gone', data }. */
    this.waiting = new Map();
    /** Why receipts can't be saved online: '' | 'full' | 'error' */
    this.problem = '';
    this.changed = () => {};
    this.sending = null;
  }
  /** Receipts that are only on this device. */
  get unsaved() {
    return [...this.waiting.values()].filter((f) => f.state === 'new').length;
  }

  async load() {
    try {
      (await waitingFor(this.userId)).forEach((f) => this.waiting.set(f.id, f));
    } catch (e) {
      console.warn('Could not read the receipts on this device', e);
    }
  }

  async put(id, bytes) {
    const file = {
      user_id: this.userId,
      id,
      state: 'new',
      data: C.encryptFile(this.dataKey, label(this.userId, id), bytes),
    };
    await local('readwrite', (s) => s.put(file));
    this.waiting.set(id, file);
    this.flush();
  }

  /** The photo or PDF itself. Null when no device has sent it to the server yet. */
  async get(id) {
    const here = this.waiting.get(id) || (await local('readonly', (s) => s.get([this.userId, id])));
    let data = here?.data;
    if (!data) {
      const answer = await supabase.rpc('get_receipt', { receipt_id: id });
      if (answer.error) throw new Error("Couldn't download the receipt. Check your connection and try again.");
      data = answer.data;
      if (!data) return null;
      await local('readwrite', (s) => s.put({ user_id: this.userId, id, state: 'saved', data })).catch((e) =>
        console.warn('Could not keep a copy of the receipt', e),
      );
    }
    return C.decryptFile(this.dataKey, label(this.userId, id), data);
  }

  async remove(ids) {
    for (const id of ids) {
      const file = { user_id: this.userId, id, state: 'gone' };
      await local('readwrite', (s) => s.put(file));
      this.waiting.set(id, file);
    }
    if (ids.length) this.flush();
  }

  /** Send what is waiting, one at a time. Never throws: what fails stays waiting. */
  flush() {
    this.sending ??= this.send().finally(() => {
      this.sending = null;
      this.changed();
    });
    return this.sending;
  }

  async send() {
    let problem = '';
    const tried = new Set();
    for (;;) {
      const file = [...this.waiting.values()].find((f) => !tried.has(f));
      if (!file || !this.proof || !navigator.onLine) break;
      tried.add(file);
      const { error } =
        file.state === 'gone'
          ? await supabase.rpc('delete_receipts', { proof: this.proof, receipt_ids: [file.id] })
          : await supabase.rpc('save_receipt', { proof: this.proof, receipt_id: file.id, receipt_data: file.data });
      if (error) {
        console.warn('A receipt could not be saved online', error);
        problem = /RECEIPTS_FULL/.test(error.message) ? 'full' : problem || 'error';
        continue;
      }
      if (this.waiting.get(file.id) !== file) continue; // removed while it was being sent
      this.waiting.delete(file.id);
      await local('readwrite', (s) =>
        file.state === 'gone' ? s.delete([this.userId, file.id]) : s.put({ ...file, state: 'saved' }),
      ).catch((e) => console.warn('Could not update the receipt on this device', e));
    }
    this.problem = problem;
  }

  close() {
    this.waiting.clear();
    this.dataKey = null;
    this.proof = null;
  }
}
