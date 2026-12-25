// Project budgets on the device: what is saved, what is kept and what is really gone.
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import * as C from '../src/crypto.js';
import { Backend } from '../src/budget/backend.js';
import { TrialStore } from '../src/trial/store.js';

beforeAll(() => C.ready());

let b, pid, line;
const call = (fn, ...args) => b.call(fn, args);
const project = () => b.getAll().projects.find((p) => p.id === pid);
const fileOf = (id) => b.store.files.get(id);
const receipt = (id) => ({ id, name: id + '.jpg', type: 'image/jpeg', size: 3 });
const file = (id) => ({ id, bytes: new Uint8Array([1, 2, 3]) });
const spend = (more = {}) => ({
  line,
  date: '2026-12-21',
  desc: 'Food',
  amount: 33.45,
  notes: '',
  receipts: [],
  ...more,
});

beforeEach(async () => {
  b = new Backend(new TrialStore());
  await b.ensureSetup();
  pid = await call('saveProject', null, { name: 'Album', total: 19000 });
  await call('saveLine', pid, null, { cat: 'Food', name: 'Meals', planned: 900 });
  line = project().lines[0].id;
});

describe('projects', () => {
  it('stays out of the monthly budget', async () => {
    await call('saveSpend', pid, 's1', spend());
    const d = b.getAll();
    expect(d.tx).toEqual([]);
    expect(project().spends[0]).toMatchObject({ id: 's1', amount: 33.45, line });
  });
  it('writes down every change to the plan with what it was before', async () => {
    await call('saveLine', pid, line, { cat: 'Food', name: 'Meals', planned: 700 });
    await call('saveProject', pid, { name: 'Album', total: 20000 });
    const log = project().log.map((c) => [c.action, c.what, c.before, c.after]);
    expect(log).toContainEqual(['Add', 'Meals', null, 900]);
    expect(log).toContainEqual(['Edit', 'Meals', 900, 700]);
    expect(log).toContainEqual(['Edit', 'Money for the project', 19000, 20000]);
  });
  it('refuses spending without an amount or a date', async () => {
    await expect(call('saveSpend', pid, null, spend({ amount: 0 }))).rejects.toThrow(/amount/);
    await expect(call('saveSpend', pid, null, spend({ date: '' }))).rejects.toThrow(/date/);
  });
  it('removing a budget line keeps its spending and receipts', async () => {
    await call('saveSpend', pid, 's1', spend({ receipts: [receipt('r1')] }), [file('r1')]);
    await call('deleteLine', line);
    expect(project().lines).toEqual([]);
    expect(project().spends[0]).toMatchObject({ line: '', receipts: [{ id: 'r1' }] });
    expect(await fileOf('r1')).toBeTruthy();
  });
  it('deleted spending comes back with its receipts, until it is purged', async () => {
    await call('saveSpend', pid, 's1', spend({ receipts: [receipt('r1')] }), [file('r1')]);
    await call('deleteSpend', 's1');
    expect(project()).toMatchObject({ spends: [], deleted: [{ id: 's1' }] });
    await call('deleteSpend', 's1', false);
    expect(project().spends[0].receipts).toHaveLength(1);
    expect(await call('receipt', 'r1')).toEqual(new Uint8Array([1, 2, 3]));
    await call('purgeSpend', 's1');
    expect(await fileOf('r1')).toBeNull();
  });
  it('an edit drops only the receipts that were taken off', async () => {
    await call('saveSpend', pid, 's1', spend({ receipts: [receipt('r1'), receipt('r2')] }), [file('r1'), file('r2')]);
    const seen = project().spends[0];
    await call('saveSpend', pid, 's1', { ...seen, receipts: [seen.receipts[1]] }, [], seen);
    expect(project().spends[0].receipts.map((r) => r.id)).toEqual(['r2']);
    expect(await fileOf('r1')).toBeNull();
    expect(await fileOf('r2')).toBeTruthy();
  });
  it('keeps a receipt that another device added during the edit', async () => {
    await call('saveSpend', pid, 's1', spend({ receipts: [receipt('r1')] }), [file('r1')]);
    const seen = project().spends[0];
    await call('saveSpend', pid, 's1', { ...seen, receipts: [...seen.receipts, receipt('r2')] }, [file('r2')], seen);
    await call(
      'saveSpend',
      pid,
      's1',
      { ...seen, desc: 'Lunch', receipts: [...seen.receipts, receipt('r3')] },
      [file('r3')],
      seen,
    );
    expect(project().spends[0].desc).toBe('Lunch');
    expect(
      project()
        .spends[0].receipts.map((r) => r.id)
        .sort(),
    ).toEqual(['r1', 'r2', 'r3']);
  });
  it('deleting a project removes all of it and nothing else', async () => {
    const other = await call('saveProject', null, { name: 'Trip', total: 10 });
    const before = b.store.all('cat').length;
    await call('saveSpend', pid, 's1', spend({ receipts: [receipt('r1')] }), [file('r1')]);
    await call('deleteProject', pid);
    expect(b.getAll().projects.map((p) => p.id)).toEqual([other]);
    expect(['pline', 'pspend', 'plog'].flatMap((k) => b.store.all(k))).toEqual([]);
    expect(b.store.all('cat')).toHaveLength(before);
    expect(await fileOf('r1')).toBeNull();
  });
  it('importing the Google Sheet replaces the budget but not the projects', async () => {
    await call('replaceWithSheet', { tx: [], cats: [], accounts: [] });
    expect(project().lines).toHaveLength(1);
  });
});
