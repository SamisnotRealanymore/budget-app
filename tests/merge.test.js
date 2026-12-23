// Combining edits made to the same record on two devices.
import { describe, it, expect } from 'vitest';
import { mergeRecord } from '../src/merge.js';

const tx = { kind: 'tx', date: '2026-12-01', cat: 'Groceries', desc: 'Costco', amount: 50, account: 'Visa', notes: '' };

describe('mergeRecord', () => {
  it('keeps both edits when they touch different fields', () => {
    const { value, clashes } = mergeRecord(tx, { ...tx, desc: 'Costco run' }, { ...tx, date: '2026-12-02' });
    expect(value).toEqual({ ...tx, desc: 'Costco run', date: '2026-12-02' });
    expect(clashes).toEqual([]);
  });
  it('is not a clash when both devices made the same change', () => {
    const edit = { ...tx, amount: 60 };
    expect(mergeRecord(tx, edit, { ...edit })).toEqual({ value: edit, clashes: [] });
  });
  it("keeps this device's value when both changed one field, and reports the other", () => {
    const { value, clashes } = mergeRecord(tx, { ...tx, desc: 'Mine' }, { ...tx, desc: 'Theirs' });
    expect(value.desc).toBe('Mine');
    expect(clashes).toEqual([{ field: 'desc', kept: 'Mine', other: 'Theirs' }]);
  });
  it('never mixes an amount from one device with a category from the other', () => {
    // there: filed as income, which flips the sign; here: only the amount changed
    const { value, clashes } = mergeRecord(
      { ...tx, amount: -50, notes: 'Refund' },
      { ...tx, amount: -55, notes: 'Refund' },
      { ...tx, cat: 'Paycheque', amount: 50, notes: 'Money in' },
    );
    expect(value).toMatchObject({ cat: 'Groceries', amount: -55, notes: 'Refund' });
    expect(clashes.map((c) => c.field)).toEqual(['cat', 'amount', 'notes']);
  });
  it("combines a month's budgets category by category", () => {
    const b = (values) => ({ kind: 'budget', month: '2026-12', values });
    const { value, clashes } = mergeRecord(
      b({ Rent: 900, Food: 300 }),
      b({ Rent: 950, Food: 300 }),
      b({ Rent: 900, Food: 350, Gym: 40 }),
    );
    expect(value.values).toEqual({ Rent: 950, Food: 350, Gym: 40 });
    expect(clashes).toEqual([]);
  });
  it('keeps a field that was removed on one device removed', () => {
    const cat = { kind: 'cat', name: 'Gym', archived: '2026-12' };
    expect(mergeRecord(cat, { kind: 'cat', name: 'Gym' }, { ...cat, def: 40 }).value).toEqual({
      kind: 'cat',
      name: 'Gym',
      def: 40,
    });
  });
  it('keeps accounts added and removed on both devices', () => {
    const s = (accounts) => ({ kind: 'settings', accounts });
    expect(mergeRecord(s(['A', 'B']), s(['A', 'B', 'C']), s(['B', 'D'])).value.accounts).toEqual(['B', 'C', 'D']);
  });
  it('works when both devices created the record', () => {
    const { value } = mergeRecord(
      null,
      { kind: 'budget', values: { Rent: 900 } },
      { kind: 'budget', values: { Food: 300 } },
    );
    expect(value).toEqual({ kind: 'budget', values: { Rent: 900, Food: 300 } });
  });
});
