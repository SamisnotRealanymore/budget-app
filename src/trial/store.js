// Stands in for the encrypted Store (src/store.js) while someone looks around without an account.
// Everything stays in this page's memory: nothing is sent to the server or written to the device, and
// closing the page forgets it.
export class TrialStore {
  constructor() {
    this.dataKey = crypto.getRandomValues(new Uint8Array(32)); // only used to work out record ids
    this.items = new Map();
    this.listeners = new Set();
    this.status = 'idle';
    this.unsaved = 0;
    const files = new Map();
    this.files = {
      waiting: new Map(),
      problem: '',
      put: async (id, bytes) => void files.set(id, bytes),
      get: async (id) => files.get(id) || null,
      remove: async (ids) => ids.forEach((id) => files.delete(id)),
    };
  }
  onChange(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  get(id) {
    const value = this.items.get(id);
    return value ? { id, ...value } : null;
  }
  all(kind) {
    return [...this.items].filter(([, v]) => !kind || v.kind === kind).map(([id, v]) => ({ id, ...v }));
  }
  async batch(puts = [], removes = []) {
    puts.forEach(({ id, value }) => this.items.set(id, value));
    removes.forEach((id) => this.items.delete(id));
    this.listeners.forEach((fn) => fn(this));
  }
  // one page and no server: there is nothing to sync, and no other device to clash with
  async sync() {}
  reportClash() {}
  takeClashes() {
    return [];
  }
  close() {
    this.items.clear();
    this.listeners.clear();
  }
}
