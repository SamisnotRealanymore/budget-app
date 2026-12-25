// Project budgets: a pot of money for one thing (an album, a renovation, a trip), kept apart from the
// monthly budget. Like backend.js, this runs on the device over encrypted records.
//
// Record kinds:
//   project  { name, icon, total, note, from, until, archived }
//   pline    { pid, cat, name, planned, approved, quote, buffer, notes, order }   a line of its budget
//   pspend   { pid, line, date, desc, amount, notes, receipts, at, deleted? }     money spent; line '' = not in the budget
//   plog     { pid, at, action, what, before, after }                             what changed, and when
// receipts: { [id]: { name, type, size, n } }, by id so that receipts added on two devices are both kept.
// The photo or PDF itself is in the store's files, not in the record.
import { mergeRecord } from '../merge.js';
import { newId } from '../store.js';
import { localDay, localStamp } from './dates.js';
import { isIcon } from './iconLibrary.js';
import { MAX_AMOUNT, roundCents } from './money.js';

/** Projects had an emoji before the icon library; these are the ones that could be picked. */
const OLD_PICTURES = {
  '🎵': 'music',
  '🎬': 'film',
  '🎨': 'palette',
  '🏠': 'home',
  '✈️': 'plane',
  '🎉': 'party',
  '💼': 'briefcase',
  '🌱': 'plant',
};
const PROJECT_KINDS = ['project', 'pline', 'pspend', 'plog'];
export const isProjectRecord = (value) => PROJECT_KINDS.includes(value?.kind);

const clean = (s) => String(s ?? '').trim();
const day = (s) => (/^\d{4}-\d{2}-\d{2}$/.test(s || '') ? s : '');
const planned = (n) => Math.min(MAX_AMOUNT, Math.max(0, roundCents(n)));
const fail = (message) => {
  throw new Error(message);
};
const receiptIds = (spend) => Object.keys(spend.receipts || {});
const receiptList = (spend) =>
  Object.entries(spend.receipts || {})
    .map(([id, r]) => ({ id, ...r }))
    .sort((a, b) => a.n - b.n);
const receiptMap = (list) =>
  Object.fromEntries(
    (list || []).map((r, i) => [r.id, { name: clean(r.name), type: r.type, size: r.size, n: r.n ?? i }]),
  );
const byOrder = (a, b) => (a.order || 0) - (b.order || 0);

export class Projects {
  constructor(store) {
    this.store = store;
  }

  record(id, kind) {
    const found = id && this.store.get(id);
    return found?.kind === kind ? found : null;
  }
  need(id, kind) {
    return this.record(id, kind) || fail('NOT_FOUND: that was removed on another device.');
  }
  of(kind, pid) {
    return this.store.all(kind).filter((r) => r.pid === pid);
  }
  log(pid, action, what, before = null, after = null) {
    return { id: newId(), value: { kind: 'plog', pid, at: localStamp(), ms: Date.now(), action, what, before, after } };
  }
  /** Save a change to a record, combined with anything another device changed in the meantime. */
  edited({ id, ...current }, changes, seen) {
    if (!seen) return { id, value: { ...current, ...changes } };
    const { value, clashes } = mergeRecord({ ...current, ...seen }, { ...current, ...changes }, current);
    if (clashes.length) this.store.reportClash(value, clashes);
    return { id, value };
  }

  /** Every project with its budget lines, spending and history, for the screens. */
  all() {
    const parts = {};
    for (const kind of ['pline', 'pspend', 'plog']) {
      parts[kind] = new Map();
      this.store.all(kind).forEach((r) => {
        if (!parts[kind].has(r.pid)) parts[kind].set(r.pid, []);
        parts[kind].get(r.pid).push(r);
      });
    }
    const list = (kind, pid) => parts[kind].get(pid) || [];
    return this.store
      .all('project')
      .sort((a, b) => (b.at || 0) - (a.at || 0))
      .map((p) => {
        const lines = list('pline', p.id).sort(byOrder);
        const known = new Set(lines.map((l) => l.id));
        const spends = list('pspend', p.id)
          .map((s) => ({ ...s, line: known.has(s.line) ? s.line : '', receipts: receiptList(s) }))
          .sort((a, b) => b.date.localeCompare(a.date) || (b.at || 0) - (a.at || 0));
        return {
          ...p,
          icon: p.icon || OLD_PICTURES[p.emoji] || '',
          lines,
          spends: spends.filter((s) => !s.deleted),
          deleted: spends.filter((s) => s.deleted),
          log: list('plog', p.id).sort((a, b) => (b.ms || 0) - (a.ms || 0)),
        };
      });
  }

  async saveProject(id, p) {
    const name = clean(p.name) || fail('A project needs a name.');
    const old = this.record(id, 'project');
    const fields = {
      name,
      icon: isIcon(p.icon) ? p.icon : '',
      emoji: '',
      total: planned(p.total),
      note: clean(p.note),
      from: day(p.from),
      until: day(p.until),
    };
    const pid = old?.id || id || newId();
    const puts = [{ id: pid, value: { kind: 'project', archived: '', at: Date.now(), ...this.bare(old), ...fields } }];
    if (old && old.total !== fields.total)
      puts.push(this.log(pid, 'Edit', 'Money for the project', old.total, fields.total));
    await this.store.batch(puts);
    return pid;
  }
  bare(record) {
    if (!record) return {};
    const { id: _id, ...value } = record;
    return value;
  }

  async archiveProject(id, on) {
    const p = this.need(id, 'project');
    await this.store.batch([{ id, value: { ...this.bare(p), archived: on ? localDay() : '' } }]);
  }

  async deleteProject(id) {
    const spends = this.of('pspend', id);
    const all = [...this.of('pline', id), ...spends, ...this.of('plog', id)];
    await this.store.batch([], [id, ...all.map((r) => r.id)]);
    await this.store.files.remove(spends.flatMap(receiptIds));
  }

  async saveLine(pid, id, l) {
    this.need(pid, 'project');
    const name = clean(l.name) || fail('A budget line needs a name.');
    const old = this.record(id, 'pline');
    const fields = {
      cat: clean(l.cat) || 'Other',
      name,
      planned: planned(l.planned),
      approved: l.approved == null ? null : planned(l.approved),
      quote: !!l.quote,
      buffer: !!l.buffer,
      notes: clean(l.notes),
    };
    if (!old) {
      const order = this.of('pline', pid).reduce((most, x) => Math.max(most, x.order || 0), 0) + 1;
      await this.store.batch([
        { id: id || newId(), value: { kind: 'pline', pid, order, ...fields } },
        this.log(pid, 'Add', name, null, fields.planned),
      ]);
      return;
    }
    const puts = [{ id: old.id, value: { ...this.bare(old), ...fields } }];
    if (old.planned !== fields.planned) puts.push(this.log(pid, 'Edit', name, old.planned, fields.planned));
    if (old.name !== name) puts.push(this.log(pid, 'Rename', `${old.name} is now ${name}`));
    await this.store.batch(puts);
  }

  /** Remove a line from the budget. What was spent on it stays, as not in the budget. */
  async deleteLine(id) {
    const line = this.need(id, 'pline');
    const spends = this.of('pspend', line.pid).filter((s) => s.line === id);
    await this.store.batch(
      [
        ...spends.map((s) => ({ id: s.id, value: { ...this.bare(s), line: '' } })),
        this.log(line.pid, 'Remove', line.name, line.planned),
      ],
      [id],
    );
  }

  /**
   * Add or change spending. files: the new photos and PDFs among its receipts, [{ id, bytes }].
   * `seen` is the spending as it was when the person started editing.
   */
  async saveSpend(pid, id, s, files = [], seen = null) {
    this.need(pid, 'project');
    const amount = roundCents(s.amount);
    if (!day(s.date)) fail('Spending needs a date.');
    if (!amount || Math.abs(amount) > MAX_AMOUNT) fail('Spending needs an amount, like 12.50.');
    const fields = {
      line: this.record(s.line, 'pline')?.pid === pid ? s.line : '',
      date: s.date,
      desc: clean(s.desc),
      amount,
      notes: clean(s.notes),
      receipts: receiptMap(s.receipts),
    };
    const old = this.record(id, 'pspend');
    // the receipts go first: if the device has no room for them, nothing is saved
    for (const file of files) await this.store.files.put(file.id, file.bytes);
    const what = [this.record(fields.line, 'pline')?.name, fields.desc].filter(Boolean).join(': ') || 'Spending';
    if (!old) {
      const value = { kind: 'pspend', pid, at: Date.now(), ...fields };
      await this.store.batch([{ id: id || newId(), value }, this.log(pid, 'Spend', what, null, amount)]);
      return;
    }
    const before =
      seen && Object.fromEntries(Object.keys(fields).map((k) => [k, k === 'receipts' ? receiptMap(seen[k]) : seen[k]]));
    const puts = [this.edited(old, fields, before)];
    if (old.amount !== amount) puts.push(this.log(pid, 'Edit', what, old.amount, amount));
    await this.store.batch(puts);
    const kept = new Set(receiptIds(puts[0].value));
    await this.store.files.remove(receiptIds(old).filter((rid) => !kept.has(rid)));
  }

  /** Deleted spending keeps its receipts and can be brought back, until it is purged. */
  async deleteSpend(id, on = true) {
    const s = this.need(id, 'pspend');
    const { deleted: _deleted, ...value } = this.bare(s);
    await this.store.batch([
      { id, value: on ? { ...value, deleted: localStamp() } : value },
      this.log(s.pid, on ? 'Delete' : 'Restore', s.desc || 'Spending', on ? s.amount : null, on ? null : s.amount),
    ]);
  }
  async purgeSpend(id) {
    const s = this.need(id, 'pspend');
    await this.store.batch([], [id]);
    await this.store.files.remove(receiptIds(s));
  }

  /** The photo or PDF of a receipt, or null if it hasn't reached the server yet. */
  receipt(id) {
    return this.store.files.get(id);
  }
}

/** What the screens may call through Backend.call(). */
export const PROJECT_OPS = [
  'saveProject',
  'archiveProject',
  'deleteProject',
  'saveLine',
  'deleteLine',
  'saveSpend',
  'deleteSpend',
  'purgeSpend',
  'receipt',
];
